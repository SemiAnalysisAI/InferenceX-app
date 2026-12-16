import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';
import { scopeChartSources } from './chart-source-scope';

import {
  computeChartData,
  computeChartDataFromMetricPhases,
  type MetricsMap,
  type RawSeries,
} from './compute-chart-series';

function counter(
  endpoint_url: string,
  rate: number,
  labels: Record<string, string> = {},
  start = 0,
): RawSeries {
  return {
    endpoint_url,
    labels,
    timeslices: [{ start_ns: start * 1e9, end_ns: (start + 1) * 1e9, rate }],
  };
}

const metric = (...series: RawSeries[]) => ({ series });
it('preserves historical aggregate grouping without usable endpoint roles', () => {
  const raw = { 'vllm:prompt_tokens': metric(counter('a', 100)) };
  expect(scopeChartSources(raw, { framework: 'vllm', endpointRoles: {} }).metrics).toBe(raw);
  expect(
    scopeChartSources(raw, { framework: 'vllm', endpointRoles: { a: 'unknown' } }).metrics,
  ).toBe(raw);
});
const point = (value: number) => [{ t: 0, value }];
const pd = {
  framework: 'dynamo-vllm',
  disagg: true,
  clientPromptTokens: 100,
  clientGenerationTokens: 50,
};
const p = { dynamo_component: 'prefill', worker_id: 'p' };
const d = { dynamo_component: 'backend', worker_id: 'd' };
const workerData = (): MetricsMap => ({
  'vllm:prompt_tokens': metric(counter('p:1', 100, p), counter('d:1', 100, d)),
  'vllm:generation_tokens': metric(counter('p:1', 1, p), counter('d:1', 50, d)),
  'vllm:prompt_tokens_by_source': metric(
    counter('p:1', 28, { ...p, source: 'local_cache_hit' }),
    counter('p:1', 68, { ...p, source: 'external_kv_transfer' }),
    counter('p:1', 4, { ...p, source: 'local_compute' }),
    counter('d:1', 2, { ...d, source: 'local_cache_hit' }),
    counter('d:1', 97, { ...d, source: 'external_kv_transfer' }),
    counter('d:1', 1, { ...d, source: 'local_compute' }),
  ),
});

