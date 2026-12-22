// Isolated child review, never part of production ingest. One large export at
// a time per shard. PARITY_APPLY=1 opts in to per-point guarded transactions.
import { strict as assert } from 'node:assert';
import { appendFile, writeFile } from 'node:fs/promises';
import type { TransactionSql } from 'postgres';
import { agentxEvidence } from './agentx-evidence';
import type { DbClient } from './connection';
import { clientCoverage } from './etl/agentx-ingest';
import { CHART_SERIES_SUMMARY_VERSION, encodeChartSeriesSummary } from './etl/chart-series-summary';
import { scopeChartSources } from './etl/chart-source-scope';
import {
  AGGREGATE_SERVER_METRIC_KEYS,
  computeAggregateStats,
  STATS_VERSION,
  withServerMetricAggregateStats,
  type AggregateStats,
} from './etl/compute-aggregate-stats';
import {
  CHART_SERIES_VERSION,
  computeChartDataFromMetricPhases,
  type ChartSeries,
  type MetricsMap,
  type RawMetric,
  type TimeSeriesPoint,
} from './etl/compute-chart-series';
import { createAdminSql, type Sql } from './etl/db-utils';
import { collectMetricPhases } from './etl/gzip-json-stream';
import { readServerMetricsGz } from './lib/server-metrics-storage';
import type { AgenticAggregate } from './queries/agentic-aggregates';
import type { TraceServerMetrics } from './queries/trace-server-metrics';
import { cachedTrace, paritySettings, verifySession } from './review-agentx-parity';

