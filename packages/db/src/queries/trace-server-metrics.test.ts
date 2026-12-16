import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';

import {
  CHART_SERIES_VERSION,
  type ChartSeries,
  type MetricSourceSeries,
} from '../etl/compute-chart-series';
import type { DbClient } from '../connection.js';

import { getTraceServerMetrics, getTraceServerMetricSource } from './trace-server-metrics';

function currentSeries(): ChartSeries {
  return {
    version: CHART_SERIES_VERSION,
    startNs: 0,
    endNs: 2e9,
    durationS: 2,
    timeslicesCount: 2,
    kvCacheUsage: [],
    prefixCacheHitRate: [],
    queueDepth: [],
    promptTokensBySource: {},
    prefillTps: [
      { t: 0, value: 500 },
      { t: 1, value: 500 },
    ],
    decodeTps: [
      { t: 0, value: 50 },
      { t: 1, value: 50 },
    ],
    prefixCacheHitsTps: [],
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: [],
    metricSources: [],
  };
}

const verified = {
  total_prompt_tokens: 1000,
  total_generation_tokens: 100,
  mean_input_tokens: 100,
  mean_output_tokens_actual: 10,
  total_requests_completed: 10,
  server_metrics_ingest_version: 1,
  server_counter_pair_verified: 1,
  server_gpu_cache_hit_rate: 0.6,
  server_cache_hit_rate_source: 'trace_counters',
};

function metaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 42,
    server_evidence: verified,
    total_prompt_tokens: verified.total_prompt_tokens,
    trace_replay_id: 7,
    has_blob: true,
    summary_gz: null,
    chart_series: currentSeries(),
    metric_sources: [],
    hardware: 'gb200',
    framework: 'dynamo-vllm',
    model: 'deepseek-r1-0528',
    precision: 'fp8',
    spec_method: 'none',
    disagg: true,
    is_multinode: true,
    prefill_tp: 4,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 2,
    decode_tp: 16,
    decode_ep: 16,
    decode_dp_attention: true,
    decode_num_workers: 4,
    num_prefill_gpu: 8,
    num_decode_gpu: 64,
    recipe_fingerprint: 'exact-fingerprint',
    conc: 128,
    offload_mode: 'off',
    kv_offloading: null,
    kv_offload_backend: null,
    kv_offload_backend_version: null,
    kv_p2p_transfer: null,
    router_name: null,
    router_version: null,
    isl: null,
    osl: null,
    benchmark_type: 'agentic_traces',
    date: '2026-06-23',
    run_url: null,
    server_gpu_cache_hit_rate: null,
    server_cpu_cache_hit_rate: null,
    kv_cache_pool_tokens: null,
    ...overrides,
  };
}

function mockSql(queue: unknown[][]): { sql: DbClient; calls: string[] } {
  const responses = [...queue];
  const calls: string[] = [];
  const sql = ((strings: TemplateStringsArray) => {
    calls.push(strings.join('?'));
    return Promise.resolve(responses.shift() ?? []);
  }) as unknown as DbClient;
  return { sql, calls };
}

const point = (value: number) => [{ t: 0, value }];

const mirroredCounters = (large: number, small: number) => ({
  series: [large, small, small].map((rate, index) => ({
    endpoint_url: `http://endpoint-${index}:6100/metrics`,
    stats: { total: rate * 2 },
    timeslices: [0, 1].map((t) => ({ start_ns: t * 1e9, end_ns: (t + 1) * 1e9, rate })),
  })),
});

