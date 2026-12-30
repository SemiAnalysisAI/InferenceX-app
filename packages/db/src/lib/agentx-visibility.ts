import {
  agentxEvidence,
  invalidPopulation,
  isLegacyAgentxRead,
  publicServerEvidence,
  responseKeys,
} from '../agentx-evidence';
import type { DbClient } from '../connection';
import { decodeChartSeriesSummary } from '../etl/chart-series-summary';
import {
  AGGREGATE_STATS_COLUMNS,
  fallbackServerStats,
  projectStoredAggregate,
  readAggregateStatsRows,
  type AgenticAggregate,
  type AggregateStatsRow,
  type FallbackServerStats,
} from '../queries/agentic-aggregates';
import {
  readTraceChart,
  readTraceMetaRow,
  serveTraceServerMetrics,
  traceChartNeeded,
  withTraceEvidence,
  type TraceChart,
  type TraceServerMetrics,
} from '../queries/trace-server-metrics';

export const totalFields = ['total_prompt_tokens', 'total_generation_tokens'] as const;
export const rateFields = [
  'server_gpu_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'server_external_cache_hit_rate',
] as const;
const protectedFields = [...totalFields, ...rateFields, 'gpu_kv_cache_usage_pct'];
type Metrics = Record<string, number>;
const stages = ['production', 'reader', 'proposed', 'guarded'];
const fields = [...totalFields, ...rateFields];
const pools = [
  'kv_cache_pool_tokens',
  'kv_cache_pool_prefill_tokens',
  'kv_cache_pool_decode_tokens',
];
export const visibilityColumns = [
  'proposed_status',
  'loss_cause',
  'reader_loss',
  'proposed_loss',
  'guarded_loss',
  'apply_loss',
  ...stages.flatMap((stage) => fields.map((key) => `${stage}_${key}`)),
  ...stages.flatMap((stage) => pools.map((key) => `${stage}_${key}`)),
  'proposed_response_errors',
];

function cause(metrics: Metrics, missingCsv: boolean) {
  if (metrics.server_trace_identity_mismatch) return 'trace_identity';
  if (invalidPopulation(metrics) || metrics.server_profile_invalid) return 'invalid_population';
  if (metrics.server_mixed_window) return 'mixed_window';
  if (missingCsv) return 'missing_csv';
  const status = agentxEvidence(metrics).status;
  if (status === 'missing') return 'missing_axis';
  if (status === 'mismatch') return 'outside_coverage';
  if (status === 'unverified') return 'no_verified_pair';
  if (metrics.server_cache_incomplete) return 'incomplete_cache';
  if (!agentxEvidence(metrics).cacheAvailable) return 'invalid_cache_evidence';
  return 'missing_tier';
}

export function visibleStatus(metrics: Metrics) {
  return isLegacyAgentxRead(metrics) ? 'legacy' : agentxEvidence(metrics).status;
}

export function hasRate(metrics: Metrics) {
  return Number(rateFields.some((key) => Number.isFinite(metrics[key])));
}

export function visibilityAudit(
  prior: Metrics,
  proposed: Metrics,
  config: { framework: string; disagg: boolean },
  blocked: boolean,
  missingCsv: boolean,
) {
  // The deployed benchmarks endpoint returns raw fields; the new reader
  // separately rejects malformed populations even without a backfill.
  const reader = publicFields(prior, config);
  const next = publicFields(proposed, config);
  const guarded = blocked ? reader : next;
  const losses = lostFields(prior, next, fields);
  return [
    visibleStatus(proposed),
    losses.length > 0 ? cause(proposed, missingCsv) : '',
    lostFields(prior, reader, fields).join('|'),
    losses.join('|'),
    lostFields(prior, guarded, fields).join('|'),
    lostFields(reader, guarded, fields).join('|'),
    ...[prior, reader, next, guarded].flatMap((m) =>
      fields.map((key) => Number(Number.isFinite(m[key]))),
    ),
    ...[prior, reader, next, guarded].flatMap((m) =>
      pools.map((key) => Number(Number.isFinite(m[key]))),
    ),
    proposed.server_phase_response_errors ?? '',
  ];
}

export function publicFields(
  metrics: Record<string, number>,
  config: { framework: string; disagg: boolean },
) {
  return publicServerEvidence({
    benchmark_type: 'agentic_traces',
    metrics,
    framework: config.framework,
    disagg: config.disagg,
  }).metrics;
}