const range = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, i) => start + i);
const stale = new Set([...range(449608, 449615), ...range(449637, 449643)]);
// Pinned 143-point aggregate drift cohort. Never discover more through a
// threshold query as the review itself changes which points pass.
const drift = [
  437314, 439254, 439260, 439287, 439288, 439295, 439296, 439297, 439298, 439300, 439301, 439527,
  439555, 439581, 439583, 439626, 439819, 439832, 439841, 439842, 439845, 439849, 439851, 439852,
  439855, 439858, 439859, 439860, 439861, 439863, 439865, 439866, 439869, 439870, 439871, 439897,
  439900, 439901, 439933, 439942, 439992, 440028, 440031, 440032, 440154, 440182, 440463, 440713,
  440716, 440718, 440719, 440720, 440722, 440724, 440725, 440726, 440727, 440729, 440731, 440732,
  440733, 440736, 440737, 440738, 440739, 440741, 440742, 440926, 441094, 441172, 441177, 441256,
  441675, 441864, 442125, 442263, 442431, 442501, 442784, 442848, 442850, 442854, 442855, 442963,
  442965, 443080, 443084, 443089, 443099, 443114, 443207, 443208, 443209, 443210, 443211, 443213,
  443217, 443249, 443250, 443251, 443252, 443255, 443315, 443347, 443353, 443477, 443922, 444701,
  445175, 445268, 445306, 445354, 445669, 445670, 445671, 445672, 445673, 445675, 445685, 445687,
  445748, 446104, 446106, 446107, 446373, 446374, 446731, 446732, 447112, 447432, 447433, 447649,
  447992, 448096, 448099, 448102, 448971, 448973, 449289, 449466, 449472, 449474, 449475,
];
const aggregate = new Set([
  439287,
  ...range(446727, 446733),
  ...range(448686, 448692),
  442431,
  443347,
  449474,
  441514,
  438857,
  440451,
  ...range(442063, 442066),
  // Mirror controls: eligible only after independent client verification.
  449458,
  449460,
  449461,
  449463,
  449465,
  449469,
  449471,
  449473,
  439290,
  440247,
  440249,
  444210,
  446849,
  447330,
  447342,
  447809,
  447889,
  447893,
  447895,
  447898,
  447904,
  447968,
  447972,
  448410,
  448801,
  439526,
  442745,
  447343,
  447812,
  449353,
  ...drift,
]);
const controls = [...stale, ...aggregate];
// Retry-only controls never enter a write transaction, even when a verified
// benchmark has already been refreshed by the first pass.
const evidenceOnly = new Set([439287, 439288, 446731, 446732, 449466, 449472, 449474, 449475]);
// Rejected IDs from child chart run 49850682026. Match both prior summary
// version and compressed size before permitting any retry.
const retryRows = new Map<number, number>([
  [448503, 394251969],
  [449158, 358285357],
  [449157, 326800339],
  [448718, 305120683],
  [449311, 285734779],
  [449623, 249269005],
  [448725, 228860991],
  [447876, 210388523],
  [449622, 209321462],
  [448724, 208423601],
  [447609, 200183636],
  [448925, 184123632],
  [448723, 179422694],
  [449621, 178024957],
  [448128, 173037413],
  [449620, 170313522],
  [448924, 154093226],
  [449641, 149097967],
  [448127, 146051576],
  [449639, 142547972],
  [439867, 142467409],
  [448056, 137610612],
  [448058, 137378802],
  [448057, 137210317],
  [448923, 131075253],
  [448520, 123607081],
  [447919, 122767753],
  [448055, 121982783],
  [448001, 115682779],
  [448922, 111816053],
  [447009, 110302331],
  [447006, 109568944],
  [448604, 108967616],
  [449638, 108465056],
  [447918, 107598982],
  [448854, 107238606],
  [447021, 106190113],
  [448054, 106015890],
  [448603, 105897285],
  [449568, 105649822],
  [449567, 104864340],
  [448053, 104175799],
  [448000, 102172700],
  [447023, 101896390],
  [449566, 98015859],
  [448684, 93805079],
  [448921, 92317794],
  [448852, 91375662],
  [447917, 90617154],
  [447916, 89714200],
  [447019, 89375533],
  [448052, 88509480],
  [447018, 86832061],
  [448851, 84976968],
  [448683, 84291019],
  [448519, 84288535],
  [440975, 83775719],
  [448472, 78731452],
  [448685, 69256017],
  [448848, 65630110],
  [448847, 64636779],
  [444941, 64166727],
  [440970, 64098477],
  [448466, 63296642],
  [440972, 63040592],
  [448517, 62948970],
  [445573, 61620075],
  [448516, 59529357],
  [445572, 57045909],
  [440973, 57006856],
  [447915, 54291385],
  [448051, 53992221],
  [445162, 51843581],
  [445571, 48556825],
  [445163, 46963999],
  [445574, 45651456],
  [444974, 45449616],
  [448465, 42890422],
  [444942, 35130303],
  [439874, 29371096],
  [439876, 28149147],
  [440278, 27340578],
  [440971, 25320874],
  [440279, 25001952],
  [439873, 24148769],
  [439997, 20957465],
  [440282, 20147741],
  [441061, 19546672],
  [441062, 19322212],
  [442100, 18954335],
  [439998, 18945903],
  [441060, 18200707],
  [441063, 18166304],
  [441064, 18080601],
  [441066, 17683588],
  [442098, 17537314],
  [442094, 17307515],
  [442093, 16934556],
  [441057, 16074904],
  [441058, 16025271],
  [440280, 15698728],
  [440222, 14024857],
  [440227, 14015825],
  [440224, 11195361],
  [442096, 11054642],
  [441059, 11051049],
]);
const excluded = new Set([...range(445233, 445241), ...range(447345, 447349)]);
const maxBlob = 512 * 1024 * 1024;
const maxSummary = 32 * 1024 * 1024;
type Settings = ReturnType<typeof paritySettings>;
type View = Awaited<ReturnType<typeof cachedTrace>>;
interface Point {
  id: number;
  disagg: boolean;
  framework: string;
  metrics: Record<string, number>;
}
interface Snapshot extends Point {
  replay: string;
  revision: string;
  benchmark_revision: string;
  config_revision: string;
  size: number;
  stats_version: number | null;
  provenance?: AgenticAggregate['serverChartWindow'];
  summary_version: number | null;
}

// Never derive diagnostics from an exception: driver errors and assertion
// diffs can contain the full payload, endpoint labels or database credentials.
export class ReviewProgress {
  stage = 'read_session';
  clockDeltaNs?: number;
  trimmedWarmup = 0;
  alignedGauges = 0;
}