describe('logical chart scope and physical worker diagnostics', () => {
  it('excludes decode local work and transferred KV from P, including URL aliases (#5617, 448878)', () => {
    const metrics = workerData();
    metrics['vllm:kv_cache_usage_perc'] = metric(
      { endpoint_url: 'p:1', timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 0.6 }] },
      { endpoint_url: 'd:1', timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 0.4 }] },
      { endpoint_url: 'empty:1', labels: { dynamo_component: 'prefill' }, timeslices: [] },
    );
    metrics['vllm:prefix_cache_hits'] = metric(counter('p:1', 96, p));
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {}, pd);
    expect(series.serviceSource).toBe('workers');
    expect(series.prefillTps).toEqual(point(100));
    expect(series.decodeTps).toEqual(point(50));
    expect(series.prefixCacheHitRate).toEqual(point(0.28));
    expect(series.promptTokensBySource).toEqual({
      local_cache_hit: point(28),
      local_compute: point(4),
      external_kv_transfer: point(68),
    });
    expect(promptTokenTotals).toEqual({
      prompt: 100,
      prefixCacheHits: 28,
      bySource: { local_cache_hit: 28, local_compute: 4, external_kv_transfer: 68 },
    });
    expect(series.metricSources.map((s) => s.source.workerId)).toEqual(['p', 'd']);
    expect(series.metricSources[0]?.kvCacheUsage).toEqual(point(0.6));
    expect(series.metricSources[0]?.generationTps).toEqual(point(1));
    expect(series.metricSources[1]?.promptTokensBySource).toEqual({
      local_cache_hit: point(2),
      local_compute: point(1),
      external_kv_transfer: point(97),
    });
  });

  it('uses a populated decode histogram, not worker ports or equal engine ranks (448910)', async () => {
    const metrics = {
      'vllm:request_decode_time_seconds': metric(
        { endpoint_url: 'a:1', stats: { count: 8, sum: 0 } },
        { endpoint_url: 'b:1', stats: { count: 8, sum: 0 } },
        { endpoint_url: 'c:1', stats: { count: 8, sum: 7 } },
        { endpoint_url: 'missing:1', stats: { count: 0, sum: 0 } },
      ),
      'vllm:prompt_tokens': metric(
        ...['a:1', 'b:1', 'c:1', 'missing:1'].map((url, i) =>
          counter(url, i < 2 ? 50 : 100, { engine: '0' }),
        ),
      ),
      'vllm:generation_tokens': metric(counter('c:1', 50)),
    };
    const data = await computeChartData(gzipSync(JSON.stringify({ metrics })), {
      ...pd,
      framework: 'vllm',
    });
    expect(data?.series.prefillTps).toEqual(point(100));
    expect(data?.series.metricSources.map((s) => s.source.role)).toEqual([
      'prefill',
      'prefill',
      'decode',
      'unknown',
    ]);
    expect(data?.promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(data?.series.promptTokensBySource).toEqual({});
  });

  it('prefers deployment metadata over a mirrored upstream role on a router', () => {
    const metrics = workerData();
    metrics['vllm:prompt_tokens']!.series!.push(counter('http://router:1/metrics', 100, p));
    const { series } = computeChartDataFromMetricPhases(
      metrics,
      {},
      { ...pd, endpointRoles: { 'router:1': 'router' } },
    );
    expect(series.prefillTps).toEqual(point(100));
    expect(series.metricSources.map((s) => s.source.role)).toEqual(['router', 'prefill', 'decode']);
  });

  it('does not treat an absent P worker hit counter as measured zero', () => {
    const metrics = workerData();
    metrics['vllm:prompt_tokens']!.series!.push(counter('p2:1', 100, { ...p, worker_id: 'p2' }));
    const result = computeChartDataFromMetricPhases(
      metrics,
      {},
      { ...pd, clientPromptTokens: 200 },
    );
    expect(result.series.prefillTps).toEqual(point(200));
    expect(result.series.prefixCacheHitRate).toEqual([]);
    expect(result.series.prefixCacheHitsTps).toEqual([]);
    expect(result.promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(result.series.metricSources[0]?.prefixCacheHitRate).toEqual(point(0.28));
  });

  it('checks both frontend axes against profiling counts, not warmup; partial workers stay inspectable', () => {
    const metrics = workerData();
    const frontend = (input: number, output: number, start = 0) => ({
      dynamo_frontend_input_sequence_tokens: metric(counter('f:1', input, {}, start)),
      dynamo_frontend_output_tokens: metric(counter('f:1', output, {}, start)),
    });
    Object.assign(metrics, frontend(102, 12));
    const bad = computeChartDataFromMetricPhases(metrics, {}, pd).series;
    expect(bad.serviceSource).toBe('workers');
    expect(bad.prefillTps).toEqual(point(100));
    expect(bad.decodeTps).toEqual(point(50));
    Object.assign(metrics, frontend(102, 51));
    metrics['vllm:prompt_tokens'] = metric(counter('p:1', 52, p), counter('d:1', 25, d));
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      metrics,
      frontend(1000, 500, -1),
      pd,
    );
    expect(series.serviceSource).toBe('frontend');
    expect(series.prefillTps).toEqual([
      { t: 0, value: 1000 },
      { t: 1, value: 102 },
    ]);
    expect(series.decodeTps).toEqual([
      { t: 0, value: 500 },
      { t: 1, value: 51 },
    ]);
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(series.promptTokensBySource).toEqual({});
    expect(promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(series.metricSources[0]?.promptTps).toEqual([{ t: 1, value: 52 }]);
  });

  it('keeps both positive ATOM markers ambiguous without independent coverage (448025)', () => {
    const metrics = {
      'atom:prefill_batch_tokens': metric(
        { endpoint_url: 'p', stats: { count: 8270 } },
        { endpoint_url: 'd', stats: { count: 25 } },
      ),
      'atom:prompt_tokens': metric(counter('p', 100), counter('d', 100)),
      'atom:prefix_cache_cached_tokens': metric(counter('p', 20), counter('d', 90)),
      'atom:prefix_cache_full_tokens': metric(counter('p', 110), counter('d', 100)),
      'atom:generation_tokens': metric(counter('p', 1), counter('d', 49)),
    };
    const context = { framework: 'mooncake-atom', disagg: true };
    const unknown = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(unknown.series.serviceSource).toBeUndefined();
    expect(unknown.series.metricSources.map((s) => s.source.role)).toEqual(['unknown', 'unknown']);
    expect(unknown.promptTokenTotals.cacheEvidenceMissing).toBe(true);
    const measured = computeChartDataFromMetricPhases(metrics, {}, { ...pd, ...context });
    expect(measured.series.prefillTps).toEqual(point(100));
    expect(measured.series.decodeTps).toEqual(point(49));
    expect(measured.promptTokenTotals.prompt).toBe(110);
    expect(measured.promptTokenTotals.prefixCacheHits).toBe(20);
    expect(measured.series.metricSources[1]?.promptTps).toEqual(point(100));
  });

  it('avoids summing identical TRT generation mirrors only with independent coverage (446727)', () => {
    const metrics = {
      trtllm_generation_tokens: metric(counter('127.0.0.1:1', 571112), counter('worker:1', 571112)),
    };
    const read = (clientGenerationTokens: number) =>
      computeChartDataFromMetricPhases(
        metrics,
        {},
        {
          framework: 'trt',
          clientGenerationTokens,
        },
      ).series.decodeTps;
    expect(read(571112)).toEqual(point(571112));
    expect(read(1142224)).toEqual(point(1142224));
  });

  it('does not equate TRT misses with all prompts, or missing hits with zero', () => {
    const misses = {
      trtllm_prefill_batch_tokens: metric({
        endpoint_url: 'worker',
        timeslices: [{ start_ns: 0, end_ns: 1e9, sum: 30 }],
      }),
    };
    const result = computeChartDataFromMetricPhases(misses, {}, { framework: 'trt' });
    expect(result.series.prefillTps).toEqual([]);
    expect(result.series.prefixCacheHitRate).toEqual([]);
    expect(result.series.promptTokensBySource).toEqual({ 'compute (miss)': point(30) });
    expect(result.promptTokenTotals.cacheEvidenceMissing).toBe(true);
    const measured = computeChartDataFromMetricPhases(
      { ...misses, trtllm_prompt_cached_tokens: metric(counter('worker', 0)) },
      {},
      { framework: 'trt' },
    );
    expect(measured.series.prefillTps).toEqual(point(30));
    expect(measured.series.prefixCacheHitRate).toEqual(point(0));
    expect(measured.promptTokenTotals.bySource).toEqual({ 'cache hit (HBM)': 0 });
  });

  it('does not add a SGLang total to its components or infer CPU hits from storage', () => {
    const metrics = {
      'sglang:prompt_tokens': metric(counter('s', 100)),
      'sglang:cached_tokens': metric(
        counter('s', 0, { cache_source: 'device' }),
        counter('s', 40, { cache_source: 'storage' }),
        counter('s', 40, { cache_source: 'total' }),
      ),
    };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {});
    expect(series.prefixCacheHitRate).toEqual(point(0));
    expect(promptTokenTotals.bySource).toEqual({ 'cache hit (HBM)': 0, 'cache hit (storage)': 40 });
  });
});

