import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';
import { deriveAgentxCounters } from './agentx-counters';
import { scopeChartSources } from './chart-source-scope';
import {
  decodeChartSeriesSummary,
  encodeChartSeriesSummary,
  projectTraceServerMetrics,
} from './chart-series-summary';
import { cacheHitRatesFromPromptTokenTotals } from './trace-replay-ingest';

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
const engine = (endpoint: string, value: number) => ({
  endpoint_url: endpoint,
  labels: { dp_rank: '0' },
  timeslices: [value, 0].map((rate, i) => ({
    start_ns: i * 1e9,
    end_ns: (i + 1) * 1e9,
    rate,
    avg: rate,
  })),
});
it('preserves historical aggregate grouping without usable endpoint roles', () => {
  const raw = { 'vllm:prompt_tokens': metric(counter('a', 100)) };
  expect(scopeChartSources(raw, { framework: 'vllm', endpointRoles: {} }).metrics).toBe(raw);
  expect(
    scopeChartSources(raw, { framework: 'vllm', endpointRoles: { a: 'unknown' } }).metrics,
  ).toBe(raw);
});
const point = (value: number) => [{ t: 0, value }];

it('counts independent ports sharing local ranks without guessing from close rates', () => {
  const labels = { engine: '0', dp_rank: '0' };
  for (const other of [100, 104]) {
    const csv = Buffer.from(`Endpoint,Type,Metric,total,engine,dp_rank
A,counter,vllm:prompt_tokens,100,0,0
B,counter,vllm:prompt_tokens,${other},0,0`);
    const input = deriveAgentxCounters({ framework: 'vllm', disagg: false, csv });
    const raw = {
      'vllm:prompt_tokens': metric(counter('A', 100, labels), counter('B', other, labels)),
    };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(raw, {}, {});
    expect(input.total_prompt_tokens).toBe(100 + other);
    expect(promptTokenTotals.prompt).toBe(input.total_prompt_tokens);
    expect(series.prefillTps).toEqual(point(100 + other));
  }
});

it('does not merge local ports whose equal means conceal different observations', () => {
  const labels = { engine: '0' };
  const port = (endpoint_url: string, rates: number[]) => ({
    endpoint_url,
    labels,
    timeslices: rates.map((rate, i) => ({ start_ns: i * 1e9, end_ns: (i + 1) * 1e9, rate })),
  });
  const total = (rates: number[]) =>
    computeChartDataFromMetricPhases(
      {
        'vllm:prompt_tokens': metric(port('localhost:1', [90, 110]), port('localhost:2', rates)),
      },
      {},
      {},
    ).promptTokenTotals.prompt;
  expect(total([110, 90])).toBe(400);
  expect(total([90, 110])).toBe(200);
});

function loopbackPhase(ports: number[], warmup = false, generation = false): MetricsMap {
  const family = (base: number, source?: string) =>
    metric(
      ...ports.flatMap((port) =>
        (port === 1 ? [0, 1] : [1, 0]).map((id) => ({
          endpoint_url: `localhost:${port}`,
          labels: { engine: String(id), ...(source ? { source } : {}) },
          timeslices: (warmup ? [-1] : [0, 1]).map((i) => ({
            start_ns: i * 1e9,
            end_ns: (i + 1) * 1e9,
            rate: base * (id + 2 + i),
          })),
        })),
      ),
    );
  if (generation) return { 'vllm:generation_tokens': family(10) };
  return {
    'vllm:prompt_tokens': family(10),
    'vllm:prefix_cache_hits': family(4),
    'vllm:prefix_cache_queries': family(10),
    'vllm:prompt_tokens_by_source': metric(
      ...family(4, 'local_cache_hit').series,
      ...family(6, 'local_compute').series,
    ),
  };
}
const loopbackChart = (ports: number[]) =>
  computeChartDataFromMetricPhases(loopbackPhase(ports), loopbackPhase(ports, true), {});
const loopbackDecode = (ports: number[]) =>
  computeChartDataFromMetricPhases(loopbackPhase(ports, false, true), {}, {}).series.decodeTps;