export function retryTarget(point: Snapshot, before: View) {
  if (
    excluded.has(point.id) ||
    point.metrics.server_trace_identity_mismatch ||
    before.trace?.meta.server_trace_identity_mismatch
  )
    return;
  if (evidenceOnly.has(point.id))
    return !point.disagg && before.trace?.scope === 'aggregate' ? 'evidence' : undefined;
  if (retryRows.get(point.id) !== point.size) return;
  const target = chartTarget(point, before);
  if (target === 'stale' && point.summary_version === 2001) return target;
  if (target === 'pooled' && point.summary_version === 2401) return target;
}

function emptyPlaceholder(prior: Partial<ChartSeries>) {
  return (
    prior.startNs === 0 &&
    prior.endNs === 0 &&
    prior.durationS === 0 &&
    prior.timeslicesCount === 0 &&
    [
      prior.kvCacheUsage,
      prior.hostKvCacheUsage,
      prior.kvCacheUsageByEngine,
      prior.queueDepth,
      prior.metricSources,
      prior.prefillTps,
      prior.decodeTps,
      prior.prefixCacheHitsTps,
      prior.prefixCacheHitRate,
    ].every((arr) => arr === undefined || (Array.isArray(arr) && arr.length === 0)) &&
    Object.keys(prior.promptTokensBySource ?? {}).length === 0
  );
}

// The old renderer started its clock at the first engine scrape. The new
// one also sees frontend counters. Both clocks are absolute nanoseconds.
// Translate new observations, never shift any previously stored gauge.
function alignClock(
  series: ChartSeries,
  prior: Partial<ChartSeries>,
  profileStart: number,
  progress: ReviewProgress,
) {
  const delta = progress.clockDeltaNs!;
  const duration = prior.durationS;
  assert.ok(
    prior.startNs &&
      prior.endNs &&
      duration &&
      duration > 0 &&
      Number.isSafeInteger(delta) &&
      Math.abs(delta) < 1e9 &&
      Math.abs(series.endNs - prior.endNs) < 1e9 &&
      Math.abs((prior.endNs - prior.startNs) / 1e9 - duration) < 1e-6,
  );
  progress.stage = 'clock_anchor';
  // Match raw, unsnapped worker occupancy timestamps, not an interpolated
  // queue lattice. Require actual common scrapes throughout the old clock.
  const times = new Set(series.kvCacheUsage.map((p) => Math.round(p.t * 1e9) + delta));
  const old = prior.kvCacheUsage ?? [];
  progress.alignedGauges = old.filter((p) => times.has(Math.round(p.t * 1e9))).length;
  assert.ok(progress.alignedGauges >= 2);
  progress.stage = 'profile_boundary';
  const phase = profileStart - series.startNs;
  const translate = <T extends { t: number }>(points: T[]): T[] => {
    const out: T[] = [];
    for (const point of points) {
      const elapsed = Math.round(point.t * 1e9);
      const ns = elapsed + delta;
      assert.ok(Number.isSafeInteger(ns));
      if (ns < 0) {
        // No warmup metadata means no permission to trim.
        assert.ok(phase > 0 && elapsed < phase);
        progress.trimmedWarmup++;
        continue;
      }
      assert.ok(ns <= Math.round(duration * 1e9));
      out.push({ ...point, t: ns / 1e9 });
    }
    assert.ok(points.length === 0 || out.length > 0);
    return out;
  };
  const common = (row: ChartSeries | ChartSeries['metricSources'][number]) => ({
    kvCacheUsage: translate(row.kvCacheUsage),
    hostKvCacheUsage: translate(row.hostKvCacheUsage),
    kvCacheUsageByEngine: row.kvCacheUsageByEngine.map((e) => ({
      ...e,
      points: translate(e.points),
    })),
    queueDepth: translate(row.queueDepth),
    prefixCacheHitsTps: translate(row.prefixCacheHitsTps),
    prefixCacheHitRate: translate(row.prefixCacheHitRate),
    promptTokensBySource: Object.fromEntries(
      Object.entries(row.promptTokensBySource).map(([key, points]) => [key, translate(points)]),
    ),
  });
  series.metricSources = series.metricSources.map((worker) => ({
    ...worker,
    ...common(worker),
    promptTps: translate(worker.promptTps),
    generationTps: translate(worker.generationTps),
  }));
  Object.assign(series, common(series), {
    prefillTps: translate(series.prefillTps),
    decodeTps: translate(series.decodeTps),
  });
}

