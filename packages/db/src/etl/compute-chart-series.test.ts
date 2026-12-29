import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';

import {
  CHART_SERIES_VERSION,
  computeChartData,
  computeChartDataFromMetricPhases,
  computeChartSeries,
  type MetricsMap,
} from './compute-chart-series.js';
import { cacheHitRatesFromPromptTokenTotals } from './trace-replay-ingest.js';

function makeBlob(opts?: {
  prefixHits?: number;
  prefixQueries?: number;
  promptTokensRate?: number;
}) {
  const json = JSON.stringify({
    metrics: {
      'vllm:kv_cache_usage_perc': {
        series: [
          {
            timeslices: [
              { start_ns: 0, end_ns: 1e9, avg: 0.1 },
              { start_ns: 1e9, end_ns: 2e9, avg: 0.4 },
              { start_ns: 2e9, end_ns: 3e9, avg: 0.7 },
            ],
          },
        ],
      },
      'vllm:prefix_cache_hits': {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate: opts?.prefixHits ?? 75 }] }],
      },
      'vllm:prefix_cache_queries': {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate: opts?.prefixQueries ?? 100 }] }],
      },
      'vllm:num_requests_running': {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 5 }] }],
      },
      'vllm:num_requests_waiting': {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 2 }] }],
      },
      'vllm:prompt_tokens': {
        series: [
          { timeslices: [{ start_ns: 0, end_ns: 1e9, rate: opts?.promptTokensRate ?? 1000 }] },
        ],
      },
      'vllm:generation_tokens': {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 500 }] }],
      },
      'vllm:prompt_tokens_by_source': {
        series: [
          {
            labels: { source: 'local_cache_hit' },
            timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 200 }],
          },
          {
            labels: { source: 'miss' },
            timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 800 }],
          },
        ],
      },
    },
  });
  return gzipSync(Buffer.from(json));
}

function buildEngineSeries(engineId: number, baseRunning: number) {
  const labels = { engine: String(engineId) };
  return {
    runningSlice: {
      labels,
      timeslices: [
        { start_ns: 0, avg: baseRunning },
        { start_ns: 1e9, avg: baseRunning + 1 },
      ],
    },
    waitingSlice: {
      labels,
      timeslices: [
        { start_ns: 0, avg: 0 },
        { start_ns: 1e9, avg: 0 },
      ],
    },
    kvSlice: {
      labels,
      timeslices: [
        { start_ns: 0, avg: 0.25 },
        { start_ns: 1e9, avg: 0.5 },
      ],
    },
    promptSlice: {
      labels,
      timeslices: [
        { start_ns: 0, rate: 100 },
        { start_ns: 1e9, rate: 200 },
      ],
    },
    genSlice: {
      labels,
      timeslices: [
        { start_ns: 0, rate: 50 },
        { start_ns: 1e9, rate: 75 },
      ],
    },
  };
}

function buildDynamoSeries(
  endpoint_url: string,
  dynamo_component: 'prefill' | 'backend',
  worker_id: string,
  value: number,
  field: 'rate' | 'avg' = 'rate',
) {
  return {
    endpoint_url,
    labels: { dynamo_component, worker_id, dp_rank: '0', engine: '0' },
    timeslices: [{ start_ns: 0, end_ns: 1e9, [field]: value }],
  };
}

function kvSeriesFor(
  endpoint_url: string,
  labels: Record<string, string>,
  samples: [startNs: number, avg: number][],
) {
  return {
    endpoint_url,
    labels,
    timeslices: samples.map(([start_ns, avg]) => ({ start_ns, end_ns: start_ns + 1e9, avg })),
  };
}

function kvBlob(profiling: unknown[], warmup: unknown[] = []) {
  return gzipSync(
    Buffer.from(
      JSON.stringify({
        metrics: { 'vllm:kv_cache_usage_perc': { series: profiling } },
        ...(warmup.length > 0
          ? { warmup_metrics: { 'vllm:kv_cache_usage_perc': { series: warmup } } }
          : {}),
      }),
    ),
  );
}

function buildTrtllmSeries(
  endpoint_url: string,
  dynamo_component: 'prefill' | 'backend',
  value: number,
  field: 'rate' | 'avg' | 'sum',
  durationNs = 1e9,
) {
  return {
    endpoint_url,
    labels: { dynamo_component, worker_id: `${dynamo_component}-worker` },
    timeslices: [{ start_ns: 0, end_ns: durationNs, [field]: value }],
  };
}

const tokenSpeedGauge = (values: number[]) => ({
  series: values.map((avg, engine) => ({
    endpoint_url: 'http://tokenspeed:30000/metrics',
    labels: { engine: String(engine) },
    timeslices: [{ start_ns: 0, end_ns: 1e9, avg }],
  })),
});

const rateSlice = (rate: number) => [{ start_ns: 0, end_ns: 1e9, rate }];
const bands = async (blob: Buffer) =>
  Object.fromEntries(
    Object.entries((await computeChartSeries(blob))!.promptTokensBySource).map(([name, points]) => [
      name,
      points[0]!.value,
    ]),
  );

const tierBlob = (tiers: Record<string, number>, external = 600) =>
  gzipSync(
    Buffer.from(
      JSON.stringify({
        metrics: {
          'vllm:prompt_tokens': { series: [{ timeslices: rateSlice(1000) }] },
          'vllm:prompt_tokens_by_source': {
            series: [
              { labels: { source: 'local_cache_hit' }, timeslices: rateSlice(200) },
              { labels: { source: 'external_kv_transfer' }, timeslices: rateSlice(external) },
              { labels: { source: 'local_compute' }, timeslices: rateSlice(1000 - 200 - external) },
            ],
          },
          'vllm:prompt_tokens_cached_by_source': {
            series: Object.entries({ device: 200, ...tiers }).map(([source, rate]) => ({
              labels: { source },
              timeslices: rateSlice(rate),
            })),
          },
        },
      }),
    ),
  );

