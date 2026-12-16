import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'bun:test';
import type { TransactionSql } from 'postgres';
import { STATS_VERSION } from './etl/compute-aggregate-stats';
import { computeChartDataFromMetricPhases } from './etl/compute-chart-series';
import type { Sql } from './etl/db-utils';
import type { TraceServerMetrics } from './queries/trace-server-metrics';
import {
  apply,
  chartTarget,
  preserveObservations,
  rebuild,
  ReviewProgress,
  retryTarget,
  snapshot,
  statsPatch,
} from './review-agentx-charts';

const input = {
  id: 449613,
  framework: 'vllm',
  disagg: false,
  metrics: {
    total_requests_completed: 1,
    mean_input_tokens: 100,
    mean_output_tokens_actual: 20,
    total_prompt_tokens: 100,
    total_generation_tokens: 20,
    server_metrics_ingest_version: 1,
    server_counter_pair_verified: 1,
  },
};
const settings = { url: '', branch: 'child', endpoint: 'review', shards: 16, shard: 1, workers: 1 };
const at = (rate: number) => ({ series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate }] }] });
const blob = gzipSync(
  JSON.stringify({
    metrics: {
      'vllm:prompt_tokens': at(100),
      'vllm:generation_tokens': at(20),
      'vllm:kv_cache_usage_perc': {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 0.8 }] }],
      },
    },
  }),
);
const fake = (scope: TraceServerMetrics['scope']) => ({
  path: 'summary',
  trace: { scope, meta: { server_counter_status: 'verified' } } as TraceServerMetrics,
});
const retryPoint = {
  ...input,
  id: 449639,
  disagg: true,
  size: 142547972,
  summary_version: 2001,
  stats_version: STATS_VERSION,
  replay: '2',
  revision: '1',
  benchmark_revision: '2',
  config_revision: '3',
};
function newChart() {
  const { series } = computeChartDataFromMetricPhases({ 'vllm:prompt_tokens': at(20) }, {});
  return {
    ...series,
    startNs: 1e9,
    endNs: 3.1e9,
    durationS: 2.1,
    timeslicesCount: 3,
    prefillTps: [
      { t: 0, value: 50 },
      { t: 1, value: 60 },
      { t: 2, value: 70 },
    ],
    kvCacheUsage: [
      { t: 0.1, value: 0.4 },
      { t: 1.1, value: 0.6 },
    ],
  };
}