export function chartTarget(point: Point, { path, trace }: View) {
  const { id, metrics, disagg } = point;
  if (
    excluded.has(id) ||
    metrics.server_trace_identity_mismatch ||
    trace?.meta.server_trace_identity_mismatch
  )
    return;
  if (stale.has(id)) return path === 'stale_or_missing_chart' ? 'stale' : undefined;
  if (
    agentxEvidence(metrics).status !== 'verified' ||
    trace?.meta.server_counter_status !== 'verified'
  )
    return;
  if (aggregate.has(id)) return !disagg && trace.scope === 'aggregate' ? 'aggregate' : undefined;
  if (disagg && trace.scope === 'pooled') return 'pooled';
}

// Capture the route's own metadata row, not a second implementation of its
// evidence/coverage logic. For the dry run substitute only the new summary.
async function inspect(tx: TransactionSql, id: number) {
  const read = tx as unknown as DbClient;
  let meta: Record<string, unknown> | undefined;
  const before = await cachedTrace(async (strings, ...args) => {
    const rows = await read(strings, ...args);
    if (strings.join('?').includes('as summary_gz')) meta = rows[0];
    return rows;
  }, id);
  return {
    before,
    project: async (summary: Buffer) => {
      const { trace, path } = await cachedTrace((strings) => {
        assert.ok(meta && strings.join('?').includes('as summary_gz'));
        return Promise.resolve([
          {
            ...meta,
            summary_gz: summary.toString('base64'),
            chart_series: null,
            metric_sources: [],
          },
        ]);
      }, id);
      assert.ok(trace && path === 'summary' && trace.meta.id === id);
      return trace;
    },
  };
}

// Keep the existing deployment clock and independent observations. The new
// counter series use the same origin; never splice together shifted clocks.
export function preserveObservations(
  series: ChartSeries,
  prior: Partial<ChartSeries> | null,
  progress = new ReviewProgress(),
  retryProfileStart?: number,
) {
  if (!prior || emptyPlaceholder(prior)) return;
  progress.stage = 'clock_mismatch';
  if (prior.startNs !== undefined) progress.clockDeltaNs = series.startNs - prior.startNs;
  if (prior.startNs !== undefined && prior.startNs !== series.startNs) {
    assert.ok(retryProfileStart !== undefined, 'Clock mismatch');
    alignClock(series, prior, retryProfileStart, progress);
  }
  progress.stage = 'preserve_gauges';
  for (const key of ['startNs', 'endNs', 'durationS', 'timeslicesCount'] as const) {
    const measured = prior[key];
    if (measured !== undefined && measured > 0) series[key] = measured;
  }
  if (prior.kvCacheUsage?.length) series.kvCacheUsage = prior.kvCacheUsage;
  if (prior.kvCacheUsageByEngine?.length) series.kvCacheUsageByEngine = prior.kvCacheUsageByEngine;
  if (prior.queueDepth?.length) series.queueDepth = prior.queueDepth;
  if (prior.hostKvCacheUsage?.length) series.hostKvCacheUsage = prior.hostKvCacheUsage;
}

// Only add measured server distributions to a current stats bundle. In
// particular an empty/withheld series is not a request to clear a statistic.
export function statsPatch(
  version: number | null,
  stats: AggregateStats,
  view: TraceServerMetrics,
  old?: AgenticAggregate['serverChartWindow'],
) {
  if (version !== STATS_VERSION) return {};
  const prefix =
    view.scope !== 'pooled' &&
    view.meta.server_cache_available &&
    view.prefixCacheHitRate.length > 0 &&
    stats.prefixCacheHitRate &&
    (!view.meta.disagg || !/trt/i.test(view.meta.framework) || stats.trtCachePairVerified);
  const kv = stats.kvCacheUtil && view.kvCacheUsage.length > 0;
  const window = old && { ...old };
  if (window && kv) delete window.kvCacheUtil;
  if (window && prefix) delete window.prefixCacheHitRate;
  return {
    ...(kv && { kvCacheUtil: stats.kvCacheUtil }),
    ...(prefix && { prefixCacheHitRate: stats.prefixCacheHitRate }),
    ...(prefix &&
      (view.scope === 'service' || view.scope === 'frontend') && { serverPrefixScope: view.scope }),
    ...(prefix && stats.trtCachePairVerified && { trtCachePairVerified: true }),
    ...(window &&
      (window.kvCacheUtil || window.prefixCacheHitRate) && { serverChartWindow: window }),
  };
}

