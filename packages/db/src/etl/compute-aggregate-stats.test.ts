import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';

import {
  STATS_VERSION,
  computeAggregateStats,
  computeProfileAggregateStatsFromCompressedChunks,
  mergeProfileStatsUpgrade,
  withServerMetricAggregateStats,
} from './compute-aggregate-stats.js';

function makeProfileBlob(
  requests: { isl: number; osl: number; rl?: number; ttft?: number; cancelled?: boolean }[],
) {
  const lines = requests.map((r, i) =>
    JSON.stringify({
      metadata: {
        benchmark_phase: 'profiling',
        conversation_id: `conv-${i}`,
        turn_index: 0,
        was_cancelled: r.cancelled,
      },
      metrics: {
        input_sequence_length: { value: r.isl, unit: 'tokens' },
        output_sequence_length: { value: r.osl, unit: 'tokens' },
        request_latency: { value: r.rl ?? 1000, unit: 'ms' },
        time_to_first_token: { value: r.ttft ?? 100, unit: 'ms' },
      },
    }),
  );
  return gzipSync(Buffer.from(lines.join('\n')));
}

function makeServerBlob() {
  const json = JSON.stringify({
    metrics: {
      'vllm:kv_cache_usage_perc': {
        series: [
          {
            timeslices: [
              { start_ns: 0, end_ns: 1, avg: 0.2 },
              { start_ns: 1, end_ns: 2, avg: 0.5 },
              { start_ns: 2, end_ns: 3, avg: 0.8 },
            ],
          },
        ],
      },
      'vllm:prefix_cache_hits': {
        series: [{ timeslices: [{ start_ns: 0, rate: 80 }] }],
      },
      'vllm:prefix_cache_queries': {
        series: [{ timeslices: [{ start_ns: 0, rate: 100 }] }],
      },
    },
  });
  return gzipSync(Buffer.from(json));
}

function counter(rate: number, decodeOnly = false, decodeRate = rate) {
  return {
    series: Array.from({ length: decodeOnly ? 16 : 32 }, (_, index) => {
      const worker = Math.floor(index / 4) + (decodeOnly ? 4 : 0);
      return {
        endpoint_url: `worker-${worker}`,
        labels: { dp_rank: String(index % 4) },
        timeslices: [0, 1].map((tick) => ({
          start_ns: tick * 1e9 + worker * 1e7,
          end_ns: (tick + 1) * 1e9 + worker * 1e7,
          rate: worker >= 4 ? decodeRate : rate,
        })),
      };
    }),
  };
}