describe('computeChartSeries', () => {
  it('returns null when the blob is null', async () => {
    expect(await computeChartSeries(null)).toBeNull();
  });

  it('returns the current CHART_SERIES_VERSION in the bundle', async () => {
    const series = await computeChartSeries(makeBlob());
    expect(series?.version).toBe(CHART_SERIES_VERSION);
  });

  it('extracts kvCacheUsage points with t=seconds-from-start', async () => {
    const series = await computeChartSeries(makeBlob());
    expect(series?.kvCacheUsage).toEqual([
      { t: 0, value: 0.1 },
      { t: 1, value: 0.4 },
      { t: 2, value: 0.7 },
    ]);
  });

  it('reads TokenSpeed KV and queue gauges without inventing missing cache or token counters', async () => {
    const blob = gzipSync(
      Buffer.from(
        JSON.stringify({
          metrics: {
            'tokenspeed:kv_cache_usage_perc': tokenSpeedGauge([0.25, 0.75]),
            'tokenspeed:num_requests_running': tokenSpeedGauge([3, 5]),
            'tokenspeed:num_requests_waiting': tokenSpeedGauge([1, 2]),
          },
        }),
      ),
    );
    const series = await computeChartSeries(blob);
    expect(series?.kvCacheUsage).toEqual([{ t: 0, value: 0.5 }]);
    expect(series?.kvCacheUsageByEngine.map((engine) => engine.points)).toEqual([
      [{ t: 0, value: 0.25 }],
      [{ t: 0, value: 0.75 }],
    ]);
    expect(series?.queueDepth).toEqual([{ t: 0, running: 8, waiting: 3, total: 11 }]);
    expect(series?.prefixCacheHitRate).toEqual([]);
    expect(series?.promptTokensBySource).toEqual({});
    expect(series?.prefillTps).toEqual([]);
    expect(series?.decodeTps).toEqual([]);
    expect(series?.hostKvCacheUsage).toEqual([]);
  });

  it('merges warmup_metrics before profiling into one continuous series (v11)', async () => {
    const blob = gzipSync(
      Buffer.from(
        JSON.stringify({
          warmup_metrics: {
            'vllm:kv_cache_usage_perc': {
              series: [
                {
                  timeslices: [
                    { start_ns: 0, end_ns: 1e9, avg: 0.2 },
                    { start_ns: 1e9, end_ns: 2e9, avg: 0.3 },
                  ],
                },
              ],
            },
          },
          metrics: {
            'vllm:kv_cache_usage_perc': {
              series: [
                {
                  timeslices: [
                    { start_ns: 10e9, end_ns: 11e9, avg: 0.8 },
                    { start_ns: 11e9, end_ns: 12e9, avg: 0.9 },
                  ],
                },
              ],
            },
          },
        }),
      ),
    );
    const series = await computeChartSeries(blob);
    expect(series?.kvCacheUsage).toEqual([
      { t: 0, value: 0.2 },
      { t: 1, value: 0.3 },
      { t: 10, value: 0.8 },
      { t: 11, value: 0.9 },
    ]);
  });

  it('computes prefixCacheHitRate as hits.rate / queries.rate', async () => {
    const series = await computeChartSeries(makeBlob({ prefixHits: 80, prefixQueries: 100 }));
    expect(series?.prefixCacheHitRate).toEqual([{ t: 0, value: 0.8 }]);
  });

  it('drops prefixCacheHitRate windows where queries.rate is 0', async () => {
    const series = await computeChartSeries(makeBlob({ prefixHits: 5, prefixQueries: 0 }));
    expect(series?.prefixCacheHitRate).toEqual([]);
  });

  it('pairs running + waiting into queueDepth points', async () => {
    const series = await computeChartSeries(makeBlob());
    expect(series?.queueDepth).toEqual([{ t: 0, running: 5, waiting: 2, total: 7 }]);
  });

  it('extracts prefillTps + decodeTps from counter rates', async () => {
    const series = await computeChartSeries(makeBlob());
    expect(series?.prefillTps).toEqual([{ t: 0, value: 1000 }]);
    expect(series?.decodeTps).toEqual([{ t: 0, value: 500 }]);
  });

  it('splits promptTokensBySource by label and skips empty series', async () => {
    const series = await computeChartSeries(makeBlob());
    expect(Object.keys(series!.promptTokensBySource).toSorted()).toEqual([
      'local_cache_hit',
      'miss',
    ]);
    expect(series!.promptTokensBySource['local_cache_hit']).toEqual([{ t: 0, value: 200 }]);
    expect(series!.promptTokensBySource['miss']).toEqual([{ t: 0, value: 800 }]);
  });

  describe('vLLM cache tiers (vllm-project/vllm#56318)', () => {
    it('leaves idle tiers out of the bands', async () => {
      expect(
        await bands(tierBlob({ host: 600, disk: 0, p2p: 0, external_unspecified: 0 })),
      ).toEqual({ local_cache_hit: 200, local_compute: 200, 'cache hit (CPU offload)': 600 });
    });

    it('splits external KV transfer into CPU offload, storage and the rest', async () => {
      expect(
        await bands(tierBlob({ host: 450, disk: 100, p2p: 50, external_unspecified: 0 })),
      ).toEqual({
        local_cache_hit: 200,
        local_compute: 200,
        'cache hit (CPU offload)': 450,
        'cache hit (storage)': 100,
        external_kv_transfer: 50,
      });
    });

    it('keeps one external band when a hit has an unknown tier or the totals differ', async () => {
      const untiered = { local_cache_hit: 200, local_compute: 200, external_kv_transfer: 600 };
      expect(await bands(tierBlob({ host: 500, external_unspecified: 100 }))).toEqual(untiered);
      expect(await bands(tierBlob({ host: 300, disk: 0 }))).toEqual(untiered);
      expect(await bands(tierBlob({ disk: 600 }))).toEqual(untiered);
    });
  });

  it('computes timing metadata from the widest metric window', async () => {
    const series = await computeChartSeries(makeBlob());
    expect(series?.startNs).toBe(0);
    expect(series?.endNs).toBe(3e9);
    expect(series?.durationS).toBeCloseTo(3, 6);
    expect(series?.timeslicesCount).toBe(3);
  });

  it('returns null on a malformed (non-gzip) blob', async () => {
    const result = await computeChartSeries(Buffer.from('not-gzip-data'));
    expect(result).toBeNull();
  });

  it('aggregates gauges + counters across all engine series (DP/PP fix)', async () => {
    const engines = [0, 1, 2, 3].map((id) => buildEngineSeries(id, 3));
    const json = JSON.stringify({
      metrics: {
        'vllm:num_requests_running': { series: engines.map((e) => e.runningSlice) },
        'vllm:num_requests_waiting': { series: engines.map((e) => e.waitingSlice) },
        'vllm:kv_cache_usage_perc': { series: engines.map((e) => e.kvSlice) },
        'vllm:prompt_tokens': { series: engines.map((e) => e.promptSlice) },
        'vllm:generation_tokens': { series: engines.map((e) => e.genSlice) },
      },
    });
    const blob = gzipSync(Buffer.from(json));
    const cs = await computeChartSeries(blob);
    expect(cs).not.toBeNull();
    expect(cs!.queueDepth).toEqual([
      { t: 0, running: 12, waiting: 0, total: 12 },
      { t: 1, running: 16, waiting: 0, total: 16 },
    ]);
    expect(cs!.kvCacheUsage).toEqual([
      { t: 0, value: 0.25 },
      { t: 1, value: 0.5 },
    ]);
    expect(cs!.prefillTps).toEqual([
      { t: 0, value: 400 },
      { t: 1, value: 800 },
    ]);
    expect(cs!.decodeTps).toEqual([
      { t: 0, value: 200 },
      { t: 1, value: 300 },
    ]);
  });

  it('uses the Dynamo adapter to preserve workers and canonical prefill/decode roles', async () => {
    const json = JSON.stringify({
      metrics: {
        'vllm:prompt_tokens': {
          series: [
            buildDynamoSeries('prefill-a.internal.test:7500', 'prefill', 'prefill-a', 100),
            buildDynamoSeries('prefill-b.internal.test:7508', 'prefill', 'prefill-b', 200),
            buildDynamoSeries('decode-a.internal.test:7516', 'backend', 'decode-a', 300),
          ],
        },
        'vllm:generation_tokens': {
          series: [
            buildDynamoSeries('prefill-a.internal.test:7500', 'prefill', 'prefill-a', 1),
            buildDynamoSeries('prefill-b.internal.test:7508', 'prefill', 'prefill-b', 2),
            buildDynamoSeries('decode-a.internal.test:7516', 'backend', 'decode-a', 400),
          ],
        },
        'vllm:num_requests_running': {
          series: [
            buildDynamoSeries('prefill-a.internal.test:7500', 'prefill', 'prefill-a', 3, 'avg'),
            buildDynamoSeries('prefill-b.internal.test:7508', 'prefill', 'prefill-b', 4, 'avg'),
            buildDynamoSeries('decode-a.internal.test:7516', 'backend', 'decode-a', 5, 'avg'),
          ],
        },
      },
    });

    const blob = gzipSync(Buffer.from(json));
    const result = await computeChartSeries(blob, {
      framework: 'dynamo-vllm',
      disagg: true,
    });

    expect(result?.metricSources).toHaveLength(3);
    expect(result?.metricSources.map(({ source: s }) => [s.role, s.workerId, s.engine])).toEqual([
      ['prefill', 'prefill-a', null],
      ['prefill', 'prefill-b', null],
      ['decode', 'decode-a', null],
    ]);
    const prefillA = result?.metricSources.find(({ source: s }) => s.workerId === 'prefill-a');
    const decode = result?.metricSources.find(({ source: s }) => s.role === 'decode');
    expect(prefillA?.promptTps).toEqual([{ t: 0, value: 100 }]);
    expect(prefillA?.queueDepth).toEqual([]); // Waiting was never observed.
    expect(decode?.generationTps).toEqual([{ t: 0, value: 400 }]);

    const nonDisagg = await computeChartSeries(blob, {
      framework: 'dynamo-vllm',
      disagg: false,
    });
    expect(nonDisagg?.metricSources).toEqual([]);
  });

  it('collapses API-server frontends that mirror the same engines', async () => {
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor('http://localhost:8895/metrics', { engine: '0', model_name: 'm' }, [
          [0, 0.2],
          [1e9, 0.3],
        ]),
        kvSeriesFor('http://localhost:8895/metrics', { engine: '1', model_name: 'm' }, [
          [0, 0.6],
          [1e9, 0.7],
        ]),
        kvSeriesFor('http://localhost:8896/metrics', { engine: '0', model_name: 'm' }, [
          [0.176e9, 0.2],
          [1.176e9, 0.3],
        ]),
        kvSeriesFor('http://localhost:8896/metrics', { engine: '1', model_name: 'm' }, [
          [0.176e9, 0.6],
          [1.176e9, 0.7],
        ]),
      ]),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['0', '1']);
    expect(cs?.kvCacheUsage).toEqual([
      { t: 0, value: 0.4 },
      { t: 1, value: 0.5 },
    ]);
  });

  it('joins an engine warmup and profiling scrapes into one line', async () => {
    const cs = await computeChartSeries(
      kvBlob(
        [
          kvSeriesFor('http://localhost:8000/metrics', { engine: '0' }, [[10e9, 0.8]]),
          kvSeriesFor('http://localhost:8000/metrics', { engine: '1' }, [[10e9, 0.4]]),
        ],
        [
          kvSeriesFor('http://localhost:8000/metrics', { engine: '0' }, [[0, 0.2]]),
          kvSeriesFor('http://localhost:8000/metrics', { engine: '1' }, [[0, 0.1]]),
        ],
      ),
    );
    expect(cs?.kvCacheUsageByEngine).toEqual([
      {
        engineLabel: '0',
        points: [
          { t: 0, value: 0.2 },
          { t: 10, value: 0.8 },
        ],
      },
      {
        engineLabel: '1',
        points: [
          { t: 0, value: 0.1 },
          { t: 10, value: 0.4 },
        ],
      },
    ]);
  });

  it('suppresses the per-engine overlay for a single-engine deployment', async () => {
    const cs = await computeChartSeries(
      kvBlob(
        [kvSeriesFor('http://localhost:8000/metrics', { engine: '0' }, [[10e9, 0.8]])],
        [kvSeriesFor('http://localhost:8000/metrics', { engine: '0' }, [[0, 0.2]])],
      ),
    );
    expect(cs?.kvCacheUsageByEngine).toEqual([]);
    expect(cs?.kvCacheUsage).toEqual([
      { t: 0, value: 0.2 },
      { t: 10, value: 0.8 },
    ]);
  });

  it('keeps disaggregated workers apart even when their ranks collide', async () => {
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor(
          'http://10.0.0.1:7500/metrics',
          { dp_rank: '0', engine_type: 'prefill', worker_id: 'aaaaaaaawork0001' },
          [[0, 0.02]],
        ),
        kvSeriesFor(
          'http://10.0.0.2:7502/metrics',
          { dp_rank: '0', engine_type: 'decode', worker_id: 'bbbbbbbbwork0002' },
          [[0, 0.5]],
        ),
      ]),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['prefill 0', 'decode 0']);
    expect(cs?.kvCacheUsage).toEqual([{ t: 0, value: 0.26 }]);
  });

  it('collapses tensor-parallel shard ranks that share one KV pool', async () => {
    const shards = [0, 1, 2, 3].map((tp) =>
      kvSeriesFor(
        'http://10.0.0.1:7500/metrics',
        {
          tp_rank: String(tp),
          pp_rank: '0',
          moe_ep_rank: String(tp),
          engine_type: 'prefill',
          worker_id: 'worker-aaaa',
        },
        [
          [0, 0.4 + tp * 0.0001],
          [1e9, 0.6 + tp * 0.0001],
        ],
      ),
    );
    const cs = await computeChartSeries(kvBlob(shards));
    expect(cs?.kvCacheUsageByEngine).toEqual([]);
    expect(cs?.kvCacheUsage).toEqual([
      { t: 0, value: 0.40015 },
      { t: 1, value: 0.60015 },
    ]);
  });

  it('keeps DP ranks apart even when shard ranks co-vary with them', async () => {
    const cs = await computeChartSeries(
      kvBlob(
        [0, 1].map((dp) =>
          kvSeriesFor(
            'http://10.0.0.1:7500/metrics',
            {
              dp_rank: String(dp),
              tp_rank: String(dp),
              engine_type: 'prefill',
              worker_id: 'worker-aaaa',
            },
            [[0, dp === 0 ? 0.2 : 0.8]],
          ),
        ),
      ),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['0', '1']);
    expect(cs?.kvCacheUsage).toEqual([{ t: 0, value: 0.5 }]);
  });

  it('keeps DP ranks in rank order regardless of the order the exporter emits', async () => {
    const cs = await computeChartSeries(
      kvBlob(
        [3, 1, 0, 2].map((rank) =>
          kvSeriesFor(
            `http://10.30.1.${100 + rank}:7500/metrics`,
            { engine: String(rank), dynamo_component: 'backend', worker_id: `w${rank}` },
            [[0, [0.25, 0.5, 0.75, 1][rank]!]],
          ),
        ),
      ),
      { framework: 'dynamo-vllm', disagg: false },
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['0', '1', '2', '3']);
    expect(cs?.kvCacheUsageByEngine.map((e) => e.points[0]!.value)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('names the role only when engines actually differ in role', async () => {
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor(
          'http://10.0.0.2:7502/metrics',
          { dp_rank: '0', engine_type: 'decode', worker_id: 'dec' },
          [[0, 0.6]],
        ),
        kvSeriesFor(
          'http://10.0.0.1:7500/metrics',
          { dp_rank: '0', engine_type: 'prefill', worker_id: 'pre' },
          [[0, 0.2]],
        ),
      ]),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['prefill 0', 'decode 0']);
  });

  it('falls through to dynamo_component when engine_type has no role mapping', async () => {
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor(
          'http://10.0.0.1:7500/metrics',
          { engine_type: 'unified', dynamo_component: 'prefill', worker_id: 'pre', dp_rank: '0' },
          [[0, 0.2]],
        ),
        kvSeriesFor(
          'http://10.0.0.2:7502/metrics',
          { engine_type: 'unified', dynamo_component: 'backend', worker_id: 'dec', dp_rank: '0' },
          [[0, 0.6]],
        ),
      ]),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['prefill 0', 'decode 0']);
  });

  it('qualifies engines whose display label would otherwise collide', async () => {
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor(
          'http://10.0.0.1:7502/metrics',
          { dp_rank: '0', engine_type: 'decode', worker_id: 'worker-a01a' },
          [[0, 0.4]],
        ),
        kvSeriesFor(
          'http://10.0.0.2:7503/metrics',
          { dp_rank: '0', engine_type: 'decode', worker_id: 'worker-b01b' },
          [[0, 0.6]],
        ),
      ]),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual(['0 (a01a)', '0 (b01b)']);
  });

  it('keeps same-label endpoints apart when their values disagree', async () => {
    const labels = { engine_type: 'unified', model_name: 'm', tp_rank: '0' };
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor('http://node-a:8888/metrics', labels, [
          [0, 0.1],
          [1e9, 0.1],
        ]),
        kvSeriesFor('http://node-b:8888/metrics', labels, [
          [0, 0.9],
          [1e9, 0.9],
        ]),
      ]),
    );
    expect(cs?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual([
      'node-a:8888',
      'node-b:8888',
    ]);
    expect(cs?.kvCacheUsage).toEqual([
      { t: 0, value: 0.5 },
      { t: 1, value: 0.5 },
    ]);
  });

  it('prefers the mirror that covers the most wall-clock, not the densest', async () => {
    const labels = { engine: '0', model_name: 'm' };
    const long: [number, number][] = Array.from({ length: 11 }, (_, i) => [i * 1e9, 0.5]);
    const dense: [number, number][] = Array.from({ length: 12 }, (_, i) => [i * 1e8, 0.5]);
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor('http://a:8000/metrics', labels, dense),
        kvSeriesFor('http://b:8000/metrics', labels, long),
      ]),
    );
    expect(cs?.kvCacheUsage).toHaveLength(11);
    expect(cs?.kvCacheUsage.at(-1)?.t).toBe(10);
  });

  it('drops an engine from the mean while it stops reporting', async () => {
    const a: [number, number][] = [];
    const b: [number, number][] = [];
    for (let i = 0; i < 10; i++) a.push([i * 1e9, 1]);
    for (let i = 310; i < 320; i++) a.push([i * 1e9, 1]);
    for (let i = 0; i < 320; i++) b.push([i * 1e9, 0]);
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor('http://a:8000/metrics', { engine: '0' }, a),
        kvSeriesFor('http://a:8000/metrics', { engine: '1' }, b),
      ]),
    );
    const at = (t: number) => cs?.kvCacheUsage.find((p) => p.t === t)?.value;
    expect(at(5)).toBe(0.5);
    expect(at(150)).toBe(0);
    expect(at(315)).toBe(0.5);
  });

  it('averages engines on unaligned scrape grids without sawtoothing', async () => {
    const prefill: [number, number][] = [];
    const decode: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      prefill.push([i * 1e9, 0]);
      decode.push([i * 1e9 + 0.5e9, 1]);
    }
    const cs = await computeChartSeries(
      kvBlob([
        kvSeriesFor(
          'http://10.0.0.1:7500/metrics',
          { worker_id: 'p', engine_type: 'prefill' },
          prefill,
        ),
        kvSeriesFor(
          'http://10.0.0.2:7502/metrics',
          { worker_id: 'd', engine_type: 'decode' },
          decode,
        ),
      ]),
    );
    expect(cs?.kvCacheUsage.at(0)).toEqual({ t: 0, value: 0 });
    expect(cs?.kvCacheUsage.at(-1)).toEqual({ t: 9.5, value: 1 });
    const both = cs!.kvCacheUsage.slice(1, -1);
    expect(both).toHaveLength(18);
    expect(both.every((p) => p.value === 0.5)).toBe(true);
  });

  it('does not interpret Dynamo-native labels without selecting the Dynamo adapter', async () => {
    const json = JSON.stringify({
      metrics: {
        'vllm:prompt_tokens': {
          series: [
            {
              endpoint_url: 'prefill-a.internal.test:7500',
              labels: { dynamo_component: 'prefill', worker_id: 'prefill-a', engine: '0' },
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 100 }],
            },
          ],
        },
      },
    });

    const result = await computeChartSeries(gzipSync(Buffer.from(json)), {
      framework: 'vllm',
      disagg: true,
    });

    expect(result?.metricSources).toEqual([]);
  });

  it('charts TileRT decode counters as the decode leg of a vLLM prefill', async () => {
    const json = JSON.stringify({
      metrics: {
        'vllm:prompt_tokens': {
          series: [
            {
              endpoint_url: 'http://p:8000/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 100 }],
            },
          ],
        },
        'vllm:generation_tokens': {
          series: [
            {
              endpoint_url: 'http://p:8000/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 1 }],
            },
          ],
        },
        'vllm:request_decode_time_seconds': {
          series: [{ endpoint_url: 'http://p:8000/metrics', stats: { count: 10, sum: 0 } }],
        },
        'tilert:prompt_tokens_total': {
          series: [
            {
              endpoint_url: 'http://d:5557/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 100 }],
            },
          ],
        },
        'tilert:generation_tokens_total': {
          series: [
            {
              endpoint_url: 'http://d:5557/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 50 }],
            },
          ],
        },
        'vllm:num_requests_running': {
          series: [
            {
              endpoint_url: 'http://p:8000/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 2 }],
            },
          ],
        },
        'vllm:num_requests_waiting': {
          series: [
            {
              endpoint_url: 'http://p:8000/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 1 }],
            },
          ],
        },
        'tilert:num_requests_running': {
          series: [
            {
              endpoint_url: 'http://d:5557/metrics',
              timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 4 }],
            },
          ],
        },
      },
    });

    const result = await computeChartSeries(gzipSync(Buffer.from(json)), {
      framework: 'tilert',
      disagg: true,
    });

    expect(result?.prefillTps).toEqual([{ t: 0, value: 100 }]);
    expect(result?.decodeTps).toEqual([{ t: 0, value: 50 }]);
    expect(result?.queueDepth).toEqual([{ t: 0, running: 2, waiting: 1, total: 3 }]);
  });

  it('extracts native TensorRT-LLM metrics and preserves disaggregated worker roles', async () => {
    const prefillUrl = 'http://prefill-a.internal.test:7500/metrics';
    const decodeUrl = 'http://decode-a.internal.test:7501/metrics';
    const json = JSON.stringify({
      metrics: {
        trtllm_kv_cache_utilization: {
          series: [
            buildTrtllmSeries(prefillUrl, 'prefill', 0.3, 'avg'),
            buildTrtllmSeries(decodeUrl, 'backend', 0.7, 'avg'),
          ],
        },
        trtllm_kv_cache_host_utilization: {
          series: [buildTrtllmSeries(prefillUrl, 'prefill', 0.25, 'avg')],
        },
        trtllm_prefill_batch_tokens: {
          series: [
            buildTrtllmSeries(prefillUrl, 'prefill', 60, 'sum'),
            buildTrtllmSeries(decodeUrl, 'backend', 120, 'sum'),
          ],
        },
        trtllm_prompt_cached_tokens: {
          series: [
            buildTrtllmSeries(prefillUrl, 'prefill', 40, 'rate'),
            buildTrtllmSeries(decodeUrl, 'backend', 80, 'rate'),
          ],
        },
        trtllm_generation_tokens: {
          series: [buildTrtllmSeries(decodeUrl, 'backend', 50, 'rate')],
        },
        trtllm_num_requests_running: {
          series: [
            buildTrtllmSeries(prefillUrl, 'prefill', 2, 'avg'),
            buildTrtllmSeries(decodeUrl, 'backend', 3, 'avg'),
          ],
        },
        trtllm_num_requests_waiting: {
          series: [buildTrtllmSeries(decodeUrl, 'backend', 4, 'avg')],
        },
      },
    });

    const result = await computeChartSeries(gzipSync(Buffer.from(json)), {
      framework: 'trtllm',
      disagg: true,
    });

    expect(result?.kvCacheUsage).toEqual([{ t: 0, value: 0.5 }]);
    expect(result?.hostKvCacheUsage).toEqual([{ t: 0, value: 0.25 }]);
    expect(result?.prefixCacheHitRate).toEqual([{ t: 0, value: 0.4 }]);
    expect(result?.queueDepth).toEqual([]); // P waiting is missing.
    expect(result?.metricSources[1]?.queueDepth).toEqual([
      { t: 0, running: 3, waiting: 4, total: 7 },
    ]);
    // Decode re-reports prompts it received by transfer, so prompt counters come from prefill.
    expect(result?.prefillTps).toEqual([{ t: 0, value: 100 }]);
    expect(result?.decodeTps).toEqual([{ t: 0, value: 50 }]);
    expect(result?.promptTokensBySource).toEqual({
      'cache hit (HBM)': [{ t: 0, value: 40 }],
      'compute (miss)': [{ t: 0, value: 60 }],
    });
    expect(result?.metricSources.map(({ source }) => [source.role, source.endpointUrl])).toEqual([
      ['prefill', prefillUrl],
      ['decode', decodeUrl],
    ]);
    expect(result?.metricSources[0]?.promptTps).toEqual([{ t: 0, value: 100 }]);
    expect(result?.metricSources[1]?.promptTps).toEqual([{ t: 0, value: 200 }]);
    expect(result?.metricSources[1]?.generationTps).toEqual([{ t: 0, value: 50 }]);
  });

  it('serves public endpoint addresses sanitized and keeps private ones', async () => {
    const publicA = 'http://198.51.100.7:7500/metrics';
    const publicB = 'http://198.51.100.8:7500/metrics';
    const privateUrl = 'http://10.3.10.21:7501/metrics';
    const json = JSON.stringify({
      metrics: {
        trtllm_kv_cache_utilization: {
          series: [
            buildTrtllmSeries(publicA, 'prefill', 0.3, 'avg'),
            buildTrtllmSeries(publicB, 'prefill', 0.5, 'avg'),
            buildTrtllmSeries(privateUrl, 'backend', 0.7, 'avg'),
          ],
        },
      },
    });

    const result = await computeChartSeries(gzipSync(Buffer.from(json)), {
      framework: 'trtllm',
      disagg: true,
    });

    expect(
      result?.metricSources.map(({ source, kvCacheUsage }) => [
        source.id,
        source.endpointUrl,
        kvCacheUsage,
      ]),
    ).toEqual([
      [
        'trtllm|prefill|http://***REDACTED***:7500/metrics',
        'http://***REDACTED***:7500/metrics',
        [{ t: 0, value: 0.3 }],
      ],
      [
        'trtllm|prefill|http://***REDACTED***:7500/metrics#2',
        'http://***REDACTED***:7500/metrics',
        [{ t: 0, value: 0.5 }],
      ],
      [
        'trtllm|decode|http://10.3.10.21:7501/metrics',
        'http://10.3.10.21:7501/metrics',
        [{ t: 0, value: 0.7 }],
      ],
    ]);
    expect(JSON.stringify(result)).not.toContain('198.51.100');
  });

  it('keeps Dynamo TRT ranks within each worker and falls back to native-only endpoints', async () => {
    const prefillUrls = ['http://prefill-a:7500/metrics', 'http://prefill-b:7500/metrics'];
    const decodeUrl = 'http://decode:7500/metrics';
    const result = await computeChartSeries(
      gzipSync(
        Buffer.from(
          JSON.stringify({
            metrics: {
              trtllm_kv_cache_utilization: {
                series: [
                  ...prefillUrls.map((url) => buildTrtllmSeries(url, 'prefill', 0.9, 'avg')),
                  buildTrtllmSeries(decodeUrl, 'backend', 0.8, 'avg'),
                ],
              },
              dynamo_component_gpu_cache_usage_percent: {
                series: prefillUrls.flatMap((endpoint_url) =>
                  [0, 1].map((rank) => ({
                    endpoint_url,
                    labels: {
                      dynamo_component: 'prefill',
                      model: 'GLM-5.2-NVFP4',
                      dp_rank: String(rank),
                    },
                    timeslices: [{ start_ns: 0, end_ns: 1e9, avg: rank === 0 ? 0.2 : 0.6 }],
                  })),
                ),
              },
              trtllm_num_requests_running: {
                series: prefillUrls.map((url) => buildTrtllmSeries(url, 'prefill', 2, 'avg')),
              },
            },
          }),
        ),
      ),
      { framework: 'dynamo-trt', disagg: true },
    );

    expect(result?.metricSources).toHaveLength(3);
    expect(result?.kvCacheUsageByEngine).toHaveLength(5);
    expect(result?.kvCacheUsage[0]?.value).toBeCloseTo(0.48);
    for (const url of prefillUrls) {
      const source = result?.metricSources.find((s) => s.source.endpointUrl === url);
      expect(source?.source.dpRank).toBeNull();
      expect(source?.kvCacheUsage).toEqual([{ t: 0, value: 0.4 }]);
      expect(source?.kvCacheUsageByEngine).toEqual([
        { engineLabel: '0', points: [{ t: 0, value: 0.2 }] },
        { engineLabel: '1', points: [{ t: 0, value: 0.6 }] },
      ]);
      expect(source?.queueDepth).toEqual([]);
    }
    expect(result?.metricSources.find((s) => s.source.role === 'decode')?.kvCacheUsage).toEqual([
      { t: 0, value: 0.8 },
    ]);
  });
});

