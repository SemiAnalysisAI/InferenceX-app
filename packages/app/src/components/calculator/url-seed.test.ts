import { describe, expect, it } from 'bun:test';

import { profitModelDefaults } from './profit-estimator';
import {
  calculatorUrlSeed,
  parseProfitTargetParam,
  profitTargetUrlValue,
  resolveCalculatorUrlSeed,
} from './url-seed';
import { Model, Percentile, Precision, Scenario } from '@/lib/catalog/data-mappings';

const seedOf = (query: ConstructorParameters<typeof URLSearchParams>[0]) =>
  resolveCalculatorUrlSeed(new URLSearchParams(query));

describe('resolveCalculatorUrlSeed', () => {
  it('defaults profit links to measured runs and restores shared interpolated links', () => {
    const path = '/infx/profit-estimator/deepseek-v41-flash/target/339';
    expect(calculatorUrlSeed(path, '', undefined).profit?.measuredOnly).toBeUndefined();
    expect(
      calculatorUrlSeed(`${path}/throughput-mode/interpolated`, '', undefined).profit?.measuredOnly,
    ).toBe(false);
  });
  it('returns the model when g_model is a known enum value', () => {
    expect(seedOf({ g_model: 'DeepSeek-V4-Pro' })).toEqual({
      model: Model.DeepSeek_V4_Pro,
    });
  });

  it('ignores unknown g_model values so SSR falls back to the default', () => {
    expect(seedOf({ g_model: 'not-a-model' })).toEqual({});
  });

  it('returns the sequence when i_seq is a known enum value', () => {
    expect(seedOf({ i_seq: '1k/1k' })).toEqual({
      sequence: Scenario.OneK_OneK,
    });
  });

  it('parses i_prec as a comma-separated list, dropping unknown precisions', () => {
    expect(seedOf({ i_prec: 'fp8,not-real,bf16' })).toEqual({
      precisions: [Precision.FP8, Precision.BF16],
    });
  });

  it('omits precisions when none of the supplied values are known', () => {
    expect(seedOf({ i_prec: 'garbage' })).toEqual({});
  });

  it('returns the agentic latency percentile when i_pctl is known', () => {
    expect(seedOf({ i_pctl: 'p75' })).toEqual({
      percentile: Percentile.P75,
    });
  });

  it('ignores an unknown agentic latency percentile', () => {
    expect(seedOf({ i_pctl: 'p99' })).toEqual({});
  });

  it('combines model, sequence, and precisions from the same URL', () => {
    expect(
      seedOf({
        g_model: 'DeepSeek-V4-Pro',
        i_seq: '1k/8k',
        i_prec: 'fp4,fp8',
        i_pctl: 'p75',
      }),
    ).toEqual({
      model: Model.DeepSeek_V4_Pro,
      sequence: Scenario.OneK_EightK,
      precisions: [Precision.FP4, Precision.FP8],
      percentile: Percentile.P75,
    });
  });

  it('includes valid run date and run ID for the single server-seeded provider', () => {
    expect(
      seedOf({
        g_rundate: '2026-08-20',
        g_runid: 'run_123',
      }),
    ).toEqual({
      runDate: '2026-08-20',
      runId: 'run_123',
    });
  });

  it('ignores invalid run date and run ID seeds', () => {
    expect(
      seedOf({
        g_rundate: '08/20/2026',
        g_runid: 'contains spaces',
      }),
    ).toEqual({});
  });

  it('picks the first value when a param is repeated', () => {
    expect(seedOf('g_model=DeepSeek-V4-Pro&g_model=GLM-5')).toEqual({
      model: Model.DeepSeek_V4_Pro,
    });
  });

  it('returns an empty seed for an empty searchParams object', () => {
    expect(seedOf({})).toEqual({});
  });

  it('seeds an exact profit interactivity target from c_ivtarget', () => {
    expect(seedOf({ c_ivtarget: '24' })).toEqual({ profitTarget: 24 });
    expect(seedOf({ c_ivtarget: '32.5' })).toEqual({ profitTarget: 32.5 });
  });

  it('ignores invalid c_ivtarget values so the model default applies', () => {
    for (const value of ['', '0', '0.0', '-1', 'NaN', 'Infinity', '100bad', '1e3', ' 24']) {
      expect(seedOf({ c_ivtarget: value })).toEqual({});
    }
  });

  it('does not read the retired fixed-8k/1k c_profit_target param', () => {
    expect(seedOf({ c_profit_target: '222' })).toEqual({});
  });
});

