// Isolated review only. Same connection, sharding and CSV flags as parity.
// Default dry run. STATS_APPLY=1 permits additive patches on the pinned child.
// STATS_REFRESH=1 instead selects only legacy worker prefix corrections.
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { constants, gunzipSync } from 'node:zlib';
import type { DbClient } from './connection';
import { invalidPopulation } from './agentx-evidence';
import { createAdminSql } from './etl/db-utils';
import {
  percentilesOf,
  STATS_VERSION,
  type AgenticAggregate,
  type MetricPercentiles,
} from './queries/agentic-aggregates';
import type { TraceServerMetrics, MetricSourceSeries } from './queries/trace-server-metrics';
import { cachedTrace, paritySettings, verifySession } from './review-agentx-parity';

interface Bounds {
  startNs: number;
  endNs: number;
}
type Stats = Partial<AgenticAggregate> & {
  serverPrefixScope?: string;
  chartPrefixCacheHitRate?: MetricPercentiles;
};
interface Point {
  t: number;
  value: number;
}

// AIPerf places summary before metrics. Never decompress the complete trace
// or infer the scraper's clock from client duration or request timestamps.
export function readBounds(header: Buffer): Bounds | null {
  try {
    const text = gunzipSync(header, {
      finishFlush: constants.Z_SYNC_FLUSH,
      maxOutputLength: 1 << 20,
    }).toString('utf8');
    const end = text.search(/,\s*"metrics"\s*:/u);
    if (end < 0) return null;
    const { metrics_phase, summary } = JSON.parse(`${text.slice(0, end)}}`);
    const { profiling, warmup } = summary.phase_time_ranges;
    const { start_ns: startNs, end_ns: endNs } = profiling;
    if (
      metrics_phase !== 'profiling' ||
      !Number.isInteger(startNs) ||
      !Number.isInteger(endNs) ||
      !(startNs > 0 && endNs > startNs)
    )
      return null;
    if (warmup === undefined) return { startNs, endNs };
    // Some scrapers finish warmup after profiling begins (#439192, #449595).
    // Record only their uncontested profiling suffix. chartPatch also drops
    // the first and last seconds of that suffix to exclude partial bins.
    const { start_ns: warmStart, end_ns: warmEnd } = warmup;
    if (
      !Number.isInteger(warmEnd) ||
      warmEnd <= 0 ||
      warmEnd >= endNs ||
      ((warmStart !== undefined || warmEnd > startNs) &&
        !(
          Number.isInteger(warmStart) &&
          warmStart >= 0 &&
          warmStart < warmEnd &&
          warmStart <= startNs
        ))
    )
      return null;
    return { startNs: Math.max(startNs, warmEnd), endNs };
  } catch {
    return null;
  }
}

function valid(points: Point[]) {
  return points.every(
    ({ t, value }, i) =>
      Number.isFinite(t) &&
      t >= 0 &&
      (!i || t > points[i - 1]!.t) &&
      Number.isFinite(value) &&
      value >= 0,
  );
}