describe('clientless vLLM loopback copies', () => {
  it('matches a single port across engines, phases and cache families', () => {
    const one = loopbackChart([1]);
    expect(one.promptTokenTotals.prompt).toBe(120);
    expect(one.promptTokenTotals.prefixCacheHits).toBe(48);
    expect(one.promptTokenTotals.bySource.local_cache_hit).toBe(48);
    expect(loopbackChart([2, 1])).toEqual(one);
  });
  it('matches a single port when only generation is exported', () => {
    expect(loopbackDecode([1])).toHaveLength(2);
    expect(loopbackDecode([1, 2])).toEqual(loopbackDecode([1]));
  });
  it('counts one short warmup when the first profiling port was absent', () => {
    const profile = loopbackPhase([1, 2, 3]);
    const result = computeChartDataFromMetricPhases(profile, loopbackPhase([2, 3], true), {});
    expect(result).toEqual(loopbackChart([1]));
  });
  it('holds conflicting cache evidence without dropping prompt throughput', () => {
    const raw = loopbackPhase([1, 2]);
    raw['vllm:prefix_cache_hits']!.series![2]!.timeslices![0]!.rate = 99;
    const result = computeChartDataFromMetricPhases(raw, {}, {});
    expect(result.promptTokenTotals.prompt).toBe(120);
    expect(result.promptTokenTotals.mirrorCacheHeld).toBe(true);
    expect(result.series.prefixCacheHitsTps).toEqual([]);
  });
});

it('compares aggregate mirror cache deltas even without exported summary totals', () => {
  const context = { clientPromptTokens: 1000, clientGenerationTokens: 100 };
  for (const [a, b] of [
    [200, 800],
    [800, 200],
  ] as const) {
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      {
        'vllm:prompt_tokens': metric(counter('a', 1000), counter('b', 1000)),
        'vllm:generation_tokens': metric(counter('a', 100), counter('b', 100)),
        'vllm:prefix_cache_hits': metric(counter('a', a), counter('b', b)),
      },
      {},
      context,
    );
    expect(series.prefillTps).toEqual(point(1000));
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(promptTokenTotals.mirrorCacheHeld).toBe(true);
  }
});

it('withholds the aggregate when the router hint would remove a possible worker', () => {
  const data = computeChartDataFromMetricPhases(
    {
      'sglang:prompt_tokens': metric(
        counter('w1:6100', 960),
        counter('http://w2:6100/metrics', 40),
      ),
      'sglang:generation_tokens': metric(
        counter('w1:6100', 96),
        counter('http://w2:6100/metrics', 4),
      ),
    },
    {},
    {
      framework: 'sglang',
      clientPromptTokens: 1000,
      clientGenerationTokens: 100,
      endpointRoles: { ' W2.:6100 ': 'router' },
    },
  );
  expect(data.promptTokenTotals.mirrorsUnresolved).toBe(true);
  expect(data.series.prefillTps).toEqual([]);
  expect(data.series.decodeTps).toEqual([]);
});

