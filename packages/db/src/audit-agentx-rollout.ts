// CI-only post-rebuild audit for the isolated silent-pond-29172997 child.
// Do not run route fallbacks: a stale chart or stats bundle is a reported gap,
// not permission to read a raw replay or refresh a materialization.
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import {
  agentxEvidence,
  invalidPopulation,
  isLegacyAgentxRead,
  publicServerEvidence,
  responseKeys,
  responseUsage,
} from './agentx-evidence';
import type { DbClient } from './connection';
import { createAdminSql } from './etl/db-utils';
import { CHART_SERIES_VERSION } from './etl/compute-chart-series';
import { CHART_SERIES_SUMMARY_VERSION } from './etl/chart-series-summary';
import { getCachedAgenticAggregates, type AgenticAggregate } from './queries/agentic-aggregates';
import {
  LEGACY_STATS_VERSION,
  readableStatsVersion,
  SEQUENCE_LENGTH_SKETCHES_VERSION,
  STATS_VERSION,
} from './queries/agentic-shared';
import { TRACE_SERVER_METRICS_VERSION } from './queries/trace-server-metrics';
import { cachedTrace, checkParity } from './review-agentx-parity';

const branch = 'br-cool-bonus-ai6noxth';
const endpoint = 'ep-round-wave-ai5n6pnm';
const database = 'neondb';

export function rolloutSettings(env: NodeJS.ProcessEnv) {
  assert.ok(env.GITHUB_ACTIONS === 'true');
  const url = env.DATABASE_WRITE_URL;
  assert.ok(url);
  const target = new URL(url);
  assert.ok(
    ['postgres:', 'postgresql:'].includes(target.protocol) &&
      target.hostname === `${endpoint}.c-4.us-east-1.aws.neon.tech` &&
      target.pathname === `/${database}` &&
      (!target.port || target.port === '5432') &&
      [...target.searchParams.keys()].every((key) =>
        ['sslmode', 'channel_binding'].includes(key),
      ) &&
      target.searchParams
        .getAll('sslmode')
        .every((mode) => ['require', 'verify-full'].includes(mode)) &&
      env.DATABASE_SSL !== 'false',
  );
  const { PARITY_SHARD, PARITY_SHARDS, PARITY_CSV } = env;
  assert.ok(PARITY_CSV && PARITY_CSV.trim() && PARITY_SHARD && PARITY_SHARDS);
  const shard = Number(PARITY_SHARD),
    shards = Number(PARITY_SHARDS);
  assert.ok(Number.isInteger(shards) && shards > 0 && shards <= 256);
  assert.ok(
    Number.isInteger(shard) && String(shard) === PARITY_SHARD && shard >= 0 && shard < shards,
  );
  return { url, shard, shards, csv: PARITY_CSV };
}

type Point = Parameters<typeof checkParity>[0] & {
  chart_version: number | null;
  summary_version: number | null;
  sketch_version: number | null;
  has_summary: boolean;
  has_sketch: boolean;
  has_profile: boolean;
  failed: boolean;
};
type Read = Awaited<ReturnType<typeof cachedTrace>>;
const cacheKeys = [
  'server_gpu_cache_hit_rate',
  'server_external_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'server_cache_hit_rate_source',
  'server_cache_tiers_verified',
] as const;