describe('computeAggregateStats', () => {
  it.each(['', '_total'])(
    'aligns 4P/4D TokenSpeed rank scrapes for 449595/449596 (%s)',
    async (suffix) => {
      const metrics = {
        'tokenspeed:kv_cache_usage_perc': {
          series: counter(0).series.map(({ endpoint_url, labels }, i) => ({
            endpoint_url,
            labels,
            timeslices: [{ start_ns: 0, end_ns: 1e9, avg: i < 16 ? 0.25 : 0.75 }],
          })),
        },
        [`tokenspeed:prefix_prompt_tokens${suffix}`]: counter(100),
        [`tokenspeed:prefix_device_hit_tokens${suffix}`]: counter(10, false, 90),
        [`tokenspeed:decode_prefix_prompt_tokens${suffix}`]: counter(100, true),
        [`tokenspeed:prompt_tokens${suffix}`]: counter(100),
        [`tokenspeed:generation_tokens${suffix}`]: counter(5, true),
      };
      const stats = await computeAggregateStats({
        profileBlob: null,
        serverBlob: gzipSync(JSON.stringify({ metrics })),
        metricsContext: {
          framework: 'tokenspeed',
          disagg: true,
          clientPromptTokens: 3200,
          clientGenerationTokens: 160,
        },
      });
      expect(stats.prefixCacheHitRate).toMatchObject({ n: 2, mean: 0.1 });
      expect(stats.kvCacheUtil).toMatchObject({ n: 1, mean: 0.5 });
    },
  );

  it.each(['dynamo-sglang', 'mori-sglang', 'sglang'])(
    'excludes warmup and collapses TP copies before averaging %s P/D KV',
    async (framework) => {
      const metrics = {
        'sglang:token_usage': {
          series: [gauge('p', '0', 0.2), gauge('p', '1', 0.2), gauge('d', '0', 0.8)],
        },
      };
      const warmup_metrics = {
        'sglang:token_usage': { series: [gauge('p', '0', 0.01, 0)] },
      };
      const stats = await computeAggregateStats({
        profileBlob: null,
        serverBlob: gzipSync(JSON.stringify({ metrics, warmup_metrics })),
        metricsContext: { framework, disagg: true, endpointRoles: { p: 'prefill', d: 'decode' } },
      });
      expect(stats.kvCacheUtil).toMatchObject({ n: 1, mean: 0.5 });
      expect(stats.prefixCacheHitRate).toBeNull();
    },
  );

  it('returns the current STATS_VERSION in the bundle', async () => {
    const stats = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    expect(stats.version).toBe(STATS_VERSION);
  });

  it('leaves every metric null when both blobs are null', async () => {
    const stats = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    expect(stats.isl).toBeNull();
    expect(stats.osl).toBeNull();
    expect(stats.kvCacheUtil).toBeNull();
    expect(stats.prefixCacheHitRate).toBeNull();
    expect(stats.e2elPerOsl).toBeNull();
  });

  it('computes ISL/OSL percentiles + the E2EL/OSL ratio bundle from the profile blob', async () => {
    const profileBlob = makeProfileBlob([
      { isl: 100, osl: 50, rl: 1000, ttft: 100 },
      { isl: 200, osl: 75, rl: 2000, ttft: 200 },
      { isl: 300, osl: 100, rl: 3000, ttft: 300 },
    ]);
    const stats = await computeAggregateStats({ profileBlob, serverBlob: null });

    expect(stats.isl?.n).toBe(3);
    expect(stats.isl?.mean).toBeCloseTo(200, 6);
    expect(stats.osl?.n).toBe(3);
    expect(stats.osl?.mean).toBeCloseTo(75, 6);
    expect(stats.sequenceLengths.isl?.n).toBe(3);
    expect(stats.sequenceLengths.osl?.n).toBe(3);

    expect(stats.kvCacheUtil).toBeNull();
    expect(stats.prefixCacheHitRate).toBeNull();

    expect(stats.e2elPerOsl?.n).toBe(3);
    expect(stats.e2elPerOsl?.p50).toBeCloseTo(2 / 75, 6);
    expect(stats.e2elPerOsl?.p90).toBeCloseTo(2 / 75 + 0.8 * (0.03 - 2 / 75), 6);
  });

  it('excludes cancelled requests from every streamed profile distribution', async () => {
    const stats = await computeAggregateStats({
      profileBlob: makeProfileBlob([
        { isl: 100, osl: 50, rl: 1000 },
        { isl: 1_000_000, osl: 1_000_000, rl: 1_000_000, cancelled: true },
      ]),
      serverBlob: null,
    });

    expect(stats.isl?.n).toBe(1);
    expect(stats.isl?.p50).toBe(100);
    expect(stats.osl?.n).toBe(1);
    expect(stats.e2elPerOsl?.n).toBe(1);
    expect(stats.sequenceLengths.isl?.n).toBe(1);
    expect(stats.sequenceLengths.osl?.n).toBe(1);
  });

  it('uses the full response of each turn before computing E2EL/OSL percentiles', async () => {
    const metrics = {
      input_sequence_length: 100,
      output_sequence_length: 50,
      request_latency: 500,
      time_to_first_token: { value: 100, unit: 'ms' },
      full_decode_duration: { value: 900, unit: 'ms' },
    };
    const profileBlob = gzipSync(
      [
        JSON.stringify({ metrics }),
        JSON.stringify({ metrics: { ...metrics, full_response_request_latency: 2000 } }),
      ].join('\n'),
    );

    const stats = await computeAggregateStats({ profileBlob, serverBlob: null });

    expect(stats.e2elPerOsl?.n).toBe(2);
    expect(stats.e2elPerOsl?.p75).toBeCloseTo(0.035, 8);
    expect(stats.e2elPerOsl?.p90).toBeCloseTo(0.038, 8);
  });

  it('accepts a gzip profile split across arbitrarily small compressed chunks', async () => {
    const blob = makeProfileBlob([
      { isl: 100, osl: 50, rl: 1000 },
      { isl: 200, osl: 100, rl: 2000 },
    ]);
    const chunks = Array.from({ length: Math.ceil(blob.length / 7) }, (_, index) =>
      blob.subarray(index * 7, Math.min(blob.length, (index + 1) * 7)),
    );

    const stats = await computeProfileAggregateStatsFromCompressedChunks(chunks);
    expect(stats.isl?.n).toBe(2);
    expect(stats.osl?.n).toBe(2);
    expect(stats.e2elPerOsl?.n).toBe(2);
  });

  it('computes KV util + prefix hit rate from the server blob alone', async () => {
    const stats = await computeAggregateStats({
      profileBlob: null,
      serverBlob: makeServerBlob(),
    });
    expect(stats.kvCacheUtil?.n).toBe(3);
    expect(stats.kvCacheUtil?.mean).toBeCloseTo(0.5, 6);
    expect(stats.prefixCacheHitRate?.n).toBe(1);
    expect(stats.prefixCacheHitRate?.mean).toBeCloseTo(0.8, 6);

    expect(stats.isl).toBeNull();
    expect(stats.osl).toBeNull();
    expect(stats.e2elPerOsl).toBeNull();
  });

  it('tolerates a malformed profile blob by leaving its metrics null and warning', async () => {
    const garbage = Buffer.from('not-gzip-data');
    const warnings: string[] = [];
    const stats = await computeAggregateStats({ profileBlob: garbage, serverBlob: null }, warnings);
    expect(stats.isl).toBeNull();
    expect(stats.osl).toBeNull();
    expect(stats.e2elPerOsl).toBeNull();
    expect(stats.version).toBe(STATS_VERSION);
    expect(warnings).toEqual([
      expect.stringMatching(
        /^profile export unreadable \(.+\), so ISL, OSL and E2EL\/OSL stats are empty$/u,
      ),
    ]);
  });

  it('warns about a truncated profile even after some chunks arrived', async () => {
    const blob = makeProfileBlob([{ isl: 100, osl: 50 }]);
    const warnings: string[] = [];
    const stats = await computeProfileAggregateStatsFromCompressedChunks(
      [blob.subarray(0, -4)],
      warnings,
    );
    expect(stats.isl).toBeNull();
    expect(warnings).toHaveLength(1);
  });

  it('does not warn when there is no profile at all', async () => {
    const warnings: string[] = [];
    await computeAggregateStats({ profileBlob: null, serverBlob: makeServerBlob() }, warnings);
    await computeProfileAggregateStatsFromCompressedChunks([], warnings);
    await computeProfileAggregateStatsFromCompressedChunks([Buffer.alloc(0)], warnings);
    expect(warnings).toEqual([]);
  });

  it('warns when the profile source itself fails before yielding bytes', async () => {
    const failing: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('read failed')) }),
    };
    const warnings: string[] = [];
    await computeProfileAggregateStatsFromCompressedChunks(failing, warnings);
    expect(warnings).toEqual([
      'profile export unreadable (read failed), so ISL, OSL and E2EL/OSL stats are empty',
    ]);
  });

  it('leaves server stats null and warns on a corrupt server blob', async () => {
    const warnings: string[] = [];
    const stats = await computeAggregateStats(
      { profileBlob: null, serverBlob: gzipSync(Buffer.from('{"metrics": {')) },
      warnings,
    );
    expect(stats.kvCacheUtil).toBeNull();
    expect(stats.prefixCacheHitRate).toBeNull();
    expect(warnings).toEqual([
      expect.stringMatching(
        /^server metrics unreadable \(.+\), so KV cache utilization and prefix cache hit rate stats are empty$/u,
      ),
    ]);
  });

  it('adds no warnings on the successful path', async () => {
    const warnings: string[] = [];
    await computeAggregateStats(
      { profileBlob: makeProfileBlob([{ isl: 100, osl: 50 }]), serverBlob: makeServerBlob() },
      warnings,
    );
    expect(warnings).toEqual([]);
  });
});