describe('aggregate port re-exporting two direct engines (#449475)', () => {
  const endpoints = ['d0:6100', 'd1:6100', 'p:8000', 'p:8000'];
  const copied = (rates: number[], start = 0) =>
    metric(
      ...rates.map((rate, i) => ({
        ...counter(endpoints[i]!, rate, { engine: String(i % 2) }, start),
        stats: { total: rate },
      })),
    );
  const exportRows = (start = 0) => ({
    'vllm:prompt_tokens': copied([600, 400, 520, 360], start),
    'vllm:generation_tokens': copied([70, 60, 65, 50], start),
    'vllm:prefix_cache_hits': copied([300, 100, 208, 144], start),
    'vllm:prefix_cache_queries': copied([600, 400, 520, 360], start),
  });
  const context = {
    framework: 'vllm',
    disagg: false,
    clientPromptTokens: 1000,
    clientGenerationTokens: 130,
  };
  it('keeps only direct observations for both phases and counts profiling deltas only', () => {
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      exportRows(1),
      exportRows(),
      context,
    );
    expect(series.prefillTps.map((p) => p.value)).toEqual([1000, 1000]);
    expect(series.decodeTps.map((p) => p.value)).toEqual([130, 130]);
    expect(series.prefixCacheHitRate.map((p) => p.value)).toEqual([0.4, 0.4]);
    expect(promptTokenTotals.prompt).toBe(1000);
    expect(promptTokenTotals.mirrorsUnresolved).toBeUndefined();
  });
  it('withholds the pair when independent coverage is missing or off by 6%, keeping physical diagnostics', () => {
    for (const input of [
      {},
      { framework: 'vllm' },
      { clientPromptTokens: 1000 },
      { clientGenerationTokens: 130 },
      { ...context, clientPromptTokens: 1060 },
      { ...context, clientGenerationTokens: 138 },
    ]) {
      const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
        exportRows(1),
        exportRows(),
        input,
      );
      expect(promptTokenTotals).toEqual({
        prompt: 0,
        prefixCacheHits: 0,
        bySource: {},
        cacheEvidenceMissing: true,
        mirrorsUnresolved: true,
      });
      expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toBeNull();
      const empty = {
        prefillTps: [],
        decodeTps: [],
        prefixCacheHitRate: [],
        prefixCacheHitsTps: [],
        promptTokensBySource: {},
      };
      expect(series).toMatchObject(empty);
      expect(series.metricSources.map((w) => w.promptTps.at(-1)?.value)).toEqual([600, 400, 880]);
      expect(series.metricSources.map((w) => w.generationTps.at(-1)?.value)).toEqual([70, 60, 115]);
      const summary = decodeChartSeriesSummary(encodeChartSeriesSummary(JSON.stringify(series)));
      const view = projectTraceServerMetrics(summary, series.metricSources, {
        ...context,
        server_counter_status: 'verified',
        server_cache_available: true,
      });
      expect(view).toMatchObject({ ...empty, scope: 'aggregate' });
      expect(view.metricSources).toHaveLength(3);
    }
  });
  it('requires measured deltas, not just a matching exported total', () => {
    const raw = exportRows();
    raw['vllm:prompt_tokens'].series[0]!.timeslices![0]!.rate = 500;
    const data = computeChartDataFromMetricPhases(raw, {}, context);
    expect(data.promptTokenTotals.mirrorsUnresolved).toBe(true);
    expect(data.series.prefillTps).toEqual([]);
  });
  it('keeps a verified pair but not an inconsistent copy of the cache measurement', () => {
    const raw = { ...exportRows(), 'vllm:prefix_cache_hits': copied([300, 100, 250, 90]) };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(raw, {}, context);
    expect(series.prefillTps).toEqual(point(1000));
    expect(series.decodeTps).toEqual(point(130));
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(promptTokenTotals.prompt).toBe(1000);
    expect(promptTokenTotals.mirrorCacheHeld).toBe(true);
    expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toBeNull();
  });
  it('does not merge equal local ranks when both axes establish independent workers', () => {
    const { series } = computeChartDataFromMetricPhases(
      exportRows(),
      {},
      { clientPromptTokens: 1880, clientGenerationTokens: 245 },
    );
    expect(series.prefillTps).toEqual(point(1880));
    expect(series.decodeTps).toEqual(point(245));
  });
});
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

const splitPorts = (bootstrap = 1, copyHits = 40): MetricsMap => {
  const front = { engine_type: 'prefill', engine: '0' };
  const back = { engine_type: 'decode', engine: '0' };
  const pair = (first: number, copy = first) => [
    counter('http://192.0.2.1:8001/metrics', first, front),
    counter('http://192.0.2.1:8002/metrics', copy, front),
  ];
  return {
    'vllm:prompt_tokens': metric(...pair(100), counter('d', 100, back)),
    'vllm:generation_tokens': metric(...pair(1, bootstrap), counter('d', 50, back)),
    'vllm:prefix_cache_hits': metric(...pair(40, copyHits)),
    'vllm:prefix_cache_queries': metric(...pair(100)),
  };
};