// Diagnostic only: sum scoped raw profiling deltas, not sampled rates.
// A fractional final window can have a high rate and very few actual tokens.
function counterEvidence(metrics: MetricsMap, axis: 'prompt' | 'generation') {
  const names = ['vllm:', 'sglang:', 'trtllm_', 'atom:', 'tokenspeed:'].flatMap((prefix) => [
    `${prefix + axis}_tokens`,
    `${prefix + axis}_tokens_total`,
  ]);
  const rows = names.map((name) => metrics[name]?.series).find((s) => s?.length);
  let total = 0,
    count = 0;
  let peak: { rate: number; duration: number; delta: number } | undefined;
  for (const row of rows ?? []) {
    for (const slice of row.timeslices ?? []) {
      if (slice.start_ns === undefined || slice.end_ns === undefined) return [];
      const duration = (slice.end_ns - slice.start_ns) / 1e9;
      const delta = slice.total ?? (slice.rate ?? NaN) * duration;
      if (!(duration > 0 && Number.isFinite(delta) && delta >= 0)) return [];
      const rate = slice.rate ?? delta / duration;
      count++;
      total += delta;
      if (!peak || rate > peak.rate) peak = { rate, duration, delta };
    }
  }
  return [count ? total : null, peak?.rate, peak?.duration, peak?.delta];
}

const fields = [
  'id',
  'target',
  'result',
  'elapsed_ms',
  'bytes',
  'before',
  'after',
  'prefill_n',
  'decode_n',
  'hit_n',
  'kv_n',
  'queue_n',
  'workers',
  'chart_start_ns',
  'profile_chart_start_ns',
  'profile_chart_end_ns',
  'kv_stats_n',
  'kv_mean',
  'kv_first_t',
  'kv_last_t',
  'prefix_stats_n',
  'prefix_mean',
  'prefix_first_t',
  'prefix_last_t',
  'kv_patch',
  'prefix_patch',
  ...['prompt', 'generation'].flatMap((name) =>
    ['scoped_delta_sum', 'peak_rate', 'peak_duration_s', 'peak_delta'].map((k) => `${name}_${k}`),
  ),
  'profile_prompt_count_total',
  'merged_prompt_count_total',
  'profile_input_grid_sum',
  'profile_output_grid_sum',
  'chart_input_grid_sum',
  'chart_output_grid_sum',
  'clock_delta_ns',
  'warmup_points_omitted',
  'aligned_gauges',
];

