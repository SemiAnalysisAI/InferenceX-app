import type { KvOffloadPools, PoolContext, PoolLogLine, PoolParser } from './types.js';

// Engine-native and store-service host pools. Every reader keys pools by their identity (worker and
// rank, mmap path, UMBP node, store process), so the copies srt-slurm keeps under `logs/` and lines
// printed twice collapse, and it checks the pool count against the parallel layout the same logs print.
//
// TensorRT-LLM (trt, dynamo-trt), one line per rank and KV cache manager build, in GiB
//   [_torch][RANK 3] KV cache manager v2 host cache quota set to 96.00GiB
//   [_torch][RANK 0] KV pool: transfer agent ... and 66543 host slots (192.0 GiB, NUMA node 0; ...)
// Decode ranks can also lend host memory to prefill ranks, each side printing its share
//   [_torch][RANK 7] [kv_remote_host] lent rank=3 global_rank=7 host=... pid=450307 ... lent_gib=285.00 ...
//   [_torch][RANK 0] KV cache manager v2 remote host cache quota set to 1140.00GiB
// TokenSpeed (kvstore, native), one line per GPU process, GB = 1e9 (2086 x 15335424 B = 31.99 GB)
//   [... ATTN TP RANK 0] - INFO - Allocated 31.99 GB compact Host L2 (2086 LCM blocks, 15335424 bytes/block)
// or one pool shared by the deployment, which its owner service logs per provider in exact bytes
//   ts_control::shared_l2::owner: shared L2 provider joined session=10.3.10.65:15132 bytes=200000000000
// vLLM OffloadingConnector (native), one mmap per DP engine, GB = 1e9 (32 GiB prints as 34.36 GB)
//   Created mmap file /dev/shm/vllm_offload_<engine>_dp0.mmap (34.36 GB)
// UMBP (umbp, umbp-linker), one standalone or embedded server per node, exact bytes
//   [PageBackend] Init tier=2 source=HostPageMemorySource loc=1 device=-1 buffers=4 total_bytes=1799001997312
//   [MakeFileSsdBackend] shard 0 dir=/umbp-ssd/s0 capacity=750000000000B
// Mooncake store segments behind the SGLang linker (linker), one per process, exact bytes
//   real_client.cpp:1472] Mounting segment: 204010946560 bytes, 204010946560 of 204010946560

const GIB = 2 ** 30;

// A single-rank worker logs `[_torch]` without `[RANK 0]`.
const TRT_QUOTA =
  /\[(?<month>\d\d)\/(?<day>\d\d)\/(?<year>\d{4})-(?<clock>[\d:]{8})\] \[TRT-LLM\] \[\w\] \[_torch\](?:\[RANK (?<rank>\d+)\])? KV cache manager v2 host cache quota set to (?<gib>\d+(?:\.\d+)?) ?GiB/g;
const TRT_POOL =
  /\[_torch\](?:\[RANK (?<rank>\d+)\])? KV pool: transfer agent \S+ registered .*? and \d+ host slots \((?<gib>\d+(?:\.\d+)?) GiB/g;
const TRT_REMOTE_QUOTA =
  /\[_torch\](?:\[RANK (?<rank>\d+)\])? KV cache manager v2 remote host cache quota set to (?<gib>\d+(?:\.\d+)?) ?GiB/g;
const TRT_LENT =
  /\[kv_remote_host\] lent .*?\bhost=(?<host>\S+) .*?\bpid=(?<pid>\d+) .*?\blent_gib=(?<gib>\d+(?:\.\d+)?)/g;
const TRT_TP = /(?<!\w)tensor_parallel_size=(?<value>\d+) dtype=/;
const TRT_PP = /(?<!\w)pipeline_parallel_size=(?<value>\d+)/;
const TRT_CP = /(?<!\w)context_parallel_size=(?<value>\d+)/;
const TRT_HOST_CACHE = /(?<!\w)host_cache_size=(?<value>\d+|None)\b/;
const TRT_KV_POOL =
  /(?<!\w)kv_pool_config=(?:None\b|KvPoolConfig\([^)]*?\bhost_memory=(?<value>\d+))/;

const TOKENSPEED_L2 =
  /\[(?<header>[^[\]]*)\] - INFO - Allocated (?<gb>\d+(?:\.\d+)?) GB compact Host L2 \((?<blocks>\d+) LCM blocks, (?<blockBytes>\d+) bytes\/block(?<rest>[^)]*)\)/g;