function paired(trace: TraceServerMetrics, samples: Point[]) {
  const { meta, scope, prefixCacheHitsTps, prefillTps, decodeTps } = trace;
  if (
    scope === 'pooled' ||
    meta.server_counter_status !== 'verified' ||
    !meta.server_cache_available ||
    !/sglang|vllm|tokenspeed/iu.test(meta.framework) ||
    prefillTps.length === 0 ||
    decodeTps.length === 0 ||
    !valid(prefillTps) ||
    !valid(prefixCacheHitsTps) ||
    !valid(samples)
  )
    return null;
  const denominators = new Map(prefillTps.map((p) => [p.t, p.value]));
  const hits = new Map(prefixCacheHitsTps.map((p) => [p.t, p.value]));
  // vLLM reports worker reuse when the prefill actually runs, which can
  // differ from the frontend's admission tick. Verify every published
  // sample against the complete worker partition, including observed zeros.
  if (scope === 'frontend' && /vllm/iu.test(meta.framework)) {
    const sources = trace.promptTokensBySource;
    const local = sources.local_cache_hit;
    const compute = sources.local_compute;
    const transfer = sources.external_kv_transfer;
    if (
      Object.keys(sources).length !== 3 ||
      !local ||
      !compute ||
      !transfer ||
      !valid(local) ||
      !valid(compute) ||
      !valid(transfer)
    )
      return null;
    const workerHits = new Map(local.map((p) => [p.t, p.value]));
    const computed = new Map(compute.map((p) => [p.t, p.value]));
    const transferred = new Map(transfer.map((p) => [p.t, p.value]));
    for (const { t, value } of samples) {
      const h = workerHits.get(t);
      const m = computed.get(t);
      const x = transferred.get(t);
      if (h === undefined || m === undefined || x === undefined || hits.get(t) !== h) return null;
      const total = h + m + x;
      if (!Number.isFinite(total) || total <= 0 || value > 1 || Math.abs(h / total - value) > 1e-9)
        return null;
    }
    return percentilesOf(samples.map((p) => p.value));
  }
  // TokenSpeed measures hits at admission, not completion. Earlier charts
  // kept the disjoint admission components, but not their total.
  if (meta.framework.toLowerCase() === 'tokenspeed') {
    const src = trace.promptTokensBySource;
    const cpu = src['cache hit (CPU offload)'];
    const miss = src['compute (miss)'];
    const gpu = src['cache hit (HBM)'];
    if (!miss || !gpu || !valid(miss) || !valid(gpu) || (cpu && !valid(cpu))) return null;
    const host = new Map(cpu?.map((p) => [p.t, p.value]));
    const device = new Map(gpu.map((p) => [p.t, p.value]));
    const misses = new Map(miss.map((p) => [p.t, p.value]));
    const rates: number[] = [];
    for (const { t, value } of samples) {
      const h = hits.get(t),
        g = device.get(t),
        m = misses.get(t),
        c = cpu ? host.get(t) : 0;
      if (h === undefined || g === undefined || m === undefined || c === undefined) continue;
      const q = h + c + m;
      if (g !== h || !Number.isFinite(q) || q <= 0 || value > 1 || Math.abs(h / q - value) > 1e-9)
        return null;
      rates.push(value);
    }
    return percentilesOf(rates);
  }
  for (const { t, value } of samples) {
    const q = denominators.get(t),
      h = hits.get(t);
    if (!q || h === undefined || h > q || value > 1 || Math.abs(h / q - value) > 1e-9) return null;
  }
  return percentilesOf(samples.map((p) => p.value));
}