function gauge(endpoint_url: string, tp_rank: string, avg: number, start_ns = 1e9) {
  return {
    endpoint_url,
    labels: { tp_rank },
    timeslices: [{ start_ns, end_ns: start_ns + 1e9, avg }],
  };
}

// #449475: two direct engines plus a forwarding port with a different
// scrape window. Neither rank equality nor the sum establishes scope.
function portCopies(portHits = [208, 144]) {
  const endpoints = ['d0:6100', 'd1:6100', 'p:8000', 'p:8000'];
  const rows = (values: number[]) => ({
    series: values.map((total, i) => ({
      endpoint_url: endpoints[i]!,
      labels: { engine: String(i % 2) },
      stats: { total },
      timeslices: [{ start_ns: 0, end_ns: 1e9, rate: total, total }],
    })),
  });
  return {
    'vllm:prompt_tokens': rows([600, 400, 520, 360]),
    'vllm:generation_tokens': rows([70, 60, 65, 50]),
    'vllm:prefix_cache_queries': rows([600, 400, 520, 360]),
    'vllm:prefix_cache_hits': rows([300, 100, ...portHits]),
    'vllm:kv_cache_usage_perc': { series: [gauge('d0:6100', '0', 0.5, 0)] },
  };
}

describe('withServerMetricAggregateStats', () => {
  it('withholds #449475 mirror sums when either client axis fails, without losing gauges or diagnostics', async () => {
    const profile = await computeAggregateStats({
      profileBlob: makeProfileBlob([{ isl: 100, osl: 10 }]),
      serverBlob: null,
    });
    for (const context of [
      {},
      { clientPromptTokens: 1000 },
      { clientGenerationTokens: 130 },
      { clientPromptTokens: 1060, clientGenerationTokens: 130 },
      { clientPromptTokens: 1000, clientGenerationTokens: 138 },
    ]) {
      const warnings: string[] = [];
      let diagnostics = 0;
      const stats = withServerMetricAggregateStats(
        profile,
        portCopies(),
        warnings,
        { framework: 'vllm', ...context },
        undefined,
        (chart) => {
          diagnostics = chart.series.metricSources.filter((s) => s.promptTps.length > 0).length;
        },
      );
      expect(warnings).toEqual([]);
      expect(stats.prefixCacheHitRate).toBeNull();
      expect(stats.isl?.mean).toBe(100);
      expect(stats.kvCacheUtil?.mean).toBe(0.5);
      expect(diagnostics).toBe(3);
    }
  });
  it('publishes a resolved port pair only when its independent reuse agrees', async () => {
    const metricsContext = {
      framework: 'vllm',
      clientPromptTokens: 1000,
      clientGenerationTokens: 130,
    };
    const compute = (portHits: number[]) =>
      computeAggregateStats({
        profileBlob: null,
        serverBlob: gzipSync(JSON.stringify({ metrics: portCopies(portHits) })),
        metricsContext,
      });
    const agreed = await compute([208, 144]);
    expect(agreed.prefixCacheHitRate).toMatchObject({ mean: 0.4, n: 1 });
    const divergent = await compute([250, 90]);
    expect(divergent.prefixCacheHitRate).toBeNull();
    expect(divergent.kvCacheUtil?.mean).toBe(0.5);
  });
  it('keeps verified frontend-only TRT reuse without worker counters', async () => {
    const profile = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    const metrics = {
      dynamo_frontend_input_sequence_tokens: {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, sum: 100 }] }],
      },
      dynamo_frontend_cached_tokens: {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, sum: 91 }] }],
      },
      dynamo_frontend_output_tokens: {
        series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 50 }] }],
      },
    };
    const context = {
      framework: 'dynamo-trt',
      disagg: true,
      clientPromptTokens: 100,
      clientGenerationTokens: 50,
    };
    const stats = withServerMetricAggregateStats(profile, metrics, [], context);
    expect(stats.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.91 });
    expect(stats.trtCachePairVerified).toBe(true);
    expect(stats.serverPrefixScope).toBe('frontend');
    expect(mergeProfileStatsUpgrade(stats, profile).serverPrefixScope).toBe('frontend');
    expect(mergeProfileStatsUpgrade(stats, profile).trtCachePairVerified).toBe(true);
    const partial = withServerMetricAggregateStats(profile, metrics, [], {
      ...context,
      clientGenerationTokens: 100,
    });
    expect(partial.prefixCacheHitRate).toBeNull();
    expect(partial.trtCachePairVerified).toBeUndefined();
    expect(partial.serverPrefixScope).toBeUndefined();
  });

  it('retains a verified combined TRT reuse rate without inferring a GPU share (#449330)', async () => {
    const profile = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    const stats = withServerMetricAggregateStats(
      profile,
      {
        trtllm_prompt_tokens: { series: [prefillCounter(100)] },
        trtllm_prompt_cached_tokens: { series: [prefillCounter(95)] },
        trtllm_prompt_cache_hit_tokens_total: {
          series: [prefillCounter(5, 'gpu'), prefillCounter(40, 'connector')],
        },
      },
      [],
      { framework: 'dynamo-trt', disagg: true, clientPromptTokens: 100 },
    );
    expect(stats.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.95 });
  });

  it('withholds unscoped P/D reuse even with pooled hit and miss series', async () => {
    const profile = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    const stats = withServerMetricAggregateStats(
      profile,
      {
        'sglang:prompt_tokens': {
          series: [{ timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 100 }] }],
        },
        'sglang:realtime_tokens': {
          series: [
            {
              labels: { mode: 'prefill_compute' },
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 10 }],
            },
          ],
        },
        'sglang:cached_tokens': {
          series: [
            {
              labels: { cache_source: 'device' },
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 90 }],
            },
            {
              labels: { cache_source: 'total' },
              timeslices: [{ start_ns: 0, end_ns: 1e9, rate: 90 }],
            },
          ],
        },
      },
      [],
      { framework: 'sglang', disagg: true },
    );
    expect(stats.prefixCacheHitRate).toBeNull();
  });

  it('keeps legacy untiered SGLang samples when coverage supplies an empty role map', async () => {
    const profile = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    const metrics = {
      'sglang:cached_tokens': { series: [{ timeslices: [{ start_ns: 0, rate: 7 }] }] },
      'sglang:prompt_tokens': { series: [{ timeslices: [{ start_ns: 0, rate: 10 }] }] },
    };
    const legacy = withServerMetricAggregateStats(profile, metrics);
    expect(legacy.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.7 });
    const context = { framework: 'sglang', disagg: false, endpointRoles: {} };
    expect(withServerMetricAggregateStats(profile, metrics, [], context)).toEqual(legacy);
  });

  it('pairs hits and prompts by timestamp, not array position', async () => {
    const profile = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    const stats = withServerMetricAggregateStats(profile, {
      'sglang:cached_tokens': {
        series: [
          {
            labels: { cache_source: 'device' },
            timeslices: [{ start_ns: 1e9, end_ns: 2e9, rate: 8 }],
          },
        ],
      },
      'sglang:prompt_tokens': {
        series: [
          {
            timeslices: [
              { start_ns: 0, end_ns: 1e9, rate: 100 },
              { start_ns: 1e9, end_ns: 2e9, rate: 10 },
            ],
          },
        ],
      },
    });
    expect(stats.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.8 });
  });

  it('keeps the legacy GPU aliases on aggregate vLLM exports', async () => {
    const profile = await computeAggregateStats({ profileBlob: null, serverBlob: null });
    const stats = withServerMetricAggregateStats(
      profile,
      {
        'vllm:gpu_prefix_cache_hits': { series: [{ timeslices: [{ start_ns: 0, rate: 7 }] }] },
        'vllm:gpu_prefix_cache_queries': { series: [{ timeslices: [{ start_ns: 0, rate: 10 }] }] },
      },
      [],
      { framework: 'vllm', clientPromptTokens: 100 },
    );
    expect(stats.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.7 });
  });

  it('keeps the profile stats and warns when the metrics cannot be read', async () => {
    const profile = await computeAggregateStats({
      profileBlob: makeProfileBlob([{ isl: 100, osl: 50 }]),
      serverBlob: null,
    });
    const warnings: string[] = [];
    // JSON.stringify throws on a cycle, standing in for any unreadable metric.
    const cyclic = {};
    Object.assign(cyclic, { self: cyclic });
    expect(withServerMetricAggregateStats(profile, cyclic, warnings)).toBe(profile);
    expect(warnings).toEqual([expect.stringMatching(/^server metrics unreadable \(/u)]);
  });
});