export function lostFields(
  before: Record<string, number>,
  after: Record<string, number>,
  keys: readonly string[],
) {
  return keys.filter((key) => Number.isFinite(before[key]) && !Number.isFinite(after[key]));
}

// Mirrors `counterStatus`, `countersUnavailable` and `cacheUnavailable` in the
// app's server-evidence module, which decide whether the site withholds token
// revenue, active-token energy and cache-derived figures for a point.
type Wire = Record<string, unknown>;
function counterStatus(m: Wire) {
  const status = m.server_counter_status;
  if (
    status === 'verified' ||
    status === 'mismatch' ||
    status === 'missing' ||
    status === 'unverified'
  )
    return status;
  if (m.server_token_coverage_mismatch === 1) return 'mismatch';
  if (
    status !== undefined ||
    m.server_cache_available !== undefined ||
    (m.server_metrics_ingest_version !== undefined && m.server_metrics_ingest_version !== null)
  )
    return 'unverified';
  return undefined;
}

export function countersUnavailable(m: Wire): boolean {
  const status = counterStatus(m);
  return status !== undefined && status !== 'verified';
}

export function cacheUnavailable(m: Wire): boolean {
  if (m.server_cache_incomplete === 1) return true;
  const status = counterStatus(m);
  if (status === undefined) return false;
  const gpu = m.server_gpu_cache_hit_rate;
  const cpu = m.server_cpu_cache_hit_rate as number | null | undefined;
  const external = (m.server_external_cache_hit_rate ?? cpu ?? 0) as number;
  return (
    status !== 'verified' ||
    m.server_cache_available !== true ||
    typeof gpu !== 'number' ||
    !Number.isFinite(gpu) ||
    gpu < 0 ||
    gpu > 1 ||
    !Number.isFinite(external) ||
    external < 0 ||
    external > 1 ||
    (cpu !== undefined &&
      cpu !== null &&
      (!Number.isFinite(cpu) || cpu < 0 || cpu > 1 || cpu > external + 1e-9)) ||
    gpu + external > 1 + 1e-9
  );
}

// Guard the whole row. Copying only the missing old cache tier into a new
// pair could claim verification for a measurement from another window.
export function visibilityLoss(
  prior: Record<string, number>,
  proposed: Record<string, number>,
  config: { framework: string; disagg: boolean },
) {
  const before = publicFields(prior, config);
  const after = publicFields(proposed, config);
  // Response usage only stands in for server totals the reader withholds.
  const kept = countersUnavailable(after) ? [...protectedFields, ...responseKeys] : protectedFields;
  // Old producers averaged prefill and decode, so a measured external rate replaces their CPU share.
  const replaced =
    config.disagg &&
    isLegacyAgentxRead(prior) &&
    Number.isFinite(after.server_external_cache_hit_rate);
  const lost = lostFields(before, after, kept).filter(
    (key) => !replaced || key !== 'server_cpu_cache_hit_rate',
  );
  if (!cacheUnavailable(before) && cacheUnavailable(after)) lost.push('cache_available');
  if (!countersUnavailable(before) && countersUnavailable(after)) lost.push('counters_available');
  return lost;
}

const traceSeries = [
  'prefillTps',
  'decodeTps',
  'prefixCacheHitRate',
  'prefixCacheHitsTps',
  'kvCacheUsage',
  'hostKvCacheUsage',
  'queueDepth',
] as const;

// Smallest first, so lines pair up by size. Older charts label engines by ordinal.
const enginePoints = (lines: TraceServerMetrics['kvCacheUsageByEngine']) =>
  lines
    .map(({ points }) => points.length)
    .filter((count) => count > 0)
    .toSorted((a, b) => a - b);

// A rebuild trims a chart to the measured window. One that keeps under half
// of its points has lost most of what the page showed.
const gutted = (before: number, after = 0) => after * 2 < before;