const histogram = (sum: number): RawSeries => ({
  endpoint_url: 'frontend',
  timeslices: [{ start_ns: 0, end_ns: 1e9, sum }],
});
const tier = (cache_tier: string, rate: number, cache_level = '0') =>
  counter('p', rate, { ...p, cache_tier, cache_level });
const trt = (): MetricsMap => ({
  dynamo_frontend_input_sequence_tokens: metric(histogram(100)),
  dynamo_frontend_cached_tokens: metric(histogram(95)),
  dynamo_frontend_output_tokens: metric(counter('frontend', 50)),
  trtllm_prompt_cached_tokens: metric(counter('p', 0, p)),
  trtllm_prompt_cache_hit_tokens_total: metric(
    tier('gpu', 80),
    tier('gpu', 10, '1'),
    tier('host', 4, '2'),
    tier('remote', 1, '3'),
    counter('d', 100, { ...d, cache_tier: 'gpu' }),
  ),
});
describe('TRT tier validation', () => {
  const context = { ...pd, framework: 'dynamo-trt' };
  it('uses matched profiling tiers over a stale zero, excluding decode and remote from host (448587)', async () => {
    const result = await computeChartData(gzipSync(JSON.stringify({ metrics: trt() })), context);
    expect(result?.series.serviceSource).toBe('frontend');
    expect(result?.series.prefillTps).toEqual(point(100));
    expect(result?.series.prefixCacheHitsTps).toEqual(point(90));
    expect(result?.series.prefixCacheHitRate).toEqual(point(0.9));
    expect(result?.series.promptTokensBySource).toEqual({
      'cache hit (HBM)': point(90),
      'cache hit (CPU offload)': point(4),
      'cache hit (remote)': point(1),
      'compute (miss)': point(5),
    });
    expect(result?.promptTokenTotals.bySource).toEqual({
      'cache hit (HBM)': 90,
      'cache hit (CPU offload)': 4,
      'cache hit (remote)': 1,
    });
    expect(result?.promptTokenTotals.cacheEvidenceMissing).toBeUndefined();
  });

  it('accepts a corroborated worker token pair but never adds duplicate family spellings', () => {
    const levels = metric(tier('gpu', 65), tier('connector', 5));
    const metrics = {
      trtllm_prompt_cache_hit_tokens: levels,
      trtllm_prompt_cache_hit_tokens_total: levels,
      trtllm_prompt_tokens: metric(counter('p', 100, p)),
      trtllm_prompt_cached_tokens: metric(counter('p', 71, p)),
    };
    const result = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(result.series.prefixCacheHitRate).toEqual(point(0.65));
    expect(result.promptTokenTotals.bySource).toEqual({
      'cache hit (HBM)': 65,
      'cache hit (connector)': 5,
    });
  });

  it.each(['short output', 'mismatched cache', 'offset windows', 'absent denominator'])(
    'withholds tier claims with %s',
    (scenario) => {
      const metrics = trt();
      if (scenario === 'short output')
        metrics.dynamo_frontend_output_tokens = metric(counter('frontend', 15));
      if (scenario === 'mismatched cache')
        metrics.dynamo_frontend_cached_tokens = metric(histogram(93));
      if (scenario === 'offset windows')
        metrics.dynamo_frontend_cached_tokens = metric(counter('frontend', 95, {}, 0.03));
      if (scenario === 'absent denominator') delete metrics.dynamo_frontend_input_sequence_tokens;
      const result = computeChartDataFromMetricPhases(metrics, {}, context);
      expect(result.series.prefixCacheHitRate).toEqual([]);
      expect(result.series.promptTokensBySource).toEqual({});
      expect(result.promptTokenTotals.cacheEvidenceMissing).toBe(true);
    },
  );

  it('keeps raw ATOM mesh aliases and LMCache distinct from CPU', async () => {
    const metrics = {
      atom_prompt_tokens_total: metric(counter('p', 100), counter('d', 100)),
      atom_prefix_cache_full_tokens_total: metric(counter('p', 100), counter('d', 100)),
      atom_prefix_cache_cached_tokens_total: metric(counter('p', 50), counter('d', 90)),
      atom_prefix_cache_offload_tokens_total: metric(counter('p', 20)),
      atom_prefill_batch_tokens: metric(
        { endpoint_url: 'p', stats: { count: 100 } },
        { endpoint_url: 'd', stats: { count: 0 } },
      ),
    };
    const result = await computeChartData(gzipSync(JSON.stringify({ metrics })), {
      framework: 'mooncake-atom',
      disagg: true,
    });
    expect(result?.series.promptTokensBySource['cache hit (LMCache)']).toEqual(point(20));
    expect(result?.promptTokenTotals.bySource).toEqual({
      'cache hit (HBM)': 50,
      'cache hit (LMCache)': 20,
    });
  });
});
