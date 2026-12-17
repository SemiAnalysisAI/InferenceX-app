// Run after the isolated child refresh. For parallel CI use PARITY_SHARDS=16
// and one PARITY_SHARD=0..15 per process. No default database or raw replay.
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import type { TransactionSql } from 'postgres';
import { agentxEvidence, invalidPopulation, responseKeys, responseUsage } from './agentx-evidence';
import type { DbClient } from './connection';
import { createAdminSql } from './etl/db-utils';
import { decodeChartSeriesSummary } from './etl/chart-series-summary';
import {
  getCachedAgenticAggregates,
  percentilesOf,
  STATS_VERSION,
  type AgenticAggregate,
} from './queries/agentic-aggregates';
import { getTraceServerMetrics, type TraceServerMetrics } from './queries/trace-server-metrics';
import { checkChild } from './review-agentx-counters';

export function paritySettings() {
  const url = process.env.REVIEW_CHILD_URL ?? '';
  const identity = checkChild(
    url,
    process.env.REVIEW_BRANCH_ID ?? '',
    process.env.REVIEW_CHILD_IDENTITY ?? '',
  );
  const shards = Number(process.env.PARITY_SHARDS ?? 1);
  const shard = Number(process.env.PARITY_SHARD ?? (shards === 1 ? 0 : NaN));
  const workers = Number(process.env.PARITY_WORKERS ?? (shards === 1 ? 4 : 1));
  assert.ok(Number.isInteger(shards) && shards >= 1 && shards <= 16);
  assert.ok(Number.isInteger(shard) && shard >= 0 && shard < shards);
  assert.ok(Number.isInteger(workers) && workers >= 1 && workers * shards <= 16);
  return { ...identity, url, shards, shard, workers };
}

export async function verifySession(tx: TransactionSql, branch: string, endpoint: string) {
  const [proof] = await tx`
    select current_database() db, current_setting('neon.branch_id') br,
      current_setting('neon.endpoint_id') ep, current_setting('transaction_read_only') ro`;
  assert.ok(
    proof?.db === 'neondb' && proof.br === branch && proof.ep === endpoint && proof.ro === 'on',
    'Child read-only session mismatch',
  );
  await tx`set local statement_timeout = '90s'`;
}

interface Point {
  id: number;
  metrics: Record<string, unknown>;
  disagg: boolean;
  framework: string;
  linked: boolean;
  blob: boolean;
  stats:
    | (Partial<AgenticAggregate> & {
        version?: number;
        trtCachePairVerified?: boolean;
        serverPrefixScope?: string;
        chartPrefixCacheHitRate?: AgenticAggregate['prefixCacheHitRate'];
      })
    | null;
}

// Permit only the live route's metadata and legacy worker reads. Stop before
// even the size probe that would initiate a raw-blob recompute and writeback.
const noCachedChart = new Error('No current chart');
export async function cachedTrace(
  sql: DbClient,
  id: number,
): Promise<{
  trace: TraceServerMetrics | null;
  path: string;
  rawPrefix?: () => TraceServerMetrics['prefixCacheHitRate'] | undefined;
}> {
  let path = 'missing';
  let stored:
    | { summary_gz?: string; chart_series?: ReturnType<typeof decodeChartSeriesSummary> }
    | undefined;
  const read: DbClient = async (strings, ...values) => {
    const query = strings.join('?');
    if (!/^\s*select\b/i.test(query)) throw new Error('Unexpected query');
    if (query.includes('as summary_gz')) {
      const rows = await sql(strings, ...values);
      stored = rows[0];
      if (rows[0]?.has_blob) path = rows[0].summary_gz ? 'summary' : 'chart';
      return rows;
    }
    if (query.includes('pg_column_size(worker)')) return sql(strings, ...values);
    if (query.includes('octet_length(server_metrics_json_gz)')) throw noCachedChart;
    throw new Error('Unexpected trace read');
  };
  try {
    const trace = await getTraceServerMetrics(read, id);
    const rawPrefix = () => {
      const chart = stored?.summary_gz
        ? decodeChartSeriesSummary(Buffer.from(stored.summary_gz, 'base64'))
        : stored?.chart_series;
      return (trace?.scope === 'service' ? chart?.serviceRates : chart)?.prefixCacheHitRate;
    };
    return { trace, path, rawPrefix };
  } catch (error) {
    if (error !== noCachedChart) throw error;
    return { trace: null, path: 'stale_or_missing_chart' };
  }
}