// A legacy read deliberately omits both status fields. It may show old
// producer rates, but only v10 stats are eligible for the old prefix policy.
function legacyChecks(
  point: Point,
  agg: AgenticAggregate | undefined,
  { trace, path }: Read,
  issues: string[],
) {
  const { stats, metrics, disagg, id } = point;
  const readable = readableStatsVersion(stats?.version);
  if (agg?.id !== id) issues.push('aggregate_id');
  for (const key of ['isl', 'osl', 'kvCacheUtil'] as const) {
    if (!isDeepStrictEqual(agg?.[key], readable ? (stats?.[key] ?? null) : null)) issues.push(key);
  }
  const window = stats?.serverChartWindow;
  const valid =
    window &&
    Number.isFinite(window.startNs) &&
    Number.isFinite(window.endNs) &&
    window.startNs > 0 &&
    window.endNs > window.startNs;
  let prefix: AgenticAggregate['prefixCacheHitRate'] = null;
  const scoped = stats?.serverPrefixScope === 'frontend' || stats?.serverPrefixScope === 'service';
  const eligible =
    !disagg || (scoped && (!/trt/iu.test(point.framework) || stats?.trtCachePairVerified === true));
  if (stats?.version === LEGACY_STATS_VERSION || (stats?.version === STATS_VERSION && eligible))
    prefix =
      disagg && stats.chartPrefixCacheHitRate
        ? valid && window.prefixCacheHitRate
          ? stats.chartPrefixCacheHitRate
          : null
        : (stats.prefixCacheHitRate ?? null);
  if (!isDeepStrictEqual(agg?.prefixCacheHitRate, prefix)) issues.push('prefixCacheHitRate');
  if (
    stats?.version === STATS_VERSION &&
    disagg &&
    prefix &&
    trace &&
    trace.scope !== stats.serverPrefixScope
  )
    issues.push('prefix_scope');
  if (
    Boolean(agg?.serverChartWindow?.prefixCacheHitRate) !==
      Boolean(valid && prefix && window.prefixCacheHitRate) ||
    Boolean(agg?.serverChartWindow?.kvCacheUtil) !==
      Boolean(valid && readable && stats?.kvCacheUtil && window.kvCacheUtil)
  )
    issues.push('chart_provenance');
  if (path !== 'stale_or_missing_chart' && Boolean(trace) !== point.blob)
    issues.push('trace_presence');
  if (!trace) return;
  if (
    trace.meta.id !== id ||
    'server_counter_status' in trace.meta ||
    'server_cache_available' in trace.meta
  )
    issues.push('legacy_trace_status');
  for (const key of cacheKeys) {
    if (trace.meta[key] !== (metrics[key] ?? null)) issues.push(key);
  }
  if (trace.prefixCacheHitRate.some(({ value }) => !(value >= 0 && value <= 1)))
    issues.push('prefix_range');
  if (trace.scope === 'pooled' && (trace.prefillTps.length > 0 || trace.decodeTps.length > 0))
    issues.push('throughput');
  if (
    (trace.scope === 'pooled' || (trace.prefillTps.length === 0 && trace.decodeTps.length === 0)) &&
    (trace.prefixCacheHitRate.length > 0 ||
      trace.prefixCacheHitsTps.length > 0 ||
      Object.keys(trace.promptTokensBySource).length > 0)
  )
    issues.push('cache_series');
}