/** Served trace series and pool size present before and missing or gutted after. */
export function traceLoss(
  before: TraceServerMetrics | null,
  after: TraceServerMetrics | null,
  engines = after?.kvCacheUsageByEngine ?? [],
) {
  if (!before) return [];
  const lost: string[] = traceSeries.filter((key) =>
    gutted(before[key].length, after?.[key].length),
  );
  for (const [name, points] of Object.entries(before.promptTokensBySource)) {
    if (gutted(points.length, after?.promptTokensBySource[name]?.length))
      lost.push(`promptTokensBySource.${name.replaceAll(/[^A-Za-z0-9_]+/gu, '_')}`);
  }
  const was = enginePoints(before.kvCacheUsageByEngine);
  const now = enginePoints(after?.kvCacheUsageByEngine.length ? engines : []);
  const extra = now.length - was.length;
  if (extra < 0 || was.some((count, i) => gutted(count, now[i + extra])))
    lost.push('kvCacheUsageByEngine');
  if (before.kvCachePoolTokens !== null && (after?.kvCachePoolTokens ?? null) === null)
    lost.push('kvCachePoolTokens');
  return lost;
}

/** Served server-derived aggregate stats present before and missing after. */
export function statsLoss(before: AgenticAggregate | null, after: AgenticAggregate | null) {
  if (!before) return [];
  const lost: string[] = [];
  for (const key of ['kvCacheUtil', 'prefixCacheHitRate'] as const) {
    if (before[key] && !after?.[key]) lost.push(key);
    if (before.serverChartWindow?.[key] && !after?.serverChartWindow?.[key])
      lost.push(`serverChartWindow.${key}`);
  }
  return lost;
}

/** The chart and stats a non-skipped rebuild would write. */
export interface RebuiltTrace {
  summary: Buffer;
  /** Every engine. The view averages the engines of one worker into one line. */
  engines: TraceServerMetrics['kvCacheUsageByEngine'];
  patch: Record<string, unknown>;
  clear: string[];
}

export interface ProjectionLoss {
  benchmark: string[];
  trace: string[];
  stats: string[];
}

// The write merges `(stats - clear) || patch` as JSON, which drops undefined.
function withRebuiltStats(row: AggregateStatsRow, metrics: Metrics, rebuilt?: RebuiltTrace) {
  const next: Record<string, unknown> = { ...row, metrics };
  if (rebuilt) {
    for (const [key, column] of Object.entries(AGGREGATE_STATS_COLUMNS)) {
      if (rebuilt.patch[key] !== undefined) next[column] = rebuilt.patch[key];
      else if (rebuilt.clear.includes(key)) next[column] = null;
    }
  }
  return next as unknown as AggregateStatsRow;
}

/**
 * Compare what the benchmarks, trace server-metrics and aggregates readers
 * serve for the stored row against the row after the proposed write.
 * Reads only. A stale stored chart or stats bundle is recomputed in memory,
 * exactly as the readers would, without their write-back.
 */
export async function projectionLoss(
  sql: DbClient,
  id: number,
  prior: Metrics,
  proposed: Metrics,
  config: { framework: string; disagg: boolean },
  rebuilt?: RebuiltTrace,
): Promise<ProjectionLoss> {
  const benchmark = visibilityLoss(prior, proposed, config);

  let trace: string[] = [];
  const row = await readTraceMetaRow(sql, id);
  if (row) {
    const stored = traceChartNeeded(row) ? await readTraceChart(sql, row, false) : null;
    const before = serveTraceServerMetrics(row, stored);
    if (before) {
      const next = withTraceEvidence(row, proposed);
      let chart: TraceChart | null = null;
      if (traceChartNeeded(next))
        chart = rebuilt
          ? { summary: decodeChartSeriesSummary(rebuilt.summary), workers: [], anonymous: false }
          : (stored ?? (await readTraceChart(sql, next, false)));
      trace = traceLoss(before, serveTraceServerMetrics(next, chart), rebuilt?.engines);
    }
  }

  let stats: string[] = [];
  const [statsRow] = await readAggregateStatsRows(sql, [id]);
  if (statsRow) {
    const fallbacks = new Map<string, FallbackServerStats | null>();
    const served = async (target: AggregateStatsRow) => {
      const { aggregate, fallback } = projectStoredAggregate(target);
      if (!fallback) return aggregate;
      const key = JSON.stringify(fallback);
      if (!fallbacks.has(key))
        fallbacks.set(
          key,
          await fallbackServerStats(sql, Number(target.trace_replay_id), fallback),
        );
      const server = fallbacks.get(key);
      return server?.stats ? { ...aggregate, ...server.stats } : aggregate;
    };
    const before = await served(statsRow);
    if (statsLoss(before, null).length > 0)
      stats = statsLoss(before, await served(withRebuiltStats(statsRow, proposed, rebuilt)));
  }
  return { benchmark, trace, stats };
}