const header = [
  'id',
  'status',
  'cache_available',
  'trace',
  'scope',
  'prefill_n',
  'decode_n',
  'hit_rate_n',
  'hit_tps_n',
  'prompt_sources',
  'kv_n',
  'queue_n',
  'workers',
  'stats',
  'stats_prefix',
  'stats_kv',
  'pair_verified',
  'identity_mismatch',
  'profile_invalid',
  'response_usage',
  'prefix_scoped',
  'chart_prefix',
  'chart_kv',
  'prefix_total',
  'prefix_omitted',
  'prefix_reason',
  'prefix_visible_mean',
  'prefix_stats_n',
  'prefix_stats_mean',
  'interior_prefix_total',
  'interior_prefix_omitted',
  'interior_unpaired',
  'partial_capture',
  'missing_end_seconds',
  'pool_tokens',
  'violations',
];

function observedPrefix(trace: TraceServerMetrics) {
  if (trace.meta.framework.toLowerCase() !== 'tokenspeed') return trace.prefixCacheHitRate;
  // Admission counters have their own time grid. An absent tier sample is
  // not an observed zero, and completed prompts are not the denominator.
  const src = trace.promptTokensBySource;
  const cpu = src['cache hit (CPU offload)'];
  const required = [
    trace.prefixCacheHitsTps,
    src['cache hit (HBM)'] ?? [],
    src['compute (miss)'] ?? [],
    ...(cpu ? [cpu] : []),
  ].map((series) => new Set(series.map(({ t }) => t)));
  return trace.prefixCacheHitRate.filter(({ t }) => required.every((times) => times.has(t)));
}