export function chartPatch(trace: TraceServerMetrics, stats: Stats, bounds: Bounds): Stats {
  const prior = stats.serverChartWindow;
  // Use the observed end on a short capture. Never stretch the final bin or
  // infer a missing duration from sample counts on a sparse chart.
  if (
    !Number.isFinite(trace.durationS) ||
    !Number.isFinite(trace.endNs) ||
    Math.abs((trace.endNs - trace.startNs) / 1e9 - trace.durationS) > 1e-6
  )
    return {};
  const endNs = Math.min(bounds.endNs, trace.endNs);
  const span = bounds.endNs - bounds.startNs;
  const observed = endNs - Math.max(bounds.startNs, trace.startNs);
  if (!(span > 0 && observed >= span * 0.95)) return {};
  const missingEndSeconds = (bounds.endNs - endNs) / 1e9;
  // A newly supported cache distribution may share a previous KV window.
  // Never re-label an existing distribution with different phase bounds.
  if (
    prior &&
    (!prior.kvCacheUtil ||
      !stats.kvCacheUtil ||
      prior.prefixCacheHitRate ||
      prior.startNs !== bounds.startNs ||
      prior.endNs !== endNs ||
      (prior.missingEndSeconds ?? 0) !== missingEndSeconds)
  )
    return {};
  if (
    trace.meta.server_trace_identity_mismatch ||
    ('server_profile_invalid' in trace.meta && trace.meta.server_profile_invalid === 1) ||
    invalidPopulation({ ...trace.meta }) ||
    stats.chartPrefixCacheHitRate
  )
    return {};
  const start = (bounds.startNs - trace.startNs) / 1e9;
  const end = (endNs - trace.startNs) / 1e9;
  // The historical grid can round a partial warmup bin into the first
  // second. Discard both edges; do not claim parity with raw samples.
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < -1 || end <= start + 2) return {};
  const inside = (p: Point) => p.t >= start + 1 && p.t < end - 1;
  const patch: Stats = {};
  const window: NonNullable<Stats['serverChartWindow']> = {
    startNs: bounds.startNs,
    endNs,
    ...(missingEndSeconds > 0 && { missingEndSeconds }),
  };
  if (stats.kvCacheUtil === null || stats.kvCacheUtil === undefined) {
    const kv = trace.kvCacheUsage.filter(inside);
    if (kv.length > 0 && valid(kv) && kv.every((p) => p.value <= 1)) {
      patch.kvCacheUtil = percentilesOf(kv.map((p) => p.value));
      window.kvCacheUtil = true;
    }
  }
  const split = trace.meta.disagg;
  const scope = trace.scope;
  const existing = stats.prefixCacheHitRate;
  if (
    (!existing || (split && !stats.serverPrefixScope)) &&
    (split ? scope === 'frontend' || scope === 'service' : scope === 'aggregate')
  ) {
    const prefix = paired(trace, trace.prefixCacheHitRate.filter(inside));
    if (prefix) {
      if (split) patch.serverPrefixScope = scope;
      if (!existing) {
        patch.prefixCacheHitRate = prefix;
        window.prefixCacheHitRate = true;
      } else if (
        !(Object.keys(prefix) as (keyof MetricPercentiles)[]).every(
          (k) => Math.abs(prefix[k] - existing[k]) < 1e-10,
        )
      ) {
        // Preserve an older, possibly pooled result under its original key.
        patch.chartPrefixCacheHitRate = prefix;
        window.prefixCacheHitRate = true;
      }
    }
  }
  if (window.kvCacheUtil || window.prefixCacheHitRate)
    patch.serverChartWindow = { ...prior, ...window };
  return patch;
}

// Reproduce the first-ratio-only projection from the same snapshot, without
// a second DB read. The corrected SQL includes all later invalid timestamps.
async function readServiceViews(sql: DbClient, id: number) {
  const invalid = new Set<number>();
  const captured = new Map<string, Record<string, unknown>[]>();
  const current = await cachedTrace(async (strings, ...values) => {
    const rows = await sql(strings, ...values);
    captured.set(strings.join('?'), rows);
    return rows;
  }, id);
  if (current.trace?.scope !== 'service') return { trace: current.trace };
  const previous = await cachedTrace((strings) => {
    const query = strings.join('?');
    const rows = captured.get(query);
    assert.ok(rows);
    if (!query.includes('pg_column_size(worker)')) return Promise.resolve(rows);
    const legacy = rows.map((row) => {
      const worker = row.worker as MetricSourceSeries | null;
      if (!worker || worker.prefixCacheHitRate.length <= 1) return row;
      if (worker.source.role === 'prefill') {
        for (const { t, value } of worker.prefixCacheHitRate.slice(1)) {
          if (Number.isFinite(t) && (!Number.isFinite(value) || value < 0 || value > 1))
            invalid.add(Math.round(t * 1e9) / 1e9);
        }
      }
      return { worker: { ...worker, prefixCacheHitRate: worker.prefixCacheHitRate.slice(0, 1) } };
    });
    return Promise.resolve(legacy);
  }, id);
  return { trace: current.trace, previous: previous.trace, invalid };
}

