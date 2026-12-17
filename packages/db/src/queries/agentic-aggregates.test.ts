import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';

import type { DbClient } from '../connection.js';

import {
  extractIslOsl,
  extractServerMetricSamples,
  getAgenticAggregates,
  getCachedAgenticAggregates,
  percentilesOf,
  STATS_VERSION,
} from './agentic-aggregates';
import { SEQUENCE_LENGTH_SKETCHES_VERSION } from './agentic-shared';

describe('percentilesOf', () => {
  it('returns null for empty input', () => {
    expect(percentilesOf([])).toBeNull();
    expect(percentilesOf([Number.NaN, Number.POSITIVE_INFINITY])).toBeNull();
  });

  it('computes percentiles for a simple integer range', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    const p = percentilesOf(xs);
    expect(p).not.toBeNull();
    expect(p!.n).toBe(100);
    expect(p!.mean).toBeCloseTo(50.5, 6);
    expect(p!.p50).toBeCloseTo(50.5, 6);
    expect(p!.p75).toBeCloseTo(75.25, 6);
    expect(p!.p90).toBeCloseTo(90.1, 6);
    expect(p!.p95).toBeCloseTo(95.05, 6);
    expect(p!.p99).toBeCloseTo(99.01, 6);
  });

  it('filters out non-finite values before computing', () => {
    const p = percentilesOf([1, 2, Number.NaN, 3, Number.POSITIVE_INFINITY, 4]);
    expect(p?.n).toBe(4);
    expect(p?.mean).toBeCloseTo(2.5, 6);
  });
});

describe('extractIslOsl', () => {
  it('reads input/output sequence length from profiling records', () => {
    const lines = [
      JSON.stringify({
        metadata: { benchmark_phase: 'profiling' },
        metrics: {
          input_sequence_length: { value: 100, unit: 'tokens' },
          output_sequence_length: { value: 50, unit: 'tokens' },
        },
      }),
      JSON.stringify({
        metadata: { benchmark_phase: 'profiling', was_cancelled: true },
        metrics: {
          input_sequence_length: { value: 7777, unit: 'tokens' },
          output_sequence_length: { value: 7777, unit: 'tokens' },
        },
      }),
      JSON.stringify({
        metadata: { benchmark_phase: 'profiling' },
        metrics: {
          input_sequence_length: { value: 200, unit: 'tokens' },
          output_sequence_length: { value: 75, unit: 'tokens' },
        },
      }),
      JSON.stringify({
        metadata: { benchmark_phase: 'warmup' },
        metrics: {
          input_sequence_length: { value: 9999, unit: 'tokens' },
          output_sequence_length: { value: 9999, unit: 'tokens' },
        },
      }),
    ];
    const { isl, osl } = extractIslOsl(lines.join('\n'));
    expect(isl).toEqual([100, 200]);
    expect(osl).toEqual([50, 75]);
  });
});

const counter = (endpoint_url: string, rates: number[]) => ({
  endpoint_url,
  timeslices: rates.map((rate, start_ns) => ({ start_ns, rate })),
});

