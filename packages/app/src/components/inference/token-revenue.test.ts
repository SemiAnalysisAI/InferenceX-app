import { describe, expect, it } from 'bun:test';

import type { InferenceData, TokenRevenuePricing } from './types';
import {
  applyTokenRevenuePricing,
  cachedInputPricePerMillion,
  formatTokenPrice,
  formatTokenPriceLabel,
  inputTokenShareForRevenue,
  NORMALIZED_TOKEN_REVENUE_PRICING,
  tokenRevenuePerGpuHour,
  tokenRevenueFromRatesPerGpuHour,
  usesTokenSalePricing,
} from './token-revenue';

function point(overrides: Partial<InferenceData> = {}): InferenceData {
  return {
    x: 20,
    y: 2_000,
    hwKey: 'b200',
    precision: 'fp8',
    tp: 8,
    conc: 16,
    date: '2026-08-27',
    tput_per_gpu: 2_000,
    input_tput_per_gpu: 1_600,
    output_tput_per_gpu: 400,
    tpPerGpu: { y: 2_000, roof: false },
    tpPerMw: { y: 1_000, roof: false },
    costh: { y: 1, roof: false },
    costr: { y: 1, roof: false },
    costhi: { y: 1, roof: false },
    costri: { y: 1, roof: false },
    ...overrides,
  } as InferenceData;
}

const openRouterPricing: TokenRevenuePricing = {
  source: 'openrouter',
  inputPerMillion: 2,
  outputPerMillion: 10,
  openRouterModelId: 'example/model',
};

