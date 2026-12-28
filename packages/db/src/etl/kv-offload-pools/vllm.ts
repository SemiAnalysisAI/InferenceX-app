import type { KvOffloadPools, PoolContext, PoolLogLine, PoolParser } from './types.js';

// vLLM SimpleCPUOffloadConnector and LMCache host pools. Pools are keyed by their identity (worker log
// role and process tag, LMCache instance, LMCache server log), so the copies srt-slurm keeps under
// `logs/`, lines printed twice and a rerun of the same deployment stored in the same bundle collapse,
// and conflicting values for one identity fail the point.
//
// SimpleCPUOffload (vllm-simple), one allocation line per worker rank, GB = GiB (vLLM divides by 1024**3,
// cpu_bytes_to_use_per_rank 154250000000 prints as per_rank=143.66 GB)
//   (Worker_PP1_TP0_DCP0_EP0 pid=1) INFO ... SimpleCPUOffloadWorker [CPU]: 1 tensors, 17835 CPU blocks (178.49 GB)
//   (Worker_DP0_TP0_EP0 pid=1) INFO ... SimpleCPUOffloadWorker: 29 unique GPU KV tensors, allocating 2794 CPU blocks (127.96 GB)
//   (Worker_TP0 pid=1) INFO ... SimpleCPUOffloadWorker [DISK]: 125 tensors, 9000 disk slots (100.00 GB)
// and one connector line per engine core, whose world_size is the number of worker ranks to expect
//   (EngineCore_DP1 pid=1) INFO ... SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=70.00 GB, world_size=1, ...
// Ranks can allocate less than per_rank (blocks are aligned across workers), so each rank's own line counts.
//
// LMCache multiprocess server (lmcache), one log per server process, MB = MiB (LMCache logs size >> 20,
// --l1-size-gb 1280 prints / 1310720 MB). The pool expands lazily to the final size after the slash,
// which is the pool the server reserves for the deployment.
//   LMCache INFO: LazyMemoryAllocator: Expanded 10240 MB pinned memory, now total is 20480 MB / 1842176 MB (1.1%)
// LMCache in-process engines (lmcache on atom), one engine per rank. The engine prints no allocation
// line, so the size comes from the config each engine prints when it allocates its eager pinned pool
// of max_local_cpu_size GiB (LMCache allocates int(max_local_cpu_size * 1024**3) bytes).
//   LMCache INFO: Creating LMCacheEngine instance atom-offload-dp0-3 (cache_engine.py:2138:...)
//   LMCache INFO: Creating LMCacheEngine with config: {'chunk_size': 256, 'local_cpu': True, 'max_local_cpu_size': 253.0, ...}
//
// vllm-native and raiden points carry no engine logs (only the benchmark client log), so they stay null.

const GIB = 2 ** 30;
const MIB = 2 ** 20;

const PROCESS_TAG = /\((?<tag>[A-Za-z]\w*) pid=\d+\)/u;
const SIMPLE_SCHEDULER =
  /SimpleCPUOffloadConnector: role=SCHEDULER, per_rank=\d+(?:\.\d+)? GB, world_size=(?<world>\d+)/u;
const SIMPLE_WORKER =
  /SimpleCPUOffloadWorker(?: \[(?<tier>CPU|DISK)\])?: \d+ (?:unique GPU KV )?tensors, (?:allocating )?\d+ (?:CPU blocks|disk slots) \((?<gib>\d+(?:\.\d+)?) GB\)/u;

const LMCACHE_LAZY =
  /LazyMemoryAllocator: Expanded \d+ MB pinned memory, now total is \d+ MB \/ (?<mib>\d+) MB/u;
const LMCACHE_INSTANCE = /Creating LMCacheEngine instance (?<instance>\S+)/u;
const LMCACHE_CONFIG = 'Creating LMCacheEngine with config: {';
const LMCACHE_CPU =
  /'local_cpu': (?<enabled>True|False), 'max_local_cpu_size': (?<gib>\d+(?:\.\d+)?),/u;