function rateSeriesFor(
  endpoint_url: string,
  labels: Record<string, string>,
  startNs: number,
  rates: number[],
) {
  return {
    endpoint_url,
    labels,
    timeslices: rates.map((rate, i) => ({
      start_ns: startNs + i * 1e9,
      end_ns: startNs + (i + 1) * 1e9,
      rate,
    })),
  };
}

function rateBlob(metricName: string, series: unknown[]) {
  return gzipSync(Buffer.from(JSON.stringify({ metrics: { [metricName]: { series } } })));
}

function total(points: { value: number }[] | undefined): number {
  return (points ?? []).reduce((a, p) => a + p.value, 0);
}

function workerSeries(
  endpoint_url: string,
  dynamo_component: 'prefill' | 'backend',
  worker_id: string,
  subLabel: 'dp_rank' | 'engine',
  subValues: string[],
  value: number,
  field: 'rate' | 'avg' = 'rate',
) {
  return subValues.map((v) => ({
    endpoint_url,
    labels: { dynamo_component, worker_id, [subLabel]: v },
    timeslices: [{ start_ns: 0, end_ns: 1e9, [field]: value }],
  }));
}

function dynamoBlob(series: unknown[]) {
  return gzipSync(
    Buffer.from(
      JSON.stringify({
        metrics: {
          'vllm:prompt_tokens': { series },
        },
      }),
    ),
  );
}