describe('token revenue', () => {
  it('never prices stale tiers or falls back to disputed token counts', () => {
    for (const status of ['missing', 'mismatch', 'unverified'] as const) {
      const p = point({
        benchmark_type: 'agentic_traces',
        hw: 'gb300',
        server_counter_status: status,
        server_cache_available: true,
        server_gpu_cache_hit_rate: 0.5,
        theoretical_cache_hit_rate: 0.95,
        total_prompt_tokens: 9,
        total_generation_tokens: 1,
      });
      expect(tokenRevenuePerGpuHour(p, openRouterPricing)).toBeNull();
      expect(inputTokenShareForRevenue(p)).toBeCloseTo(0.8);
      expect(
        inputTokenShareForRevenue({
          ...p,
          input_tput_per_gpu: undefined,
          output_tput_per_gpu: undefined,
        }),
      ).toBeNull();
    }
  });

  it('drops stale revenue only when pricing depends on incomplete counters', () => {
    const p = point({
      benchmark_type: 'agentic_traces',
      hw: 'gb300',
      server_cache_incomplete: 1,
      theoretical_cache_hit_rate: 0.95,
      tokenRevenuePerGpuHour: { y: 123, roof: false },
    });
    expect(tokenRevenuePerGpuHour(p, NORMALIZED_TOKEN_REVENUE_PRICING)).toBeNull();
    expect(
      applyTokenRevenuePricing([p], openRouterPricing)[0].tokenRevenuePerGpuHour,
    ).toBeUndefined();
    const flat = { ...NORMALIZED_TOKEN_REVENUE_PRICING, cachedInputPerMillion: 1 };
    expect(tokenRevenuePerGpuHour(p, flat)).toBeCloseTo(7.2);
  });

  it('scopes the token price source to revenue', () => {
    expect(usesTokenSalePricing('y_tokenRevenuePerGpuHour')).toBe(true);
    expect(usesTokenSalePricing('y_tokensPerDollarH')).toBe(false);
    expect(usesTokenSalePricing('y_outputTokensPerDollarH')).toBe(false);
  });

  it('formats subtitle prices without unnecessary trailing zeroes', () => {
    expect(formatTokenPrice(1)).toBe('1');
    expect(formatTokenPrice(1.122)).toBe('1.122');
    expect(formatTokenPrice(0.000001)).toBe('0.000001');
  });

  it('formats price labels with at least two decimals', () => {
    expect(formatTokenPriceLabel(3)).toBe('3.00');
    expect(formatTokenPriceLabel(0.3)).toBe('0.30');
    expect(formatTokenPriceLabel(1.122)).toBe('1.122');
  });

  it('keeps the normalized $1/M axis equal to million total tokens per GPU hour', () => {
    expect(tokenRevenuePerGpuHour(point(), NORMALIZED_TOKEN_REVENUE_PRICING)).toBe(7.2);
  });

  it('prices measured Agentic cache hits at the separate cached-input price', () => {
    const agentic = point({
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 800,
      output_tput_per_gpu: 200,
      server_gpu_cache_hit_rate: 0.8,
      server_external_cache_hit_rate: 0.1,
      server_cpu_cache_hit_rate: 0.05,
    });
    const pricing: TokenRevenuePricing = {
      source: 'openrouter',
      inputPerMillion: 2,
      cachedInputPerMillion: 0.2,
      outputPerMillion: 10,
    };

    expect(tokenRevenuePerGpuHour(agentic, pricing)).toBeCloseTo(8.2944, 10);
  });

  it('applies cache pricing to the normalized source too', () => {
    const agentic = point({
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 800,
      output_tput_per_gpu: 200,
      server_gpu_cache_hit_rate: 0.9,
    });

    expect(tokenRevenuePerGpuHour(agentic, NORMALIZED_TOKEN_REVENUE_PRICING)).toBeCloseTo(
      1.2672,
      10,
    );
  });

  it('falls back to 10% of fresh-input price when no cached price is supplied', () => {
    expect(cachedInputPricePerMillion(openRouterPricing)).toBe(0.2);
  });

  it('prices pre-interpolated throughput, token share, and cache hit', () => {
    expect(
      tokenRevenueFromRatesPerGpuHour(1_000, 0.8, 0.9, {
        source: 'openrouter',
        inputPerMillion: 2,
        cachedInputPerMillion: 0.2,
        outputPerMillion: 10,
      }),
    ).toBeCloseTo(8.2944, 10);
  });

  it('prices compatible aggregate input and output rates separately', () => {
    const aggregate = point({
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 800,
      output_tput_per_gpu: 200,
    });
    expect(inputTokenShareForRevenue(aggregate)).toBe(0.8);
    expect(tokenRevenuePerGpuHour(aggregate, openRouterPricing)).toBeCloseTo(12.96, 10);
  });

  it('uses the structural sequence mix for disaggregated per-role rates', () => {
    const disaggregated = point({
      disagg: true,
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 1_600,
      output_tput_per_gpu: 200,
      isl: 8_192,
      osl: 1_024,
    });
    expect(inputTokenShareForRevenue(disaggregated)).toBeCloseTo(8 / 9, 10);
    expect(tokenRevenuePerGpuHour(disaggregated, openRouterPricing)).toBeCloseTo(10.4, 10);
  });

  it('reads the measured mix of a real prefill/decode split identically on both chip bases', () => {
    const split = {
      disagg: true,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      num_prefill_gpu: 4,
      num_decode_gpu: 12,
      tput_per_gpu: 1_000,
      isl: null,
      osl: null,
    };
    // 900 input + 100 output per deployment chip, stored per pool.
    const pool = point({ ...split, input_tput_per_gpu: 3_600, output_tput_per_gpu: 400 / 3 });
    const total = point({
      ...split,
      chip_basis: 'total',
      input_tput_per_gpu: 900,
      output_tput_per_gpu: 100,
    });
    expect(inputTokenShareForRevenue(pool)).toBeCloseTo(0.9, 10);
    expect(inputTokenShareForRevenue(total)).toBeCloseTo(0.9, 10);
  });

  it('uses measured prompt and generation totals for agentic disaggregated rows', () => {
    const agentic = point({
      disagg: true,
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 3_000,
      output_tput_per_gpu: 100,
      isl: null,
      osl: null,
      total_prompt_tokens: 1_300,
      total_generation_tokens: 10,
    });
    expect(inputTokenShareForRevenue(agentic)).toBeCloseTo(130 / 131, 10);
    expect(tokenRevenuePerGpuHour(agentic, openRouterPricing)).toBeCloseTo(
      (1_000 * 3_600 * ((130 / 131) * 2 + (1 / 131) * 10)) / 1_000_000,
      10,
    );
  });

  it('rejects incomplete fixed-sequence token mixes', () => {
    const partialSequence = point({
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 1_600,
      output_tput_per_gpu: 200,
      isl: 8_192,
      osl: null,
      total_prompt_tokens: undefined,
      total_generation_tokens: undefined,
    });

    expect(inputTokenShareForRevenue(partialSequence)).toBeNull();
    expect(tokenRevenuePerGpuHour(partialSequence, openRouterPricing)).toBeNull();
  });

  it('rejects incomplete agentic token mixes', () => {
    const partialAgentic = point({
      tput_per_gpu: 1_000,
      input_tput_per_gpu: 3_000,
      output_tput_per_gpu: 100,
      isl: null,
      osl: null,
      total_prompt_tokens: 1_300,
      total_generation_tokens: undefined,
    });

    expect(inputTokenShareForRevenue(partialAgentic)).toBeNull();
    expect(tokenRevenuePerGpuHour(partialAgentic, openRouterPricing)).toBeNull();
  });

  it('removes the normalized placeholder when OpenRouter pricing is unavailable', () => {
    const original = point({
      tokenRevenuePerGpuHour: { y: 7.2, roof: false },
      tokensPerDollarH: { y: 2_000_000, roof: false },
    });
    const [cleared] = applyTokenRevenuePricing([original], null);
    expect(cleared).not.toHaveProperty('tokenRevenuePerGpuHour');
    expect(cleared.tokensPerDollarH).toEqual({ y: 2_000_000, roof: false });
    expect(original.tokenRevenuePerGpuHour).toEqual({ y: 7.2, roof: false });
    expect(original.tokensPerDollarH).toEqual({ y: 2_000_000, roof: false });
  });

  it('does not invent OpenRouter revenue when the token mix is unavailable', () => {
    const unknownMix = point({
      input_tput_per_gpu: 0,
      output_tput_per_gpu: 0,
      isl: null,
      osl: null,
      total_prompt_tokens: undefined,
      total_generation_tokens: undefined,
    });

    expect(tokenRevenuePerGpuHour(unknownMix, openRouterPricing)).toBeNull();
  });

  it('returns priced copies, re-prices last and leaves the input points untouched', () => {
    const priced = point({ tokenRevenuePerGpuHour: { y: 9, roof: false } });
    const unpriced = point();
    const inputs = [priced, unpriced];
    const before = structuredClone(inputs);

    const out = applyTokenRevenuePricing(inputs, openRouterPricing);

    expect(out[0]).not.toBe(priced);
    expect(out[1]).not.toBe(unpriced);
    expect(inputs).toStrictEqual(before);
    for (const result of out) expect(Object.keys(result).at(-1)).toBe('tokenRevenuePerGpuHour');
  });
});