describe('calculatorUrlSeed profit history controls', () => {
  it('seeds chips, dates and power but ignores retired cache-hit mode in path filters', () => {
    const seed = calculatorUrlSeed(
      '/infx/profit-estimator-per-gigawatt/kimi-k3/cache-hit-mode/actual/power/compare/chips/b300_vllm%2Cgb300_dynamo-vllm/dates/2026-10-20%2C2026-10-27~r42/start/2026-10-08/end/2026-11-06',
      '',
      undefined,
    );
    expect(seed.profit).toEqual({
      historyGpus: ['b300_vllm', 'gb300_dynamo-vllm'],
      historyDateRange: { startDate: '2026-10-08', endDate: '2026-11-06' },
      historyDates: ['2026-10-20', '2026-10-27~r42'],
      powerBasis: 'compare',
    });
  });

  it('keeps the path seed when the query adds nothing, so the hydrated tree is not remounted', () => {
    const path = '/zh/infx/profit-estimator/deepseek-v41-flash/chips/h200_vllm';
    const pathSeed = calculatorUrlSeed(path, '', undefined);
    expect(pathSeed.profit?.historyGpus).toEqual(['h200_vllm']);
    expect(calculatorUrlSeed(path, '?utm_source=newsletter&c_chmode=actual', undefined)).toEqual(
      pathSeed,
    );
  });

  it('reads legacy query filters on profit routes, so the boundary remounts on them', () => {
    const seed = calculatorUrlSeed('/infx/profit-estimator', '?i_gpus=b200_vllm', undefined);
    expect(seed.profit?.historyGpus).toEqual(['b200_vllm']);
  });

  it('drops a half-open date range and unknown cache-hit and power values', () => {
    const seed = calculatorUrlSeed(
      '/infx/profit-estimator',
      '?i_dstart=2026-10-08&c_chmode=bogus&c_power=provisioned',
      undefined,
    );
    expect(seed.profit).toEqual({
      historyGpus: [],
      historyDateRange: { startDate: '', endDate: '' },
      historyDates: [],
    });
  });

  it('leaves the seed of other calculator routes unchanged', () => {
    expect(
      calculatorUrlSeed('/infx/calculator/kimi-k3', '?i_gpus=b200_vllm', undefined).profit,
    ).toBeUndefined();
  });
});

describe('calculatorUrlSeed scenario of the cache reuse page', () => {
  it.each([
    ['/infx/cache-reuse', '?g_model=GLM-5', Scenario.AgenticTraces],
    ['/zh/infx/cache-reuse', '', Scenario.AgenticTraces],
    ['/infx/cache-reuse', '?i_seq=8k%2F1k', Scenario.EightK_OneK],
    ['/infx/calculator/glm-5-1', '', undefined],
  ])('on %s%s is %s', (pathname, search, scenario) => {
    expect(calculatorUrlSeed(pathname, search, undefined).sequence).toBe(scenario);
  });
});

describe('parseProfitTargetParam', () => {
  it('returns undefined for a missing value', () => {
    expect(parseProfitTargetParam(null)).toBeUndefined();
  });

  it('round-trips the String() form the estimator writes', () => {
    for (const target of [1, 24, 32.123353678124, 125]) {
      expect(parseProfitTargetParam(String(target))).toBe(target);
    }
  });
});

describe('profitTargetUrlValue', () => {
  it("omits the target when it is the model's default, so default links are unchanged", () => {
    for (const model of [Model.DeepSeek_V4_Pro, Model.Kimi_K3, Model.GLM_5_2, Model.MiniMax_M3]) {
      expect(profitTargetUrlValue(model, profitModelDefaults(model).interactivity)).toBe('');
    }
  });

  it('writes a non-default target exactly and parses back to the same number', () => {
    for (const target of [24, 32.5, 32.123353678124, 200]) {
      const value = profitTargetUrlValue(Model.DeepSeek_V4_Pro, target);
      expect(value).toBe(String(target));
      expect(parseProfitTargetParam(value)).toBe(target);
    }
  });

  it("compares against the selected model's default, not a global one", () => {
    expect(profitTargetUrlValue(Model.DeepSeek_V4_Pro, 170)).toBe('');
    expect(profitTargetUrlValue(Model.Kimi_K3, 170)).toBe('170');
    expect(profitTargetUrlValue(Model.Kimi_K3, 60)).toBe('');
    expect(profitTargetUrlValue(Model.DeepSeek_V4_Pro, 60)).toBe('60');
  });

  it('never writes a non-positive or non-finite target', () => {
    for (const target of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(profitTargetUrlValue(Model.Kimi_K3, target)).toBe('');
    }
  });
});
