import { rolesFor } from '../agentx-counters.js';
import { atomKvCachePoolTokensFromServerLog, ATOM_KV_BLOCKS_METRIC } from '../atom-kv-capacity.js';
import type { ConfigParams } from '../config-cache.js';
import { kvCachePoolTokensFromServerLog } from '../server-log-metrics.js';
import { parseScrapeCsv, sumStat, type Scrape, type ScrapeSeries } from './scrape.js';

export const AGENTX_KV_METRIC_KEYS = [
  'kv_cache_pool_tokens',
  'kv_cache_pool_prefill_tokens',
  'kv_cache_pool_decode_tokens',
] as const;

export type KvConfig = Pick<
  ConfigParams,
  | 'framework'
  | 'disagg'
  | 'prefillTp'
  | 'decodeTp'
  | 'prefillDpAttn'
  | 'decodeDpAttn'
  | 'prefillNumWorkers'
  | 'decodeNumWorkers'
>;
export interface KvScrape {
  scrapeCsv?: string | Uint8Array | null;
  endpointRoles?: Record<string, string>;
  /** Allocated blocks from the existing JSON timeslice reader, including warmup. */
  atomKvCacheBlocks?: number | null;
}
export type KvLogFile = { fileName: string } & ({ text: string } | { logText: string });
type Role = 'agg' | 'prefill' | 'decode';
type Engine = 'vllm' | 'sglang' | 'trtllm' | 'atom';

export function capacityEngine(framework: string): Engine | null {
  const name = framework.toLowerCase();
  if (['vllm', 'tilert', 'dynamo-vllm', 'llmd-vllm', 'vllm-disagg'].includes(name)) return 'vllm';
  if (['sglang', 'dynamo-sglang', 'mori-sglang', 'sglang-disagg', 'infera-sglang'].includes(name))
    return 'sglang';
  if (['trt', 'trtllm', 'dynamo-trt', 'dynamo-trtllm'].includes(name)) return 'trtllm';
  if (['atom', 'mooncake-atom', 'atom-disagg'].includes(name)) return 'atom';
  return null;
}

/** Hosts of the same srt-slurm or MoRI worker share one rank namespace. */
export function workerOfLogFile(fileName: string): { role: Role; worker: string } | null {
  const base = fileName.slice(fileName.lastIndexOf('/') + 1);
  const srt = /_(?<role>prefill|decode|agg)_w(?<n>\d+)\.out$/u.exec(base)?.groups;
  if (srt) return { role: srt.role as Role, worker: srt.n };
  const amd = /^(?<role>prefill|decode)(?<n>\d*)_[^/]+\.log$/u.exec(base)?.groups;
  if (amd) return { role: amd.role as Role, worker: amd.n || '0' };
  // Legacy Watchtower bundles predate the explicit role/worker suffix.
  if (/^watchtower-(?:worker|\d+)\.out$/u.test(base)) return { role: 'agg', worker: base };
  return base === 'server.log' ? { role: 'agg', worker: '0' } : null;
}

function positive(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
}

/** Parse both ServerArgs(dp_size=N) and dict-form logs, excluding moe_dp_size. */
function rankCount(log: string, pattern: RegExp): number | null {
  const values = new Set(Array.from(log.matchAll(pattern), (match) => Number(match.groups?.size)));
  return values.size > 1 ? null : (values.values().next().value ?? 1);
}