describe('GB300 cache hit-rate fallback', () => {
  const unmeasuredGb300 = point({
    hw: 'gb300',
    hwKey: 'gb300_dynamo-vllm',
    tput_per_gpu: 130_000,
    input_tput_per_gpu: 129_000,
    output_tput_per_gpu: 1_000,
    theoretical_cache_hit_rate: 0.97,
  });
  const gb200Revenue = (benchmark_type: string) =>
    tokenRevenuePerGpuHour(
      point({ ...unmeasuredGb300, hw: 'gb200', hwKey: 'gb200_dynamo-vllm', benchmark_type }),
      NORMALIZED_TOKEN_REVENUE_PRICING,
    );

  it('prices GB300 cached input from the theoretical ceiling when no server rate exists', () => {
    const revenue = tokenRevenuePerGpuHour(unmeasuredGb300, NORMALIZED_TOKEN_REVENUE_PRICING)!;
    const inputShare = 129_000 / 130_000;
    const blended = inputShare * (0.03 * 1 + 0.97 * 0.1) + (1 - inputShare) * 1;
    expect(revenue).toBeCloseTo((130_000 * 3_600 * blended) / 1_000_000, 6);
    expect(revenue).toBeLessThan(80);
  });

  it('prices other hardware without a server rate only where no prompt is reused', () => {
    expect(gb200Revenue('agentic_traces')).toBeNull();
    expect(gb200Revenue('single_turn')).toBeCloseTo((130_000 * 3_600) / 1_000_000, 6);
  });

  it('lets a measured GB300 rate win over the theoretical ceiling', () => {
    const measured = point({ ...unmeasuredGb300, server_gpu_cache_hit_rate: 0.5 });
    const fallback = tokenRevenuePerGpuHour(unmeasuredGb300, NORMALIZED_TOKEN_REVENUE_PRICING)!;
    expect(tokenRevenuePerGpuHour(measured, NORMALIZED_TOKEN_REVENUE_PRICING)).toBeGreaterThan(
      fallback,
    );
  });
});