export async function rebuild(
  point: Point & Pick<Snapshot, 'stats_version' | 'provenance'>,
  blob: Buffer,
  previous: Partial<ChartSeries> | null,
  project: (summary: Buffer) => Promise<TraceServerMetrics>,
  progress = new ReviewProgress(),
  retryOnly = false,
) {
  progress.stage = 'decode_export';
  const { metrics, warmupMetrics } = await collectMetricPhases<RawMetric>(
    blob,
    AGGREGATE_SERVER_METRIC_KEYS,
  );
  progress.stage = 'compute_chart';
  const context = {
    framework: point.framework,
    disagg: point.disagg,
    ...clientCoverage(point.metrics, point.metrics),
  };
  const data = computeChartDataFromMetricPhases(metrics, warmupMetrics, context);
  progress.stage = 'compute_profile';
  const profile =
    Object.keys(warmupMetrics).length > 0
      ? computeChartDataFromMetricPhases(metrics, {}, context)
      : data;
  progress.stage = 'profile_stats';
  const warnings: string[] = [];
  const stats = withServerMetricAggregateStats(
    await computeAggregateStats({ profileBlob: null, serverBlob: null }),
    metrics,
    warnings,
    context,
    profile,
  );
  assert.equal(warnings.length, 0);
  progress.stage = 'chart_window';
  const series = { ...data.series };
  assert.ok(series.timeslicesCount > 0 && series.endNs > series.startNs);
  const diagnostic = retryOnly && evidenceOnly.has(point.id);
  if (!diagnostic)
    preserveObservations(
      series,
      previous,
      progress,
      retryOnly ? profile.series.startNs : undefined,
    );
  progress.stage = 'encode_summary';
  const json = JSON.stringify(series);
  const summary = encodeChartSeriesSummary(json);
  progress.stage = 'summary_size';
  assert.ok(summary.length <= maxSummary);
  progress.stage = 'project_candidate';
  const view = await project(summary);
  progress.stage = 'stats_patch';
  const patch = diagnostic ? {} : statsPatch(point.stats_version, stats, view, point.provenance);
  progress.stage = 'evidence';
  const scoped = scopeChartSources(metrics, context).metrics;
  const bounds = (points: TimeSeriesPoint[]) => {
    const offset = (profile.series.startNs - series.startNs) / 1e9;
    return points.length > 0 ? [offset + points[0]!.t, offset + points.at(-1)!.t] : [null, null];
  };
  const evidence = [
    view.scope,
    view.prefillTps.length,
    view.decodeTps.length,
    view.prefixCacheHitRate.length,
    view.kvCacheUsage.length,
    view.queueDepth.length,
    view.metricSources.length,
    series.startNs,
    profile.series.startNs,
    profile.series.endNs,
    stats.kvCacheUtil?.n,
    stats.kvCacheUtil?.mean,
    ...bounds(profile.series.kvCacheUsage),
    stats.prefixCacheHitRate?.n,
    stats.prefixCacheHitRate?.mean,
    ...bounds(profile.series.prefixCacheHitRate),
    Number('kvCacheUtil' in patch),
    Number('prefixCacheHitRate' in patch),
    ...(['prompt', 'generation'] as const).flatMap((axis) => {
      const values = counterEvidence(scoped, axis);
      return values.length > 0 ? values : [null, null, null, null];
    }),
    profile.promptTokenTotals.prompt || null,
    data.promptTokenTotals.prompt || null,
    ...[
      profile.series.prefillTps,
      profile.series.decodeTps,
      series.prefillTps,
      series.decodeTps,
    ].map((points) => (points.length > 0 ? points.reduce((sum, p) => sum + p.value, 0) : null)),
  ];
  return { json, summary, patch, evidence, view, diagnostic, retryOnly };
}

