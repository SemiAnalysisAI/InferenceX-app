// Run after the isolated child refresh. For parallel CI use PARITY_SHARDS=16
// and one PARITY_SHARD=0..15 per process. No default database or raw replay.
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import type { TransactionSql } from 'postgres';
import { agentxEvidence, responseKeys, responseUsage } from './agentx-evidence';
import type { DbClient } from './connection';
import { createAdminSql } from './etl/db-utils';
import {
  getCachedAgenticAggregates,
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
  stats: (Partial<AgenticAggregate> & { version?: number; trtCachePairVerified?: boolean }) | null;
}

// Permit only the live route's metadata and legacy worker reads. Stop before
// even the size probe that would initiate a raw-blob recompute and writeback.
const noCachedChart = new Error('No current chart');
export async function cachedTrace(sql: DbClient, id: number) {
  let path = 'missing';
  const read: DbClient = async (strings, ...values) => {
    const query = strings.join('?');
    if (!/^\s*select\b/i.test(query)) throw new Error('Unexpected query');
    if (query.includes('as summary_gz')) {
      const rows = await sql(strings, ...values);
      if (rows[0]?.has_blob) path = rows[0].summary_gz ? 'summary' : 'chart';
      return rows;
    }
    if (query.includes('pg_column_size(worker)')) return sql(strings, ...values);
    if (query.includes('octet_length(server_metrics_json_gz)')) throw noCachedChart;
    throw new Error('Unexpected trace read');
  };
  try {
    const trace = await getTraceServerMetrics(read, id);
    return { trace, path };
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
  'response_usage',
  'violations',
];

export function checkParity(
  point: Point,
  agg: AgenticAggregate | undefined,
  { trace, path }: { trace: TraceServerMetrics | null; path: string },
) {
  const { id, stats, metrics, disagg, framework } = point;
  const { status, cacheAvailable } = agentxEvidence(metrics);
  const issues: string[] = [];
  const identityMismatch = metrics.server_trace_identity_mismatch === 1;
  const pairVerified = metrics.server_counter_pair_verified === 1;
  if (!pairVerified && status === 'verified') issues.push('unproven_pair');
  if (identityMismatch && (status !== 'mismatch' || cacheAvailable)) issues.push('identity_status');
  const current = !identityMismatch && Number(stats?.version) === STATS_VERSION;
  const allowPrefix =
    cacheAvailable && (!disagg || !/trt/i.test(framework) || stats?.trtCachePairVerified === true);
  if (agg?.id !== id) issues.push('aggregate_id');
  for (const key of ['isl', 'osl', 'kvCacheUtil', 'prefixCacheHitRate'] as const) {
    const expected =
      current && (key !== 'prefixCacheHitRate' || allowPrefix) ? (stats?.[key] ?? null) : null;
    if (!isDeepStrictEqual(agg?.[key], expected)) issues.push(key);
  }
  const gap = identityMismatch
    ? 'identity_mismatch'
    : point.linked
      ? point.blob
        ? null
        : 'no_blob'
      : 'no_replay';
  if (identityMismatch) {
    if (!trace || trace.meta.server_trace_identity_mismatch !== 1) issues.push('missing_warning');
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
      issues.push('identity_leak');
  } else {
    if (Boolean(trace) !== point.blob && path !== 'stale_or_missing_chart')
      issues.push('trace_presence');
    if (trace?.meta.server_trace_identity_mismatch === 1) issues.push('false_warning');
  }
  const sources = trace ? Object.keys(trace.promptTokensBySource).length : null;
  if (trace) {
    const { meta } = trace;
    const usage = identityMismatch ? undefined : responseUsage(metrics);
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
    if (
      status !== 'verified' &&
      (trace.prefillTps.length > 0 ||
        trace.decodeTps.length > 0 ||
        trace.scope !== (disagg ? 'pooled' : 'aggregate'))
    )
      issues.push('throughput');
    if (
      !cacheAvailable &&
      (trace.prefixCacheHitRate.length > 0 || trace.prefixCacheHitsTps.length > 0 || sources)
    )
      issues.push('cache_series');
  }
  const statsPath = identityMismatch
    ? 'identity_mismatch'
    : current
      ? 'current'
      : stats
        ? 'stale'
        : 'missing';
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
    Number(Boolean(trace?.meta.server_response_requests)),
    issues.join('|'),
  ].join(',');
  return {
    id,
    csv,
    failed: issues.length > 0,
    traceGap: !trace || identityMismatch,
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