export function auditProjection(point: Point, agg: AgenticAggregate | undefined, result: Read) {
  const { metrics, disagg, framework, id, stats } = point;
  const { trace, path } = result;
  const legacy = isLegacyAgentxRead(metrics);
  const { status, cacheAvailable } = agentxEvidence(metrics);
  const issues: string[] = [];
  const projected: Record<string, unknown> = publicServerEvidence({
    benchmark_type: 'agentic_traces',
    framework,
    disagg,
    metrics: metrics as Record<string, number>,
  }).metrics;
  if (legacy) {
    legacyChecks(point, agg, result, issues);
    if ('server_counter_status' in projected || 'server_cache_available' in projected)
      issues.push('legacy_benchmark_status');
  } else {
    // The frozen checker only recognizes STATS_VERSION. Map a readable v10
    // bundle for that check only. Keep the original version in the ledger.
    const comparable =
      stats?.version === LEGACY_STATS_VERSION
        ? { ...point, stats: { ...stats, version: STATS_VERSION } }
        : point;
    const checked = checkParity(comparable, agg, result);
    if (checked.failed) {
      const codes = checked.csv.slice(checked.csv.lastIndexOf(',') + 1).split('|');
      for (const code of codes) {
        // A stored percentile can remain readable without a chart. Report
        // the gap rather than claiming we compared unavailable chart bins.
        if (
          (!point.blob || path === 'stale_or_missing_chart') &&
          (code === 'chart_missing' || code === 'prefix_scope')
        )
          continue;
        issues.push(code || 'parity');
      }
    }
    if (
      projected.server_counter_status !== status ||
      projected.server_cache_available !== cacheAvailable
    )
      issues.push('benchmark_status');
  }
  for (const key of ['total_prompt_tokens', 'total_generation_tokens'])
    if (projected[key] !== (legacy || status === 'verified' ? metrics[key] : undefined))
      issues.push(key);
  for (const key of cacheKeys)
    if (projected[key] !== (legacy || cacheAvailable ? metrics[key] : undefined))
      issues.push(`benchmark_${key}`);
  const usage = responseUsage(metrics);
  if (responseKeys.some((key) => projected[key] !== usage?.[key])) issues.push('benchmark_usage');
  const blocked =
    metrics.server_trace_identity_mismatch === 1
      ? 'identity_mismatch'
      : invalidPopulation(metrics)
        ? 'invalid_population'
        : '';
  const unavailable = blocked || (point.linked ? '' : 'unlinked');
  const gap =
    unavailable || (point.blob ? '' : 'no_blob') || (path === 'stale_or_missing_chart' ? path : '');
  const statsGap =
    unavailable ||
    (stats ? '' : 'missing') ||
    (readableStatsVersion(stats?.version) ? '' : 'stale');
  const rebuilt =
    point.chart_version === CHART_SERIES_VERSION &&
    point.summary_version === CHART_SERIES_SUMMARY_VERSION &&
    point.has_summary &&
    stats?.version === STATS_VERSION &&
    point.sketch_version === SEQUENCE_LENGTH_SKETCHES_VERSION &&
    point.has_sketch;
  return {
    id,
    status: legacy ? 'legacy' : status,
    cache_available: legacy ? '' : Number(cacheAvailable),
    legacy: Number(legacy),
    ingest_version: metrics.server_metrics_ingest_version,
    pair_verified: Number(metrics.server_counter_pair_verified === 1),
    failed_run: Number(point.failed),
    linked: Number(point.linked),
    has_blob: Number(point.blob),
    has_profile: Number(point.has_profile),
    chart_version: point.chart_version,
    summary_version: point.summary_version,
    stats_version: stats?.version,
    sketch_version: point.sketch_version,
    has_summary: Number(point.has_summary),
    has_sketch: Number(point.has_sketch),
    current_bundle: Number(rebuilt),
    trace: path,
    trace_skip: gap,
    stats_skip: statsGap,
    trace_present: Number(Boolean(trace)),
    scope: trace?.scope,
    prefill_n: trace?.prefillTps.length,
    decode_n: trace?.decodeTps.length,
    hit_rate_n: trace?.prefixCacheHitRate.length,
    hit_tps_n: trace?.prefixCacheHitsTps.length,
    prefix_omitted: trace?.meta.server_prefix_samples_omitted,
    kv_n: trace?.kvCacheUsage.length,
    queue_n: trace?.queueDepth.length,
    workers: trace?.metricSources.length,
    partial_capture: Number(trace?.meta.server_partial_capture === 1),
    response_usage: Number(Boolean(usage)),
    trace_usage: Number(Boolean(trace?.meta.server_response_requests)),
    isl_n: agg?.isl?.n,
    osl_n: agg?.osl?.n,
    prefix_stats_n: agg?.prefixCacheHitRate?.n,
    kv_stats_n: agg?.kvCacheUtil?.n,
    chart_prefix: Number(Boolean(agg?.serverChartWindow?.prefixCacheHitRate)),
    chart_kv: Number(Boolean(agg?.serverChartWindow?.kvCacheUtil)),
    violations: issues.join('|'),
  };
}

const columns = [
  'id',
  'status',
  'cache_available',
  'legacy',
  'ingest_version',
  'pair_verified',
  'failed_run',
  'linked',
  'has_blob',
  'has_profile',
  'chart_version',
  'summary_version',
  'stats_version',
  'sketch_version',
  'has_summary',
  'has_sketch',
  'current_bundle',
  'trace',
  'trace_skip',
  'stats_skip',
  'trace_present',
  'scope',
  'prefill_n',
  'decode_n',
  'hit_rate_n',
  'hit_tps_n',
  'prefix_omitted',
  'kv_n',
  'queue_n',
  'workers',
  'partial_capture',
  'response_usage',
  'trace_usage',
  'isl_n',
  'osl_n',
  'prefix_stats_n',
  'kv_stats_n',
  'chart_prefix',
  'chart_kv',
  'violations',
] as const satisfies readonly (keyof ReturnType<typeof auditProjection>)[];

