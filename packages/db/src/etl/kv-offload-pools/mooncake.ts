import { hicacheParser } from './hicache.js';
import type { KvOffloadPools, PoolContext, PoolLogLine, PoolParser } from './types.js';

// Mooncake store pools (dynamo-vllm, vllm, llmd-vllm, dynamo-sglang, atom, mooncake-atom, dynamo-trt).
//
// The DRAM pool is every global segment mounted into the store, by vLLM or SGLang workers, by
// standalone store clients (service_mooncake-store-*, service_store-*, mc-owner) and by TRT-LLM
// host donors. Each store client prints exact bytes in glog form. A segment can be mounted in chunks,
// so one client (file, thread id, total) prints a running offset and counts its total once.
//   I1206 10:04:06.449553 1936995 real_client.cpp:1472] Mounting segment: 171798691840 bytes, 171798691840 of 171798691840
//   I20261203 00:57:36.369277 927017 real_client.cpp:1479] Mounting segment: 371866992640 bytes, 743750762496 of 1115617755136
// TRT-LLM donors that lend host memory through a worker's existing client ("client": "same") print
// no mount line, only their registration, in exact bytes.
//   [TRT-LLM] [I] [_torch][RANK 2] STORE_HOST_DONOR_REGISTERED {"bytes": 304942678016, "client": "same", "host": ..., "pid": 3586304, "segment": "10.3.10.57:13673", ...}
// SGLang workers that run HiCache with Mooncake as L3 also hold an L2 host pool. hicacheParser reads it.
//
// local_buffer_size is left out. It is the per-client RDMA staging buffer ("Registering local memory:
// 4294967296 bytes") that put and get copy through, it is never mounted, and the master's capacity
// excludes it (439873 mounts 16 segments summing to 2160.25 GiB and the master reports 2.11 TB, where
// adding 16 x 4 GiB of buffers would print 2.17 TB).
//
// The master's periodic metrics give the store's whole capacity, so they check that the stored
// client logs are complete and are the run's own (stale worker logs of an earlier attempt sit next
// to the real ones in some bundles). The master prints 1024-based units with two decimals.
//   master.cpp] Master Admin Metrics: ... master={Mem Storage: 0 B / 2.34 TB (0.0%) | ... | Clients: 16 | ...
// That capacity also counts GPU memory segments, which are not DRAM and are subtracted.
//   (Worker_DP2_EP2 pid=3701815) INFO 11-10 12:42:23 [worker.py:1437] Mounted 118 GiB HBM segment.
//   N2_HBM {"allocation_kind": "fabric_cumem", "bytes": 68719476736, ..., "kind": "MOUNTED", "pid": 128982, ..., "segment_name": "172.29.30.237:36285"}
// Older vllm points keep only the master log. Its plateau then settles the pool when it is a whole
// number of per-client segments, the size coming from mooncake_config.json (Mooncake reads "119GB" as
// 119 GiB) or the master's own GB-precision lines, because no engine line prints it.
//
// No point configures Mooncake's SSD offload, and its line format is unknown, so nvme tiers stay null.

const GIB = 2 ** 30;
const UNIT_BYTES: Record<string, number> = {
  B: 1,
  KB: 2 ** 10,
  MB: 2 ** 20,
  GB: GIB,
  TB: 2 ** 40,
  PB: 2 ** 50,
};

const MOUNT =
  /(?:^|\s)[IWEF](?:\d{4}|\d{8}) \d\d:\d\d:\d\d\.\d+ +(?<thread>\d+) [\w.]+:\d+\] Mounting segment: (?<chunk>\d+) bytes, (?<offset>\d+) of (?<total>\d+)/;
const DONOR = /STORE_HOST_DONOR_REGISTERED (?<json>\{.*\})/;
const VLLM_HBM = /\(\w+ pid=(?<pid>\d+)\) INFO .*\bMounted (?<gib>\d+) GiB HBM segment\./;
const TRT_HBM = /\b\w+_HBM (?<json>\{.*"kind": "MOUNTED".*\})/;
const MASTER =
  /Mem Storage: [^|/]*\/ (?<value>\d+(?:\.\d+)?) (?<unit>B|KB|MB|GB|TB|PB)\b[^|]*\|.*?\| Clients: (?<clients>\d+)\b/;