export function refreshServicePrefix(
  trace: TraceServerMetrics,
  previous: TraceServerMetrics,
  invalid: ReadonlySet<number>,
  stats: Stats,
  bounds: Bounds,
): Stats {
  const window = stats.serverChartWindow;
  const old = stats.chartPrefixCacheHitRate ?? stats.prefixCacheHitRate;
  if (
    !old ||
    window?.prefixCacheHitRate !== true ||
    stats.serverPrefixScope !== 'service' ||
    !trace.meta.disagg ||
    trace.scope !== 'service' ||
    previous.scope !== 'service' ||
    trace.meta.server_trace_identity_mismatch ||
    invalidPopulation({ ...trace.meta }) ||
    ('server_profile_invalid' in trace.meta && trace.meta.server_profile_invalid === 1) ||
    previous.meta.id !== trace.meta.id ||
    previous.startNs !== trace.startNs ||
    previous.endNs !== trace.endNs ||
    window.startNs !== bounds.startNs ||
    window.endNs > bounds.endNs ||
    (window.missingEndSeconds ?? 0) !== (bounds.endNs - window.endNs) / 1e9 ||
    (window.missingEndSeconds !== undefined && window.endNs !== trace.endNs) ||
    window.endNs > trace.endNs + 1e9 ||
    invalid.size === 0
  )
    return {};
  const start = (window.startNs - trace.startNs) / 1e9,
    end = (window.endNs - trace.startNs) / 1e9;
  if (!(start >= -1 && end > start + 2 && end <= trace.durationS + 1)) return {};
  const inside = ({ t }: Point) => t >= start + 1 && t < end - 1;
  const before = previous.prefixCacheHitRate.filter(inside);
  const after = trace.prefixCacheHitRate.filter(inside);
  if (
    after.length >= before.length ||
    !isDeepStrictEqual(
      before.filter((p) => !invalid.has(p.t)),
      after,
    ) ||
    !isDeepStrictEqual(paired(previous, before), old)
  )
    return {};
  const next = paired(trace, after);
  if (!next || next.n >= old.n) return {};
  return stats.chartPrefixCacheHitRate
    ? { chartPrefixCacheHitRate: next }
    : { prefixCacheHitRate: next };
}