const TOKENSPEED_ARGS = 'headless server_args=ServerArgs(';
const TOKENSPEED_WORLD = /\bMapping\(rank=\S+ world_size=(?<value>\d+)\)/;
const TOKENSPEED_NNODES = /\bnnodes=(?<value>\d+)/;
const TOKENSPEED_DISABLED = /\bdisable_kvstore=(?<value>True|False)\b/;
const TOKENSPEED_SIZE = /\bkvstore_size=(?<value>\d+(?:\.\d+)?)/;
const TOKENSPEED_SHARED_PROVIDER =
  /shared L2 provider joined session=(?<session>\S+) bytes=(?<bytes>\d+)/;
const TOKENSPEED_SHARED_CLIENT = /shared L2 client \d+ joined: (?<providers>\d+) providers/;

const VLLM_MMAP = /Created mmap file (?<path>\S+\.mmap) \((?<gb>\d+(?:\.\d+)?) GB\)/g;
const VLLM_ARGS = 'non-default args: {';

const UMBP_TIER =
  /\] \[(?<pid>\d+)\] \[umbp\] \[\w+\] \[PageBackend\] Init tier=\d+ source=(?<source>\w+) .*?total_bytes=(?<bytes>\d+)/;
const UMBP_SSD =
  /\] \[(?<pid>\d+)\] \[umbp\] \[\w+\] \[MakeFileSsdBackend\] shard \d+ dir=(?<dir>\S+) capacity=(?<bytes>\d+)B/;
const UMBP_NODE =
  /\] \[(?<pid>\d+)\] \[umbp\] \[\w+\] (?:\[DistributedClient\] initialized \S+ node_id=(?<node>\S+)|\[UMBP\] embedded deployment: node_id='(?<embedded>[^']+)')/;
/** A vLLM worker or SGLang rank that uses a UMBP server on its own node. */
const UMBP_CLIENT = /UMBP standalone worker attached|UMBPStore standalone-process mode/;
const UMBP_EMBEDDED_NODE = /^(?:embedded-(?<embedded>.+)-\d+-\d+|umbp-server-(?<server>.+)-\d+)$/;

const MOONCAKE_MOUNT =
  /^[IWE](?:\d{4}|\d{8}) [\d:.]+ +(?<tid>\d+) [\w.]+:\d+\] Mounting segment: \d+ bytes, (?<mounted>\d+) of (?<total>\d+)/;

/** `<node>_prefill_w0.out`, the srt-slurm and dynamo worker log name. */
const WORKER_FILE = /^(?<host>.+)_(?<worker>(?<role>prefill|decode|agg)_w\d+)\.out$/;
/** `prefill_<node>.log`, the older mori worker log name. */
const MORI_WORKER_FILE = /^(?:prefill|decode)_(?<host>.+)\.log$/;

const basename = (file: string) => file.slice(file.lastIndexOf('/') + 1);

/** Sets `key` once. Returns false when it already holds a different value. */
function setOnce<K, V>(map: Map<K, V>, key: K, value: V): boolean {
  const seen = map.get(key);
  if (seen === undefined) {
    map.set(key, value);
    return true;
  }
  return seen === value;
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = create();
    map.set(key, value);
  }
  return value;
}

/** True when the ranks are exactly 0..world-1. */
const coversRanks = (ranks: ReadonlyMap<number, unknown>, world: number) =>
  ranks.size === world && [...ranks.keys()].every((rank) => rank < world);

/** A logged GiB figure, replaced by the configured byte count it rounds from. */
function gibBytes(gib: number, configured: number | undefined, tolerance: number): number {
  const bytes = gib * GIB;
  return configured !== undefined && Math.abs(configured - bytes) <= tolerance * GIB
    ? configured
    : bytes;
}