const CONFIG_SEGMENT =
  /"global_segment_size": "?(?<value>\d+(?:\.\d+)?) ?(?<unit>B|KB|MB|GB|TB)?"?/;
const HICACHE_LINE = new RegExp(hicacheParser.pattern);
const HICACHE_POOL = /Allocating .*GB host memory/;

interface StoreClient {
  total: number;
  /** Chunk size by the running offset its mount line prints. */
  chunks: Map<number, number>;
}

interface MasterLog {
  capacity: number;
  /** Half the last printed digit, the rounding of the largest capacity. */
  tolerance: number;
  maxClients: number;
  /** Per-client segment sizes from lines precise to 0.01 GiB, as capacity / clients. */
  perClient: number[];
}

/** Bytes of one client, or null when its chunks do not add up to the total it announced. */
function clientBytes(client: StoreClient): number | null {
  let mounted = 0;
  for (const offset of [...client.chunks.keys()].sort((a, b) => a - b)) {
    mounted += client.chunks.get(offset)!;
    if (mounted !== offset) return null;
  }
  return mounted === client.total ? client.total : null;
}

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Sets `key` once. False when it already holds a different value. */
function setOnce<K, V>(map: Map<K, V>, key: K, value: V): boolean {
  const seen = map.get(key);
  if (seen === undefined) {
    map.set(key, value);
    return true;
  }
  return seen === value;
}

/** The pool a master-only log settles, or null when its plateau is not a whole number of segments. */
function masterOnlyBytes(
  masters: readonly MasterLog[],
  configured: ReadonlySet<number>,
): number | null {
  const capacity = masters.reduce((sum, master) => sum + master.capacity, 0);
  const tolerance = masters.reduce((sum, master) => sum + master.tolerance, 0);
  const maxClients = masters.reduce((sum, master) => sum + master.maxClients, 0);
  const sizes = [...configured, ...masters.flatMap((master) => master.perClient)];
  if (sizes.length === 0 || configured.size > 1) return null;
  const segment = configured.size === 1 ? [...configured][0] : Math.round(sizes[0]);
  // A master line shows 0.01 GiB, shared by the clients it counts.
  if (sizes.some((size) => Math.abs(size - segment) > 0.01 * GIB)) return null;
  const count = Math.round(capacity / segment);
  if (count < 1 || count > maxClients || Math.abs(count * segment - capacity) > tolerance)
    return null;
  return count * segment;
}