describe('metric source identity', () => {
  it("collapses a worker's sglang dp_rank series into one source", async () => {
    const cs = await computeChartSeries(
      dynamoBlob([
        ...workerSeries(
          'http://10.0.0.1:7500/metrics',
          'prefill',
          'w-pre',
          'dp_rank',
          ['0', '1', '2', '3'],
          25,
        ),
        ...workerSeries(
          'http://10.0.0.2:7502/metrics',
          'backend',
          'w-dec',
          'dp_rank',
          ['0', '1', '2', '3'],
          10,
        ),
      ]),
      { framework: 'dynamo-sglang', disagg: true },
    );
    expect(cs?.metricSources.map(({ source: s }) => [s.role, s.workerId])).toEqual([
      ['prefill', 'w-pre'],
      ['decode', 'w-dec'],
    ]);
    const prefill = cs?.metricSources.find(({ source: s }) => s.workerId === 'w-pre');
    expect(prefill?.promptTps).toEqual([{ t: 0, value: 100 }]);
  });

  it("collapses a worker's vllm engine series into one source", async () => {
    const cs = await computeChartSeries(
      dynamoBlob([
        ...workerSeries(
          'http://10.0.0.1:7500/metrics',
          'prefill',
          'w-pre',
          'engine',
          ['0', '1', '2', '3'],
          25,
        ),
      ]),
      { framework: 'dynamo-vllm', disagg: true },
    );
    expect(cs?.metricSources).toHaveLength(1);
    expect(cs?.metricSources[0]!.source.workerId).toBe('w-pre');
    expect(cs?.metricSources[0]!.promptTps).toEqual([{ t: 0, value: 100 }]);
  });

  it('keeps a worker whole when it also emits an unlabelled aggregate series', async () => {
    const cs = await computeChartSeries(
      dynamoBlob([
        {
          endpoint_url: 'http://10.0.0.1:7500/metrics',
          labels: { dynamo_component: 'prefill', worker_id: 'w-pre' },
          timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 7 }],
        },
        ...workerSeries(
          'http://10.0.0.1:7500/metrics',
          'prefill',
          'w-pre',
          'dp_rank',
          ['0', '1'],
          25,
        ),
      ]),
      { framework: 'dynamo-sglang', disagg: true },
    );
    expect(cs?.metricSources).toHaveLength(1);
    expect(cs?.metricSources[0]!.source.dpRank).toBeNull();
    expect(cs?.metricSources[0]!.source.engine).toBeNull();
  });

  it('keeps distinct workers apart even when their ranks collide', async () => {
    const cs = await computeChartSeries(
      dynamoBlob([
        ...workerSeries('http://10.0.0.1:7500/metrics', 'prefill', 'w-a', 'dp_rank', ['0'], 5),
        ...workerSeries('http://10.0.0.2:7500/metrics', 'prefill', 'w-b', 'dp_rank', ['0'], 5),
        ...workerSeries('http://10.0.0.3:7500/metrics', 'prefill', 'w-c', 'dp_rank', ['0'], 5),
      ]),
      { framework: 'dynamo-vllm', disagg: true },
    );
    expect(cs?.metricSources.map(({ source: s }) => s.workerId)).toEqual(['w-a', 'w-b', 'w-c']);
  });
});