describe('extractServerMetricSamples', () => {
  it('extracts KV cache util gauge and computes per-interval prefix hit rate', () => {
    const json = JSON.stringify({
      metrics: {
        'vllm:kv_cache_usage_perc': {
          series: [
            {
              timeslices: [
                { start_ns: 0, end_ns: 1, avg: 0.1 },
                { start_ns: 1, end_ns: 2, avg: 0.5 },
                { start_ns: 2, end_ns: 3, avg: 0.9 },
              ],
            },
          ],
        },
        'vllm:prefix_cache_hits': {
          series: [
            {
              timeslices: [
                { start_ns: 0, rate: 80 },
                { start_ns: 1, rate: 50 },
                { start_ns: 2, rate: 0 },
              ],
            },
          ],
        },
        'vllm:prefix_cache_queries': {
          series: [
            {
              timeslices: [
                { start_ns: 0, rate: 100 },
                { start_ns: 1, rate: 100 },
                { start_ns: 2, rate: 0 },
              ],
            },
          ],
        },
      },
    });
    const { kvCacheUtil, prefixCacheHitRate } = extractServerMetricSamples(json);
    expect(kvCacheUtil).toEqual([0.1, 0.5, 0.9]);
    expect(prefixCacheHitRate).toEqual([0.8, 0.5]);
  });

  it.each(['', '_total'])(
    'divides TokenSpeed device hits by admitted prompt tokens on prefill endpoints (%s)',
    (suffix) => {
      const prefill = 'http://prefill:6800/metrics';
      const decode = 'http://decode:6801/metrics';
      const json = JSON.stringify({
        metrics: {
          'tokenspeed:kv_cache_usage_perc': {
            series: [{ endpoint_url: prefill, timeslices: [{ start_ns: 0, avg: 0.25 }] }],
          },
          [`tokenspeed:prefix_device_hit_tokens${suffix}`]: {
            series: [counter(prefill, [900, 300, 0]), counter(decode, [1000, 500, 0])],
          },
          [`tokenspeed:prefix_prompt_tokens${suffix}`]: {
            series: [counter(prefill, [1000, 500, 0]), counter(decode, [1000, 500, 0])],
          },
          // Ended-request tokens lag admission and are not the hit-rate denominator.
          [`tokenspeed:prompt_tokens${suffix}`]: { series: [counter(prefill, [0, 1000, 500])] },
          [`tokenspeed:decode_prefix_prompt_tokens${suffix}`]: {
            series: [counter(decode, [1000, 500, 0])],
          },
        },
      });

      const out = extractServerMetricSamples(json);
      expect(out.kvCacheUtil).toEqual([0.25]);
      expect(out.prefixCacheHitRate).toEqual([0.9, 0.6]);
    },
  );

  it('returns empty arrays when the JSON lacks the expected metric series', () => {
    const out = extractServerMetricSamples(JSON.stringify({ metrics: {} }));
    expect(out.kvCacheUtil).toEqual([]);
    expect(out.prefixCacheHitRate).toEqual([]);
  });

  it('extracts TensorRT-LLM KV utilization and prefix cache hit rate', () => {
    const json = JSON.stringify({
      metrics: {
        trtllm_kv_cache_utilization: {
          series: [
            {
              timeslices: [
                { start_ns: 0, avg: 0.2 },
                { start_ns: 1, avg: 0.6 },
              ],
            },
          ],
        },
        trtllm_prompt_cached_tokens: {
          series: [
            {
              timeslices: [
                { start_ns: 0, rate: 70 },
                { start_ns: 1, rate: 20 },
              ],
            },
          ],
        },
        trtllm_prompt_tokens: {
          series: [
            {
              timeslices: [
                { start_ns: 0, rate: 100 },
                { start_ns: 1, rate: 50 },
              ],
            },
          ],
        },
      },
    });

    const out = extractServerMetricSamples(json);
    expect(out.kvCacheUtil).toEqual([0.2, 0.6]);
    expect(out.prefixCacheHitRate).toEqual([0.7, 0.4]);
  });
});

interface WrittenStats {
  version: number;
  isl: unknown;
  osl: unknown;
  kvCacheUtil: { mean: number } | null;
  prefixCacheHitRate: unknown;
  e2elPerOsl: { p90: number; n: number } | null;
}

function mockSql(queue: unknown[][]): {
  sql: DbClient;
  calls: { text: string; values: unknown[] }[];
} {
  const responses = [...queue];
  const calls: { text: string; values: unknown[] }[] = [];
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ text: strings.join('?'), values });
    return Promise.resolve(responses.shift() ?? []);
  }) as unknown as DbClient;
  return { sql, calls };
}

function profileRec(fields: {
  cid: string;
  isl: number;
  osl: number;
  ttft_ms: number;
  latency_ms: number;
}): string {
  return JSON.stringify({
    metadata: { conversation_id: fields.cid, turn_index: 0, benchmark_phase: 'profiling' },
    metrics: {
      request_latency: { value: fields.latency_ms, unit: 'ms' },
      time_to_first_token: { value: fields.ttft_ms, unit: 'ms' },
      input_sequence_length: { value: fields.isl, unit: 'tokens' },
      output_sequence_length: { value: fields.osl, unit: 'tokens' },
    },
  });
}