describe('isolated chart review', () => {
  it('replaces a zero placeholder but never regards real gauges, diagnostics or counters as empty', () => {
    const prior = { startNs: 0, endNs: 0, durationS: 0, timeslicesCount: 0 };
    const fresh = newChart();
    preserveObservations(fresh, prior);
    expect(fresh.startNs).toBe(1e9);
    for (const extra of [
      { kvCacheUsage: fresh.kvCacheUsage },
      { durationS: 1 },
      { endNs: 1 },
      { timeslicesCount: 1 },
      { prefillTps: fresh.prefillTps },
      { promptTokensBySource: { total: fresh.prefillTps } },
      { queueDepth: [{ t: 0, running: 0, waiting: 0, total: 0 }] },
    ]) {
      expect(() =>
        preserveObservations(newChart(), { ...prior, ...extra }, new ReviewProgress(), 2e9),
      ).toThrow();
    }
  });

  it('anchors a sub-tick change in ns and removes only warmup outside the previous clock', () => {
    const prior = {
      startNs: 1.1e9,
      endNs: 3.1e9,
      durationS: 2,
      timeslicesCount: 2,
      kvCacheUsage: [
        { t: 0, value: 0.3 },
        { t: 1, value: 0.6 },
      ],
      queueDepth: [{ t: 0, running: 1, waiting: 2, total: 3 }],
    };
    const series = newChart();
    const progress = new ReviewProgress();
    expect(() => preserveObservations(newChart(), prior)).toThrow('Clock mismatch');
    preserveObservations(series, prior, progress, 2e9);
    expect(progress.clockDeltaNs).toBe(-1e8);
    expect(progress.alignedGauges).toBe(2);
    expect(progress.trimmedWarmup).toBe(1);
    expect(series).toMatchObject({
      ...prior,
      prefillTps: [
        { t: 0.9, value: 60 },
        { t: 1.9, value: 70 },
      ],
    });
    expect(() => preserveObservations(newChart(), prior, progress, 1e9)).toThrow();
    expect(progress.stage).toBe('profile_boundary');
    expect(() =>
      preserveObservations(newChart(), { ...prior, kvCacheUsage: [] }, progress, 2e9),
    ).toThrow();
    expect(progress.stage).toBe('clock_anchor');
    expect(() =>
      preserveObservations(newChart(), { ...prior, startNs: 2e9, durationS: 1.1 }, progress, 2.1e9),
    ).toThrow();
    expect(progress.stage).toBe('clock_mismatch');
  });

  it('restricts retries to rejected snapshots, never already-upgraded or altered points', () => {
    const missing = { trace: null, path: 'stale_or_missing_chart' };
    expect(retryTarget(retryPoint, missing)).toBe('stale');
    expect(retryTarget({ ...retryPoint, id: 449643 }, missing)).toBeUndefined();
    expect(retryTarget({ ...retryPoint, size: 1 }, missing)).toBeUndefined();
    expect(retryTarget({ ...retryPoint, summary_version: 2402 }, missing)).toBeUndefined();
    const pooled = { ...retryPoint, id: 439998, size: 18945903, summary_version: 2401 };
    expect(retryTarget(pooled, fake('pooled'))).toBe('pooled');
    expect(retryTarget(pooled, fake('service'))).toBeUndefined();
    expect(retryTarget({ ...pooled, metrics: {} }, fake('pooled'))).toBeUndefined();
  });

  it('permits eight controls only for internal count evidence, never writes an unverified control', async () => {
    for (const id of [439287, 439288, 446731, 446732, 449466, 449472, 449474, 449475]) {
      const point = { ...retryPoint, id, disagg: false, metrics: {} };
      expect(retryTarget(point, fake('aggregate'))).toBe('evidence');
      expect(
        retryTarget(
          { ...point, metrics: { server_trace_identity_mismatch: 1 } },
          fake('aggregate'),
        ),
      ).toBeUndefined();
    }
    const point = { ...retryPoint, id: 446732, disagg: false, metrics: {} };
    const change = await rebuild(
      point,
      blob,
      null,
      () =>
        Promise.resolve({
          ...newChart(),
          scope: 'aggregate',
          meta: fake('aggregate').trace.meta,
          kvCachePoolTokens: null,
        } as TraceServerMetrics),
      new ReviewProgress(),
      true,
    );
    expect(change.diagnostic).toBe(true);
    expect(change.patch).toEqual({});
    expect(change.evidence.slice(-6)).toEqual([100, 100, 100, 20, 100, 20]);
    let opened = false;
    const db = {
      begin: () => {
        opened = true;
      },
    } as unknown as Sql;
    await expect(apply(db, settings, point, change)).rejects.toThrow();
    expect(opened).toBe(false);
  });
  it('requires named stale, verified aggregate control, or verified pooled split', () => {
    const missing = { trace: null, path: 'stale_or_missing_chart' };
    expect(chartTarget(input, missing)).toBe('stale');
    expect(chartTarget({ ...input, id: 449616 }, missing)).toBeUndefined();
    expect(chartTarget(input, fake('aggregate'))).toBeUndefined();
    expect(chartTarget({ ...input, id: 442431 }, fake('aggregate'))).toBe('aggregate');
    for (const id of [437314, 439287, 439288, 443210, 449475]) {
      expect(chartTarget({ ...input, id }, fake('aggregate'))).toBe('aggregate');
      expect(
        chartTarget(
          { ...input, id, metrics: { ...input.metrics, server_trace_identity_mismatch: 1 } },
          fake('aggregate'),
        ),
      ).toBeUndefined();
    }
    expect(chartTarget({ ...input, id: 439289 }, fake('aggregate'))).toBeUndefined();
    expect(chartTarget({ ...input, id: 449458, metrics: {} }, fake('aggregate'))).toBeUndefined();
    const split = { ...input, id: 448878, disagg: true };
    expect(chartTarget(split, fake('pooled'))).toBe('pooled');
    expect(chartTarget(split, fake('service'))).toBeUndefined();
    expect(
      chartTarget(
        { ...split, metrics: { ...input.metrics, total_prompt_tokens: 1000 } },
        fake('pooled'),
      ),
    ).toBeUndefined();
    expect(
      chartTarget(
        { ...split, metrics: { ...input.metrics, server_trace_identity_mismatch: 1 } },
        fake('pooled'),
      ),
    ).toBeUndefined();
    for (const id of [
      ...Array.from({ length: 9 }, (_, i) => 445233 + i),
      ...Array.from({ length: 5 }, (_, i) => 447345 + i),
    ])
      expect(chartTarget({ ...split, id }, fake('pooled'))).toBeUndefined();
  });

  it('replays a stale chart once through the real read projection and checks the write transaction', async () => {
    const queries: string[] = [];
    let summary: Buffer | undefined;
    let branch = 'wrong';
    let exact = false;
    const tx = ((strings: TemplateStringsArray, ...values: unknown[]) => {
      const q = strings.join('?');
      queries.push(q);
      if (q.includes('as summary_gz'))
        return Promise.resolve([
          {
            ...input,
            has_blob: true,
            trace_replay_id: 2,
            server_evidence: input.metrics,
            kv_cache_pool_tokens: null,
            summary_gz: summary?.toString('base64') ?? null,
          },
        ]);
      if (q.includes('a.xmin::text revision'))
        return Promise.resolve([
          {
            ...input,
            replay: '2',
            revision: '123',
            benchmark_revision: '42',
            config_revision: '30',
            size: blob.length,
            stats_version: STATS_VERSION,
          },
        ]);
      if (q.includes('as prior'))
        return Promise.resolve([{ prior: { startNs: 0, kvCacheUsage: [{ t: 0, value: 0.6 }] } }]);
      if (q.includes('as size')) return Promise.resolve([{ size: blob.length }]);
      if (q.includes('substring(')) return Promise.resolve([{ data: blob }]);
      if (q.includes('transaction_read_only'))
        return Promise.resolve([{ db: 'neondb', br: branch, ep: 'review', ro: 'off' }]);
      if (q.includes('update agentic_trace_replay')) {
        expect(q).toContain('jsonb_typeof(a.chart_series)');
        expect(q).toContain('a.xmin::text');
        expect(q).toContain('b.xmin::text');
        expect(JSON.parse(values[0] as string).prefillTps[0].value).toBe(100);
        summary = values[1] as Buffer;
        return Promise.resolve([{ valid: true, patched: true, exact_summary: exact }]);
      }
      if (q.includes('statement_timeout')) return Promise.resolve([]);
      throw new Error('unexpected query');
    }) as unknown as TransactionSql;
    const item = await snapshot(tx, input.id);
    if (!item || 'hold' in item) throw new Error('missing candidate');
    const change = await rebuild(item.point, item.blob, item.previous, item.project);
    expect(change.view.kvCacheUsage).toEqual([{ t: 0, value: 0.6 }]);
    expect(change.patch).toMatchObject({ kvCacheUtil: { n: 1, mean: 0.8 } });
    expect(Object.keys(change.patch)).toEqual(['kvCacheUtil']);
    expect(queries.filter((q) => q.includes('substring('))).toHaveLength(1);
    const sql = { begin: (fn: (t: TransactionSql) => Promise<void>) => fn(tx) } as unknown as Sql;
    const progress = new ReviewProgress();
    await expect(apply(sql, settings, item.point, change, progress)).rejects.toThrow();
    expect(progress.stage).toBe('write_session');
    expect(queries.some((q) => q.includes('update '))).toBe(false);
    branch = 'child';
    await expect(apply(sql, settings, item.point, change, progress)).rejects.toThrow();
    expect(progress.stage).toBe('summary_bytes');
    expect(queries.filter((q) => q.includes('as summary_gz'))).toHaveLength(1);
    exact = true;
    await apply(sql, settings, item.point, change);
    expect(queries.filter((q) => q.includes('update '))).toHaveLength(2);
    expect(queries.some((q) => q.includes('update benchmark_results'))).toBe(false);
  });

  it('only publishes a measured scoped prefix, retaining provenance on untouched statistics', () => {
    const stats = { prefixCacheHitRate: { mean: 0.8, n: 1 } } as Parameters<typeof statsPatch>[1];
    const view = {
      scope: 'pooled',
      meta: { server_cache_available: true, disagg: true, framework: 'vllm' },
      prefixCacheHitRate: [{ t: 0, value: 0.8 }],
      kvCacheUsage: [],
    } as unknown as TraceServerMetrics;
    const old = { startNs: 1, endNs: 2, prefixCacheHitRate: true, kvCacheUtil: true } as const;
    expect(statsPatch(STATS_VERSION, stats, view, old)).toEqual({ serverChartWindow: old });
    expect(statsPatch(STATS_VERSION, stats, { ...view, scope: 'frontend' }, old)).toEqual({
      prefixCacheHitRate: stats.prefixCacheHitRate,
      serverPrefixScope: 'frontend',
      serverChartWindow: { startNs: 1, endNs: 2, kvCacheUtil: true },
    });
    expect(statsPatch(STATS_VERSION - 1, stats, view, old)).toEqual({});
  });
});