const at = (rate: number) => ({
  series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate }] }],
});

const sameEngineMetric = (dp_rank: string, value: number) => ({
  series: [
    {
      endpoint_url: 'a:1',
      labels: { engine: '0', dp_rank },
      timeslices: [{ start_ns: 0, end_ns: 1e9, avg: value, rate: value }],
    },
  ],
});

const shardRate = (dp_rank: string, tp_rank: string, t: number, rate: number) =>
  rateSeriesFor('a:1', { tp_rank, dp_rank }, t * 1e9, [rate]);

describe('prompt and generation counter aliases', () => {
  it.each(['vllm:', 'sglang:', 'tokenspeed:', 'atom:', 'trtllm_'])(
    'keeps %s workers using different spellings through compressed ingestion',
    async (stem) => {
      const a = { engine: '0', dp_rank: '0' };
      const b = { engine: '0', dp_rank: '1' };
      const metrics = {
        [`${stem}prompt_tokens`]: { series: [rateSeriesFor('A', a, 0, [100])] },
        [`${stem}prompt_tokens_total`]: { series: [rateSeriesFor('B', b, 0, [200])] },
        [`${stem}generation_tokens_total`]: { series: [rateSeriesFor('A', a, 0, [10])] },
        [`${stem}generation_tokens`]: { series: [rateSeriesFor('B', b, 0, [20])] },
      };
      const chart = await computeChartData(gzipSync(Buffer.from(JSON.stringify({ metrics }))), {
        clientPromptTokens: 300,
        clientGenerationTokens: 30,
      });
      expect(chart?.promptTokenTotals.prompt).toBe(300);
      expect(chart?.series.prefillTps).toEqual([{ t: 0, value: 300 }]);
      expect(chart?.series.decodeTps).toEqual([{ t: 0, value: 30 }]);
    },
  );

  it('counts overlapping ATOM mesh aliases once, preserving other ranks and warmup', () => {
    const a = rateSeriesFor('A', { engine: '0', dp_rank: '0' }, 1e9, [100]);
    const b = rateSeriesFor('A', { dp_rank: '0', engine: '0' }, 1e9, [100]);
    const other = rateSeriesFor('A', { dp_rank: '1', engine: '0' }, 1e9, [200]);
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      {
        'atom:prompt_tokens': { series: [a] },
        atom_prompt_tokens_total: { series: [b, other] },
        'atom:prompt_tokens_total': { series: [b] },
        atom_prompt_tokens: { series: [a] },
      },
      { atom_prompt_tokens_total: { series: [rateSeriesFor('A', a.labels, 0, [10])] } },
      { framework: 'atom', clientPromptTokens: 300 },
    );
    expect(promptTokenTotals.prompt).toBe(300);
    expect(series.prefillTps).toEqual([
      { t: 0, value: 10 },
      { t: 1, value: 300 },
    ]);
  });

  it.each(['prompt', 'generation'])('withholds the conflicting TRT %s axis only', (axis) => {
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      {
        trtllm_prompt_tokens: { series: [rateSeriesFor('A', {}, 0, [100])] },
        trtllm_generation_tokens: { series: [rateSeriesFor('A', {}, 0, [20])] },
        [`trtllm_${axis}_tokens_total`]: { series: [rateSeriesFor('A', {}, 0, [111])] },
        trtllm_prompt_cached_tokens: { series: [rateSeriesFor('A', {}, 0, [10])] },
      },
      {},
      { framework: 'trt' },
    );
    expect(series.prefillTps).toEqual(axis === 'prompt' ? [] : [{ t: 0, value: 100 }]);
    expect(series.decodeTps).toEqual(axis === 'generation' ? [] : [{ t: 0, value: 20 }]);
    expect(promptTokenTotals.prompt).toBe(axis === 'prompt' ? 0 : 100);
    expect(promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(series.prefixCacheHitsTps).toEqual([]);
    expect(series.promptTokensBySource).toEqual({});
  });

  it('does not choose between equal profile totals with different interval work', () => {
    const { series } = computeChartDataFromMetricPhases(
      {
        'vllm:prompt_tokens': { series: [rateSeriesFor('A', {}, 0, [50, 50])] },
        'vllm:prompt_tokens_total': { series: [rateSeriesFor('A', {}, 0, [40, 60])] },
      },
      {},
    );
    expect(series.prefillTps).toEqual([]);
  });

  it.each(['', '***REDACTED***:8000'])(
    'cannot prove two spellings on an indistinguishable endpoint %s are copies',
    (endpoint) => {
      const worker = rateSeriesFor(endpoint, { engine: '0' }, 0, [100]);
      const { series } = computeChartDataFromMetricPhases(
        {
          'vllm:prompt_tokens': { series: [worker] },
          'vllm:prompt_tokens_total': { series: [worker] },
        },
        {},
      );
      expect(series.prefillTps).toEqual([]);
    },
  );

  it('does not recover conflicting profile totals from warmup or TRT batch counts', () => {
    const worker = rateSeriesFor('A', {}, 1e9, [100]);
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      {
        trtllm_prompt_tokens: { series: [{ ...worker, stats: { total: 100 } }] },
        trtllm_prompt_tokens_total: { series: [{ ...worker, stats: { total: 111 } }] },
        trtllm_prompt_cached_tokens: { series: [rateSeriesFor('A', {}, 1e9, [10])] },
        trtllm_prefill_batch_tokens: {
          series: [{ endpoint_url: 'A', timeslices: [{ start_ns: 1e9, end_ns: 2e9, sum: 90 }] }],
        },
      },
      { trtllm_prompt_tokens: { series: [rateSeriesFor('A', {}, 0, [20])] } },
      { framework: 'trt' },
    );
    expect(series.prefillTps).toEqual([]);
    expect(promptTokenTotals.cacheEvidenceMissing).toBe(true);
    expect(series.prefixCacheHitRate).toEqual([]);
  });
});

