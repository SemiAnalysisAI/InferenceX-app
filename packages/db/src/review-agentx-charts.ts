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
export function preserveObservations(series: ChartSeries, prior: Partial<ChartSeries> | null) {
  if (!prior) return;
  if (prior.startNs !== undefined && prior.startNs !== series.startNs)
    throw new Error('Clock mismatch');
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
];

export async function rebuild(
  point: Point & Pick<Snapshot, 'stats_version' | 'provenance'>,
  blob: Buffer,
  previous: Partial<ChartSeries> | null,
  project: (summary: Buffer) => Promise<TraceServerMetrics>,
) {
  const { metrics, warmupMetrics } = await collectMetricPhases<RawMetric>(
    blob,
    AGGREGATE_SERVER_METRIC_KEYS,
  );
  const context = {
    framework: point.framework,
    disagg: point.disagg,
    ...clientCoverage(point.metrics, point.metrics),
  };
  const data = computeChartDataFromMetricPhases(metrics, warmupMetrics, context);
  const profile =
    Object.keys(warmupMetrics).length > 0
      ? computeChartDataFromMetricPhases(metrics, {}, context)
      : data;
  const warnings: string[] = [];
  const stats = withServerMetricAggregateStats(
    await computeAggregateStats({ profileBlob: null, serverBlob: null }),
    metrics,
    warnings,
    context,
    profile,
  );
  assert.equal(warnings.length, 0);
  const series = { ...data.series };
  assert.ok(series.timeslicesCount > 0 && series.endNs > series.startNs);
  preserveObservations(series, previous);
  const json = JSON.stringify(series);
  const summary = encodeChartSeriesSummary(json);
  assert.ok(summary.length <= maxSummary);
  const view = await project(summary);
  const patch = statsPatch(point.stats_version, stats, view, point.provenance);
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
    ...counterEvidence(scoped, 'prompt'),
    ...counterEvidence(scoped, 'generation'),
  ];
  return { json, summary, patch, evidence, view };
}

type Change = Awaited<ReturnType<typeof rebuild>>;
export async function apply(
  sql: Sql,
  { branch, endpoint }: Settings,
  point: Snapshot,
  change: Change,
) {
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
    assert.equal(updated.length, 1);
    assert.ok(
      updated[0]?.valid === true &&
        updated[0]?.exact_summary === true &&
        (point.stats_version !== STATS_VERSION || updated[0]?.patched === true),
    );
    const { trace, path } = await cachedTrace((strings, ...args) => {
      assert.ok(strings.join('?').includes('as summary_gz'));
      return (tx as unknown as DbClient)(strings, ...args);
    }, point.id);
    assert.equal(path, 'summary');
    assert.deepEqual(trace, change.view);
  });
}

export async function snapshot(tx: TransactionSql, id: number) {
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
  const { before, project } = await inspect(tx, id);
  const target = chartTarget(point, before);
  if (!target) return;
  const info = { point, target, project, before: before.trace?.scope ?? before.path };
  if (!(point.size > 0 && point.size <= maxBlob)) return { ...info, hold: 'size' } as const;
  const [row] = await tx<{ prior: Partial<ChartSeries> | null }[]>`
    select case when jsonb_typeof(chart_series)='object' then chart_series - array[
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
  const blob = await readServerMetricsGz(tx as unknown as DbClient, replay);
  assert.ok(blob && blob.length === point.size);
  return { ...info, blob, previous: row.prior };
}

async function main() {
  const settings = paritySettings();
  const { url, branch, endpoint, shard, shards } = settings;
  assert.equal(shards, 16);
  const commit = process.env.PARITY_APPLY === '1';
  const onlyControls = process.env.PARITY_CONTROLS_ONLY === '1';
  const path = process.env.PARITY_CSV ?? `charts-${shard}.csv`;
  const sql = createAdminSql({ url, max: 1, readonly: !commit, onnotice: () => {} });
  const read = <T>(fn: (tx: TransactionSql) => Promise<T>) =>
    sql.begin('isolation level repeatable read read only', async (tx) => {
      await verifySession(tx, branch, endpoint);
      return fn(tx);
    });
  let failed = 0;
  try {
    const split = onlyControls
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
    const ids = [...new Set([...controls, ...split.map((p) => p.id)])].filter(
      (_, i) => i % shards === shard,
    );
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
      try {
        const item = await read((tx) => snapshot(tx, id));
        if (!item) continue;
        ({ target, before } = item);
        size = item.point.size;
        if ('hold' in item) result = item.hold;
        else {
          result = 'rebuild_failed';
          const change = await rebuild(item.point, item.blob, item.previous, item.project);
          evidence = change.evidence;
          result = 'apply_failed';
          if (commit) await apply(sql, settings, item.point, change);
          result = commit ? 'applied' : 'dry';
        }
      } catch {
        failed++;
      }
      const row = [id, target, result, Date.now() - start, size, before, ...evidence];
      row.length = fields.length;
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
