import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'bun:test';
import type { TransactionSql } from 'postgres';
import { STATS_VERSION } from './etl/compute-aggregate-stats';
import type { Sql } from './etl/db-utils';
import type { TraceServerMetrics } from './queries/trace-server-metrics';
import { apply, chartTarget, rebuild, snapshot, statsPatch } from './review-agentx-charts';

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

describe('isolated chart review', () => {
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
        return Promise.resolve([{ valid: true, patched: true, exact_summary: true }]);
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
    await expect(apply(sql, settings, item.point, change)).rejects.toThrow();
    expect(queries.some((q) => q.includes('update '))).toBe(false);
    branch = 'child';
    await apply(sql, settings, item.point, change);
    expect(queries.filter((q) => q.includes('update '))).toHaveLength(1);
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