describe('computeChartSeries summed series', () => {
  it.each([
    ['vllm', 'vllm:', 'prefix_cache_hits', 'prompt_tokens', 'engine'],
    ['sglang', 'sglang:', 'cached_tokens', 'prompt_tokens', 'dp_rank'],
    ['atom', 'atom:', 'prefix_cache_cached_tokens', 'prefix_cache_full_tokens', 'engine_idx'],
    ['trt', 'trtllm_', 'prompt_cached_tokens', 'prompt_tokens', 'dp_rank'],
    ['tokenspeed', 'tokenspeed:', 'prefix_device_hit_tokens', 'prefix_prompt_tokens', 'dp_rank'],
  ] as const)(
    'omits a %s interval missing both counters on an active rank, retaining measured totals',
    (framework, stem, hits, denominator, rank) => {
      const counter = (main: number, small: number, labels: Record<string, string> = {}) => {
        const a = rateSeriesFor('a:1', { ...labels, [rank]: '0' }, 0, [main, main, main]);
        const b = rateSeriesFor('a:1', { ...labels, [rank]: '1' }, 0, [small, small, small]);
        b.timeslices.splice(1, 1);
        return { series: [a, b] };
      };
      const prompt = counter(100, 10);
      const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
        {
          [`${stem}prompt_tokens`]: prompt,
          [stem + denominator]: prompt,
          [stem + hits]: counter(50, 2, framework === 'sglang' ? { cache_source: 'device' } : {}),
          [`${stem}generation_tokens`]: counter(10, 1),
        },
        {},
        { framework, disagg: false, clientPromptTokens: 330, clientGenerationTokens: 33 },
      );
      // A missing tick on the smaller rank still passes whole-run 5% coverage.
      expect(promptTokenTotals).toMatchObject({ prompt: 320, prefixCacheHits: 154 });
      expect(series.prefillTps).toEqual([0, 2].map((t) => ({ t, value: 110 })));
      expect(series.decodeTps).toEqual([0, 2].map((t) => ({ t, value: 11 })));
      expect(series.prefixCacheHitsTps).toEqual([0, 2].map((t) => ({ t, value: 52 })));
      expect(series.prefixCacheHitRate).toEqual([0, 2].map((t) => ({ t, value: 52 / 110 })));
    },
  );

  it('respects staggered rank edges, measured zeros and gauges on the worker clock', () => {
    const a = { worker_id: 'p', dynamo_component: 'prefill', dp_rank: '0' };
    const b = { ...a, dp_rank: '1' };
    const first = rateSeriesFor('a:1', a, 0, [10, 10, 10, 10, 10, 10]);
    const second = rateSeriesFor('a:1', b, 0.2e9, [20, 0, 20, 20, 20]);
    second.timeslices.splice(2, 1);
    const gauge = {
      series: [first, second].map((s) => ({
        ...s,
        timeslices: s.timeslices.map((slice) => ({ ...slice, avg: 2 })),
      })),
    };
    const { series } = computeChartDataFromMetricPhases(
      {
        'sglang:prompt_tokens': { series: [first, second] },
        'sglang:num_running_reqs': gauge,
        'sglang:num_queue_reqs': gauge,
      },
      {},
      { framework: 'dynamo-sglang', disagg: true },
    );
    expect(series.prefillTps).toEqual([
      { t: 0, value: 10 },
      { t: 1, value: 30 },
      { t: 2, value: 10 },
      { t: 4, value: 30 },
      { t: 5, value: 10 },
    ]);
    expect(series.metricSources[0]?.promptTps).toEqual(series.prefillTps);
    expect(series.queueDepth.find(({ t }) => t === 3)).toEqual({
      t: 3,
      running: 2,
      waiting: 2,
      total: 4,
    });
  });

  it.each(['worker_id', 'dp_rank', 'engine_idx'])(
    'does not borrow another %s denominator behind the same engine label',
    (key) => {
      const counters = (a: number, b: number) => ({
        series: [a, b].map((value, i) =>
          rateSeriesFor('a:1', { engine: '0', [key]: String(i) }, 0, [value]),
        ),
      });
      const { series } = computeChartDataFromMetricPhases(
        { 'vllm:prompt_tokens': counters(100, 10), 'vllm:prefix_cache_hits': counters(0, 20) },
        {},
      );
      expect(series.prefillTps).toEqual([{ t: 0, value: 110 }]);
      expect(series.prefixCacheHitRate).toEqual([]);
      expect(series.prefixCacheHitsTps).toEqual([]);
    },
  );

  it('does not pair running or hits on DP 0 with waiting or queries on DP 1 behind engine 0', () => {
    const { series } = computeChartDataFromMetricPhases(
      {
        'vllm:prefix_cache_hits': sameEngineMetric('0', 20),
        'vllm:prefix_cache_queries': sameEngineMetric('1', 100),
        'vllm:num_requests_running': sameEngineMetric('0', 2),
        'vllm:num_requests_waiting': sameEngineMetric('1', 1),
      },
      {},
    );
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(series.prefixCacheHitsTps).toEqual([]);
    expect(series.queueDepth).toEqual([]);
  });

  it.each(['tp_rank', 'pp_rank', 'ep_rank', 'moe_ep_rank'])(
    'averages %s copies before checking cache support and counting profiling deltas',
    (shard) => {
      const copy = (rank: string, start: number, rate: number) =>
        rateSeriesFor('a:1', { dp_rank: '0', [shard]: rank }, start, [rate, rate]);
      const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
        {
          'vllm:prompt_tokens': { series: [copy('1', 1e6, 110), copy('0', 0, 90)] },
          'vllm:prefix_cache_hits': { series: [copy('0', 0, 60), copy('1', 0, 60)] },
          'vllm:prefix_cache_queries': { series: [copy('0', 0, 100)] },
        },
        {},
      );
      expect(series.prefillTps).toEqual([
        { t: 0, value: 100 },
        { t: 1, value: 100 },
      ]);
      expect(series.prefixCacheHitRate.map((p) => p.value)).toEqual([0.6, 0.6]);
      expect(promptTokenTotals).toMatchObject({ prompt: 200, prefixCacheHits: 120 });
    },
  );

  it('keeps non-overlapping shard intervals, independent DP ranks and phase boundaries separate', () => {
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      {
        'vllm:prompt_tokens': {
          series: [
            shardRate('0', '0', 1, 10),
            shardRate('0', '1', 2, 20),
            shardRate('1', '0', 1, 100),
            shardRate('1', '1', 1, 100),
          ],
        },
      },
      { 'vllm:prompt_tokens': { series: [shardRate('0', '1', 0, 5), shardRate('0', '0', 0, 5)] } },
    );
    expect(series.prefillTps).toEqual([
      { t: 0, value: 5 },
      { t: 1, value: 110 },
      { t: 2, value: 20 },
    ]);
    expect(promptTokenTotals.prompt).toBe(130);
  });

  it.each([
    [442431, 411290, 236614],
    [443347, 664968, 5394000],
  ])('bins actual deltas on each side of the warmup boundary (#%i)', (_, tokens, ns) => {
    const boundary = 1e9 + ns;
    const counter = (start: number, first: number, last: number) => ({
      series: [
        {
          timeslices: [
            { start_ns: start, end_ns: start + 1e9, rate: first },
            {
              start_ns: start + 1e9,
              end_ns: start + 1e9 + ns,
              total: last,
              rate: (last * 1e9) / ns,
              is_complete: false,
            },
          ],
        },
      ],
    });
    const warmup = {
      'sglang:prompt_tokens': counter(0, 10, tokens),
      'sglang:cached_tokens': {
        series: counter(0, 3, tokens / 2).series.map((s) => ({
          ...s,
          labels: { cache_source: 'device' },
        })),
      },
    };
    const profile = {
      'sglang:prompt_tokens': counter(boundary, 100, 40),
      'sglang:cached_tokens': {
        series: counter(boundary, 80, 30).series.map((s) => ({
          ...s,
          labels: { cache_source: 'device' },
        })),
      },
    };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(profile, warmup);
    expect(series.prefillTps.map((p) => p.value)).toEqual([10, tokens, 100, 40]);
    expect(series.prefillTps[2]?.t).toBeCloseTo(boundary / 1e9, 8);
    expect(series.prefixCacheHitsTps.map((p) => p.value)).toEqual([3, tokens / 2, 80, 30]);
    expect(series.prefixCacheHitRate.map((p) => p.value)).toEqual([0.3, 0.5, 0.8, 0.75]);
    expect(promptTokenTotals.prompt).toBe(140);
    expect(promptTokenTotals.prefixCacheHits).toBe(110);
  });

  it('does not average coincident phase scrapes or infer hits from a different phase', () => {
    const { series } = computeChartDataFromMetricPhases(
      {
        'vllm:prompt_tokens': at(120),
        'vllm:prefix_cache_queries': at(120),
      },
      { 'vllm:prompt_tokens': at(80), 'vllm:prefix_cache_hits': at(40) },
    );
    expect(series.prefillTps).toEqual([{ t: 0, value: 120 }]);
    expect(series.prefixCacheHitRate).toEqual([]);
  });

  it('sums components scraped on offset grids instead of emitting a comb', async () => {
    const cs = await computeChartSeries(
      rateBlob('vllm:prompt_tokens', [
        rateSeriesFor('http://a:8000/metrics', { worker_id: 'a' }, 0, [100, 100, 100]),
        rateSeriesFor('http://b:8000/metrics', { worker_id: 'b' }, 0.016e9, [20, 20, 20]),
      ]),
    );
    expect(cs?.prefillTps).toEqual([
      { t: 0, value: 100 },
      { t: 1, value: 120 },
      { t: 2, value: 120 },
    ]);
  });

  it('ignores a label split that reports nothing rather than halving the rate', async () => {
    const cs = await computeChartSeries(
      rateBlob('sglang:generation_tokens', [
        rateSeriesFor('http://a:8000/metrics', { is_streaming: 'false' }, 0, [0, 0, 0, 0]),
        rateSeriesFor('http://a:8000/metrics', { is_streaming: 'true' }, 0.016e9, [80, 90, 70, 60]),
      ]),
    );
    expect(cs?.decodeTps.map((p) => p.value)).toEqual([0, 80, 90, 70]);
  });

  it('preserves the token total, which the cumulative charts read as a sum', async () => {
    const rates = [10, 40, 0, 25, 5];
    const aligned = await computeChartSeries(
      rateBlob('vllm:prompt_tokens', [
        rateSeriesFor('http://a:8000/metrics', { worker_id: 'a' }, 0, rates),
        rateSeriesFor('http://b:8000/metrics', { worker_id: 'b' }, 0, rates),
      ]),
    );
    expect(total(aligned?.prefillTps)).toBe(160);
    expect(aligned?.prefillTps.map((p) => p.t)).toEqual([0, 1, 2, 3, 4]);

    const offset = await computeChartSeries(
      rateBlob('vllm:prompt_tokens', [
        rateSeriesFor('http://a:8000/metrics', { worker_id: 'a' }, 0, rates),
        rateSeriesFor('http://b:8000/metrics', { worker_id: 'b' }, 0.4e9, rates),
      ]),
    );
    expect(total(offset?.prefillTps)).toBe(155);
    expect(offset?.prefillTps.map((p) => p.t)).toEqual([0, 1, 2, 3, 4]);
  });

  it('counts mirrored API-server frontends once, not twice', async () => {
    const cs = await computeChartSeries(
      rateBlob('vllm:prompt_tokens', [
        rateSeriesFor('http://localhost:8888/metrics', { engine: '0' }, 0, [500, 500, 500]),
        rateSeriesFor('http://localhost:8889/metrics', { engine: '0' }, 0.019e9, [500, 500, 500]),
      ]),
    );
    expect(cs?.prefillTps.map((p) => p.value)).toEqual([500, 500, 500]);
  });

  it('keeps endpoints that disagree, which are engines rather than mirrors', async () => {
    const cs = await computeChartSeries(
      rateBlob('vllm:prompt_tokens', [
        rateSeriesFor('http://localhost:8888/metrics', { engine: '0' }, 0, [100, 100, 100]),
        rateSeriesFor('http://localhost:8889/metrics', { engine: '0' }, 0, [900, 900, 900]),
      ]),
    );
    expect(cs?.prefillTps.map((p) => p.value)).toEqual([1000, 1000, 1000]);
  });

  it('does not divide unrelated windows just because both land on the same lattice', async () => {
    const cs = await computeChartSeries(
      gzipSync(
        Buffer.from(
          JSON.stringify({
            metrics: {
              'vllm:prefix_cache_hits': {
                series: [
                  rateSeriesFor('http://a:8000/metrics', { engine: '0' }, 0.18e9, [75, 75]),
                  rateSeriesFor('http://a:8000/metrics', { engine: '1' }, 0.34e9, [75, 75]),
                ],
              },
              'vllm:prefix_cache_queries': {
                series: [
                  rateSeriesFor('http://a:8000/metrics', { engine: '0' }, 0, [100, 100]),
                  rateSeriesFor('http://a:8000/metrics', { engine: '1' }, 0.5e9, [100, 100]),
                ],
              },
            },
          }),
        ),
      ),
    );
    expect(cs?.prefixCacheHitRate).toEqual([]);
  });

  it('sums queue depth across workers on their own scrape offsets', async () => {
    const json = JSON.stringify({
      metrics: {
        'vllm:num_requests_running': {
          series: [0, 1, 2, 3].map((w) => ({
            endpoint_url: `http://10.0.0.${w}:7500/metrics`,
            labels: { worker_id: `w${w}` },
            timeslices: [
              { start_ns: w * 0.01e9, end_ns: w * 0.01e9 + 1e9, avg: 2 },
              { start_ns: w * 0.01e9 + 1e9, end_ns: w * 0.01e9 + 2e9, avg: 2 },
            ],
          })),
        },
        'vllm:num_requests_waiting': {
          series: [0, 1, 2, 3].map((w) => ({
            endpoint_url: `http://10.0.0.${w}:7500/metrics`,
            labels: { worker_id: `w${w}` },
            timeslices: [
              { start_ns: w * 0.01e9, end_ns: w * 0.01e9 + 1e9, avg: 1 },
              { start_ns: w * 0.01e9 + 1e9, end_ns: w * 0.01e9 + 2e9, avg: 1 },
            ],
          })),
        },
      },
    });
    const cs = await computeChartSeries(gzipSync(Buffer.from(json)));
    expect(cs?.queueDepth.at(-1)).toEqual({ t: 1, running: 8, waiting: 4, total: 12 });
  });

  it('leaves a single-component metric on a plain one-per-tick grid', async () => {
    const cs = await computeChartSeries(
      rateBlob('vllm:generation_tokens', [
        rateSeriesFor('http://a:8000/metrics', { engine: '0' }, 0, [10, 20, 30]),
      ]),
    );
    expect(cs?.decodeTps).toEqual([
      { t: 0, value: 10 },
      { t: 1, value: 20 },
      { t: 2, value: 30 },
    ]);
  });
});