type Change = Awaited<ReturnType<typeof rebuild>>;
export async function apply(
  sql: Sql,
  { branch, endpoint }: Settings,
  point: Snapshot,
  change: Change,
  progress = new ReviewProgress(),
) {
  progress.stage = 'write_session';
  assert.ok(
    !change.diagnostic &&
      (!change.retryOnly ||
        (!evidenceOnly.has(point.id) && retryRows.get(point.id) === point.size)),
  );
  const clear = ['serverPrefixScope', 'serverChartWindow'];
  if ('prefixCacheHitRate' in change.patch)
    clear.push('chartPrefixCacheHitRate', 'trtCachePairVerified');
  await sql.begin(async (tx) => {
    const [check] = await tx`select current_database() db, current_setting('neon.branch_id') br,
      current_setting('neon.endpoint_id') ep, current_setting('transaction_read_only') ro`;
    assert.ok(
      check?.db === 'neondb' && check.br === branch && check.ep === endpoint && check.ro === 'off',
    );
    await tx`set local statement_timeout = '90s'`;
    progress.stage = 'write_chart';
    const updated = await tx`
      update agentic_trace_replay a
      set chart_series=${change.json}::text::jsonb,
          chart_series_summary_gz=${change.summary},
          chart_series_summary_version=${CHART_SERIES_SUMMARY_VERSION},
          aggregate_stats=case when a.aggregate_stats->>'version'=${String(STATS_VERSION)}
            then (a.aggregate_stats - ${clear}::text[]) ||
              ${JSON.stringify(change.patch)}::text::jsonb else a.aggregate_stats end
      from benchmark_results b join configs c on c.id=b.config_id
      where a.id=${point.replay} and a.xmin::text=${point.revision}
        and b.id=${point.id} and b.trace_replay_id=a.id and b.xmin::text=${point.benchmark_revision}
        and c.xmin::text=${point.config_revision} and b.benchmark_type='agentic_traces'
        and b.metrics->>'server_trace_identity_mismatch' is distinct from '1'
        and b.id not between 445233 and 445241 and b.id not between 447345 and 447349
        and not exists (select 1 from benchmark_results other where other.trace_replay_id=a.id and other.id<>b.id)
        and coalesce((a.chart_series->>'version')::int,-1)<=${CHART_SERIES_VERSION}
        and coalesce(a.chart_series_summary_version,-1)<=${CHART_SERIES_SUMMARY_VERSION}
        and current_database()='neondb' and current_setting('neon.branch_id')=${branch}
        and current_setting('neon.endpoint_id')=${endpoint}
      returning jsonb_typeof(a.chart_series)='object' and jsonb_typeof(a.chart_series->'metricSources')='array'
        and a.chart_series->>'version'=${String(CHART_SERIES_VERSION)} as valid,
        a.chart_series_summary_version=${CHART_SERIES_SUMMARY_VERSION}
          and a.chart_series_summary_gz=${change.summary} as exact_summary,
        a.aggregate_stats @> ${JSON.stringify(change.patch)}::text::jsonb as patched`;
    progress.stage = 'revision_guard';
    assert.equal(updated.length, 1);
    progress.stage = 'jsonb_shape';
    assert.equal(updated[0]?.valid, true);
    progress.stage = 'summary_bytes';
    assert.equal(updated[0]?.exact_summary, true);
    progress.stage = 'stats_containment';
    assert.ok(point.stats_version !== STATS_VERSION || updated[0]?.patched === true);
    progress.stage = 'summary_readback';
    const { trace, path } = await cachedTrace((strings, ...args) => {
      assert.ok(strings.join('?').includes('as summary_gz'));
      return (tx as unknown as DbClient)(strings, ...args);
    }, point.id);
    assert.equal(path, 'summary');
    progress.stage = 'projection_equality';
    assert.deepEqual(trace, change.view);
    progress.stage = 'commit';
  });
}

export async function snapshot(
  tx: TransactionSql,
  id: number,
  progress = new ReviewProgress(),
  retryOnly = false,
) {
  progress.stage = 'point_metadata';
  const [point] = await tx<Snapshot[]>`
    select b.id::int id, b.metrics, c.framework,c.disagg,a.id::text replay,
      a.xmin::text revision,b.xmin::text benchmark_revision,c.xmin::text config_revision,
      octet_length(a.server_metrics_json_gz) as size,(a.aggregate_stats->>'version')::int stats_version,
      a.chart_series_summary_version summary_version, a.aggregate_stats->'serverChartWindow' provenance
    from benchmark_results b join configs c on c.id=b.config_id
    join agentic_trace_replay a on a.id=b.trace_replay_id
    where b.id=${id} and b.benchmark_type='agentic_traces'
      and b.metrics->>'server_trace_identity_mismatch' is distinct from '1'
      and a.server_metrics_json_gz is not null
      and not exists (select 1 from benchmark_results other where other.trace_replay_id=a.id and other.id<>b.id)`;
  if (!point || excluded.has(id)) return;
  progress.stage = 'cached_projection';
  const { before, project } = await inspect(tx, id);
  const target = retryOnly ? retryTarget(point, before) : chartTarget(point, before);
  if (!target) return;
  const info = { point, target, project, before: before.trace?.scope ?? before.path };
  if (!(point.size > 0 && point.size <= maxBlob)) return { ...info, hold: 'size' } as const;
  progress.stage = 'prior_chart';
  const [row] = await tx<{ prior: Partial<ChartSeries> | null }[]>`
    select case when chart_series->'startNs'='0'::jsonb then chart_series
      when jsonb_typeof(chart_series)='object' then chart_series - array[
      'metricSources','prefillTps','decodeTps','prefixCacheHitsTps',
      'prefixCacheHitRate','promptTokensBySource']::text[] end as prior from agentic_trace_replay where id=${point.replay}`;
  assert.ok(row);
  if (
    (row.prior?.version ?? -1) > CHART_SERIES_VERSION ||
    (point.summary_version ?? -1) > CHART_SERIES_SUMMARY_VERSION
  )
    return { ...info, hold: 'newer' } as const;
  const replay = Number(point.replay);
  assert.ok(Number.isSafeInteger(replay) && replay > 0);
  progress.stage = 'read_blob';
  const blob = await readServerMetricsGz(tx as unknown as DbClient, replay);
  assert.ok(blob && blob.length === point.size);
  return { ...info, blob, previous: row.prior };
}