const verified = {
  total_prompt_tokens: 1200,
  total_generation_tokens: 300,
  total_requests_completed: 10,
  mean_input_tokens: 120,
  mean_output_tokens_actual: 30,
  server_metrics_ingest_version: 1,
  server_counter_pair_verified: 1,
  server_gpu_cache_hit_rate: 0.8,
  server_cache_hit_rate_source: 'trace_counters',
};

describe('getAgenticAggregates evidence and write-back', () => {
  it('rejects explicitly empty profiles without fallback while retaining legacy measurements (#445010)', async () => {
    const base = {
      trace_replay_id: 1,
      version: STATS_VERSION,
      isl: { mean: 100 },
      osl: { mean: 10 },
      kv_cache_util: { mean: 0.7 },
      prefix_cache_hit_rate: { mean: 0.5 },
    };
    const invalid = [
      'total_requests_completed',
      'mean_input_tokens',
      'mean_output_tokens_actual',
    ].flatMap((key, i) =>
      [0, -1].map((value, j) => ({
        ...base,
        benchmark_result_id: 445010 + 2 * i + j,
        version: STATS_VERSION - j,
        metrics: { ...verified, [key]: value },
      })),
    );
    const ids = invalid.map((row) => row.benchmark_result_id);
    for (const read of [getAgenticAggregates, getCachedAgenticAggregates]) {
      const { sql, calls } = mockSql([
        [...invalid, { ...base, benchmark_result_id: 1, metrics: {} }],
      ]);
      const result = await read(sql, [...ids, 1]);
      for (const id of ids)
        expect(result[id]).toEqual({
          id,
          isl: null,
          osl: null,
          kvCacheUtil: null,
          prefixCacheHitRate: null,
        });
      expect(result[1]).toEqual({
        id: 1,
        isl: base.isl,
        osl: base.osl,
        kvCacheUtil: base.kv_cache_util,
        prefixCacheHitRate: null,
      });
      expect(calls).toHaveLength(1);
    }
  });
  it('rejects current and stale mismatched traces without reading raw blobs or affecting siblings', async () => {
    const base = {
      trace_replay_id: 1,
      version: STATS_VERSION,
      framework: 'vllm',
      isl: { mean: 120 },
      osl: { mean: 30 },
      kv_cache_util: { mean: 0.6 },
      prefix_cache_hit_rate: { mean: 0.8 },
      metrics: { ...verified, server_trace_identity_mismatch: 1 },
    };
    for (const read of [getAgenticAggregates, getCachedAgenticAggregates]) {
      const { sql, calls } = mockSql([
        [
          { ...base, benchmark_result_id: 1 },
          { ...base, benchmark_result_id: 2, version: STATS_VERSION - 1 },
          { ...base, benchmark_result_id: 3, metrics: verified },
        ],
      ]);
      const result = await read(sql, [1, 2, 3]);
      for (const id of [1, 2]) {
        expect(result[id]).toEqual({
          id,
          isl: null,
          osl: null,
          kvCacheUtil: null,
          prefixCacheHitRate: null,
        });
      }
      expect(result[3]?.kvCacheUtil).toEqual(base.kv_cache_util);
      expect(result[3]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
      expect(calls).toHaveLength(1);
    }
  });

  it('gates reuse per benchmark even when siblings share the same trace', async () => {
    const base = {
      trace_replay_id: 1,
      version: STATS_VERSION,
      isl: { mean: 120 },
      osl: { mean: 30 },
      kv_cache_util: { mean: 0.6 },
      prefix_cache_hit_rate: { mean: 0.8 },
    };
    const { sql, calls } = mockSql([
      [
        { ...base, benchmark_result_id: 1, framework: 'vllm', metrics: verified },
        { ...base, benchmark_result_id: 2, framework: 'sglang', metrics: {} },
        {
          ...base,
          benchmark_result_id: 3,
          framework: 'tokenspeed',
          metrics: { ...verified, server_metrics_ingest_version: undefined },
        },
        {
          ...base,
          benchmark_result_id: 4,
          framework: 'atom',
          metrics: { ...verified, server_cache_incomplete: 1 },
        },
        {
          ...base,
          benchmark_result_id: 5,
          framework: 'dynamo-trt',
          disagg: true,
          trt_cache_pair_verified: true,
          metrics: { ...verified, total_generation_tokens: 600 },
        },
        {
          ...base,
          benchmark_result_id: 6,
          framework: 'vllm',
          metrics: { ...verified, server_counter_pair_verified: undefined },
        },
      ],
    ]);
    const result = await getAgenticAggregates(sql, [1, 2, 3, 4, 5, 6]);
    expect(result[1]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
    for (const id of [2, 3, 4, 5, 6]) {
      expect(result[id]).toEqual({
        id,
        isl: base.isl,
        osl: base.osl,
        kvCacheUtil: base.kv_cache_util,
        prefixCacheHitRate: null,
      });
    }
    expect(calls).toHaveLength(1);
  });

  it('keeps v10 samples without promoting them and honors evidence once marked', async () => {
    const metrics = {
      total_requests_completed: 10,
      mean_input_tokens: 100,
      mean_output_tokens_actual: 10,
    };
    const base = {
      version: 10,
      trace_replay_id: 1,
      metrics,
      isl: { mean: 100 },
      kv_cache_util: { mean: 0.5 },
      prefix_cache_hit_rate: { mean: 0.7 },
    };
    for (const read of [getAgenticAggregates, getCachedAgenticAggregates]) {
      const { sql, calls } = mockSql([
        [
          { ...base, benchmark_result_id: 1 },
          {
            ...base,
            benchmark_result_id: 2,
            metrics: { ...metrics, server_metrics_ingest_version: 1 },
          },
          { ...base, benchmark_result_id: 3, version: 11 },
          { ...base, benchmark_result_id: 4, metrics: verified },
          { ...base, benchmark_result_id: 5, version: 11, disagg: true },
          {
            ...base,
            benchmark_result_id: 6,
            version: 11,
            disagg: true,
            server_prefix_scope: 'service',
            framework: 'dynamo-trt',
          },
          {
            ...base,
            benchmark_result_id: 7,
            version: 11,
            disagg: true,
            server_prefix_scope: 'frontend',
            framework: 'dynamo-vllm',
          },
        ],
      ]);
      const out = await read(sql, [1, 2, 3, 4, 5, 6, 7]);
      expect(out[1]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
      expect(out[2]?.prefixCacheHitRate).toBeNull();
      expect(out[3]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
      expect(out[4]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
      expect(out[5]?.prefixCacheHitRate).toBeNull();
      expect(out[6]?.prefixCacheHitRate).toBeNull();
      expect(out[7]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
      expect(out[2]?.kvCacheUtil).toEqual(base.kv_cache_util);
      expect(out[1]?.isl).toEqual(base.isl);
      expect(calls).toHaveLength(1);
    }
  });

  it('checks stored evidence without fallback reads or writes in parity mode', async () => {
    const current = {
      version: STATS_VERSION,
      prefix_cache_hit_rate: { mean: 0.8 },
      metrics: verified,
    };
    const { sql, calls } = mockSql([
      [
        { ...current, benchmark_result_id: 1 },
        { ...current, benchmark_result_id: 2, metrics: {} },
        { ...current, benchmark_result_id: 3, version: 9 },
      ],
    ]);
    const result = await getCachedAgenticAggregates(sql, [1, 2, 3, 4]);
    expect(result[1]?.prefixCacheHitRate).toEqual(current.prefix_cache_hit_rate);
    for (const id of [2, 3, 4]) expect(result[id]?.prefixCacheHitRate).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.text).not.toMatch(
      /update |server_metrics_json_gz|chart_series|profile_export/iu,
    );
  });

  it('masks pooled split prefixes and their provenance while retaining independent KV', async () => {
    const window = {
      startNs: 100,
      endNs: 200,
      missingEndSeconds: 23.38,
      kvCacheUtil: true,
      prefixCacheHitRate: true,
    };
    const base = {
      version: STATS_VERSION,
      metrics: verified,
      disagg: true,
      framework: 'sglang',
      server_chart_window: window,
      prefix_cache_hit_rate: { mean: 0.5 },
      kv_cache_util: { mean: 0.6 },
    };
    const { sql } = mockSql([
      [undefined, 'pooled', 'service', 'frontend'].map((scope, i) => ({
        ...base,
        benchmark_result_id: i + 1,
        server_prefix_scope: scope,
        chart_prefix_cache_hit_rate: { mean: 0.123 },
      })),
    ]);
    const result = await getCachedAgenticAggregates(sql, [1, 2, 3, 4]);
    for (const id of [1, 2]) {
      expect(result[id]?.prefixCacheHitRate).toBeNull();
      expect(result[id]?.serverChartWindow).toEqual({
        startNs: 100,
        endNs: 200,
        missingEndSeconds: 23.38,
        kvCacheUtil: true,
      });
    }
    for (const id of [3, 4]) {
      expect(result[id]?.serverChartWindow).toEqual(window);
      expect(result[id]?.prefixCacheHitRate).toEqual({ mean: 0.123 });
    }
  });

  it('masks only unverified TRT P/D reuse without reading raw payloads (#449330, #448587)', async () => {
    const base = {
      trace_replay_id: 1,
      version: STATS_VERSION,
      framework: 'dynamo-trt',
      metrics: verified,
      server_prefix_scope: 'service',
      disagg: true,
      isl: { mean: 120 },
      osl: { mean: 30 },
      kv_cache_util: { mean: 0.6 },
      prefix_cache_hit_rate: { mean: 0.7647 },
    };
    const { sql, calls } = mockSql([
      [
        { ...base, benchmark_result_id: 449330 },
        {
          ...base,
          benchmark_result_id: 448587,
          prefix_cache_hit_rate: { mean: 0.3087 },
          trt_cache_pair_verified: 'true',
        },
        { ...base, benchmark_result_id: 3, trt_cache_pair_verified: true },
        { ...base, benchmark_result_id: 4, framework: 'dynamo-sglang' },
        { ...base, benchmark_result_id: 5, disagg: false },
      ],
    ]);
    const result = await getAgenticAggregates(sql, [449330, 448587, 3, 4, 5]);
    for (const id of [449330, 448587]) {
      expect(result[id]).toEqual({
        id,
        isl: base.isl,
        osl: base.osl,
        kvCacheUtil: base.kv_cache_util,
        prefixCacheHitRate: null,
      });
    }
    for (const id of [3, 4, 5])
      expect(result[id]?.prefixCacheHitRate).toEqual(base.prefix_cache_hit_rate);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.text).not.toMatch(/server_metrics_json_gz|chart_series|profile_export/u);
  });

  it.each([true, false])(
    'keeps TRT P/D eligible for backfill with a readable profile (legacy cache: %s)',
    async (legacyCache) => {
      const profile = gzipSync(
        profileRec({ cid: 's1', isl: 120, osl: 30, ttft_ms: 100, latency_ms: 1000 }),
      );
      const data = gzipSync(
        JSON.stringify({
          metrics: {
            trtllm_kv_cache_utilization: { series: [{ timeslices: [{ start_ns: 0, avg: 0.75 }] }] },
            trtllm_kv_cache_hit_rate: legacyCache
              ? { series: [{ timeslices: [{ start_ns: 0, avg: 0.8 }] }] }
              : undefined,
          },
        }),
      );
      const { sql, calls } = mockSql([
        [
          {
            benchmark_result_id: 7,
            trace_replay_id: 1,
            version: 9,
            framework: 'trt',
            disagg: true,
            metrics: verified,
          },
        ],
        [{ benchmark_result_id: 7, trace_replay_id: 1, has_profile: true }],
        [{ parts: 0, inline_size: profile.length }],
        [{ data: profile }],
        [{ size: data.length }],
        [{ data }],
      ]);
      const result = await getAgenticAggregates(sql, [7]);
      expect(result[7]?.isl?.mean).toBe(120);
      expect(result[7]?.kvCacheUtil?.mean).toBe(0.75);
      expect(result[7]?.prefixCacheHitRate).toBeNull();
      expect(calls.some((call) => call.text.includes('update agentic_trace_replay'))).toBe(false);
    },
  );

  it.each([true, false])(
    'does not stamp stale unverified or copied prefix samples (copied: %s)',
    async (copied) => {
      const profile = gzipSync(
        profileRec({ cid: 's1', isl: 120, osl: 30, ttft_ms: 100, latency_ms: 1000 }),
      );
      const ports = {
        series: ['direct', 'proxy'].map((endpoint_url) => ({
          endpoint_url,
          labels: { engine: '0' },
          timeslices: [{ start_ns: 0, rate: 100 }],
        })),
      };
      const data = gzipSync(
        JSON.stringify({
          metrics: {
            ...(copied && { 'vllm:prompt_tokens': ports, 'vllm:generation_tokens': ports }),
            'vllm:kv_cache_usage_perc': { series: [{ timeslices: [{ start_ns: 0, avg: 0.62 }] }] },
            'vllm:prefix_cache_hits': { series: [{ timeslices: [{ start_ns: 0, rate: 80 }] }] },
            'vllm:prefix_cache_queries': { series: [{ timeslices: [{ start_ns: 0, rate: 100 }] }] },
          },
        }),
      );
      const { sql, calls } = mockSql([
        [
          {
            benchmark_result_id: 9,
            trace_replay_id: 7,
            framework: 'vllm',
            metrics: copied ? verified : {},
            version: 9,
          },
        ],
        [{ benchmark_result_id: 9, trace_replay_id: 7, has_profile: true }],
        [{ parts: 0, inline_size: profile.length }],
        [{ data: profile }],
        [{ size: data.length }],
        [{ data }],
      ]);
      const result = await getAgenticAggregates(sql, [9]);
      expect(result[9]?.isl?.mean).toBe(120);
      expect(result[9]?.kvCacheUtil?.mean).toBe(0.62);
      expect(result[9]?.prefixCacheHitRate).toBeNull();
      expect(calls.some((call) => call.text.includes('update agentic_trace_replay'))).toBe(false);
    },
  );

  it.each([
    ['sglang', 'sglang:cached_tokens', 'sglang:prompt_tokens', false],
    ['atom', 'atom:prefix_cache_cached_tokens', 'atom:prefix_cache_full_tokens', false],
    ['vllm', 'vllm:prefix_cache_hits', 'vllm:prefix_cache_queries', false],
    ['sglang', 'sglang:cached_tokens', 'sglang:prompt_tokens', true],
  ] as const)(
    'checks stale %s %s against %s before serving or stamping prefix stats (identified router: %s)',
    async (framework, hits, queries, identified) => {
      const profile = gzipSync(
        profileRec({ cid: 's1', isl: 120, osl: 30, ttft_ms: 100, latency_ms: 1000 }),
      );
      const ports = (direct: number, forwarded: number) => ({
        series: [
          { ...counter('a:1234', [direct]), labels: { worker_id: 'a' } },
          {
            ...counter('b:1234', [forwarded]),
            labels: { worker_id: 'b', role: identified ? 'router' : undefined },
          },
        ],
      });
      const data = gzipSync(
        JSON.stringify({
          metrics: {
            [hits]: ports(960, 0),
            [queries]: ports(1200, 1200),
            [framework === 'sglang'
              ? 'sglang:token_usage'
              : framework === 'atom'
                ? 'atom:kv_cache_usage_ratio'
                : 'vllm:kv_cache_usage_perc']: {
              series: [{ endpoint_url: 'a:1234', timeslices: [{ start_ns: 0, avg: 0.62 }] }],
            },
          },
        }),
      );
      const { sql, calls } = mockSql([
        [
          {
            benchmark_result_id: 9,
            trace_replay_id: 7,
            framework,
            disagg: false,
            metrics: verified,
            version: 9,
          },
        ],
        [{ benchmark_result_id: 9, trace_replay_id: 7, has_profile: true }],
        [{ parts: 0, inline_size: profile.length }],
        [{ data: profile }],
        [{ size: data.length }],
        [{ data }],
      ]);
      const result = await getAgenticAggregates(sql, [9]);
      expect(result[9]?.isl?.mean).toBe(120);
      expect(result[9]?.kvCacheUtil?.mean).toBe(0.62);
      if (identified) expect(result[9]?.prefixCacheHitRate?.mean).toBe(0.8);
      else expect(result[9]?.prefixCacheHitRate).toBeNull();
      expect(calls.some((call) => call.text.includes('update agentic_trace_replay'))).toBe(
        identified,
      );
    },
  );

  it.each(['vllm:kv_cache_usage_perc', 'tokenspeed:kv_cache_usage_perc'])(
    'recomputes all profile and %s fields and writes a complete bundle back on the stale path',
    async (kvMetric) => {
      const profileBlob = gzipSync(
        Buffer.from(
          [
            profileRec({ cid: 's1', isl: 100, osl: 50, ttft_ms: 500, latency_ms: 1000 }),
            profileRec({ cid: 's1', isl: 200, osl: 50, ttft_ms: 1000, latency_ms: 2000 }),
          ].join('\n'),
        ),
      );
      const serverBlob = gzipSync(
        Buffer.from(
          JSON.stringify({
            metrics: {
              [kvMetric]: {
                series: [{ timeslices: [{ start_ns: 0, avg: 0.25 }] }],
              },
            },
          }),
        ),
      );

      const staleRow = {
        benchmark_result_id: 7,
        trace_replay_id: 870,
        version: 9,
        isl: null,
        osl: null,
        kv_cache_util: { mean: 0.9, p50: 0.9, p75: 0.9, p90: 0.9, p99: 0.9, n: 1 },
        prefix_cache_hit_rate: null,
      };

      const { sql, calls } = mockSql([
        [staleRow],
        [{ benchmark_result_id: 7, trace_replay_id: 870, has_profile: true }],
        [{ parts: 0, inline_size: profileBlob.length }],
        [{ data: profileBlob }],
        [{ size: serverBlob.length }],
        [{ data: serverBlob }],
      ]);

      const result = await getAgenticAggregates(sql, [7]);

      expect(result[7]?.isl?.n).toBe(2);
      expect(result[7]?.kvCacheUtil?.mean).toBeCloseTo(0.25, 6);
      expect(result[7]?.prefixCacheHitRate).toBeNull();

      expect(calls).toHaveLength(7);
      expect(calls[6]!.text).toContain('update agentic_trace_replay set aggregate_stats');
      expect(calls[6]!.text).toContain('aggregate_stats = ?::jsonb');

      const [written, sketches, sketchesVersion, traceReplayId] = calls[6]!.values as [
        WrittenStats,
        Buffer | null,
        number | null,
        number,
      ];
      expect(traceReplayId).toBe(870);
      expect(sketches).not.toBeNull();
      expect(sketchesVersion).toBe(SEQUENCE_LENGTH_SKETCHES_VERSION);
      expect(written.version).toBe(STATS_VERSION);
      expect(written.kvCacheUtil?.mean).toBeCloseTo(0.25, 6);
      expect(written.e2elPerOsl?.n).toBe(2);
      expect(written.e2elPerOsl?.p90).toBeCloseTo(0.038, 8);
      expect(written.isl).not.toBeNull();
    },
  );

  it('does not write back for an id whose profile blob is missing/malformed', async () => {
    const staleRow = {
      benchmark_result_id: 7,
      trace_replay_id: 870,
      version: 9,
      isl: null,
      osl: null,
      kv_cache_util: null,
      prefix_cache_hit_rate: null,
    };
    const { sql, calls } = mockSql([
      [staleRow],
      [{ benchmark_result_id: 7, trace_replay_id: 870, profile_blob: null }],
      [{ size: null }],
    ]);

    await getAgenticAggregates(sql, [7]);

    expect(calls).toHaveLength(3);
    expect(calls.some((c) => c.text.includes('update agentic_trace_replay'))).toBe(false);
  });
});