interface TrtWorker {
  world: Set<number>;
  /** `host_cache_size`, null when unset (TensorRT-LLM then sizes the host tier from free memory). */
  hostCache: Set<number | null>;
  kvPool: Set<number>;
  /** Latest quota per rank. `gib` is NaN when two different quotas share that second. */
  quota: Map<number, { time: string; gib: number }>;
  pool: Map<number, number>;
}

/**
 * TensorRT-LLM builds a KV cache manager per rank twice, once for the memory estimate and once for
 * serving, and each build prints its host quota. Only the later one is allocated (the estimate can
 * differ, 35.71GiB then 128.00GiB). The kv-pool connector registers its own host slots per rank.
 * Ranks are numbered across the whole worker, so a worker that spans nodes still keys by `prefill_w0`.
 */
function trtDram(lines: readonly PoolLogLine[]): number | null {
  const workers = new Map<string, TrtWorker>();
  const lent = new Map<string, number>();
  const borrowed = new Map<string, number>();
  for (const { file, line } of lines) {
    const name = basename(file);
    const workerName = WORKER_FILE.exec(name)?.groups?.worker ?? name;
    const worker = getOrCreate(workers, workerName, () => ({
      world: new Set(),
      hostCache: new Set(),
      kvPool: new Set(),
      quota: new Map(),
      pool: new Map(),
    }));
    for (const { groups } of line.matchAll(TRT_LENT)) {
      if (!setOnce(lent, `${groups!.host} ${groups!.pid}`, Number(groups!.gib))) return null;
    }
    for (const { groups } of line.matchAll(TRT_REMOTE_QUOTA)) {
      if (!setOnce(borrowed, `${workerName} ${groups!.rank ?? 0}`, Number(groups!.gib)))
        return null;
    }
    for (const { groups } of line.matchAll(TRT_QUOTA)) {
      const { month, day, year, clock, rank = '0', gib } = groups!;
      const time = `${year}-${month}-${day} ${clock}`;
      const seen = worker.quota.get(Number(rank));
      if (!seen || seen.time < time) worker.quota.set(Number(rank), { time, gib: Number(gib) });
      else if (seen.time === time && seen.gib !== Number(gib)) seen.gib = Number.NaN;
    }
    for (const { groups } of line.matchAll(TRT_POOL)) {
      if (!setOnce(worker.pool, Number(groups!.rank ?? 0), Number(groups!.gib))) return null;
    }
    const tp = TRT_TP.exec(line)?.groups?.value;
    if (tp !== undefined) {
      const pp = TRT_PP.exec(line)?.groups?.value;
      const cp = TRT_CP.exec(line)?.groups?.value;
      if (pp === undefined || cp === undefined) return null;
      worker.world.add(Number(tp) * Number(pp) * Number(cp));
    }
    const hostCache = TRT_HOST_CACHE.exec(line)?.groups?.value;
    if (hostCache !== undefined)
      worker.hostCache.add(hostCache === 'None' ? null : Number(hostCache));
    const kvPool = TRT_KV_POOL.exec(line);
    if (kvPool) worker.kvPool.add(Number(kvPool.groups?.value ?? 0));
  }

  let total = 0;
  for (const worker of workers.values()) {
    // Files of this worker that only matched for other reasons (no args printed) carry nothing.
    if (worker.world.size === 0 && worker.quota.size === 0 && worker.pool.size === 0) continue;
    if (worker.world.size !== 1 || worker.hostCache.size !== 1 || worker.kvPool.size > 1)
      return null;
    const [world] = worker.world;
    const [hostCache] = worker.hostCache;
    const [kvPool = 0] = worker.kvPool;

    if (hostCache === 0) {
      if (worker.quota.size > 0) return null;
    } else {
      if (!coversRanks(worker.quota, world)) return null;
      for (const { gib } of worker.quota.values()) {
        if (Number.isNaN(gib)) return null;
        total += gibBytes(gib, hostCache ?? undefined, 0.01);
      }
    }

    if (kvPool > 0 || worker.pool.size > 0) {
      if (!coversRanks(worker.pool, world)) return null;
      for (const gib of worker.pool.values()) total += gibBytes(gib, kvPool || undefined, 0.05);
    }
  }
  // Lenders and borrowers describe the same memory, so a lost line on either side shows up here.
  const lentGib = [...lent.values()].reduce((sum, gib) => sum + gib, 0);
  const borrowedGib = [...borrowed.values()].reduce((sum, gib) => sum + gib, 0);
  if (Math.abs(lentGib - borrowedGib) > 0.01 * (lent.size + borrowed.size)) return null;
  return total + lentGib * GIB;
}