export function checkParity(
  point: Point,
  agg: AgenticAggregate | undefined,
  {
    trace,
    path,
    rawPrefix,
  }: {
    trace: TraceServerMetrics | null;
    path: string;
    rawPrefix?: () => TraceServerMetrics['prefixCacheHitRate'] | undefined;
  },
) {
  const { id, stats, metrics, disagg, framework } = point;
  const { status, cacheAvailable } = agentxEvidence(metrics);
  const issues: string[] = [];
  const identityMismatch = metrics.server_trace_identity_mismatch === 1;
  const invalid = invalidPopulation(metrics);
  const blocked = identityMismatch || invalid;
  const pairVerified = metrics.server_counter_pair_verified === 1;
  if (!pairVerified && status === 'verified') issues.push('unproven_pair');
  if (identityMismatch && (status !== 'mismatch' || cacheAvailable)) issues.push('identity_status');
  const current = !blocked && Number(stats?.version) === STATS_VERSION;
  const scoped = stats?.serverPrefixScope === 'frontend' || stats?.serverPrefixScope === 'service';
  const allowPrefix =
    cacheAvailable &&
    (!disagg || (scoped && (!/trt/i.test(framework) || stats?.trtCachePairVerified === true)));
  if (agg?.id !== id) issues.push('aggregate_id');
  for (const key of ['isl', 'osl', 'kvCacheUtil'] as const) {
    const expected = current ? (stats?.[key] ?? null) : null;
    if (!isDeepStrictEqual(agg?.[key], expected)) issues.push(key);
  }
  const window = stats?.serverChartWindow;
  const valid =
    window &&
    window.startNs > 0 &&
    window.endNs > window.startNs &&
    Number.isFinite(window.startNs) &&
    Number.isFinite(window.endNs);
  let expectedPrefix = stats?.prefixCacheHitRate ?? null;
  if (disagg && stats?.chartPrefixCacheHitRate)
    expectedPrefix =
      valid && window.prefixCacheHitRate === true ? stats.chartPrefixCacheHitRate : null;
  if (!current || !allowPrefix) expectedPrefix = null;
  if (!isDeepStrictEqual(agg?.prefixCacheHitRate, expectedPrefix))
    issues.push('prefixCacheHitRate');
  if (disagg && agg?.prefixCacheHitRate && trace?.scope !== stats?.serverPrefixScope)
    issues.push('prefix_scope');
  const chartKv = valid && current && stats?.kvCacheUtil && window.kvCacheUtil === true;
  const chartPrefix = valid && expectedPrefix && window.prefixCacheHitRate === true;
  let expectedWindow: AgenticAggregate['serverChartWindow'];
  if (window && (chartKv || chartPrefix)) {
    // The profiling window sits inside the deployment chart. Check the
    // published statistics against its interior bins, excluding both edges.
    if (trace) {
      const start = (window.startNs - trace.startNs) / 1e9;
      const end = (window.endNs - trace.startNs) / 1e9;
      if (!(start >= -1 && end <= trace.durationS + 1 && end > start + 2))
        issues.push('chart_bounds');
      if (
        window.missingEndSeconds !== undefined &&
        (!(window.missingEndSeconds > 0) ||
          window.endNs !== trace.endNs ||
          (end - start) / (end - start + window.missingEndSeconds) < 0.95)
      )
        issues.push('partial_bounds');
      const distribution = (points: TraceServerMetrics['kvCacheUsage']) =>
        percentilesOf(points.filter(({ t }) => t >= start + 1 && t < end - 1).map((p) => p.value));
      if (chartKv && !isDeepStrictEqual(agg?.kvCacheUtil, distribution(trace.kvCacheUsage)))
        issues.push('chart_kv');
      if (chartPrefix && !isDeepStrictEqual(expectedPrefix, distribution(observedPrefix(trace))))
        issues.push('chart_prefix');
    } else issues.push('chart_missing');
    expectedWindow = {
      startNs: window.startNs,
      endNs: window.endNs,
      ...(window.missingEndSeconds && { missingEndSeconds: window.missingEndSeconds }),
      ...(chartKv && { kvCacheUtil: true }),
      ...(chartPrefix && { prefixCacheHitRate: true }),
    };
  }
  if (!isDeepStrictEqual(agg?.serverChartWindow, expectedWindow)) issues.push('chart_provenance');
  const reason = identityMismatch ? 'identity_mismatch' : invalid ? 'profile_invalid' : null;
  const gap = point.linked ? (point.blob ? reason : 'no_blob') : 'no_replay';
  const usageOnly = point.linked && !point.blob && !blocked && Boolean(responseUsage(metrics));
  if (blocked || usageOnly) {
    const warning = identityMismatch ? 'server_trace_identity_mismatch' : 'server_profile_invalid';
    if (usageOnly ? !trace : trace?.meta[warning] !== 1)
      issues.push(usageOnly ? 'missing_usage' : 'missing_warning');
    if (
      trace &&
      (trace.startNs ||
        trace.endNs ||
        trace.durationS ||
        trace.timeslicesCount ||
        trace.kvCachePoolTokens !== null ||
        trace.kvCacheUsage.length > 0 ||
        trace.hostKvCacheUsage.length > 0 ||
        trace.kvCacheUsageByEngine.length > 0 ||
        trace.queueDepth.length > 0 ||
        trace.metricSources.length > 0)
    )
      issues.push(
        usageOnly ? 'usage_only_leak' : identityMismatch ? 'identity_leak' : 'profile_leak',
      );
  } else {
    if (Boolean(trace) !== point.blob && path !== 'stale_or_missing_chart')
      issues.push('trace_presence');
    if (
      trace?.meta.server_trace_identity_mismatch === 1 ||
      trace?.meta.server_profile_invalid === 1
    )
      issues.push('false_warning');
  }
  const sources = trace ? Object.keys(trace.promptTokensBySource).length : null;
  if (trace) {
    const { meta } = trace;
    if (
      disagg &&
      /trt/iu.test(framework) &&
      trace.kvCachePoolTokens !== (metrics.kv_cache_pool_decode_tokens ?? null)
    )
      issues.push('decode_pool');
    const omitted = meta.server_prefix_samples_omitted;
    if (
      omitted !== undefined &&
      (omitted <= 0 ||
        omitted + trace.prefixCacheHitRate.length !== meta.server_prefix_samples_total ||
        (trace.prefixCacheHitRate.length === 0) !==
          (meta.server_prefix_samples_reason === 'no_valid_samples'))
    )
      issues.push('prefix_omissions');
    if (trace.prefixCacheHitRate.some(({ value }) => !(value >= 0 && value <= 1)))
      issues.push('prefix_range');
    const usage = blocked ? undefined : responseUsage(metrics);
    if (responseKeys.some((key) => meta[key] !== usage?.[key])) issues.push('response_usage');
    if (
      meta.id !== id ||
      meta.server_counter_status !== status ||
      meta.server_cache_available !== cacheAvailable
    )
      issues.push('evidence');
    for (const key of [
      'server_gpu_cache_hit_rate',
      'server_cpu_cache_hit_rate',
      'server_external_cache_hit_rate',
      'server_cache_hit_rate_source',
      'server_cache_tiers_verified',
    ] as const) {
      const expected =
        cacheAvailable && (key !== 'server_cache_tiers_verified' || metrics[key] === 1)
          ? (metrics[key] ?? null)
          : null;
      if (meta[key] !== expected) issues.push(key);
    }
    if (status !== 'verified' && trace.scope !== (disagg ? 'pooled' : 'aggregate'))
      issues.push('scope');
    if (
      (status !== 'verified' || trace.scope === 'pooled') &&
      (trace.prefillTps.length > 0 || trace.decodeTps.length > 0)
    )
      issues.push('throughput');
    if (
      (!cacheAvailable ||
        trace.scope === 'pooled' ||
        (trace.prefillTps.length === 0 && trace.decodeTps.length === 0)) &&
      (trace.prefixCacheHitRate.length > 0 || trace.prefixCacheHitsTps.length > 0 || sources)
    )
      issues.push('cache_series');
  }
  const statsPath = stats ? (reason ?? (current ? 'current' : 'stale')) : 'missing';
  let interiorTotal, interiorOmitted;
  if (trace && valid && trace.meta.server_prefix_samples_omitted) {
    const raw = rawPrefix?.();
    if (raw && raw.length === trace.meta.server_prefix_samples_total) {
      const start = (window.startNs - trace.startNs) / 1e9 + 1;
      const end = (window.endNs - trace.startNs) / 1e9 - 1;
      const inside = ({ t }: { t: number }) => t >= start && t < end;
      interiorTotal = raw.filter(inside).length;
      interiorOmitted = interiorTotal - trace.prefixCacheHitRate.filter(inside).length;
      if (interiorOmitted < 0 || interiorOmitted > trace.meta.server_prefix_samples_omitted)
        issues.push('prefix_window');
    }
  }
  const csv = [
    id,
    status,
    Number(cacheAvailable),
    gap ?? path,
    trace?.scope,
    trace?.prefillTps.length,
    trace?.decodeTps.length,
    trace?.prefixCacheHitRate.length,
    trace?.prefixCacheHitsTps.length,
    sources,
    trace?.kvCacheUsage.length,
    trace?.queueDepth.length,
    trace?.metricSources.length,
    statsPath,
    Number(Boolean(agg?.prefixCacheHitRate)),
    Number(Boolean(agg?.kvCacheUtil)),
    Number(pairVerified),
    Number(identityMismatch),
    Number(invalid),
    Number(Boolean(trace?.meta.server_response_requests)),
    Number(scoped),
    Number(Boolean(agg?.serverChartWindow?.prefixCacheHitRate)),
    Number(Boolean(agg?.serverChartWindow?.kvCacheUtil)),
    trace?.meta.server_prefix_samples_total ?? trace?.prefixCacheHitRate.length,
    trace?.meta.server_prefix_samples_omitted ?? 0,
    trace?.meta.server_prefix_samples_reason,
    trace?.prefixCacheHitRate.length
      ? trace.prefixCacheHitRate.reduce((n, p) => n + p.value, 0) / trace.prefixCacheHitRate.length
      : '',
    agg?.prefixCacheHitRate?.n,
    agg?.prefixCacheHitRate?.mean,
    interiorTotal,
    interiorOmitted,
    trace && chartPrefix && valid
      ? trace.prefixCacheHitRate.filter(
          ({ t }) =>
            t >= (window.startNs - trace.startNs) / 1e9 + 1 &&
            t < (window.endNs - trace.startNs) / 1e9 - 1,
        ).length - (agg?.prefixCacheHitRate?.n ?? 0)
      : '',
    Number(trace?.meta.server_partial_capture === 1),
    agg?.serverChartWindow?.missingEndSeconds,
    trace?.kvCachePoolTokens,
    issues.join('|'),
  ].join(',');
  return {
    id,
    csv,
    failed: issues.length > 0,
    traceGap: !trace || blocked,
    statsGap: !current,
  };
}