describe('logical chart scope and physical worker diagnostics', () => {
  it('matches CSV on two mirrored prefill ports, keeping diagnostics and hiding addresses', () => {
    const raw = splitPorts();
    const csv = Buffer.from(
      [
        'Endpoint,Type,Metric,total,engine_type,engine',
        ...Object.entries(raw).flatMap(([name, family]) =>
          family.series!.map((row) =>
            [
              row.endpoint_url,
              'counter',
              name,
              row.timeslices![0].rate,
              row.labels!.engine_type,
              '0',
            ].join(','),
          ),
        ),
      ].join('\n'),
    );
    const counters = deriveAgentxCounters({ ...pd, csv });
    expect(counters.total_prompt_tokens).toBe(100);
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(raw, {}, pd);
    expect(promptTokenTotals.prompt).toBe(counters.total_prompt_tokens);
    expect(series.prefillTps).toEqual(point(100));
    expect(series.decodeTps).toEqual(point(50));
    expect(series.prefixCacheHitRate).toEqual(point(0.4));
    expect(series.metricSources.filter((s) => s.source.role === 'prefill')).toHaveLength(2);
    expect(JSON.stringify(series)).not.toContain('192.0.2.1');
  });

  it('retains both independent ports when their sum closes or the vectors disagree', () => {
    for (const clientPromptTokens of [200, undefined]) {
      const data = computeChartDataFromMetricPhases(
        splitPorts(),
        {},
        { ...pd, clientPromptTokens },
      );
      expect(data.series.prefillTps).toEqual(point(200));
    }
    const distinctWorkers = splitPorts();
    for (const family of Object.values(distinctWorkers)) {
      const copy = family.series![1];
      copy.labels = { ...copy.labels, worker_id: 'other' };
    }
    const siblingIds = splitPorts();
    siblingIds['vllm:kv_cache_usage_perc'] = metric(
      ...siblingIds['vllm:prompt_tokens']!.series!.slice(0, 2).map((row, i) => ({
        endpoint_url: row.endpoint_url,
        labels: { worker_id: String(i) },
      })),
    );
    for (const raw of [splitPorts(2), distinctWorkers, siblingIds]) {
      const data = computeChartDataFromMetricPhases(raw, {}, pd);
      expect(data.promptTokenTotals.prompt).toBe(200);
      expect(data.series.prefillTps).toEqual([]);
    }
  });

  it('counts a mirrored decode once only when both client axes corroborate it', () => {
    const raw = splitPorts();
    for (const name of ['vllm:prompt_tokens', 'vllm:generation_tokens']) {
      const rows = raw[name]!.series!;
      rows.push({ ...rows[2], endpoint_url: 'd-copy' });
    }
    const data = computeChartDataFromMetricPhases(raw, {}, pd);
    expect(data.series.prefillTps).toEqual(point(100));
    expect(data.series.decodeTps).toEqual(point(50));
    expect(data.series.metricSources.filter((s) => s.source.role === 'decode')).toHaveLength(2);
    for (const clientGenerationTokens of [100, undefined]) {
      const independent = computeChartDataFromMetricPhases(
        raw,
        {},
        { ...pd, clientGenerationTokens },
      );
      expect(independent.series.decodeTps).toEqual(point(100));
    }
  });

  it('withholds conflicting reuse without bypassing independent split coverage', () => {
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      splitPorts(1, 39),
      {},
      {
        ...pd,
        clientGenerationTokens: 500,
      },
    );
    expect(series.prefillTps).toEqual(point(100));
    expect(series.decodeTps).toEqual([]);
    expect(series.serviceSource).toBe('workers');
    expect(promptTokenTotals.mirrorCacheHeld).toBe(true);
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(series.prefixCacheHitsTps).toEqual([]);
  });

  it('counts the first token once; decode transfer is not CPU reuse (#448907)', () => {
    const metrics = workerData();
    metrics['vllm:prompt_tokens_by_source'] = metric(
      counter('p:1', 96, { ...p, source: 'local_cache_hit' }),
      counter('p:1', 0, { ...p, source: 'external_kv_transfer' }),
      counter('p:1', 4, { ...p, source: 'local_compute' }),
      counter('d:1', 8, { ...d, source: 'external_kv_transfer' }),
    );
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {}, pd);
    expect(series.decodeTps).toEqual(point(50));
    expect(series.metricSources[0]?.generationTps).toEqual(point(1));
    expect(series.metricSources[1]?.promptTokensBySource.external_kv_transfer).toEqual(point(8));
    expect(promptTokenTotals.bySource).toEqual({
      local_cache_hit: 96,
      external_kv_transfer: 0,
      local_compute: 4,
    });
  });

  it('uses both validated frontend axes over a short D capture, otherwise omits D (#449621)', () => {
    const context = { ...pd, framework: 'dynamo-sglang', clientGenerationTokens: 1000 };
    const metrics = {
      'sglang:prompt_tokens': metric(counter('p', 100, p), counter('d', 12, d)),
      'sglang:generation_tokens': metric(counter('p', 1, p), counter('d', 124, d)),
      dynamo_frontend_input_sequence_tokens: metric(histogram(100)),
      dynamo_frontend_output_tokens: metric(counter('frontend', 1001)),
    };
    const { series } = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(series.serviceSource).toBe('frontend');
    expect(series.decodeTps).toEqual(point(1001));
    expect(series.metricSources.find((w) => w.source.role === 'decode')?.generationTps).toEqual(
      point(124),
    );
    metrics.dynamo_frontend_input_sequence_tokens = metric(histogram(12));
    expect(computeChartDataFromMetricPhases(metrics, {}, context).series.decodeTps).toEqual([]);
  });

  it('rejects impossible intervals per worker even when the aggregate would be in range', () => {
    const second = { ...p, worker_id: 'other' };
    const gauge = (avg: number) => ({
      endpoint_url: 'p',
      labels: p,
      timeslices: [{ start_ns: 0, end_ns: 1e9, avg }],
    });
    const metrics = {
      'vllm:prompt_tokens': metric(counter('p', 10, p), counter('other', 90, second)),
      'vllm:prefix_cache_hits': metric(counter('p', 11, p), counter('other', 45, second)),
      'sglang:hicache_host_used_tokens': metric(gauge(101)),
      'sglang:hicache_host_total_tokens': metric(gauge(100)),
      'vllm:kv_cache_usage_perc': metric(gauge(1.01)),
    };
    const { series } = computeChartDataFromMetricPhases(metrics, {}, pd);
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(series.metricSources.find((w) => w.source.workerId === 'p')?.prefixCacheHitRate).toEqual(
      [],
    );
    expect(
      series.metricSources.find((w) => w.source.workerId === 'other')?.prefixCacheHitRate,
    ).toEqual(point(0.5));
    expect(series.hostKvCacheUsage).toEqual([]);
    expect(series.kvCacheUsage).toEqual([]);
  });

  it('keeps TokenSpeed endpoint ranks distinct and validates both axes without trimming idle time (#449595)', () => {
    const context = { ...pd, framework: 'tokenspeed' };
    const metrics = {
      'tokenspeed:decode_prefix_prompt_tokens_total': metric(engine('d', 100)),
      'tokenspeed:prefix_prompt_tokens': metric(
        engine('p1', 50),
        engine('p2', 50),
        engine('d', 100),
      ),
      'tokenspeed:prefix_device_hit_tokens': metric(
        engine('p1', 10),
        engine('p2', 20),
        engine('d', 95),
      ),
      'tokenspeed:prompt_tokens': metric(engine('p1', 50), engine('p2', 50), engine('d', 100)),
      'tokenspeed:generation_tokens': metric(engine('d', 50)),
      'tokenspeed:kv_cache_usage_perc': metric(
        engine('p1', 0.41),
        engine('p2', 0.42),
        engine('d', 0.8),
      ),
      'tokenspeed:num_requests_running': metric(engine('p1', 3), engine('p2', 3)),
      'tokenspeed:num_requests_waiting': metric(engine('p1', 1), engine('p2', 1)),
    };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(series.tokenSpeedCoverageVerified).toBe(true);
    expect(series.serviceSource).toBe('workers');
    expect(series.metricSources.map((w) => w.source.role)).toEqual([
      'prefill',
      'prefill',
      'decode',
    ]);
    expect(series.metricSources[2]?.promptTps[0]?.value).toBe(100);
    expect(series.prefillTps).toEqual([...point(100), { t: 1, value: 0 }]);
    expect(series.prefixCacheHitRate).toEqual(point(0.3));
    expect(series.kvCacheUsageByEngine).toHaveLength(3);
    expect(series.queueDepth[0]).toEqual({ t: 0, running: 6, waiting: 2, total: 8 });
    expect(promptTokenTotals.prompt).toBe(100);
    for (const clientGenerationTokens of [undefined, 900]) {
      const partial = computeChartDataFromMetricPhases(
        metrics,
        {},
        { ...context, clientGenerationTokens },
      );
      expect(partial.series.tokenSpeedCoverageVerified).toBeUndefined();
    }
  });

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

  it('keeps ATOM warmup out of redacted worker coverage but rejects two profiling copies', () => {
    const endpoint = '***REDACTED***:6100';
    const context = { ...pd, framework: 'atom' };
    const phase = (start: number, ...outputs: number[]) => ({
      'atom:prompt_tokens': metric(counter(endpoint, 100, { engine_type: 'prefill' }, start)),
      'atom:generation_tokens': metric(
        counter(endpoint, 8, { engine_type: 'prefill' }, start),
        ...outputs.map((n) => counter(endpoint, n, { engine_type: 'decode' }, start)),
      ),
    });
    const profile = phase(1, 50);
    const warmup = phase(0, 12);
    const { series } = computeChartDataFromMetricPhases(profile, warmup, context);
    expect(series.decodeTps).toEqual([
      { t: 0, value: 12 },
      { t: 1, value: 50 },
    ]);
    expect(series.metricSources).toHaveLength(2);
    expect(series.metricSources[0]?.generationTps.map(({ value }) => value)).toEqual([8, 8]);
    // Averaging two indistinguishable workers would spuriously match the client.
    const collision = computeChartDataFromMetricPhases(phase(1, 45, 55), warmup, context);
    expect(collision.series.decodeTps).toEqual([]);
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
    expect(read(610000)).toEqual([]);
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
  it.each([
    ['frontend', 980506504, 930926854, 287000000],
    ['prefill', 17240660571, 15362581120, 2900000000],
  ] as const)(
    'rejects %s matched misses exceeding the entire profile (#448587, #449330)',
    (scope, input, hits, misses) => {
      const frontend = scope === 'frontend';
      const samples = (a: number, b: number) =>
        metric({
          endpoint_url: frontend ? 'frontend' : 'p',
          labels: frontend ? {} : p,
          timeslices: [a, b].map((delta, index) => ({
            start_ns: index * 1e9,
            end_ns: (index + 1) * 1e9,
            ...(frontend ? { sum: delta } : { total: delta, rate: delta }),
          })),
        });
      const metrics: MetricsMap = {
        trtllm_prompt_cache_hit_tokens_total: metric(tier('gpu', 5)),
        [frontend ? 'dynamo_frontend_input_sequence_tokens' : 'trtllm_prompt_tokens']: samples(
          input - 10,
          10,
        ),
        [frontend ? 'dynamo_frontend_cached_tokens' : 'trtllm_prompt_cached_tokens']: samples(
          input - 10 - misses,
          hits - input + 10 + misses,
        ),
      };
      if (frontend) metrics.dynamo_frontend_output_tokens = metric(counter('frontend', 50));
      const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
        metrics,
        {},
        { ...context, clientPromptTokens: input },
      );
      expect(series.prefillTps.length).toBeGreaterThan(0);
      expect(series.prefixCacheHitRate).toEqual([]);
      expect(series.prefixCacheHitsTps).toEqual([]);
      expect(series.promptTokensBySource).toEqual({});
      expect(series.frontendCacheVerified).toBeUndefined();
      expect(promptTokenTotals.combinedCacheVerified).toBeUndefined();
      expect(promptTokenTotals.cacheEvidenceMissing).toBe(true);
      if (!frontend) expect(series.metricSources[0]?.prefixCacheHitRate).toEqual([]);
    },
  );

  it.each([94, 96])('caps a P fallback with %i hits by the validated FE profile', (hits) => {
    const metrics = trt();
    metrics.trtllm_prompt_tokens = metric(counter('p', 100, p));
    metrics.trtllm_prompt_cached_tokens = metric(counter('p', hits, p));
    metrics.trtllm_prompt_cache_hit_tokens_total = metric(tier('gpu', 5));
    metrics.dynamo_frontend_cached_tokens = metric({
      endpoint_url: 'frontend',
      timeslices: [{ start_ns: 0.1e9, end_ns: 1.1e9, sum: 95 }],
    });
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(series.serviceSource).toBe('frontend');
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(promptTokenTotals.combinedCacheVerified).toBeUndefined();
    expect(
      series.metricSources.find((w) => w.source.role === 'prefill')?.prefixCacheHitRate,
    ).toEqual(point(hits / 100));
  });

  it('rejects matched hits exceeding the reported profiling histogram sum', () => {
    const metrics = trt();
    metrics.dynamo_frontend_cached_tokens = metric({ ...histogram(93), stats: { sum: 80 } });
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(promptTokenTotals.combinedCacheVerified).toBeUndefined();
  });

  it('uses actual fractional durations, excluding warmup from the profiling cap', () => {
    const metrics: MetricsMap = {
      trtllm_prompt_cache_hit_tokens_total: metric(tier('gpu', 5)),
      trtllm_prompt_tokens: metric({
        endpoint_url: 'p',
        labels: p,
        stats: { total: 100 },
        timeslices: [{ start_ns: 0, end_ns: 0.25e9, rate: 400 }],
      }),
      trtllm_prompt_cached_tokens: metric({
        endpoint_url: 'p',
        labels: p,
        stats: { total: 90 },
        timeslices: [{ start_ns: 0, end_ns: 0.25e9, rate: 360 }],
      }),
    };
    const warmup = {
      trtllm_prompt_tokens: metric(counter('p', 500, p, -1)),
      trtllm_prompt_cached_tokens: metric(counter('p', 200, p, -1)),
    };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      metrics,
      warmup,
      context,
    );
    expect(series.prefixCacheHitRate).toEqual([
      { t: 0, value: 0.4 },
      { t: 1, value: 0.9 },
    ]);
    expect(series.promptTokensBySource['compute (miss)']).toEqual([
      { t: 0, value: 300 },
      { t: 1, value: 40 },
    ]);
    expect(promptTokenTotals.combinedCacheVerified).toBe(true);
    metrics.trtllm_prompt_cached_tokens!.series![0]!.timeslices!.push({ start_ns: 1e9, rate: 20 });
    const unknown = computeChartDataFromMetricPhases(metrics, warmup, context);
    expect(unknown.series.prefixCacheHitRate).toEqual([]);
    expect(unknown.promptTokenTotals.combinedCacheVerified).toBeUndefined();
  });

  it('reports corroborated combined cache and misses when tier totals fall short (#449330)', () => {
    const metrics = trt();
    metrics.trtllm_prompt_tokens = metric(counter('p', 100, p));
    metrics.trtllm_prompt_cached_tokens = metric(counter('p', 95, p));
    metrics.trtllm_prompt_cache_hit_tokens_total = metric(tier('gpu', 5), tier('connector', 40));
    metrics.trtllm_prefill_batch_tokens = metric({ ...histogram(1), endpoint_url: 'p', labels: p });
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(series.promptTokensBySource).toEqual({
      'cache hit': point(95),
      'compute (miss)': point(5),
    });
    expect(series.prefixCacheHitRate).toEqual(point(0.95));
    expect(series.prefixCacheHitsTps).toEqual(point(95));
    expect(series.frontendCacheVerified).toBe(true);
    expect(promptTokenTotals.combinedCacheVerified).toBe(true);
    expect(promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(
      series.metricSources.find((w) => w.source.role === 'prefill')?.promptTokensBySource,
    ).toEqual(series.promptTokensBySource);
    delete metrics.dynamo_frontend_cached_tokens;
    const prefill = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(prefill.series.frontendCacheVerified).toBeUndefined();
    expect(prefill.series.prefixCacheHitRate).toEqual(point(0.95));
    expect(prefill.series.prefixCacheHitsTps).toEqual(point(95));
    expect(prefill.promptTokenTotals.combinedCacheVerified).toBe(true);
    expect(cacheHitRatesFromPromptTokenTotals(prefill.promptTokenTotals)).toBeNull();
  });

  it('uses the matched frontend histogram pair when P tiers are asynchronous (#448587)', async () => {
    const metrics = trt();
    metrics.dynamo_frontend_input_sequence_tokens = metric(histogram(980506504));
    metrics.dynamo_frontend_cached_tokens = metric(histogram(930926854));
    metrics.dynamo_frontend_output_tokens = metric(counter('frontend', 9986239));
    metrics.trtllm_prompt_cache_hit_tokens_total = metric(
      counter('p', 930394932, { ...p, cache_tier: 'gpu' }, 0.03),
      counter('p', 3997553, { ...p, cache_tier: 'host' }, 0.03),
      counter('p', 159175, { ...p, cache_tier: 'remote' }, 0.03),
    );
    const result = await computeChartData(gzipSync(JSON.stringify({ metrics })), {
      ...context,
      clientPromptTokens: 980506503,
      clientGenerationTokens: 9986239,
    });
    expect(result?.series.frontendCacheVerified).toBe(true);
    expect(result?.series.prefixCacheHitRate).toEqual(point(930926854 / 980506504));
    expect(result?.series.prefixCacheHitsTps).toEqual(point(930926854));
    expect(result?.series.promptTokensBySource).toEqual({
      'cache hit': point(930926854),
      'compute (miss)': point(49579650),
    });
    expect(result?.promptTokenTotals.combinedCacheVerified).toBe(true);
    expect(result?.promptTokenTotals.trtTiersVerified).toBeUndefined();
    expect(cacheHitRatesFromPromptTokenTotals(result!.promptTokenTotals)).toBeNull();
  });

  it('accepts combined reuse, not a GPU split, if a verified frontend contradicts the tiers', () => {
    const metrics = trt();
    metrics.dynamo_frontend_cached_tokens = metric(histogram(93));
    const result = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(result.series.prefixCacheHitRate).toEqual(point(0.93));
    expect(result.series.promptTokensBySource).toEqual({
      'cache hit': point(93),
      'compute (miss)': point(7),
    });
    expect(result.promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(result.series.frontendCacheVerified).toBe(true);
  });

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
    expect(result?.promptTokenTotals.trtTiersVerified).toBe(true);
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

  it.each([
    'short output',
    'overfull cache',
    'different endpoint',
    'offset windows',
    'absent denominator',
  ])('withholds tier claims with %s', (scenario) => {
    const metrics = trt();
    if (scenario === 'short output')
      metrics.dynamo_frontend_output_tokens = metric(counter('frontend', 15));
    if (scenario === 'overfull cache')
      metrics.dynamo_frontend_cached_tokens = metric(histogram(101));
    if (scenario === 'different endpoint')
      metrics.dynamo_frontend_cached_tokens = metric({ ...histogram(95), endpoint_url: 'other' });
    if (scenario === 'offset windows')
      metrics.dynamo_frontend_cached_tokens = metric(counter('frontend', 95, {}, 0.03));
    if (scenario === 'absent denominator') delete metrics.dynamo_frontend_input_sequence_tokens;
    const result = computeChartDataFromMetricPhases(metrics, {}, context);
    expect(result.series.prefixCacheHitRate).toEqual([]);
    expect(result.series.frontendCacheVerified).toBeUndefined();
    expect(result.promptTokenTotals.combinedCacheVerified).toBeUndefined();
    expect(result.series.promptTokensBySource).toEqual({});
    expect(result.promptTokenTotals.cacheEvidenceMissing).toBe(true);
  });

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