export const mooncakeParser: PoolParser = {
  backends: ['mooncake'],
  pattern: [
    'Mounting segment: ',
    'STORE_HOST_DONOR_REGISTERED',
    'Mounted [0-9]+ GiB HBM segment',
    String.raw`_HBM \{`,
    'Mem Storage: ',
    '"global_segment_size": ',
    hicacheParser.pattern,
  ].join('|'),
  parse(lines: readonly PoolLogLine[], context: PoolContext): KvOffloadPools | null {
    if (!context.tiers.has('dram') || context.tiers.has('nvme')) return null;

    // Copies of one log (logs/x.out next to x.out) share a basename, so identities use it.
    const clients = new Map<string, StoreClient>();
    const donors = new Map<string, number>();
    const vllmHbm = new Map<string, number>();
    const trtHbm = new Map<string, number>();
    const masters = new Map<string, MasterLog>();
    const configured = new Set<number>();
    const hicacheLines: PoolLogLine[] = [];
    let hicachePools = false;

    for (const entry of lines) {
      const { file, line } = entry;
      const base = file.slice(file.lastIndexOf('/') + 1);
      if (HICACHE_LINE.test(line)) {
        hicacheLines.push(entry);
        if (HICACHE_POOL.test(line)) hicachePools = true;
      }

      if (line.includes('Mounting segment: ')) {
        const mount = line.match(MOUNT)?.groups;
        if (!mount) return null;
        const key = `${base}|${mount.thread}|${mount.total}`;
        let client = clients.get(key);
        if (!client) clients.set(key, (client = { total: Number(mount.total), chunks: new Map() }));
        if (!setOnce(client.chunks, Number(mount.offset), Number(mount.chunk))) return null;
        continue;
      }

      const donor = line.match(DONOR)?.groups;
      if (donor) {
        const registration = parseJson(donor.json);
        if (!registration || typeof registration.bytes !== 'number') return null;
        // A new client prints its own mount line, which already counts it.
        if (registration.client === 'new') continue;
        if (registration.client !== 'same') return null;
        const key = `${String(registration.host)}|${String(registration.pid)}|${JSON.stringify(registration.segment_ids ?? registration.segment)}`;
        if (!setOnce(donors, key, registration.bytes)) return null;
        continue;
      }

      const hbm = line.match(VLLM_HBM)?.groups;
      if (hbm) {
        if (!setOnce(vllmHbm, `${base}|${hbm.pid}`, Number(hbm.gib) * GIB)) return null;
        continue;
      }

      const trt = line.match(TRT_HBM)?.groups;
      if (trt) {
        const segment = parseJson(trt.json);
        if (!segment || typeof segment.bytes !== 'number') return null;
        if (
          !setOnce(
            trtHbm,
            `${String(segment.host)}|${String(segment.pid)}|${String(segment.segment_name)}`,
            segment.bytes,
          )
        )
          return null;
        continue;
      }

      const metrics = line.match(MASTER)?.groups;
      if (metrics) {
        const unit = UNIT_BYTES[metrics.unit];
        const capacity = Number(metrics.value) * unit;
        const clientCount = Number(metrics.clients);
        let master = masters.get(base);
        if (!master)
          masters.set(base, (master = { capacity: 0, tolerance: 0, maxClients: 0, perClient: [] }));
        if (capacity > master.capacity) {
          master.capacity = capacity;
          master.tolerance = 0.005 * unit;
        }
        master.maxClients = Math.max(master.maxClients, clientCount);
        if (capacity > 0 && clientCount > 0 && unit <= GIB)
          master.perClient.push(capacity / clientCount);
        continue;
      }

      if (base === 'mooncake_config.json') {
        const config = line.match(CONFIG_SEGMENT)?.groups;
        if (config) configured.add(Number(config.value) * UNIT_BYTES[config.unit ?? 'B']);
      }
    }

    // The master is the only witness that every client of the deployment, and only those, was read.
    if (masters.size === 0) return null;
    const masterCapacity = [...masters.values()].reduce((sum, master) => sum + master.capacity, 0);
    const masterTolerance = [...masters.values()].reduce(
      (sum, master) => sum + master.tolerance,
      0,
    );

    let store = 0;
    for (const client of clients.values()) {
      const bytes = clientBytes(client);
      if (bytes === null) return null;
      store += bytes;
    }
    for (const bytes of donors.values()) store += bytes;
    let hbm = 0;
    for (const bytes of vllmHbm.values()) hbm += bytes;
    for (const bytes of trtHbm.values()) hbm += bytes;

    if (clients.size === 0 && donors.size === 0) {
      // Without a client log the plateau could hide GPU segments, so it must split into DRAM segments alone.
      if (hbm > 0) return null;
      const bytes = masterOnlyBytes([...masters.values()], configured);
      if (bytes === null) return null;
      store = bytes;
    } else {
      // vLLM prints its HBM segments in whole GiB.
      const tolerance = masterTolerance + vllmHbm.size * GIB;
      if (Math.abs(store + hbm - masterCapacity) > tolerance) return null;
    }

    let hicache = 0;
    if (hicachePools) {
      const pools = hicacheParser.parse(hicacheLines, context);
      if (!pools || pools.dramBytes === null) return null;
      hicache = pools.dramBytes;
    }

    const dram = store + hicache;
    return dram > 0 ? { dramBytes: Math.round(dram), nvmeBytes: null } : null;
  },
};