async function main() {
  const { url, shard, shards, csv } = rolloutSettings(process.env);
  const sql = createAdminSql({ url, max: 1, readonly: true, onnotice: () => {} });
  const rows: ReturnType<typeof auditProjection>[] = [];
  try {
    await sql.begin('isolation level repeatable read read only', async (tx) => {
      const verify = async () => {
        const [proof] = await tx`select current_database() db,current_setting('neon.branch_id') br,
        current_setting('neon.endpoint_id') ep,current_setting('transaction_read_only') ro`;
        assert.ok(
          proof?.db === database &&
            proof.br === branch &&
            proof.ep === endpoint &&
            proof.ro === 'on',
        );
      };
      await verify();
      const read: DbClient = (strings, ...values) => {
        assert.ok(/^\s*select\b/iu.test(strings[0]!));
        return (tx as unknown as DbClient)(strings, ...values);
      };
      const pointsInShard = await tx<{ id: number }[]>`select id::int id from benchmark_results
        where benchmark_type='agentic_traces' and mod(id,${shards}::bigint)=${shard} order by id`;
      const ids = pointsInShard.map((p) => p.id);
      for (let i = 0; i < ids.length; i += 32) {
        const batch = ids.slice(i, i + 32);
        const points = await tx<Point[]>`
          select b.id::int id, coalesce(b.metrics,'{}'::jsonb) metrics,c.framework,c.disagg,b.error is not null as failed,
            a.id is not null as linked,a.server_metrics_json_gz is not null as blob,
            (a.profile_export_jsonl_gz is not null or coalesce(a.profile_export_chunk_count,0)>0) as has_profile,
            (a.chart_series->>'version')::int chart_version,a.chart_series_summary_version summary_version,
            a.sequence_length_sketches_version sketch_version,
            coalesce(octet_length(a.chart_series_summary_gz)>0,false) has_summary,
            coalesce(octet_length(a.sequence_length_sketches)>0,false) has_sketch,
            case when a.aggregate_stats is not null then jsonb_build_object(
              'version',a.aggregate_stats->'version','isl',a.aggregate_stats->'isl','osl',a.aggregate_stats->'osl',
              'kvCacheUtil',a.aggregate_stats->'kvCacheUtil','prefixCacheHitRate',a.aggregate_stats->'prefixCacheHitRate',
              'chartPrefixCacheHitRate',a.aggregate_stats->'chartPrefixCacheHitRate',
              'serverPrefixScope',a.aggregate_stats->'serverPrefixScope',
              'serverChartWindow',a.aggregate_stats->'serverChartWindow',
              'trtCachePairVerified',a.aggregate_stats->'trtCachePairVerified') end as stats
          from benchmark_results b left join configs c on c.id=b.config_id
          left join agentic_trace_replay a on a.id=b.trace_replay_id
          where b.id=any(${batch}::bigint[]) order by b.id`;
        assert.deepEqual(
          points.map((p) => p.id),
          batch,
        );
        const aggregates = await getCachedAgenticAggregates(read, batch);
        for (const point of points)
          rows.push(
            auditProjection(point, aggregates[point.id], await cachedTrace(read, point.id)),
          );
      }
      assert.deepEqual(
        rows.map((r) => r.id),
        ids,
      );
      await verify();
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  const failures = rows.filter((r) => r.violations).length;
  await writeFile(
    csv,
    [columns.join(','), ...rows.map((r) => columns.map((key) => r[key]).join(',')), ''].join('\n'),
    { flag: 'wx', mode: 0o600 },
  );
  console.log({
    shard,
    shards,
    version: TRACE_SERVER_METRICS_VERSION,
    points: rows.length,
    legacy: rows.filter((r) => r.legacy).length,
    current: rows.filter((r) => r.current_bundle).length,
    traceSkips: rows.filter((r) => r.trace_skip).length,
    statsSkips: rows.filter((r) => r.stats_skip).length,
    failures,
  });
  if (failures) process.exitCode = 1;
}

if (import.meta.main)
  main().catch(() => {
    // Do not log connection strings, query parameters or stored payloads.
    console.error('Child rollout projection audit did not complete');
    process.exitCode = 1;
  });