const trtllmCounter = (
  endpoint_url: string,
  dynamo_component: 'prefill' | 'backend',
  slices: [startS: number, total: number][],
) => ({
  endpoint_url,
  labels: { dynamo_component, worker_id: endpoint_url },
  timeslices: slices.map(([startS, tokenCount]) => ({
    start_ns: startS * 1e9,
    end_ns: (startS + 1) * 1e9,
    total: tokenCount,
    rate: tokenCount,
  })),
});

function unlabelled(metrics: MetricsMap): MetricsMap {
  return Object.fromEntries(
    Object.entries(metrics).map(([name, metric]) => [
      name,
      { series: metric.series!.map(({ labels: _labels, ...series }) => series) },
    ]),
  );
}

describe('TRT-LLM disaggregated prompt-token totals', () => {
  const prefillUrl = 'http://prefill:7500/metrics';
  const decodeUrls = ['http://decode-a:7501/metrics', 'http://decode-b:7502/metrics'];

  // One prefill server computes 3% of 1000 prompt tokens; each decode server re-reports
  // the 500 prompt tokens it received by transfer, with `decodeCached` of them as cached.
  const disaggMetrics = (decodeCached: number): MetricsMap => ({
    trtllm_prompt_tokens: {
      series: [
        trtllmCounter(prefillUrl, 'prefill', [[0, 1000]]),
        ...decodeUrls.map((url) => trtllmCounter(url, 'backend', [[0, 500]])),
      ],
    },
    trtllm_prompt_cached_tokens: {
      series: [
        trtllmCounter(prefillUrl, 'prefill', [[0, 970]]),
        ...decodeUrls.map((url) => trtllmCounter(url, 'backend', [[0, decodeCached]])),
      ],
    },
  });

  it.each([
    ['counts transferred KV as cached', 500],
    ['reports no cached tokens', 0],
  ])('reads the hit rate from prefill when decode %s', (_, decodeCached) => {
    const { promptTokenTotals, series } = computeChartDataFromMetricPhases(
      disaggMetrics(decodeCached),
      {},
      { framework: 'dynamo-trt', disagg: true },
    );
    expect(promptTokenTotals.prompt).toBe(1000);
    expect(promptTokenTotals.prefixCacheHits).toBe(970);
    expect(series.prefixCacheHitRate).toEqual([{ t: 0, value: 0.97 }]);
    const decodeSource = series.metricSources.find(({ source }) => source.role === 'decode');
    expect(decodeSource?.promptTps).toEqual([{ t: 0, value: 500 }]);
  });

  it('resolves roles from other metrics when native counters have no labels', () => {
    const metrics = disaggMetrics(0);
    metrics['roles'] = { series: metrics['trtllm_prompt_tokens']!.series };
    for (const name of ['trtllm_prompt_tokens', 'trtllm_prompt_cached_tokens']) {
      metrics[name] = {
        series: metrics[name]!.series!.map(({ labels: _labels, ...series }) => series),
      };
    }
    const { promptTokenTotals } = computeChartDataFromMetricPhases(
      metrics,
      {},
      {
        framework: 'dynamo-trt',
        disagg: true,
      },
    );
    expect(promptTokenTotals.prompt).toBe(1000);
    expect(promptTokenTotals.prefixCacheHits).toBe(970);
  });

  it('uses identified prefill endpoints when decode counters have no role labels', () => {
    const metrics = disaggMetrics(0);
    for (const name of Object.keys(metrics)) {
      metrics[name] = {
        series: metrics[name]!.series!.map((series) =>
          series.endpoint_url === prefillUrl ? series : { ...series, labels: {} },
        ),
      };
    }
    const { promptTokenTotals } = computeChartDataFromMetricPhases(
      metrics,
      {},
      {
        framework: 'dynamo-trt',
        disagg: true,
      },
    );
    expect(promptTokenTotals.prompt).toBe(1000);
    expect(promptTokenTotals.prefixCacheHits).toBe(970);
  });

  it('does not substitute decode-only measurements for missing prefill data', () => {
    const metrics = disaggMetrics(0);
    for (const name of Object.keys(metrics)) {
      metrics[name] = {
        series: metrics[name]!.series!.filter((series) => series.endpoint_url !== prefillUrl),
      };
    }
    const { promptTokenTotals, series } = computeChartDataFromMetricPhases(
      metrics,
      {},
      {
        framework: 'dynamo-trt',
        disagg: true,
      },
    );
    expect(promptTokenTotals.prompt).toBe(0);
    expect(series.prefixCacheHitRate).toEqual([]);
    expect(series.prefillTps).toEqual([]);
    expect(series.metricSources[0]?.promptTps).toEqual([{ t: 0, value: 500 }]);
  });

  it('reads roles from OpenEngine phase labels when counters have no Dynamo role', () => {
    // Dynamo sidecar mode scrapes TRT-LLM's own OpenEngine endpoint, which names no
    // Dynamo component; its RPC outcomes carry the phase the engine serves.
    const metrics: MetricsMap = {
      ...unlabelled(disaggMetrics(0)),
      trtllm_openengine_rpc_outcomes: {
        series: [
          { endpoint_url: prefillUrl, labels: { phase: 'prefill', outcome: 'completed' } },
          ...decodeUrls.map((url) => ({
            endpoint_url: url,
            labels: { phase: 'decode', outcome: 'completed' },
          })),
        ],
      },
    };
    const { promptTokenTotals, series } = computeChartDataFromMetricPhases(
      metrics,
      {},
      { framework: 'dynamo-trt', disagg: true },
    );
    expect(promptTokenTotals.prompt).toBe(1000);
    expect(promptTokenTotals.prefixCacheHits).toBe(970);
    expect(promptTokenTotals.rolesUnidentified).toBeUndefined();
    expect(series.metricSources.map(({ source }) => source.role).toSorted()).toEqual([
      'decode',
      'decode',
      'prefill',
    ]);
  });

  it('flags disaggregated totals when no endpoint has a role', () => {
    const metrics = unlabelled(disaggMetrics(0));
    const disagg = computeChartDataFromMetricPhases(
      metrics,
      {},
      { framework: 'dynamo-trt', disagg: true },
    );
    const aggregated = computeChartDataFromMetricPhases(
      metrics,
      {},
      { framework: 'dynamo-trt', disagg: false },
    );
    expect(disagg.promptTokenTotals.rolesUnidentified).toBe(true);
    expect(aggregated.promptTokenTotals.rolesUnidentified).toBeUndefined();
  });

  it('still sums every endpoint of an aggregated deployment', () => {
    const { promptTokenTotals } = computeChartDataFromMetricPhases(
      disaggMetrics(500),
      {},
      { framework: 'dynamo-trt', disagg: false },
    );
    expect(promptTokenTotals.prompt).toBe(2000);
    expect(promptTokenTotals.prefixCacheHits).toBe(1970);
  });
});

const tokenSpeedCounter = (endpoint_url: string, tokens: number[]) => ({
  endpoint_url,
  labels: { app_key: '', dp_rank: '0', model_name: 'zai-org/GLM-5.3-Flash' },
  timeslices: tokens.map((count, second) => ({
    start_ns: second * 1e9,
    end_ns: (second + 1) * 1e9,
    total: count,
    rate: count,
  })),
});

const unlabelledCounter = (tokens: number[]) => ({
  series: [{ timeslices: tokenSpeedCounter('', tokens).timeslices }],
});