const LMCACHE_DISK =
  /'local_disk': (?<path>None|'[^']*'), 'local_disk_path_sharding': '[^']*', 'max_local_disk_size': (?<gib>\d+(?:\.\d+)?),/u;

/** `<node>_prefill_w0.out`, the srt-slurm and dynamo worker log name. Other logs are their own role. */
const WORKER_ROLE = /[_-](?<role>(?:prefill|decode|agg)_w\d+)\.\w+$/u;

const roleOf = (file: string) => {
  const name = file.slice(file.lastIndexOf('/') + 1);
  return WORKER_ROLE.exec(name)?.groups?.role ?? name;
};

/** Sets `key` once. Returns false when it already holds a different value. */
function setOnce<V>(map: Map<string, V>, key: string, value: V): boolean {
  const seen = map.get(key);
  if (seen === undefined) {
    map.set(key, value);
    return true;
  }
  return seen === value;
}

/** Pools for the tiers the point declares, or null when a declared tier has no pool or an undeclared one does. */
function forTiers(
  context: PoolContext,
  dramBytes: number,
  nvmeBytes: number,
): KvOffloadPools | null {
  if (context.tiers.has('dram') && dramBytes <= 0) return null;
  if (context.tiers.has('nvme') !== nvmeBytes > 0) return null;
  return {
    dramBytes: dramBytes > 0 ? dramBytes : null,
    nvmeBytes: nvmeBytes > 0 ? nvmeBytes : null,
  };
}

function parseSimpleOffload(
  lines: readonly PoolLogLine[],
  context: PoolContext,
): KvOffloadPools | null {
  // `role|process` -> world size of an engine core, and `role|process` -> tier and GiB of a worker rank.
  const engines = new Map<string, number>();
  const workers = new Map<string, string>();
  for (const { file, line } of lines) {
    const scheduler = SIMPLE_SCHEDULER.exec(line)?.groups;
    const worker = scheduler ? undefined : SIMPLE_WORKER.exec(line)?.groups;
    if (!scheduler && !worker) continue;
    const tag = PROCESS_TAG.exec(line)?.groups?.tag;
    if (!tag) return null;
    const key = `${roleOf(file)}|${tag}`;
    if (scheduler && !setOnce(engines, key, Number(scheduler.world))) return null;
    if (worker && !setOnce(workers, key, `${worker.tier ?? 'CPU'} ${worker.gib}`)) return null;
  }
  if (workers.size === 0) return null;

  // Every engine core must account for exactly world_size worker ranks of its role.
  const expected = new Map<string, number>();
  for (const [key, world] of engines) {
    const role = key.slice(0, key.indexOf('|'));
    expected.set(role, (expected.get(role) ?? 0) + world);
  }
  const found = new Map<string, number>();
  for (const key of workers.keys()) {
    const role = key.slice(0, key.indexOf('|'));
    found.set(role, (found.get(role) ?? 0) + 1);
  }
  if (expected.size !== found.size) return null;
  for (const [role, count] of expected) if (found.get(role) !== count) return null;

  let dramBytes = 0;
  let nvmeBytes = 0;
  for (const value of workers.values()) {
    const [tier, gib] = value.split(' ');
    const bytes = Math.round(Number(gib) * GIB);
    if (tier === 'DISK') nvmeBytes += bytes;
    else dramBytes += bytes;
  }
  return forTiers(context, dramBytes, nvmeBytes);
}

function parseLmcache(lines: readonly PoolLogLine[], context: PoolContext): KvOffloadPools | null {
  // Multiprocess servers, keyed by log name -> final pool MiB.
  const servers = new Map<string, number>();
  // In-process engines, keyed by `role|instance`, and the one config every engine must share.
  const instances = new Set<string>();
  const perFile = new Map<string, { instances: number; configs: number }>();
  let config: string | undefined;
  for (const { file, line } of lines) {
    const lazy = LMCACHE_LAZY.exec(line)?.groups;
    if (lazy) {
      if (!setOnce(servers, roleOf(file), Number(lazy.mib))) return null;
      continue;
    }
    const instance = LMCACHE_INSTANCE.exec(line)?.groups?.instance;
    const isConfig = line.includes(LMCACHE_CONFIG);
    if (!instance && !isConfig) continue;
    const counts = perFile.get(file) ?? { instances: 0, configs: 0 };
    perFile.set(file, counts);
    if (instance) {
      counts.instances += 1;
      instances.add(`${roleOf(file)}|${instance}`);
      continue;
    }
    counts.configs += 1;
    // A per-rank override would make engines differ, and the log cannot say which engine got it.
    if (line.includes('first_rank_max_local_cpu_size')) return null;
    const cpu = LMCACHE_CPU.exec(line)?.groups;
    const disk = LMCACHE_DISK.exec(line)?.groups;
    if (!cpu || !disk) return null;
    const shape = `${cpu.enabled === 'True' ? cpu.gib : 0} ${disk.path === 'None' ? 0 : disk.gib}`;
    if (config !== undefined && config !== shape) return null;
    config = shape;
  }

  if (servers.size > 0 && perFile.size > 0) return null;
  if (servers.size > 0) {
    // The server's second tier (L2) size is not logged, so an NVMe point cannot be settled.
    if (context.tiers.has('nvme')) return null;
    let mib = 0;
    for (const size of servers.values()) mib += size;
    return forTiers(context, mib * MIB, 0);
  }
  if (config === undefined) return null;
  // Every file that printed an engine config must name exactly as many engine instances.
  for (const counts of perFile.values()) if (counts.instances !== counts.configs) return null;
  const [cpuGib, diskGib] = config.split(' ').map(Number);
  return forTiers(
    context,
    instances.size * Math.round(cpuGib * GIB),
    instances.size * Math.round(diskGib * GIB),
  );
}

export const vllmOffloadParser: PoolParser = {
  backends: ['vllm-simple', 'vllm-native', 'lmcache', 'raiden'],
  pattern: [
    'SimpleCPUOffloadConnector: role=SCHEDULER',
    String.raw`SimpleCPUOffloadWorker(?: \[[A-Z]+\])?: [0-9]+ (?:unique|tensors)`,
    'LazyMemoryAllocator: Expanded',
    'Creating LMCacheEngine (?:instance|with config)',
  ].join('|'),
  parse(lines, context) {
    if (context.backend === 'vllm-simple') return parseSimpleOffload(lines, context);
    if (context.backend === 'lmcache') return parseLmcache(lines, context);
    return null;
  },
};