/**
 * TokenSpeed allocates Host L2 in every GPU process. With attention DP every process logs as
 * `ATTN TP RANK 0`, so allocations are told apart by their full timestamped message, and each node
 * log must hold world_size / nnodes of them, as its `server_args` says.
 */
function tokenspeedDram(lines: readonly PoolLogLine[]): number | null {
  const logs = new Map<string, { perNode: Set<number>; allocations: Map<string, number> }>();
  const providers = new Map<string, number>();
  const expectedProviders = new Set<number>();
  for (const { file, line } of lines) {
    const provider = TOKENSPEED_SHARED_PROVIDER.exec(line)?.groups;
    if (provider) {
      if (!setOnce(providers, provider.session, Number(provider.bytes))) return null;
      continue;
    }
    const client = TOKENSPEED_SHARED_CLIENT.exec(line)?.groups;
    if (client) {
      expectedProviders.add(Number(client.providers));
      continue;
    }
    const log = getOrCreate(logs, basename(file), () => ({
      perNode: new Set<number>(),
      allocations: new Map<string, number>(),
    }));
    for (const { groups } of line.matchAll(TOKENSPEED_L2)) {
      const { header, gb, blocks, blockBytes, rest } = groups!;
      const bytes = Number(blocks) * Number(blockBytes);
      if (Math.abs(bytes - Number(gb) * 1e9) > 0.01e9) return null;
      if (!setOnce(log.allocations, `${header} ${gb} ${blocks} ${blockBytes}${rest}`, bytes))
        return null;
    }
    const args = line.indexOf(TOKENSPEED_ARGS);
    if (args === -1) continue;
    const text = line.slice(args);
    const world = TOKENSPEED_WORLD.exec(text)?.groups?.value;
    const nnodes = TOKENSPEED_NNODES.exec(text)?.groups?.value;
    const disabled = TOKENSPEED_DISABLED.exec(text)?.groups?.value;
    const size = TOKENSPEED_SIZE.exec(text)?.groups?.value;
    if (!world || !nnodes || !disabled || !size) return null;
    log.perNode.add(disabled === 'True' || Number(size) === 0 ? 0 : Number(world) / Number(nnodes));
  }

  let total = 0;
  for (const log of logs.values()) {
    if (log.perNode.size === 0 && log.allocations.size === 0) continue;
    if (log.perNode.size !== 1 || log.allocations.size !== [...log.perNode][0]) return null;
    for (const bytes of log.allocations.values()) total += bytes;
  }
  if (providers.size > 0 || expectedProviders.size > 0) {
    if (expectedProviders.size !== 1 || !expectedProviders.has(providers.size)) return null;
    for (const bytes of providers.values()) total += bytes;
  }
  return total;
}

/**
 * vLLM's OffloadingConnector maps one shared region per DP engine, named after the engine, which
 * that engine's TP workers share. Each worker log must name as many regions as it runs engines.
 */