describe('TokenSpeed prompt and prefix-cache counters', () => {
  const engineUrl = 'http://engine:6800/metrics';

  // Two 1 s scrapes admit 1000 then 500 prompt tokens. The first request only ends in the
  // second scrape, so the ended-request counter lags the admission counters.
  const tokenSpeedMetrics = (suffix: '' | '_total' = ''): MetricsMap => ({
    [`tokenspeed:prefix_prompt_tokens${suffix}`]: {
      series: [tokenSpeedCounter(engineUrl, [1000, 500])],
    },
    [`tokenspeed:prefix_device_hit_tokens${suffix}`]: {
      series: [tokenSpeedCounter(engineUrl, [900, 300])],
    },
    [`tokenspeed:prompt_tokens${suffix}`]: { series: [tokenSpeedCounter(engineUrl, [0, 1000])] },
    [`tokenspeed:generation_tokens${suffix}`]: { series: [tokenSpeedCounter(engineUrl, [40, 60])] },
    // A recovery-probe gain, not admitted hits.
    [`tokenspeed:prefix_host_gain_tokens${suffix}`]: {
      series: [tokenSpeedCounter(engineUrl, [64, 0])],
    },
  });

  it.each(['', '_total'] as const)(
    'charts counters exported with a "%s" suffix against admitted prompt tokens',
    async (suffix) => {
      const blob = gzipSync(Buffer.from(JSON.stringify({ metrics: tokenSpeedMetrics(suffix) })));
      const data = await computeChartData(blob, { framework: 'tokenspeed' });
      const { series, promptTokenTotals } = data!;

      expect(series.prefixCacheHitRate).toEqual([
        { t: 0, value: 0.9 },
        { t: 1, value: 0.6 },
      ]);
      expect(series.prefixCacheHitsTps).toEqual([
        { t: 0, value: 900 },
        { t: 1, value: 300 },
      ]);
      expect(series.prefillTps).toEqual([
        { t: 0, value: 0 },
        { t: 1, value: 1000 },
      ]);
      expect(series.decodeTps).toEqual([
        { t: 0, value: 40 },
        { t: 1, value: 60 },
      ]);
      expect(series.promptTokensBySource).toEqual({
        'cache hit (HBM)': [
          { t: 0, value: 900 },
          { t: 1, value: 300 },
        ],
        'compute (miss)': [
          { t: 0, value: 100 },
          { t: 1, value: 200 },
        ],
      });
      expect(series.hostKvCacheUsage).toEqual([]);
      expect(promptTokenTotals).toEqual({
        prompt: 1500,
        prefixCacheHits: 1200,
        bySource: { 'cache hit (HBM)': 1200 },
      });
      expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toEqual({
        gpu: 0.8,
        cpu: null,
      });
    },
  );

  it.each(['', '_total'] as const)(
    'charts Host cache hits as CPU offload once "prefix_host_hit_tokens%s" is exported',
    (suffix) => {
      const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
        {
          ...tokenSpeedMetrics(suffix),
          [`tokenspeed:prefix_host_hit_tokens${suffix}`]: {
            series: [tokenSpeedCounter(engineUrl, [50, 100])],
          },
        },
        {},
      );

      expect(series.prefixCacheHitRate.map((point) => point.value)).toEqual([0.9, 0.6]);
      expect(series.promptTokensBySource).toEqual({
        'cache hit (HBM)': [
          { t: 0, value: 900 },
          { t: 1, value: 300 },
        ],
        'cache hit (CPU offload)': [
          { t: 0, value: 50 },
          { t: 1, value: 100 },
        ],
        'compute (miss)': [
          { t: 0, value: 50 },
          { t: 1, value: 100 },
        ],
      });
      expect(promptTokenTotals.bySource).toEqual({
        'cache hit (HBM)': 1200,
        'cache hit (CPU offload)': 150,
      });
      expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toEqual({ gpu: 0.8, cpu: 0.1 });
    },
  );

  // TokenSpeed exports the Host pool and the Host hit histogram with the Host cache off too.
  const hostCacheMetrics = (totalBlocks: number, hostHitTokens: number[]): MetricsMap => ({
    'tokenspeed:host_cache_blocks': {
      series: [
        {
          endpoint_url: engineUrl,
          labels: { state: 'total' },
          timeslices: [{ start_ns: 0, end_ns: 1e9, avg: totalBlocks }],
        },
        {
          endpoint_url: engineUrl,
          labels: { state: 'free' },
          timeslices: [{ start_ns: 0, end_ns: 1e9, avg: 0 }],
        },
      ],
    },
    'tokenspeed:prefix_host_hit_ratio': {
      series: [
        {
          endpoint_url: engineUrl,
          labels: {},
          timeslices: hostHitTokens.map((sum, i) => ({
            start_ns: i * 1e9,
            end_ns: (i + 1) * 1e9,
            sum,
          })),
        },
      ],
    },
  });

  it.each([
    ['a configured Host cache that served no hits', 12283, [0, 0], 0, 0],
    ['a configured Host cache whose hits only reach the histogram', 12283, [50, 100], 150, 0.1],
  ] as const)('reports a CPU hit rate for %s', async (_name, blocks, hostHits, hostTotal, cpu) => {
    const metrics = { ...tokenSpeedMetrics(), ...hostCacheMetrics(blocks, [...hostHits]) };
    const blob = gzipSync(Buffer.from(JSON.stringify({ metrics })));
    const { promptTokenTotals } = (await computeChartData(blob, { framework: 'tokenspeed' }))!;

    expect(promptTokenTotals).toEqual({
      prompt: 1500,
      prefixCacheHits: 1200,
      bySource: { 'cache hit (HBM)': 1200, 'cache hit (CPU offload)': hostTotal },
      hostCacheConfigured: true,
    });
    expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toEqual({ gpu: 0.8, cpu });
  });

  const hostBlocks = (state: string, blocks: number[], rank = '0', endpoint = engineUrl) => ({
    endpoint_url: endpoint,
    labels: { state, dp_rank: rank },
    timeslices: blocks.map((avg, i) => ({ start_ns: i * 1e9, end_ns: (i + 1) * 1e9, avg })),
  });
  const hostUsage = async (series: ReturnType<typeof hostBlocks>[]) => {
    const metrics = { ...tokenSpeedMetrics(), 'tokenspeed:host_cache_blocks': { series } };
    const blob = gzipSync(Buffer.from(JSON.stringify({ metrics })));
    const data = await computeChartData(blob, { framework: 'tokenspeed' });
    return data!.series.hostKvCacheUsage;
  };

  it('charts Host KV usage as the occupied share of the Host blocks', async () => {
    expect(
      await hostUsage([hostBlocks('total', [1000, 1000]), hostBlocks('free', [750, 0])]),
    ).toEqual([
      { t: 0, value: 0.25 },
      { t: 1, value: 1 },
    ]);
  });

  it.each([
    ['ranks', '1', engineUrl],
    ['endpoints', '0', 'http://engine-b:6800/metrics'],
  ])('weights Host KV usage by pool size across %s', async (_name, rank, endpoint) => {
    expect(
      await hostUsage([
        hostBlocks('total', [1000, 1000]),
        hostBlocks('free', [1000, 400]),
        hostBlocks('total', [3000, 3000], rank, endpoint),
        hostBlocks('free', [1000, 0], rank, endpoint),
      ]),
    ).toEqual([
      { t: 0, value: 0.5 },
      { t: 1, value: 0.9 },
    ]);
  });

  it('skips Host KV windows where a rank reports only one state', async () => {
    expect(
      await hostUsage([
        hostBlocks('total', [1000, 1000]),
        hostBlocks('free', [500, 500]),
        hostBlocks('total', [1000, 1000], '1'),
        hostBlocks('free', [500], '1'),
      ]),
    ).toEqual([{ t: 0, value: 0.5 }]);
  });

  it('leaves Host KV usage empty for a pool of 0 blocks', async () => {
    expect(await hostUsage([hostBlocks('total', [0, 0]), hostBlocks('free', [0, 0])])).toEqual([]);
  });

  it('leaves the CPU hit rate empty when no Host cache is configured', async () => {
    const metrics = { ...tokenSpeedMetrics(), ...hostCacheMetrics(0, [0, 0]) };
    const blob = gzipSync(Buffer.from(JSON.stringify({ metrics })));
    const { promptTokenTotals } = (await computeChartData(blob, { framework: 'tokenspeed' }))!;

    expect(promptTokenTotals.bySource).toEqual({ 'cache hit (HBM)': 1200 });
    expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toEqual({ gpu: 0.8, cpu: null });
  });

  it.each(['', '_total'] as const)(
    'reads prompt counters from prefill when decode exposes "decode_prefix_prompt_tokens%s"',
    (suffix) => {
      const decodeUrl = 'http://decode:6801/metrics';
      const metrics = tokenSpeedMetrics();
      // Decode admits the prompts it has received so far again, as fully cached, and reports
      // them when its requests end. Its totals differ from prefill's, so the two endpoints are
      // not mistaken for mirrors of one engine.
      for (const [name, tokens] of [
        ['tokenspeed:prefix_prompt_tokens', [800, 100]],
        ['tokenspeed:prefix_device_hit_tokens', [800, 100]],
        ['tokenspeed:prompt_tokens', [0, 800]],
      ] as const) {
        metrics[name]!.series!.push(tokenSpeedCounter(decodeUrl, [...tokens]));
      }
      metrics['tokenspeed:generation_tokens'] = {
        series: [tokenSpeedCounter(decodeUrl, [40, 60])],
      };
      const unscoped = computeChartDataFromMetricPhases(metrics, {});
      expect(unscoped.promptTokenTotals.prompt).toBe(2400);
      expect(unscoped.promptTokenTotals.prefixCacheHits).toBe(2100);

      metrics[`tokenspeed:decode_prefix_prompt_tokens${suffix}`] = {
        series: [tokenSpeedCounter(decodeUrl, [800, 100])],
      };
      const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {});

      expect(promptTokenTotals).toEqual({
        prompt: 1500,
        prefixCacheHits: 1200,
        bySource: { 'cache hit (HBM)': 1200 },
      });
      expect(series.prefixCacheHitRate.map((point) => point.value)).toEqual([0.9, 0.6]);
      expect(series.prefillTps.map((point) => point.value)).toEqual([0, 1000]);
      expect(series.decodeTps.map((point) => point.value)).toEqual([40, 60]);
    },
  );

  it('sums engines on different endpoints that share labels and load', () => {
    const metrics = tokenSpeedMetrics();
    for (const metric of Object.values(metrics)) {
      const [series] = metric.series!;
      metric.series!.push({ ...series, endpoint_url: 'http://engine-b:6800/metrics' });
    }
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(metrics, {});

    expect(promptTokenTotals).toEqual({
      prompt: 3000,
      prefixCacheHits: 2400,
      bySource: { 'cache hit (HBM)': 2400 },
    });
    expect(series.prefixCacheHitRate.map((point) => point.value)).toEqual([0.9, 0.6]);
    expect(series.prefillTps.map((point) => point.value)).toEqual([0, 2000]);
    expect(series.decodeTps.map((point) => point.value)).toEqual([80, 120]);
  });

  it('keeps the admitted denominator and CPU offload source to TokenSpeed', () => {
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      {
        'vllm:prefix_cache_hits': unlabelledCounter([75, 60]),
        'vllm:prompt_tokens': unlabelledCounter([1000, 900]),
        'vllm:generation_tokens': unlabelledCounter([500, 400]),
      },
      {},
    );

    expect(promptTokenTotals).toEqual({
      prompt: 1900,
      prefixCacheHits: 135,
      bySource: { 'cache hit (HBM)': 135 },
    });
    expect(series.promptTokensBySource).toEqual({
      'cache hit (HBM)': [
        { t: 0, value: 75 },
        { t: 1, value: 60 },
      ],
      'compute (miss)': [
        { t: 0, value: 925 },
        { t: 1, value: 840 },
      ],
    });
    expect(series.prefixCacheHitRate).toEqual([
      { t: 0, value: 0.075 },
      { t: 1, value: 60 / 900 },
    ]);
  });
});