async function main() {
  const settings = paritySettings();
  const { url, branch, endpoint, shard, shards } = settings;
  assert.equal(branch, 'br-dry-hill-aib9iap4');
  assert.equal(endpoint, 'ep-flat-bar-aib3do83');
  assert.equal(shards, 16);
  const commit = process.env.PARITY_APPLY === '1';
  const onlyControls = process.env.PARITY_CONTROLS_ONLY === '1';
  const retryOnly = process.env.PARITY_RETRY_ONLY === '1';
  assert.ok(process.env.PARITY_RETRY_ONLY === undefined || retryOnly);
  assert.ok(!retryOnly || (!onlyControls && !process.env.PARITY_RESUME_AFTER));
  const path = process.env.PARITY_CSV ?? `charts-${shard}.csv`;
  const sql = createAdminSql({ url, max: 1, readonly: !commit, onnotice: () => {} });
  const read = <T>(fn: (tx: TransactionSql) => Promise<T>) =>
    sql.begin('isolation level repeatable read read only', async (tx) => {
      await verifySession(tx, branch, endpoint);
      return fn(tx);
    });
  let failed = 0;
  try {
    const split =
      onlyControls || retryOnly
        ? []
        : await read(
            (tx) => tx<{ id: number }[]>`
      select b.id::int id from benchmark_results b join configs c on c.id=b.config_id
      where b.benchmark_type='agentic_traces' and b.trace_replay_id is not null and c.disagg
        and b.metrics->'server_counter_pair_verified'='1'::jsonb
        and b.metrics->>'server_trace_identity_mismatch' is distinct from '1'
        and b.id not between 445233 and 445241 and b.id not between 447345 and 447349
      order by b.id`,
          );
    const ids = (
      retryOnly
        ? [...evidenceOnly, ...retryRows.keys()]
        : [...new Set([...controls, ...split.map((p) => p.id)])]
    ).filter((_, i) => i % shards === shard);
    const resume = process.env.PARITY_RESUME_AFTER;
    const offset = resume ? ids.indexOf(Number(resume)) + 1 : 0;
    assert.ok(!resume || offset > 0);
    await writeFile(path, `${fields.join(',')}\n`);
    for (const id of ids.slice(offset)) {
      const start = Date.now();
      let result = 'read_failed',
        target = '',
        size: number | undefined,
        before = '';
      let evidence: Change['evidence'] = [];
      const progress = new ReviewProgress();
      try {
        const item = await read((tx) => snapshot(tx, id, progress, retryOnly));
        if (!item && !retryOnly) continue;
        if (item) {
          ({ target, before } = item);
          size = item.point.size;
          if ('hold' in item) result = item.hold;
          else {
            const change = await rebuild(
              item.point,
              item.blob,
              item.previous,
              item.project,
              progress,
              retryOnly,
            );
            evidence = change.evidence;
            if (commit && !change.diagnostic)
              await apply(sql, settings, item.point, change, progress);
            result = change.diagnostic ? 'evidence' : commit ? 'applied' : 'dry';
          }
        } else {
          result = 'not_eligible';
        }
      } catch {
        failed++;
        result = `${progress.stage}_failed`;
      }
      const row = [id, target, result, Date.now() - start, size, before, ...evidence];
      row.length = fields.length - 3;
      row.push(progress.clockDeltaNs, progress.trimmedWarmup, progress.alignedGauges);
      await appendFile(path, `${row.join(',')}\n`);
      console.log({ id, target, result, elapsedMs: Date.now() - start });
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  if (failed) process.exitCode = 1;
}

if (import.meta.main)
  main().catch(() => {
    // Never log driver errors: they may contain connection or payload data.
    console.error('Child chart review failed');
    process.exitCode = 1;
  });