function prefillCounter(rate: number, tier?: string) {
  return {
    endpoint_url: 'prefill',
    labels: {
      dynamo_component: 'prefill',
      ...(tier ? { cache_tier: tier, cache_level: '0' } : {}),
    },
    timeslices: [{ start_ns: 0, end_ns: 1e9, rate }],
  };
}

describe('mergeProfileStatsUpgrade', () => {
  it('updates profile metrics while preserving existing server distributions', async () => {
    const existing = await computeAggregateStats({
      profileBlob: null,
      serverBlob: makeServerBlob(),
    });
    const profile = await computeAggregateStats({
      profileBlob: makeProfileBlob([{ isl: 100, osl: 100, rl: 2080, ttft: 100 }]),
      serverBlob: null,
    });

    const merged = mergeProfileStatsUpgrade(existing, profile);
    expect(merged.version).toBe(STATS_VERSION);
    expect(merged.isl?.mean).toBe(100);
    expect(merged.e2elPerOsl?.p90).toBeCloseTo(2.08 / 100, 6);
    expect(merged.kvCacheUtil).toEqual(existing.kvCacheUtil);
    expect(merged.prefixCacheHitRate).toEqual(existing.prefixCacheHitRate);
  });

  it('drops the retired derived fields when upgrading a pre-v6 bundle', async () => {
    const legacy = {
      version: STATS_VERSION - 1,
      isl: null,
      osl: null,
      kvCacheUtil: {
        mean: 0.4,
        p50: 0.4,
        p75: 0.5,
        p90: 0.6,
        p95: 0.65,
        p99: 0.7,
        n: 3,
      },
      prefixCacheHitRate: null,
      normalizedSessionTimeS: 999,
      p90PrefillTpsPerUser: 999,
      normalizedE2e400: { mean: 1, p50: 1, p75: 1, p90: 2, p99: 3, n: 5 },
    };
    const profile = await computeAggregateStats({
      profileBlob: makeProfileBlob([{ isl: 100, osl: 100, rl: 2080, ttft: 100 }]),
      serverBlob: null,
    });

    const merged = mergeProfileStatsUpgrade(legacy, profile);
    expect(merged.version).toBe(STATS_VERSION);
    expect(merged.kvCacheUtil).toEqual(legacy.kvCacheUtil);
    expect(merged).not.toHaveProperty('normalizedSessionTimeS');
    expect(merged).not.toHaveProperty('p90PrefillTpsPerUser');
    expect(merged).not.toHaveProperty('normalizedE2e400');
  });
});
