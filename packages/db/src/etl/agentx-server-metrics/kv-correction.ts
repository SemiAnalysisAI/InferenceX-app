import type { Sql } from '../db-utils.js';
import {
  capacityEngine,
  deriveAgentxKvCapacity,
  logsByWorker,
  type KvConfig,
  type KvLogFile,
} from './index.js';
import { parseScrapeCsv, sumStat } from './scrape.js';

const METRIC = 'sglang:max_total_num_tokens';
const STATS = ['max', 'avg', 'total', 'sum'] as const;

/** How the retired producer reached a wrong `kv_cache_pool_tokens`. */
export type KvCause = 'shard copies added' | 'prefill pool added' | 'one DP rank counted';

/** Pools in the scrape: every exported series, and each engine or DP rank once. */
export function scrapedPools(csv: string) {
  const scrape = parseScrapeCsv(csv);
  const series = (scrape.get(METRIC) ?? []).map(({ stats }) => {
    const stat = STATS.find((key) => stats[key] !== undefined);
    return stat ? stats[stat]! : 0;
  });
  return { series, engines: sumStat(scrape, METRIC, undefined, STATS) };
}

/**
 * Correct a stored headline only when the worker logs and the scrape agree on
 * the pools and the stored value is one of the producer's known miscounts.
 * `cause: null` marks a mismatch that lacks that proof.
 */
export function kvCorrection(
  config: KvConfig,
  files: readonly KvLogFile[],
  { series, engines }: ReturnType<typeof scrapedPools>,
  stored: number,
): { after: number; cause: KvCause | null } | null {
  if (capacityEngine(config.framework) !== 'sglang') return null;
  const logged = deriveAgentxKvCapacity(config, files);
  const after = logged.kv_cache_pool_tokens;
  if (!after || after === stored) return null;
  const prefill = config.disagg ? logged.kv_cache_pool_prefill_tokens : 0;
  // A worker missing from both the logs and the scrape would make them agree on too few pools.
  const complete =
    config.disagg ||
    !config.decodeNumWorkers ||
    logsByWorker(files, 'agg').size === config.decodeNumWorkers;
  let cause: KvCause | null = null;
  if (complete && prefill !== undefined && engines === after + prefill) {
    if (config.disagg && stored === engines) cause = 'prefill pool added';
    else if (stored === series.reduce((sum, pool) => sum + pool, 0)) cause = 'shard copies added';
    else if (!config.disagg && stored < after && series.every((pool) => pool === stored))
      cause = 'one DP rank counted';
  }
  return { after, cause };
}

export interface KvChange {
  id: string;
  config_id: string;
  server_log_id: string;
  before: number;
  after: number;
}

/** All or nothing: a row that no longer holds its planned value aborts the transaction. */
export async function writeKvChanges(sql: Sql, changes: readonly KvChange[]): Promise<void> {
  await sql.begin(async (tx) => {
    const written = await tx`
      update benchmark_results br
      set metrics = jsonb_set(br.metrics, '{kv_cache_pool_tokens}', to_jsonb(x.after))
      from jsonb_to_recordset(${JSON.stringify(changes)}::text::jsonb)
        as x(id bigint, config_id bigint, server_log_id bigint, before bigint, after bigint)
      where br.id = x.id and br.config_id = x.config_id and br.server_log_id = x.server_log_id
        and br.metrics->'kv_cache_pool_tokens' = to_jsonb(x.before)
      returning br.id`;
    if (written.length !== changes.length) {
      throw new Error(
        `${changes.length - written.length} row(s) changed since the plan; nothing was written`,
      );
    }
  });
}