function vllmNativeDram(lines: readonly PoolLogLine[]): number | null {
  const regions = new Map<string, number>();
  const logs = new Map<string, { engines: Set<number>; regions: Set<string>; gib: Set<number> }>();
  for (const { file, line } of lines) {
    const log = getOrCreate(logs, basename(file), () => ({
      engines: new Set<number>(),
      regions: new Set<string>(),
      gib: new Set<number>(),
    }));
    for (const { groups } of line.matchAll(VLLM_MMAP)) {
      if (!setOnce(regions, groups!.path, Number(groups!.gb))) return null;
      log.regions.add(groups!.path);
    }
    const args = line.indexOf(VLLM_ARGS);
    if (args === -1) continue;
    const text = line.slice(args);
    const field = (name: string) =>
      new RegExp(`'${name}': (?<value>\\d+(?:\\.\\d+)?)`).exec(text)?.groups?.value;
    log.engines.add(Number(field('data_parallel_size_local') ?? field('data_parallel_size') ?? 1));
    const gib = field('kv_offloading_size');
    if (gib !== undefined) log.gib.add(Number(gib));
  }

  const configured = new Set<number>();
  for (const log of logs.values()) {
    if (log.regions.size === 0 && log.engines.size === 0) continue;
    if (log.engines.size !== 1 || log.regions.size !== [...log.engines][0]) return null;
    for (const gib of log.gib) configured.add(gib);
  }
  if (configured.size > 1) return null;
  const [gib] = configured;
  let total = 0;
  for (const gb of regions.values()) {
    const bytes = gb * 1e9;
    // The mmap is the configured size in GiB, printed in GB to two decimals.
    total += gib !== undefined && Math.abs(gib * GIB - bytes) <= 0.005e9 ? gib * GIB : bytes;
  }
  return total;
}

interface UmbpServer {
  host?: string;
  bytes?: number;
  shards: Map<string, number>;
}

const newServer = (): UmbpServer => ({ shards: new Map() });

/**
 * UMBP runs one server per node (a pool per node behind vLLM, an embedded server beside an SGLang
 * prefill node). Its DRAM tier logs exact bytes once per start. A server is the node in its
 * node_id, so a restarted server on the same node is still one pool. Every node whose vLLM workers
 * or SGLang ranks use UMBP must have a server. An SSD tier logs the capacity of each shard.
 */
function umbpPools(lines: readonly PoolLogLine[]): { dram: number; nvme: number } | null {
  const servers = new Map<string, UmbpServer>();
  const clientHosts = new Set<string>();
  for (const { file, line } of lines) {
    const name = basename(file);
    if (UMBP_CLIENT.test(line)) {
      const host =
        WORKER_FILE.exec(name)?.groups?.host ?? MORI_WORKER_FILE.exec(name)?.groups?.host;
      if (host === undefined) return null;
      clientHosts.add(host);
      continue;
    }
    const node = UMBP_NODE.exec(line)?.groups;
    if (node) {
      const server = getOrCreate(servers, `${name} ${node.pid}`, newServer);
      const nodeId = node.node ?? node.embedded;
      const embedded = UMBP_EMBEDDED_NODE.exec(nodeId)?.groups;
      const host = embedded?.embedded ?? embedded?.server ?? nodeId;
      if (server.host !== undefined && server.host !== host) return null;
      server.host = host;
      continue;
    }
    const shard = UMBP_SSD.exec(line)?.groups;
    if (shard) {
      const server = getOrCreate(servers, `${name} ${shard.pid}`, newServer);
      if (!setOnce(server.shards, shard.dir, Number(shard.bytes))) return null;
      continue;
    }
    const tier = UMBP_TIER.exec(line)?.groups;
    if (!tier) continue;
    if (tier.source !== 'HostPageMemorySource') return null;
    const server = getOrCreate(servers, `${name} ${tier.pid}`, newServer);
    const bytes = Number(tier.bytes);
    if (server.bytes !== undefined && server.bytes !== bytes) return null;
    server.bytes = bytes;
  }

  const hosts = new Map<string, number>();
  const ssds = new Map<string, number>();
  for (const { host, bytes, shards } of servers.values()) {
    if (host === undefined || bytes === undefined) return null;
    const ssd = [...shards.values()].reduce((sum, capacity) => sum + capacity, 0);
    if (!setOnce(hosts, host, bytes) || !setOnce(ssds, host, ssd)) return null;
  }
  for (const host of clientHosts) if (!hosts.has(host)) return null;
  let dram = 0;
  for (const bytes of hosts.values()) dram += bytes;
  let nvme = 0;
  for (const bytes of ssds.values()) nvme += bytes;
  return { dram, nvme };
}