function sglangWorker(log: string): number | null {
  const replicas = rankCount(log, /\bdp_size['"]?\s*[=:]\s*(?<size>\d+)\b/gu);
  const attention = rankCount(log, /\battn_dp_size['"]?\s*[=:]\s*(?<size>\d+)\b/gu);
  if (!positive(replicas) || !positive(attention)) return null;
  const size = replicas * attention;
  const ranks = new Map<string, number>();
  const bare: number[] = [];
  for (const line of log.split('\n')) {
    const tokens = Number(/\bmax_total_num_tokens=(?<tokens>\d+)\b/u.exec(line)?.groups?.tokens);
    if (!positive(tokens)) continue;
    const dp = /\bDP(?<rank>\d+)\b/u.exec(line)?.groups?.rank;
    // SGLang omits the TP tag at tp_size 1, so a pipeline stage may carry only its PP tag.
    if (dp || /\b(?:TP|PP)\d+\b/u.test(line)) ranks.set(dp ?? '0', tokens);
    else bare.push(tokens);
  }
  // Every TP/PP/EP shard logs its DP rank's pool. When only the leader
  // reports capacity it represents all schedulers; partial rank sets do not.
  const pools = ranks.size > 0 ? [...ranks.values()] : bare;
  if (pools.length === 1) return pools[0] * size;
  if (size > 1 && pools.length !== size) return null;
  return pools.reduce((sum, pool) => sum + pool, 0);
}

function vllmWorker(log: string): number | null {
  const dp = rankCount(log, /\bdata_parallel_size['"]?\s*[=:]\s*(?<size>\d+)\b/gu);
  if (!positive(dp)) return null;
  if (dp > 1) {
    const cores = new Set<string>();
    let bare = 0;
    for (const line of log.split('\n')) {
      if (!kvCachePoolTokensFromServerLog(line)) continue;
      const tag = /\((?<tag>EngineCore(?:_DP\d+)?)\s+pid=\d+\)/u.exec(line)?.groups?.tag;
      if (tag) cores.add(tag);
      else bare++;
    }
    if ((cores.size > 0 ? cores.size : bare) !== dp) return null;
  }
  return kvCachePoolTokensFromServerLog(log);
}

function loggedPool(
  workers: Map<string, string[]>,
  expected: number | null,
  parse: (log: string) => number | null,
): number | null {
  if (workers.size === 0 || (expected !== null && workers.size !== expected)) return null;
  let sum = 0;
  for (const logs of workers.values()) {
    const pool = parse(logs.join('\n'));
    if (!positive(pool)) return null;
    sum += pool;
  }
  return sum;
}

const CAPACITY_STATS = ['max', 'avg', 'total', 'sum'] as const;

function trtPool(
  scrape: Scrape,
  keep: (s: ScrapeSeries) => boolean,
  expected: number | null,
  dpAttention: boolean,
): number | null {
  // Attention-DP exporters only expose rank 0, not the whole pool.
  if (dpAttention) return null;
  const byEndpoint = (metric: string) => {
    const out = new Map<string, number>();
    for (const series of scrape.get(metric) ?? []) {
      if (!keep(series)) continue;
      const key = CAPACITY_STATS.find((stat) => series.stats[stat] !== undefined);
      if (!key || !positive(series.stats[key])) return null;
      // Reprinted series (e.g. a restart) are not extra pools.
      out.set(series.endpoint, Math.max(out.get(series.endpoint) ?? 0, series.stats[key]));
    }
    return out;
  };
  const blocks = byEndpoint('trtllm_kv_cache_max_blocks');
  const scales = byEndpoint('trtllm_kv_cache_tokens_per_block');
  if (!blocks || !scales || (expected !== null && blocks.size !== expected)) return null;
  let total = 0;
  for (const [endpoint, count] of blocks) {
    const scale = scales.get(endpoint);
    if (!scale) return null;
    total += count * scale;
  }
  return total;
}

function allocatedBlocks(scrape: Scrape, keep: (s: ScrapeSeries) => boolean): number | null {
  const values = new Set<number>();
  for (const name of [ATOM_KV_BLOCKS_METRIC, 'atom_kv_cache_blocks_total']) {
    for (const series of scrape.get(name) ?? []) {
      if (!keep(series)) continue;
      const { min, max, avg } = series.stats;
      for (const value of [min, max ?? avg]) {
        if (value !== undefined && value !== 0) values.add(value);
      }
    }
  }
  return values.size === 1 ? [...values][0] : null;
}

export function logsByWorker(logFiles: readonly KvLogFile[], role: Role) {
  const workers = new Map<string, string[]>();
  for (const file of logFiles) {
    const worker = workerOfLogFile(file.fileName);
    if (worker?.role !== role) continue;
    const logs = workers.get(worker.worker) ?? [];
    logs.push('text' in file ? file.text : file.logText);
    workers.set(worker.worker, logs);
  }
  return workers;
}

/** Derive only supported capacities from raw evidence. Never fill a missing role with zero. */
export function deriveAgentxKvCapacity(
  config: KvConfig,
  logFiles: readonly KvLogFile[],
  raw: KvScrape = {},
): Record<string, number> {
  const engine = capacityEngine(config.framework);
  if (!engine) return {};
  const csv = raw.scrapeCsv;
  const scrape: Scrape =
    csv && engine !== 'vllm'
      ? parseScrapeCsv(typeof csv === 'string' ? csv : new TextDecoder().decode(csv))
      : new Map();
  const seriesRole = rolesFor(scrape, engine === 'trtllm' ? 'trtllm_' : `${engine}:`, {
    disagg: config.disagg,
    endpointRoles: raw.endpointRoles,
  });
  const metrics: Record<string, number> = {};
  for (const role of config.disagg ? (['prefill', 'decode'] as const) : (['agg'] as const)) {
    const expected =
      role === 'agg'
        ? null
        : role === 'prefill'
          ? config.prefillNumWorkers
          : config.decodeNumWorkers;
    const keep = (s: ScrapeSeries) =>
      role === 'agg' ? seriesRole(s) !== 'router' : seriesRole(s) === role;
    const workers = logsByWorker(logFiles, role);

    let tokens: number | null;
    switch (engine) {
      case 'vllm': {
        tokens = loggedPool(workers, expected, vllmWorker);
        break;
      }
      case 'sglang': {
        tokens = loggedPool(workers, expected, sglangWorker);
        // Dynamo exports unnormalized replicas. Only verified worker logs
        // identify logical pools for that backend, never the scrape alone.
        if (!tokens && config.framework.toLowerCase() !== 'dynamo-sglang') {
          const name = 'sglang:max_total_num_tokens';
          const endpoints = new Set(
            scrape
              .get(name)
              ?.filter(keep)
              .map((s) => s.endpoint),
          );
          if (expected === null || endpoints.size === expected) {
            tokens = sumStat(scrape, name, keep, CAPACITY_STATS);
          }
        }
        break;
      }
      case 'trtllm': {
        tokens = trtPool(
          scrape,
          keep,
          expected,
          role === 'prefill' ? config.prefillDpAttn : config.decodeDpAttn,
        );
        break;
      }
      case 'atom': {
        // ATOM's gauge already includes DP. A global gauge cannot be assigned
        // to multiple workers or roles without per-role scrape evidence.
        const blocks =
          (role === 'agg' ? raw.atomKvCacheBlocks : null) ?? allocatedBlocks(scrape, keep);
        tokens =
          workers.size === 1 && positive(blocks)
            ? loggedPool(workers, expected, (log) =>
                atomKvCachePoolTokensFromServerLog(log, blocks),
              )
            : null;
        break;
      }
    }
    if (!positive(tokens)) continue;
    if (role === 'prefill') metrics.kv_cache_pool_prefill_tokens = tokens;
    else {
      // After prefill, KV lives in the decode pool. Summing both roles would
      // overstate the working set that a disaggregated deployment can hold.
      if (role === 'decode') metrics.kv_cache_pool_decode_tokens = tokens;
      metrics.kv_cache_pool_tokens = tokens;
    }
  }
  return metrics;
}
