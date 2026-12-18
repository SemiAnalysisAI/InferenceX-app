import { describe, expect, it } from 'bun:test';
import { materializeAgentXRequestMetrics } from './agentx-request-metrics';

const signals = {
  version: 1,
  ttft_ms: [30, 35, 32, 40, 33],
  itl_ms: [18, 18.5, 17.5, 19, 18.2],
  full_response_itl_ms: [],
  e2el_ms: [1000, 1100, 900, 1400, 1050],
  osl: [50, 60, 40, 70, 55],
  end_ns: [0, 1700000000, 300000000, 2500000000, 3100000000],
  duration_ns: 4100000000,
};
const point = {
  request_signals: signals,
  request_metrics: {
    tokens: { input: { total: 840 }, output_actual: { total: 275 } },
    cache: { theoretical_cache_hit_rate: 0.25 },
  },
  num_gpus: 4,
};
function metrics(overrides: Record<string, unknown> = {}) {
  return materializeAgentXRequestMetrics({
    ...point,
    request_signals: { ...signals, ...overrides },
  }).request_metrics as Record<string, any>;
}

function rate(value: unknown) {
  return metrics({ theoretical_prefix_cache_hit: value }).cache.theoretical_cache_hit_rate;
}

describe('AgentX request_signals v1', () => {
  const tokens = {
    input: [100, 180, 120, 200, 240],
    output_actual: [50, 60, 40, 70, 55],
    output_expected: [11, 29],
  };

  it('reconstructs the historical distributions using all lengths, not just paired OSL', () => {
    const actual = metrics({ tokens, e2el_ms: [1000], osl: [50] });
    expect(actual.tokens).toEqual({
      input: { total: 840, mean: 168, p50: 180, p75: 200, p90: 224, p95: 232, std: 51.53639 },
      output_actual: { total: 275, mean: 55, p50: 55, p75: 60, p90: 66, p95: 68, std: 10 },
      output_expected: { total: 40, mean: 20, p50: 20, p75: 24.5, p90: 27.2, p95: 28.1, std: 9 },
    });
    expect(actual.throughput.output.tokens_per_second).toBe(67.07317);
    expect(actual.latency.e2e_norm_intvty.mean).toBe(50);
  });

  it('distinguishes absent lengths from measured zeroes and skips unmatched traces', () => {
    const result = materializeAgentXRequestMetrics({
      request_signals: {
        ...signals,
        tokens: { input: [], output_actual: [0], output_expected: [] },
      },
      request_metrics: { tokens: { input: {}, output_actual: { total: 0 } } },
    });
    expect(result.request_metrics).toMatchObject({
      tokens: {
        input: {},
        output_actual: { total: 0, mean: 0, p50: 0, p75: 0, p90: 0, p95: 0, std: 0 },
        output_expected: {},
      },
    });
  });

  it('checks lengths against the same counts used by Klaud and power validation', () => {
    for (const input of [[839], [-1, 841], [0.5, 839.5], [NaN], null]) {
      expect(() => metrics({ tokens: { ...tokens, input } })).toThrow();
    }
    expect(() => metrics({ tokens: { ...tokens, output_actual: [] } })).toThrow();
    expect(() => metrics({ tokens: { ...tokens, output_expected: [2 ** 53] } })).toThrow();
  });

  it('normalizes prefix cache measurements and rounds ties as the Python processor did', () => {
    expect(rate({ sum: 2, count: 3 })).toBe(0.66667);
    expect(rate({ sum: 1, count: 64 })).toBe(0.01562);
    expect(rate({ sum: 3, count: 64 })).toBe(0.04688);
    expect(rate({ avg: 93.45678, unit: '%' })).toBe(0.93457);
    expect(rate({ avg: 0.93, unit: '' })).toBe(0.93);
    expect(rate(null)).toBeNull();
    expect(() => rate({ sum: 1, count: 0 })).toThrow();
  });

  it('matches the Python processor fixture and removes only the raw columns', () => {
    const before = structuredClone(point);
    const result = materializeAgentXRequestMetrics(point);
    expect(result).not.toHaveProperty('request_signals');
    expect(point).toEqual(before);
    expect(materializeAgentXRequestMetrics(result)).toBe(result);
    expect(result.request_metrics).toMatchObject({
      ...point.request_metrics,
      latency: {
        ttft: { mean: 0.034, p50: 0.033 },
        e2el: { mean: 1.09 },
        itl: { mean: 0.01824 },
        tpot: { mean: 0.01824 },
        full_response_itl: {},
        full_response_intvty: {},
      },
      throughput: {
        duration_seconds: 4.1,
        input: { tokens_per_second: 204.87805 },
        output: { tokens_per_second: 67.07317 },
        total: { tokens_per_second: 271.95122 },
        per_gpu: { total_tput_tps: 67.9878, input_tput_tps: 51.21951, output_tput_tps: 16.76829 },
      },
    });
  });

  it('derives slow-tail rates before rounding, with std over request rates', () => {
    const { latency } = metrics({
      itl_ms: [10, 20, 100],
      e2el_ms: [1000, 8000, 2000],
      osl: [50, 0, 50],
      full_response_itl_ms: [5.469791, 5, 4],
    });
    expect(latency.intvty).toMatchObject({ p90: 11.90476, p75: 16.66667, p50: 50, mean: 23.07692 });
    expect(latency.e2e_norm_intvty).toMatchObject({
      mean: 33.33333,
      p75: 28.57143,
      p90: 26.31579,
      std: 12.5,
    });
    expect(latency.e2e_norm_intvty).not.toHaveProperty('p99');
    expect(latency.full_response_itl.p75).toBe(0.00523);
    expect(latency.full_response_intvty.p75).toBe(191.02578);
    expect(metrics({ itl_ms: [0.003] }).latency.intvty.mean).toBe(333333.33333);
  });

  it('counts duplicates, excludes right boundaries, and includes idle seconds', () => {
    expect(metrics({ end_ns: [2e9, 1e9, 0, 1e9] }).qps).toEqual({
      mean: 1.5,
      p50: 1.5,
      p75: 1.75,
      p90: 1.9,
      p95: 1.95,
      std: 0.5,
      samples: 2,
      window_seconds: 1,
    });
    expect(metrics({ end_ns: [0, 1e9 - 1, 3e9] }).qps).toMatchObject({
      mean: 0.66667,
      p50: 0,
      p95: 1.8,
      samples: 3,
    });
    expect(metrics({ end_ns: [0, 250000000, 500000000] }).qps).toEqual({
      mean: 6,
      samples: 0,
      window_seconds: 1,
    });
  });

  it('preserves empty measurements rather than manufacturing rates', () => {
    const empty = metrics({
      duration_ns: null,
      end_ns: [0, 0],
      e2el_ms: [1000],
      osl: [0],
      itl_ms: [],
    });
    expect(empty.qps).toEqual({});
    expect(empty.throughput).toEqual({});
    expect(empty.latency.intvty).toEqual({});
    expect(empty.latency.e2e_norm_intvty).toEqual({});
  });

  it('rejects unknown versions, unpaired measurements and unsafe numeric inputs', () => {
    for (const invalid of [
      { version: 2 },
      { osl: [] },
      { end_ns: [0, 1e20] },
      { ttft_ms: [NaN] },
      { itl_ms: [0] },
      { duration_ns: -1 },
    ]) {
      expect(() => metrics(invalid)).toThrow();
    }
  });
});