/**
 * The SGLang linker mounts a Mooncake segment in every prefill process and in every decode store
 * service. A process is its log and thread id, and only a mount that reports its full size counts.
 * Logs of one role must agree on how many processes mounted, and a store service mounts once.
 */
function linkerDram(lines: readonly PoolLogLine[]): number | null {
  const logs = new Map<string, Map<string, number>>();
  for (const { file, line } of lines) {
    const mount = MOONCAKE_MOUNT.exec(line)?.groups;
    if (!mount || mount.mounted !== mount.total) continue;
    const log = getOrCreate(logs, basename(file), () => new Map<string, number>());
    if (!setOnce(log, mount.tid, Number(mount.total))) return null;
  }

  const roles = new Map<string, Set<number>>();
  let total = 0;
  for (const [name, mounts] of logs) {
    const role =
      WORKER_FILE.exec(name)?.groups?.role ?? (name.startsWith('service_store-') ? 'store' : name);
    if (role === 'store' && mounts.size !== 1) return null;
    getOrCreate(roles, role, () => new Set<number>()).add(mounts.size);
    for (const bytes of mounts.values()) total += bytes;
  }
  for (const counts of roles.values()) if (counts.size !== 1) return null;
  return total;
}

function dramBytes(lines: readonly PoolLogLine[], context: PoolContext): number | null {
  switch (context.backend) {
    case 'linker': {
      return linkerDram(lines);
    }
    case 'kvstore': {
      return context.framework === 'tokenspeed' ? tokenspeedDram(lines) : null;
    }
    case 'native': {
      if (context.framework === 'trt' || context.framework === 'dynamo-trt') return trtDram(lines);
      if (context.framework === 'tokenspeed') return tokenspeedDram(lines);
      if (context.framework === 'vllm') return vllmNativeDram(lines);
      return null;
    }
    default: {
      return null;
    }
  }
}

export const nativeOffloadParser: PoolParser = {
  backends: ['native', 'kvstore', 'umbp', 'umbp-linker', 'linker'],
  pattern: [
    'host cache quota set to',
    'remote host cache quota set to',
    String.raw`\[kv_remote_host\] lent `,
    'KV pool: transfer agent [^ ]+ registered',
    'host_cache_size=',
    'kv_pool_config=',
    'tensor_parallel_size=[0-9]+ dtype=',
    String.raw`compact Host L2 \(`,
    'shared L2 provider joined',
    'shared L2 client [0-9]+ joined',
    String.raw`headless server_args=ServerArgs\(`,
    String.raw`Created mmap file [^ ]+\.mmap`,
    String.raw`non-default args: \{`,
    String.raw`\[PageBackend\] Init tier=`,
    String.raw`\[MakeFileSsdBackend\] shard [0-9]+ dir=`,
    String.raw`\[DistributedClient\] initialized`,
    'embedded deployment: node_id=',
    'UMBP standalone worker attached',
    'UMBPStore standalone-process mode',
    'Mounting segment: ',
  ].join('|'),
  parse(lines: readonly PoolLogLine[], context: PoolContext): KvOffloadPools | null {
    if (context.backend === 'umbp' || context.backend === 'umbp-linker') {
      const pools = umbpPools(lines);
      if (!pools || pools.dram <= 0 || context.tiers.has('nvme') !== pools.nvme > 0) return null;
      return { dramBytes: pools.dram, nvmeBytes: pools.nvme || null };
    }
    // No other engine here logs a disk tier in the stored runs, so its NVMe points stay unread.
    if (context.tiers.has('nvme')) return null;
    const dram = dramBytes(lines, context);
    return dram !== null && dram > 0 ? { dramBytes: dram, nvmeBytes: null } : null;
  },
};
