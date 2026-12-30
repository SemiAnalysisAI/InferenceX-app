import {
  AGENTX_KV_METRIC_KEYS,
  capacityEngine,
  deriveAgentxKvCapacity,
  logsByWorker,
  type KvConfig,
  type KvLogFile,
} from './index.js';

type KvKey = (typeof AGENTX_KV_METRIC_KEYS)[number];
export type Pools = Partial<Record<KvKey, number>>;
type Role = 'agg' | 'prefill' | 'decode';

// Only a sequence of distinct PP-only ranks with identical pools proves the old
// bare-line sum. Reject mixed tags, restarts, missing interior ranks and skew.
function stageCount(log: string): number | null {
  if (/\b(?:attn_)?dp_size['"]?\s*[=:]\s*(?!1\b)\d+/u.test(log)) return null;
  const ranks = new Set<number>();
  let pool: number | undefined;
  for (const line of log.split('\n')) {
    if (!line.includes('max_total_num_tokens=')) continue;
    const tokens = Number(/\bmax_total_num_tokens=(?<tokens>\d+)\b/u.exec(line)?.groups?.tokens);
    const tags = line.match(/\b(?:PP|DP|TP)\d+\b/gu);
    if (tags?.length !== 1 || !tags[0].startsWith('PP')) return null;
    const rank = Number(tags[0].slice(2));
    if (!Number.isSafeInteger(tokens) || tokens <= 0 || ranks.has(rank)) return null;
    if (pool !== undefined && pool !== tokens) return null;
    pool = tokens;
    ranks.add(rank);
  }
  if (ranks.size < 2) return null;
  for (let i = 0; i < ranks.size; i++) {
    if (!ranks.has(i)) return null;
  }
  for (const match of log.matchAll(/\bpp_size['"]?\s*[=:]\s*(?<size>\d+)\b/gu)) {
    if (Number(match.groups?.size) !== ranks.size) return null;
  }
  return ranks.size;
}

export function ppCorrection(config: KvConfig, files: KvLogFile[], stored: Pools) {
  if (capacityEngine(config.framework) !== 'sglang') return null;
  const current = deriveAgentxKvCapacity(config, files);
  // Removing just the PP tags reproduces the old TP/DP-only parser on the
  // same snapshot. All worker grouping and replica checks remain identical.
  const legacy = deriveAgentxKvCapacity(
    config,
    files.map((file) => ({
      fileName: file.fileName,
      text: ('text' in file ? file.text : file.logText).replaceAll(/\bPP\d+\b/gu, ''),
    })),
  );
  const before: Pools = {};
  const after: Pools = {};
  const stages: Partial<Record<Role, number>> = {};
  for (const key of AGENTX_KV_METRIC_KEYS) {
    const old = legacy[key];
    const next = current[key];
    if (stored[key] !== old || !Number.isSafeInteger(old) || !(next > 0 && next < old)) continue;
    const role = config.disagg
      ? key === 'kv_cache_pool_prefill_tokens'
        ? 'prefill'
        : 'decode'
      : 'agg';
    if (role === 'prefill' && config.prefillTp !== 1) continue;
    if (role === 'decode' && config.decodeTp !== 1) continue;
    const group = logsByWorker(files, role);
    if (group.size === 0 || !Number.isSafeInteger(old / next)) continue;
    const count = old / next;
    if (![...group.values()].every((logs) => stageCount(logs.join('\n')) === count)) continue;
    before[key] = old;
    after[key] = next;
    stages[role] = count;
  }
  return Object.keys(after).length > 0 ? { before, after, stages } : null;
}