async function main() {
  const { url, branch, endpoint, shard, shards, workers } = paritySettings();
  const sql = createAdminSql({ url, max: workers, readonly: true, onnotice: () => {} });
  const rows: ReturnType<typeof checkParity>[] = [];
  try {
    await Promise.all(
      Array.from({ length: workers }, (_slot, worker) =>
        sql.begin('isolation level repeatable read read only', async (tx) => {
          await verifySession(tx, branch, endpoint);
          const points = await tx<{ id: number }[]>`
          select id::int id from benchmark_results
          where benchmark_type='agentic_traces' order by id`;
          assert.equal(points.length, 7173);
          const ids = points
            .filter((_, i) => i % shards === shard)
            .filter((_, i) => i % workers === worker)
            .map((p) => p.id);
          const read = tx as unknown as DbClient;
          for (let i = 0; i < ids.length; i += 32) {
            const batch = ids.slice(i, i + 32);
            const inputs = await tx<Point[]>`
            select b.id::int id, b.metrics, c.disagg, c.framework,
              a.id is not null as linked, a.server_metrics_json_gz is not null as blob,
              case when a.aggregate_stats is not null then jsonb_build_object(
                'version',a.aggregate_stats->'version','isl',a.aggregate_stats->'isl',
                'osl',a.aggregate_stats->'osl','kvCacheUtil',a.aggregate_stats->'kvCacheUtil',
                'prefixCacheHitRate',a.aggregate_stats->'prefixCacheHitRate',
                'chartPrefixCacheHitRate',a.aggregate_stats->'chartPrefixCacheHitRate',
                'serverPrefixScope',a.aggregate_stats->'serverPrefixScope',
                'serverChartWindow',a.aggregate_stats->'serverChartWindow',
                'trtCachePairVerified',a.aggregate_stats->'trtCachePairVerified') end as stats
            from benchmark_results b left join configs c on c.id=b.config_id
            left join agentic_trace_replay a on a.id=b.trace_replay_id
            where b.id=any(${batch}::bigint[]) order by b.id`;
            assert.deepEqual(
              inputs.map((p) => p.id),
              batch,
            );
            const aggregates = await getCachedAgenticAggregates(read, batch);
            for (const point of inputs) {
              const result = await cachedTrace(read, point.id);
              rows.push(checkParity(point, aggregates[point.id], result));
            }
          }
        }),
      ),
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
  assert.equal(new Set(rows.map((r) => r.id)).size, Math.ceil((7173 - shard) / shards));
  rows.sort((a, b) => a.id - b.id);
  await writeFile(
    process.env.PARITY_CSV ?? `parity-${shard}.csv`,
    [header.join(','), ...rows.map((r) => r.csv), ''].join('\n'),
  );
  const failures = rows.filter((r) => r.failed).length;
  console.log({
    shard,
    points: rows.length,
    traceGaps: rows.filter((r) => r.traceGap).length,
    statsGaps: rows.filter((r) => r.statsGap).length,
    failures,
  });
  if (failures) process.exitCode = 1;
}

if (import.meta.main) {
  const deadline = setTimeout(
    () => {
      console.error('Child parity exceeded 90 minutes');
      process.exit(1);
    },
    90 * 60 * 1000,
  );
  main()
    .catch(() => {
      // Driver errors can include connection details or row payloads.
      console.error('Child parity failed before completing the shard');
      process.exitCode = 1;
    })
    .finally(() => clearTimeout(deadline));
}