interface Input {
  id: number;
  metrics: Record<string, unknown>;
  trace_id: string;
  stats: Stats;
  header: Buffer;
}
async function main() {
  const { url, branch, endpoint, shard, shards, workers } = paritySettings();
  assert.equal(branch, 'br-dry-hill-aib9iap4');
  assert.equal(endpoint, 'ep-flat-bar-aib3do83');
  const apply = process.env.STATS_APPLY === '1';
  const refreshOnly = process.env.STATS_REFRESH === '1';
  assert.ok(!process.env.STATS_REFRESH || refreshOnly || process.env.STATS_REFRESH === '0');
  const sql = createAdminSql({ url, max: workers, readonly: !apply, onnotice: () => {} });
  const rows: { id: number; csv: string }[] = [];
  try {
    const ids = await sql.begin('read only', async (tx) => {
      await verifySession(tx, branch, endpoint);
      const all = await tx<
        { id: number }[]
      >`select id::int id from benchmark_results where benchmark_type='agentic_traces' order by id`;
      assert.equal(all.length, 7173);
      return all.filter((_, i) => i % shards === shard).map((r) => r.id);
    });
    await Promise.all(
      Array.from({ length: workers }, async (_slot, worker) => {
        const selected = ids.filter((_, i) => i % workers === worker);
        for (let i = 0; i < selected.length; i += 16) {
          const batch = selected.slice(i, i + 16);
          await sql.begin(
            apply ? 'isolation level repeatable read' : 'isolation level repeatable read read only',
            async (tx) => {
              if (apply) {
                const [proof] =
                  await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
                assert.ok(proof?.db === 'neondb' && proof.br === branch && proof.ep === endpoint);
              } else await verifySession(tx, branch, endpoint);
              await tx`set local lock_timeout='5s'`;
              await tx`set local statement_timeout='90s'`;
              const candidates = await tx<Input[]>`
            select b.id::int id,b.metrics, a.id::text trace_id, substring(a.server_metrics_json_gz from 1 for 8192) as header,
              jsonb_build_object('kvCacheUtil',a.aggregate_stats->'kvCacheUtil',
              'prefixCacheHitRate',a.aggregate_stats->'prefixCacheHitRate',
              'chartPrefixCacheHitRate',a.aggregate_stats->'chartPrefixCacheHitRate',
              'serverChartWindow',a.aggregate_stats->'serverChartWindow',
              'serverPrefixScope',a.aggregate_stats->'serverPrefixScope') stats
            from benchmark_results b join configs c on c.id=b.config_id
            join agentic_trace_replay a on a.id=b.trace_replay_id
            where b.id=any(${batch}::bigint[]) and b.benchmark_type='agentic_traces'
              and b.id not between 445233 and 445241 and b.id not between 447345 and 447349
              and a.aggregate_stats->>'version'=${String(STATS_VERSION)}
              and a.server_metrics_json_gz is not null and b.metrics->>'server_trace_identity_mismatch' is distinct from '1'
              and not exists (select 1 from benchmark_results z where z.trace_replay_id=a.id and z.id<>b.id)
              and (not ${refreshOnly}::boolean or (c.disagg and a.chart_series_summary_version=2401
                and a.aggregate_stats->>'serverPrefixScope'='service'
                and a.aggregate_stats#>'{serverChartWindow,prefixCacheHitRate}'='true'::jsonb))
              and (a.aggregate_stats->>'kvCacheUtil' is null or
                (c.framework ~* '(sglang|vllm|tokenspeed)' and (a.aggregate_stats->>'prefixCacheHitRate' is null or c.disagg)))
            order by b.id ${apply ? tx`for update of a,b for share of c` : tx``}`;
              for (const id of batch) {
                const input = candidates.find(
                  (p) => p.id === id && !invalidPopulation(p.metrics ?? {}),
                );
                const bounds = input && readBounds(input.header);
                const db = tx as unknown as DbClient;
                let patch: Stats = {};
                let scope: TraceServerMetrics['scope'] | undefined;
                if (input && bounds) {
                  if (refreshOnly) {
                    const { trace, previous, invalid } = await readServiceViews(db, id);
                    scope = trace?.scope;
                    if (trace && previous && invalid)
                      patch = refreshServicePrefix(trace, previous, invalid, input.stats, bounds);
                  } else {
                    const { trace } = await cachedTrace(db, id);
                    scope = trace?.scope;
                    if (trace) patch = chartPatch(trace, input.stats, bounds);
                  }
                }
                const prefix = patch.chartPrefixCacheHitRate ?? patch.prefixCacheHitRate;
                const changed = Object.keys(patch).length > 0;
                if (input && changed && apply) {
                  if (refreshOnly) {
                    const key = input.stats.chartPrefixCacheHitRate
                      ? 'chartPrefixCacheHitRate'
                      : 'prefixCacheHitRate';
                    assert.deepEqual(Object.keys(patch), [key]);
                  }
                  const updated: { id: string }[] =
                    await tx`update agentic_trace_replay a set aggregate_stats=a.aggregate_stats||${JSON.stringify(patch)}::text::jsonb
                from benchmark_results b where b.id=${id} and b.trace_replay_id=a.id and a.id=${input.trace_id}
                and b.benchmark_type='agentic_traces' and current_database()='neondb'
                and current_setting('neon.branch_id')=${branch} and current_setting('neon.endpoint_id')=${endpoint}
                returning a.id`;
                  assert.equal(updated.length, 1);
                }
                let status = 'skip';
                if (input) status = 'no_bounds';
                if (bounds) status = 'no_chart';
                if (scope) status = 'held';
                if (changed) status = apply ? 'applied' : 'proposed';
                rows.push({
                  id,
                  csv: [
                    id,
                    status,
                    scope,
                    bounds?.startNs,
                    bounds?.endNs,
                    patch.kvCacheUtil?.n,
                    patch.kvCacheUtil?.mean,
                    prefix?.n,
                    prefix?.mean,
                    patch.serverPrefixScope,
                    Number(Boolean(patch.chartPrefixCacheHitRate)),
                  ].join(','),
                });
              }
            },
          );
        }
      }),
    );
    assert.equal(rows.length, ids.length);
  } finally {
    await sql.end({ timeout: 5 });
  }
  await writeFile(
    process.env.PARITY_CSV ?? `stats-${shard}.csv`,
    [
      'id,status,scope,start_ns,end_ns,kv_n,kv_mean,prefix_n,prefix_mean,verified_scope,alternative',
      ...rows.sort((a, b) => a.id - b.id).map((r) => r.csv),
      '',
    ].join('\n'),
  );
}

if (import.meta.main)
  main().catch(() => {
    console.error('Child stats review failed');
    process.exitCode = 1;
  });