describe('getTraceServerMetrics', () => {
  it('uses only the decode pool for the split TRT reference line', async () => {
    for (const decode of [undefined, 900]) {
      const { sql } = mockSql([
        [
          metaRow({
            framework: 'dynamo-trt',
            disagg: true,
            kv_cache_pool_tokens: '1500',
            server_evidence: { ...verified, kv_cache_pool_decode_tokens: decode },
          }),
        ],
        [],
      ]);
      const trace = await getTraceServerMetrics(sql, 1);
      expect(trace?.kvCachePoolTokens).toBe(decode ?? null);
    }
  });
  it.each([
    [{ server_trace_identity_mismatch: 1 }, 'server_trace_identity_mismatch', 'mismatch'],
    [
      { server_trace_identity_mismatch: 1, mean_input_tokens: 0 },
      'server_trace_identity_mismatch',
      'mismatch',
    ],
    [{ total_requests_completed: -1 }, 'server_profile_invalid', 'missing'],
    [{ mean_input_tokens: 0 }, 'server_profile_invalid', 'missing'],
    [{ mean_output_tokens_actual: -1 }, 'server_profile_invalid', 'missing'],
    [
      { total_requests_completed: 1, mean_input_tokens: null, mean_output_tokens_actual: null },
      'server_profile_invalid',
      'missing',
    ],
  ] as const)(
    'blocks trace and worker reads before decoding or recomputing %j',
    async (invalid, flag, status) => {
      const blocked = {
        ...verified,
        ...invalid,
        server_response_requests: 10,
        server_response_prompt_tokens: 1000,
        server_response_generation_tokens: 100,
      };
      for (const fields of [
        { summary_gz: 'must not be decoded' },
        { chart_series: null },
        { has_blob: false },
        { has_blob: false, trace_replay_id: null },
      ]) {
        const { sql, calls } = mockSql([
          [
            metaRow({
              ...fields,
              server_evidence: blocked,
              kv_cache_pool_tokens: '500',
              server_gpu_cache_hit_rate: 0.6,
            }),
          ],
        ]);
        const result = await getTraceServerMetrics(sql, 42);
        expect(result).toMatchObject({
          meta: {
            id: 42,
            [flag]: 1,
            server_counter_status: status,
            server_cache_available: false,
            server_gpu_cache_hit_rate: null,
          },
          scope: 'pooled',
          startNs: 0,
          endNs: 0,
          durationS: 0,
          timeslicesCount: 0,
          kvCachePoolTokens: null,
          kvCacheUsage: [],
          hostKvCacheUsage: [],
          kvCacheUsageByEngine: [],
          queueDepth: [],
          prefillTps: [],
          decodeTps: [],
          prefixCacheHitsTps: [],
          prefixCacheHitRate: [],
          promptTokensBySource: {},
          metricSources: [],
        });
        expect(result?.meta).not.toHaveProperty('server_response_requests');
        expect(result?.meta).not.toHaveProperty(
          flag === 'server_profile_invalid'
            ? 'server_trace_identity_mismatch'
            : 'server_profile_invalid',
        );
        expect(calls).toHaveLength(1);
        expect(calls[0]).toContain("br.metrics->'server_trace_identity_mismatch'");
      }
      for (const id of ['physical', 'decode-0']) {
        const { sql, calls } = mockSql([
          [
            metaRow({
              server_evidence: blocked,
              chart_series_version: CHART_SERIES_VERSION,
              metric_source: workerSource('decode', 'decode-0', [0.4]),
            }),
          ],
        ]);
        expect(await getTraceServerMetricSource(sql, 42, id)).toBeNull();
        expect(calls).toHaveLength(1);
      }
    },
  );

  it('shows only complete response usage without repairing mismatched counters', async () => {
    const usage = {
      server_response_prompt_tokens: 1000,
      server_response_generation_tokens: 100,
      server_response_requests: 10,
    };
    const evidence = { ...verified, total_generation_tokens: 120, ...usage };
    const { sql, calls } = mockSql([
      [metaRow({ server_evidence: evidence })],
      [metaRow({ server_evidence: { ...evidence, server_response_generation_tokens: undefined } })],
    ]);
    expect(await getTraceServerMetrics(sql, 42)).toMatchObject({
      meta: {
        ...usage,
        server_counter_status: 'mismatch',
        server_cache_available: false,
        server_gpu_cache_hit_rate: null,
      },
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitRate: [],
    });
    const partial = await getTraceServerMetrics(sql, 42);
    for (const key of Object.keys(usage)) expect(partial?.meta).not.toHaveProperty(key);
    expect(calls).toHaveLength(2);
  });

  it('returns only linked completed response usage when the server export is absent (#440016)', async () => {
    const usage = {
      server_response_prompt_tokens: 480022918,
      server_response_generation_tokens: 3173466,
      server_response_requests: 3026,
    };
    const evidence = {
      ...usage,
      total_requests_completed: 3026,
      mean_input_tokens: 158632.82155,
      mean_output_tokens_actual: 1048.73298,
      total_prompt_tokens: 480022918,
      total_generation_tokens: 3173466,
    };
    const row = metaRow({
      id: 440016,
      trace_replay_id: 1266,
      has_blob: false,
      disagg: false,
      server_evidence: evidence,
      summary_gz: 'never decode',
      kv_cache_pool_tokens: '1000',
      server_gpu_cache_hit_rate: 0.9,
    });
    const { sql, calls } = mockSql([[row], [row]]);
    const trace = await getTraceServerMetrics(sql, 440016);
    expect(trace).toMatchObject({
      meta: {
        id: 440016,
        ...usage,
        server_counter_status: 'unverified',
        server_cache_available: false,
        server_gpu_cache_hit_rate: null,
      },
      scope: 'aggregate',
      startNs: 0,
      endNs: 0,
      timeslicesCount: 0,
      durationS: 0,
      kvCachePoolTokens: null,
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
      kvCacheUsage: [],
      hostKvCacheUsage: [],
      kvCacheUsageByEngine: [],
      queueDepth: [],
      metricSources: [],
    });
    expect(trace?.meta).not.toHaveProperty('server_partial_capture');
    expect(await getTraceServerMetricSource(sql, 440016, 'physical')).toBeNull();
    expect(calls).toHaveLength(2);
    for (const override of [
      { trace_replay_id: null },
      { server_evidence: { ...evidence, server_response_requests: 3025 } },
      { server_evidence: { ...evidence, server_response_generation_tokens: undefined } },
    ]) {
      const missing = mockSql([[{ ...row, ...override }]]);
      expect(await getTraceServerMetrics(missing.sql, 440016)).toBeNull();
      expect(missing.calls).toHaveLength(1);
    }
  });

  it.each([
    ['gauge-only', {}, verified, false, undefined],
    [
      'partial input and output',
      { prefillTps: point(100), decodeTps: point(10) },
      verified,
      false,
      1,
    ],
    ['one axis only', { decodeTps: currentSeries().decodeTps }, verified, false, 1],
    ['unverified', { prefillTps: point(100) }, {}, false, undefined],
    ['pooled', { prefillTps: point(100) }, verified, true, undefined],
  ] as const)(
    'distinguishes %s captures from a failed aggregate coverage check',
    async (_, rates, evidence, disagg, partial) => {
      const chart = {
        ...currentSeries(),
        prefillTps: [],
        decodeTps: [],
        kvCacheUsage: point(0.3),
        ...rates,
      };
      const { sql, calls } = mockSql([
        [
          metaRow({
            disagg,
            server_evidence: evidence,
            summary_gz: gzipSync(JSON.stringify(chart)).toString('base64'),
          }),
        ],
      ]);
      const result = await getTraceServerMetrics(sql, 42);
      expect(result?.meta.server_partial_capture).toBe(partial);
      expect(result).toMatchObject({
        prefillTps: [],
        decodeTps: [],
        kvCacheUsage: chart.kvCacheUsage,
      });
      expect(calls).toHaveLength(1);
    },
  );

  it.each([
    ['mismatch', { ...verified, total_generation_tokens: 120 }],
    ['unverified', { ...verified, server_metrics_ingest_version: undefined }],
    ['unverified', { ...verified, server_counter_pair_verified: undefined }],
    ['missing', {}],
  ] as const)(
    'does not claim service throughput or cache for %s counters',
    async (status, evidence) => {
      const chart = {
        ...currentSeries(),
        serviceSource: 'frontend',
        decodeTps: point(10),
        kvCacheUsage: point(0.4),
        hostKvCacheUsage: point(0.2),
        queueDepth: [{ t: 0, running: 1, waiting: 2, total: 3 }],
        prefixCacheHitRate: point(0.6),
        prefixCacheHitsTps: point(60),
        promptTokensBySource: { local: point(60) },
      };
      const { sql } = mockSql([
        [
          metaRow({
            server_evidence: evidence,
            chart_series: chart,
            server_gpu_cache_hit_rate: 0.6,
            server_cpu_cache_hit_rate: 0,
            server_external_cache_hit_rate: 0,
            server_cache_tiers_verified: 1,
            server_cache_hit_rate_source: 'trace_counters',
          }),
        ],
      ]);
      const result = await getTraceServerMetrics(sql, 42);
      expect(result?.meta).not.toHaveProperty('server_profile_invalid');
      expect(result).toMatchObject({
        scope: 'pooled',
        meta: {
          server_counter_status: status,
          server_cache_available: false,
          server_gpu_cache_hit_rate: null,
          server_cpu_cache_hit_rate: null,
          server_external_cache_hit_rate: null,
          server_cache_hit_rate_source: null,
          server_cache_tiers_verified: null,
        },
        prefillTps: [],
        decodeTps: [],
        prefixCacheHitRate: [],
        prefixCacheHitsTps: [],
        promptTokensBySource: {},
        kvCacheUsage: chart.kvCacheUsage,
        hostKvCacheUsage: chart.hostKvCacheUsage,
        queueDepth: chart.queueDepth,
      });
      expect(result?.meta).not.toHaveProperty('server_evidence');
    },
  );

  it.each([
    ['input spike', { prefillTps: [...point(1001), { t: 1, value: 0 }] }, false],
    ['doubled generation', { decodeTps: [...point(99), { t: 1, value: 98 }] }, false],
    ['hit spike', { prefixCacheHitsTps: point(1001) }, true],
    ['impossible ratio', { prefixCacheHitRate: point(1.01) }, true],
    ['tier spike', { promptTokensBySource: { local: point(1001) } }, true],
  ] as const)(
    'keeps the independent header on an aggregate %s',
    async (_, override, throughput) => {
      const chart = {
        ...currentSeries(),
        kvCacheUsage: point(0.4),
        prefixCacheHitRate: point(0.6),
        prefixCacheHitsTps: point(300),
        promptTokensBySource: { local: point(300) },
        ...override,
      };
      const { sql, calls } = mockSql([
        [
          metaRow({
            disagg: false,
            chart_series: chart,
            server_gpu_cache_hit_rate: 0.6,
            server_cache_hit_rate_source: 'trace_counters',
          }),
        ],
      ]);
      const projected = await getTraceServerMetrics(sql, 42);
      expect(projected?.meta.server_partial_capture).toBe(throughput ? undefined : 1);
      expect(projected).toMatchObject({
        scope: 'aggregate',
        meta: {
          server_counter_status: 'verified',
          server_cache_available: true,
          server_gpu_cache_hit_rate: 0.6,
        },
        prefillTps: throughput ? chart.prefillTps : [],
        decodeTps: throughput ? chart.decodeTps : [],
        prefixCacheHitRate: [],
        prefixCacheHitsTps: [],
        promptTokensBySource: {},
        kvCacheUsage: chart.kvCacheUsage,
      });
      expect(calls).toHaveLength(1);
    },
  );

  it('omits only impossible SGLang cache intervals on the original time grid', async () => {
    const bad = [91, 95, 97, 98, 107, 110];
    const rates = Array.from({ length: 1893 }, (_, t) => ({
      t,
      value: bad.includes(t) ? 1.02 : t % 2,
    }));
    const hits = [
      { t: 0, value: 0 },
      { t: 91, value: 102 },
      { t: 97 + 1e-12, value: 190 },
      { t: 115, value: 100 },
    ];
    const chart = {
      ...currentSeries(),
      prefixCacheHitRate: rates,
      prefixCacheHitsTps: hits,
      promptTokensBySource: { local: hits.slice(1), miss: point(100), impossible: [hits[1]!] },
    };
    const { sql, calls } = mockSql([
      [
        metaRow({
          disagg: false,
          framework: 'dynamo-sglang',
          summary_gz: gzipSync(JSON.stringify(chart)).toString('base64'),
          server_gpu_cache_hit_rate: 0.6,
          server_cache_hit_rate_source: 'trace_counters',
        }),
      ],
    ]);
    const result = await getTraceServerMetrics(sql, 439596);
    expect(result?.meta).toMatchObject({
      server_prefix_samples_total: 1893,
      server_prefix_samples_omitted: 6,
      server_gpu_cache_hit_rate: 0.6,
    });
    expect(result?.meta).not.toHaveProperty('server_prefix_samples_reason');
    expect(result).not.toHaveProperty('prefixOmissions');
    expect(result?.prefixCacheHitRate).toEqual(rates.filter(({ t }) => !bad.includes(t)));
    expect(result?.prefixCacheHitsTps).toEqual([hits[0]!, hits[3]!]);
    expect(result?.promptTokensBySource).toEqual({ local: [hits[3]!], miss: point(100) });
    expect(result?.prefillTps).toEqual(chart.prefillTps);
    expect(calls).toHaveLength(1);
  });

  it('reports why no valid cache samples remain, without replacing them by zero', async () => {
    const chart = {
      ...currentSeries(),
      prefixCacheHitRate: [...point(-0.1), { t: 1, value: 1.2 }],
      prefixCacheHitsTps: point(50),
      promptTokensBySource: { local: point(50) },
    };
    const { sql } = mockSql([[metaRow({ disagg: false, chart_series: chart })]]);
    expect(await getTraceServerMetrics(sql, 42)).toMatchObject({
      meta: {
        server_prefix_samples_total: 2,
        server_prefix_samples_omitted: 2,
        server_prefix_samples_reason: 'no_valid_samples',
      },
      prefillTps: chart.prefillTps,
      decodeTps: chart.decodeTps,
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
    });
  });

  it('does not advertise retained samples when a separate cache budget rejects the series', async () => {
    const chart = {
      ...currentSeries(),
      prefixCacheHitRate: [...point(0.6), { t: 1, value: 1.2 }],
      prefixCacheHitsTps: point(1001),
    };
    const { sql } = mockSql([[metaRow({ disagg: false, chart_series: chart })]]);
    const result = await getTraceServerMetrics(sql, 42);
    expect(result?.prefixCacheHitRate).toEqual([]);
    expect(result?.prefixCacheHitsTps).toEqual([]);
    expect(result?.meta).not.toHaveProperty('server_prefix_samples_total');
    expect(result?.meta).not.toHaveProperty('server_prefix_samples_omitted');
    expect(result?.meta).not.toHaveProperty('server_prefix_samples_reason');
  });

  it('keeps corroborated throughput without resurrecting a rejected cache observation', async () => {
    const chart = { ...currentSeries(), prefixCacheHitRate: point(0) };
    const { sql } = mockSql([
      [
        metaRow({
          disagg: false,
          chart_series: chart,
          server_evidence: { ...verified, server_cache_incomplete: 1 },
        }),
      ],
    ]);
    expect(await getTraceServerMetrics(sql, 42)).toMatchObject({
      scope: 'aggregate',
      prefillTps: chart.prefillTps,
      decodeTps: chart.decodeTps,
      prefixCacheHitRate: [],
      meta: { server_counter_status: 'verified', server_cache_available: false },
    });
  });

  it.each([
    // Rounded millions of tokens on the warmup-inclusive child summary grids.
    [448587, true, 981, 1042, 444, 299, 0.94889, 0.00424],
    [449330, true, 17235, 18732, 10463, 3231, 0.89107, null],
    // A complete aggregate with more hits than the profile can explain.
    [42, false, 100, 100, 95, 5, 0.6, null],
  ] as const)(
    'withholds incompatible combined TRT pairs for %i',
    async (id, disagg, total, input, hits, misses, rate, external) => {
      const chart = {
        ...currentSeries(),
        ...(disagg ? { serviceSource: 'frontend', frontendCacheVerified: true } : {}),
        timeslicesCount: 2,
        durationS: 2,
        prefillTps: [...point(hits + misses), { t: 1, value: input - hits - misses }],
        prefixCacheHitRate: point(hits / (hits + misses)),
        prefixCacheHitsTps: point(hits),
        promptTokensBySource: { 'cache hit': point(hits), 'compute (miss)': point(misses) },
      };
      const row = metaRow({
        id,
        disagg,
        framework: 'dynamo-trt',
        server_evidence: {
          ...verified,
          duration_seconds: 1,
          total_prompt_tokens: total,
          mean_input_tokens: total / 10,
        },
        summary_gz: gzipSync(JSON.stringify({ ...chart, serviceRates: null })).toString('base64'),
        server_gpu_cache_hit_rate: rate,
        server_external_cache_hit_rate: external,
        server_cache_tiers_verified: external === null ? null : 1,
        server_cache_hit_rate_source: 'trace_counters',
        total_prompt_tokens: total,
      });
      const { sql, calls } = mockSql([[row]]);
      expect(await getTraceServerMetrics(sql, id)).toMatchObject({
        scope: disagg ? 'frontend' : 'aggregate',
        prefillTps: chart.prefillTps,
        decodeTps: chart.decodeTps,
        meta: { server_gpu_cache_hit_rate: rate },
        prefixCacheHitRate: [],
        prefixCacheHitsTps: [],
        promptTokensBySource: {},
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain("br.metrics ->> 'total_prompt_tokens'");
    },
  );

  it('returns current precomputed series without selecting the raw blob', async () => {
    const { sql, calls } = mockSql([
      [
        metaRow({
          disagg: false,
          kv_offloading: 'dram',
          kv_offload_backend: 'lmcache',
          kv_offload_backend_version: '0.5.1',
          kv_p2p_transfer: 'mooncake',
          router_name: 'vllm-router',
          router_version: '0.1.14',
          server_cache_tiers_verified: 1,
        }),
      ],
    ]);

    const result = await getTraceServerMetrics(sql, 42);

    expect(result?.prefillTps).toEqual(currentSeries().prefillTps);
    expect(result?.meta).toMatchObject({
      kv_offloading: 'dram',
      kv_offload_backend: 'lmcache',
      kv_offload_backend_version: '0.5.1',
      kv_p2p_transfer: 'mooncake',
      router_name: 'vllm-router',
      router_version: '0.1.14',
      server_cache_tiers_verified: 1,
    });
    expect(result?.meta).toMatchObject({
      prefill_tp: 4,
      prefill_ep: 1,
      prefill_dp_attention: false,
      prefill_num_workers: 2,
      decode_tp: 16,
      decode_ep: 16,
      decode_dp_attention: true,
      decode_num_workers: 4,
      num_prefill_gpu: 8,
      num_decode_gpu: 64,
      recipe_fingerprint: 'exact-fingerprint',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("atr.chart_series - 'metricSources'");
    expect(calls[0]).toContain("metric_source->'kvCacheUsageByEngine'");
    expect(calls[0]).toContain("br.metrics ->> 'kv_offload_backend'");
  });

  it('fetches and computes the raw blob only when chart_series is stale', async () => {
    const raw = gzipSync(
      Buffer.from(
        JSON.stringify({
          metrics: {
            'vllm:prompt_tokens': {
              series: [
                {
                  timeslices: [
                    { start_ns: 0, end_ns: 1e9, rate: 321 },
                    { start_ns: 1e9, end_ns: 2e9, rate: 679 },
                  ],
                },
              ],
            },
            'vllm:generation_tokens': {
              series: [
                {
                  timeslices: [
                    { start_ns: 0, end_ns: 1e9, rate: 50 },
                    { start_ns: 1e9, end_ns: 2e9, rate: 50 },
                  ],
                },
              ],
            },
          },
        }),
      ),
    );
    const stale = { ...currentSeries(), version: CHART_SERIES_VERSION - 1 };
    const { sql, calls } = mockSql([
      [metaRow({ chart_series: stale, disagg: false })],
      [{ size: raw.length }],
      [{ data: raw }],
    ]);

    const result = await getTraceServerMetrics(sql, 42);

    expect(result?.prefillTps).toEqual([
      { t: 0, value: 321 },
      { t: 1, value: 679 },
    ]);
    expect(calls).toHaveLength(4);
    expect(calls[3]).toContain('set chart_series = ');
    expect(calls[3]).toContain('chart_series_summary_gz = ');
  });

  it.each([
    ['stale', CHART_SERIES_VERSION - 1],
    ['missing', null],
  ] as const)(
    'keeps endpoint diagnostics without serving or writing an ambiguous aggregate (%s chart)',
    async (_, version) => {
      // A proxy duplicates the small worker. Both inflated totals are still
      // within client tolerance, so coverage alone cannot identify the copy.
      const raw = gzipSync(
        JSON.stringify({
          metrics: {
            'sglang:prompt_tokens': mirroredCounters(480, 20),
            'sglang:generation_tokens': mirroredCounters(48, 2),
          },
        }),
      );
      const row = metaRow({
        framework: 'sglang',
        disagg: false,
        client_prompt_tokens: 1000,
        client_generation_tokens: 100,
        chart_series: version === null ? null : { ...currentSeries(), version },
        chart_series_version: version,
      });
      const read = () => mockSql([[row], [{ size: raw.length }], [{ data: raw }]]);
      const trace = read();
      const result = await getTraceServerMetrics(trace.sql, 42);
      expect(result).toMatchObject({
        meta: { server_counter_status: 'verified' },
        prefillTps: [],
        decodeTps: [],
        prefixCacheHitRate: [],
      });
      expect(result?.metricSources).toHaveLength(3);
      expect(trace.calls).toHaveLength(3);

      const worker = read();
      const source = await getTraceServerMetricSource(
        worker.sql,
        42,
        result!.metricSources[0]!.source.id,
      );
      expect(source?.promptTps.map(({ value }) => value)).toEqual([480, 480]);
      expect(source?.generationTps.map(({ value }) => value)).toEqual([48, 48]);
      expect(worker.calls).toHaveLength(3);
    },
  );

  it('returns null without a blob and does not issue a second query', async () => {
    const { sql, calls } = mockSql([[metaRow({ has_blob: false, chart_series: null })]]);

    await expect(getTraceServerMetrics(sql, 42)).resolves.toBeNull();
    expect(calls).toHaveLength(1);
  });
});

describe('getTraceServerMetricSource', () => {
  it.each([
    ['no companion fields', {}, [], {}],
    ['missing tiers', { prefixCacheHitsTps: [...point(0), { t: 1, value: 42 }] }, point(0), {}],
    [
      'missing hit counts',
      { promptTokensBySource: { local: [...point(0), { t: 1, value: 42 }] } },
      [],
      { local: point(0) },
    ],
    ['null fields', { prefixCacheHitsTps: null, promptTokensBySource: null }, [], {}],
  ] as const)(
    'filters bad worker ratios with %s in legacy JSON',
    async (_, fields, hits, tiers) => {
      const worker = {
        source: workerSource('prefill', 'a', []).source,
        promptTps: point(100),
        prefixCacheHitRate: [...point(0), { t: 1, value: 1.25 }],
        ...fields,
      };
      const { sql, calls } = mockSql([
        [metaRow({ chart_series_version: CHART_SERIES_VERSION, metric_source: worker })],
      ]);
      expect(await getTraceServerMetricSource(sql, 42, worker.source.id)).toMatchObject({
        promptTps: worker.promptTps,
        prefixCacheHitRate: point(0),
        prefixCacheHitsTps: hits,
        promptTokensBySource: tiers,
      });
      expect(worker.prefixCacheHitRate).toHaveLength(2);
      expect(calls).toHaveLength(1);
    },
  );

  it('does not infer a measured zero from a legacy diagnostic without cache fields', async () => {
    const worker = { source: workerSource('prefill', 'a', []).source, promptTps: point(100) };
    const { sql } = mockSql([
      [metaRow({ chart_series_version: CHART_SERIES_VERSION })],
      [{ worker }],
    ]);
    expect(await getTraceServerMetricSource(sql, 42, 'physical')).toMatchObject({
      promptTps: worker.promptTps,
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
    });
  });

  it.each(['prefill-0', 'role:prefill', 'physical'])(
    'removes impossible ratios and related bins without changing physical work on %s',
    async (id) => {
      const worker = {
        ...workerSource('prefill', 'a', [0.3]),
        promptTps: [...point(100), { t: 1, value: 100 }],
        prefixCacheHitRate: [...point(0.6), { t: 1, value: 1.1 }],
        prefixCacheHitsTps: [...point(60), { t: 1, value: 110 }],
        promptTokensBySource: { local: [...point(60), { t: 1, value: 110 }] },
      };
      const { sql } = mockSql([
        [metaRow({ chart_series_version: CHART_SERIES_VERSION, metric_source: worker })],
        [{ worker }],
      ]);
      expect(await getTraceServerMetricSource(sql, 42, id)).toMatchObject({
        promptTps: worker.promptTps,
        prefixCacheHitRate: point(0.6),
        prefixCacheHitsTps: point(60),
        promptTokensBySource: { local: point(60) },
      });
      expect(worker.prefixCacheHitRate).toHaveLength(2);
    },
  );

  it.each(['prefill-0', 'role:decode', 'physical'])(
    'blocks %s before reading a wrongly attached trace',
    async (id) => {
      for (const version of [CHART_SERIES_VERSION, null]) {
        const { sql, calls } = mockSql([
          [
            metaRow({
              chart_series_version: version,
              metric_source: workerSource('prefill', 'a', [0.3]),
              server_evidence: { ...verified, server_trace_identity_mismatch: 1 },
            }),
          ],
        ]);
        expect(await getTraceServerMetricSource(sql, 42, id)).toBeNull();
        expect(calls).toHaveLength(1);
        expect(calls[0]).toContain("br.metrics->'server_trace_identity_mismatch'");
      }
    },
  );

  it.each(['prefill-0', 'role:prefill', 'physical'])(
    'preserves physical throughput and gauges only on %s without evidence',
    async (id) => {
      const worker = {
        ...workerSource('prefill', 'a', [0.3]),
        kvCacheUsage: point(0.3),
        hostKvCacheUsage: point(0.25),
        queueDepth: [{ t: 0, running: 3, waiting: 1, total: 4 }],
        promptTps: point(100),
        generationTps: point(10),
        prefixCacheHitRate: point(0.6),
        prefixCacheHitsTps: point(60),
        promptTokensBySource: { local: point(60) },
      };
      const { sql } = mockSql([
        [
          metaRow({
            chart_series_version: CHART_SERIES_VERSION,
            metric_source: worker,
            server_evidence: {},
          }),
        ],
        [{ worker }],
      ]);
      expect(await getTraceServerMetricSource(sql, 42, id)).toMatchObject({
        promptTps: worker.promptTps,
        generationTps: worker.generationTps,
        kvCacheUsage: worker.kvCacheUsage,
        hostKvCacheUsage: worker.hostKvCacheUsage,
        queueDepth: worker.queueDepth,
        prefixCacheHitRate: [],
        prefixCacheHitsTps: [],
        promptTokensBySource: {},
      });
    },
  );

  it('returns only the selected source from a current precomputed series', async () => {
    const metricSource = {
      source: {
        id: 'decode-0',
        adapter: 'vllm',
        role: 'decode' as const,
        endpointUrl: null,
        nativeRole: null,
        workerId: 'worker-0',
        dpRank: null,
        engine: null,
      },
      kvCacheUsage: [],
      prefixCacheHitRate: [],
      queueDepth: [],
      promptTokensBySource: {},
      promptTps: [{ t: 0, value: 10 }],
      generationTps: [{ t: 0, value: 20 }],
      prefixCacheHitsTps: [],
      hostKvCacheUsage: [],
      kvCacheUsageByEngine: [],
    };
    const { sql, calls } = mockSql([
      [
        {
          trace_replay_id: 7,
          has_blob: true,
          chart_series_version: CHART_SERIES_VERSION,
          framework: 'dynamo-vllm',
          disagg: true,
          metric_source: metricSource,
        },
      ],
    ]);

    await expect(getTraceServerMetricSource(sql, 42, 'decode-0')).resolves.toEqual(metricSource);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("metric_source->'source'->>'id'");
  });
});

function workerSource(
  role: MetricSourceSeries['source']['role'],
  workerId: string,
  ranks: number[],
): MetricSourceSeries {
  return {
    source: {
      id: `dynamo|${role}|${workerId}`,
      adapter: 'dynamo',
      role,
      endpointUrl: `http://10.0.0.1:7500/metrics`,
      nativeRole: role,
      workerId,
      dpRank: null,
      engine: null,
    },
    kvCacheUsage: [],
    prefixCacheHitRate: [],
    queueDepth: [],
    promptTokensBySource: {},
    promptTps: [],
    generationTps: [],
    prefixCacheHitsTps: [],
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: ranks.map((value, i) => ({
      engineLabel: `${role} ${i}`,
      points: [
        { t: 0, value },
        { t: 1, value },
      ],
    })),
  };
}

function run(metricSources: unknown[], fallback: unknown[] = []) {
  const series = {
    ...currentSeries(),
    kvCacheUsageByEngine: fallback,
  } as unknown as ChartSeries;
  const { sql } = mockSql([
    [metaRow({ chart_series: series, metric_sources: metricSources })],
    metricSources.map((worker) => ({ worker })),
  ]);
  return getTraceServerMetrics(sql, 42);
}

describe('getTraceServerMetrics all-endpoints KV overlay', () => {
  it("averages each worker's ranks into one line", async () => {
    const result = await run([
      workerSource('prefill', 'wpre-aaaa', [0.1, 0.3]),
      workerSource('prefill', 'wpre-bbbb', [0.5, 0.7]),
      workerSource('decode', 'wdec-cccc', [0.3, 0.5]),
    ]);
    expect(result?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual([
      'prefill aaaa',
      'prefill bbbb',
      'decode',
    ]);
    expect(result?.kvCacheUsageByEngine.map((e) => e.points[0]!.value)).toEqual([0.2, 0.6, 0.4]);
  });

  it('keeps the stored per-rank overlay for a single-worker run', async () => {
    const perRank = [
      { engineLabel: '0', points: [{ t: 0, value: 0.1 }] },
      { engineLabel: '1', points: [{ t: 0, value: 0.9 }] },
    ];
    const result = await run([], perRank);
    expect(result?.kvCacheUsageByEngine).toEqual(perRank);
  });

  it('leaves workers that already own one engine each alone', async () => {
    const perRank = [{ engineLabel: 'prefill 0', points: [{ t: 0, value: 0.2 }] }];
    const result = await run(
      [workerSource('prefill', 'wpre-aaaa', [0.2]), workerSource('decode', 'wdec-cccc', [0.4])],
      perRank,
    );
    expect(result?.kvCacheUsageByEngine).toEqual(perRank);
  });

  it('keeps a single-pool worker when sibling workers own multiple ranks', async () => {
    const decode = workerSource('decode', 'wdec-cccc', []);
    decode.kvCacheUsage = [
      { t: 0, value: 0.4 },
      { t: 1, value: 0.5 },
    ];
    const result = await run([
      workerSource('prefill', 'wpre-aaaa', [0.1, 0.3]),
      workerSource('prefill', 'wpre-bbbb', [0.5, 0.7]),
      decode,
    ]);

    expect(result?.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual([
      'prefill aaaa',
      'prefill bbbb',
      'decode',
    ]);
    expect(result?.kvCacheUsageByEngine[2]?.points).toEqual(decode.kvCacheUsage);
  });

  it('still trims metricSources to descriptors', async () => {
    const result = await run([
      workerSource('prefill', 'wpre-aaaa', [0.1, 0.3]),
      workerSource('decode', 'wdec-cccc', [0.3, 0.5]),
    ]);
    expect(result?.metricSources).toHaveLength(2);
    expect(Object.keys(result!.metricSources[0]!)).toEqual(['source']);
  });
});
