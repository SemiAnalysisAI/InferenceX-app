import { describe, it, expect, vi, beforeEach, afterEach } from 'bun:test';

import {
  GPU_KEYS_WITHOUT_RESULTS,
  HW_REGISTRY,
  publishedTdp,
} from '@semianalysisai/inferencex-constants';

import {
  DEFAULT_TCO_BASIS,
  GPU_ALIAS_TO_CANONICAL,
  GPU_KEY_ALIASES,
  getGpuSpecs,
  getHardwareConfig,
  getModelSortIndex,
  hardwareKeyMatchesAnyBase,
  hardwareKeyMatchesBase,
  isKnownGpu,
  tcoBasisFromParam,
} from '@/lib/catalog/constants';

describe('GPU_KEY_ALIASES', () => {
  it('maps gb200_dynamo-trt to its legacy trtllm key', () => {
    expect(GPU_KEY_ALIASES['gb200_dynamo-trt']).toContain('gb200_dynamo-trtllm');
  });

  it('maps gb200_dynamo-trt_mtp to its legacy trtllm_mtp key', () => {
    expect(GPU_KEY_ALIASES['gb200_dynamo-trt_mtp']).toContain('gb200_dynamo-trtllm_mtp');
  });

  it('alias keys resolve to known GPUs', () => {
    for (const aliases of Object.values(GPU_KEY_ALIASES)) {
      for (const alias of aliases) {
        expect(isKnownGpu(alias)).toBe(true);
      }
    }
  });
});

describe('GPU_ALIAS_TO_CANONICAL', () => {
  it('maps legacy trtllm key back to canonical trt key', () => {
    expect(GPU_ALIAS_TO_CANONICAL['gb200_dynamo-trtllm']).toBe('gb200_dynamo-trt');
  });

  it('maps legacy trtllm_mtp key back to canonical trt_mtp key', () => {
    expect(GPU_ALIAS_TO_CANONICAL['gb200_dynamo-trtllm_mtp']).toBe('gb200_dynamo-trt_mtp');
  });

  it('is the inverse of GPU_KEY_ALIASES', () => {
    for (const [canonical, aliases] of Object.entries(GPU_KEY_ALIASES)) {
      for (const alias of aliases) {
        expect(GPU_ALIAS_TO_CANONICAL[alias]).toBe(canonical);
      }
    }
  });

  it('does not contain canonical keys as alias targets (no reflexive entries)', () => {
    for (const canonical of Object.keys(GPU_KEY_ALIASES)) {
      expect(GPU_ALIAS_TO_CANONICAL[canonical]).toBeUndefined();
    }
  });
});

describe('hardwareKeyMatchesBase', () => {
  it('matches exact registry key and prefixed variants', () => {
    expect(hardwareKeyMatchesBase('h100', 'h100')).toBe(true);
    expect(hardwareKeyMatchesBase('h100_vllm', 'h100')).toBe(true);
    expect(hardwareKeyMatchesBase('gb200_dynamo-trt_mtp', 'gb200')).toBe(true);
  });

  it('does not match a different GPU prefix', () => {
    expect(hardwareKeyMatchesBase('h200_vllm', 'h100')).toBe(false);
    expect(hardwareKeyMatchesBase('mi300x_trt', 'mi325x')).toBe(false);
    expect(hardwareKeyMatchesBase('h1000_foo', 'h100')).toBe(false);
  });
});

describe('hardwareKeyMatchesAnyBase', () => {
  it('matches either base in a slug pair', () => {
    expect(hardwareKeyMatchesAnyBase('h100_sglang', ['h100', 'h200'])).toBe(true);
    expect(hardwareKeyMatchesAnyBase('h200', ['h100', 'h200'])).toBe(true);
    expect(hardwareKeyMatchesAnyBase('b200_trt', ['h100', 'h200'])).toBe(false);
  });
});

describe('getHardwareConfig', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config for a base key', () => {
    const config = getHardwareConfig('h100');
    expect(config).toEqual({
      name: 'h100',
      label: 'H100',
      suffix: '',
      gpu: "NVIDIA 'Hopper' H100",
    });
  });

  it('returns the config for a compound key (e.g. h100_vllm)', () => {
    const config = getHardwareConfig('h100_vllm');
    expect(config).toEqual({
      name: 'h100-vllm',
      label: 'H100',
      suffix: '(vLLM)',
      gpu: "NVIDIA 'Hopper' H100 vLLM",
    });
  });

  it('derives config for any key with a known base GPU', () => {
    const config = getHardwareConfig('h100_nonexistent');
    expect(config.label).toBe('H100');
    expect(config.suffix).toBe('(NONEXISTENT)');
  });

  it('labels disaggregated vLLM in chart legends and tooltips', () => {
    const config = getHardwareConfig('mi355x_vllm-disagg');
    expect(config.name).toBe('mi355x-vllm-disagg');
    expect(config.label).toBe('MI355X');
    expect(config.suffix).toBe('(MoRI vLLM)');
    expect(config.gpu).toContain('MoRI vLLM');
    expect(getHardwareConfig('mi355x_vllm-disagg_mtp').suffix).toBe('(MoRI vLLM, MTP)');
  });

  it('handles GB200 NVL72 label vs gpu name divergence', () => {
    const config = getHardwareConfig('gb200_dynamo-trt');
    expect(config.label).toBe('GB200 NVL72');
    expect(config.gpu).toBe("NVIDIA 'Blackwell' GB200 Dynamo TRTLLM");
  });

  it('labels the July Vera Rubin snapshot without the hosting provider', () => {
    const config = getHardwareConfig('vr200_rubin-july');
    expect(config.label).toBe('Vera Rubin NVL72');
    expect(config.suffix).toBe('(July)');
    expect(config.alwaysShowPrecision).toBe(true);
    expect(getHardwareConfig('vr200_coreweave-vera-rubin').suffix).toBe('');
    expect(getHardwareConfig('vr200_trt')).toMatchObject({
      label: 'Vera Rubin NVL72',
      suffix: '(TRTLLM)',
    });
  });

  it('uses the OpenAI vendor while preserving the Teacup framework', () => {
    const config = getHardwareConfig('jalapeno_teacup');
    expect(config.label).toBe('OpenAI Jalapeño');
    expect(config.suffix).toBe('(Teacup)');
    expect(HW_REGISTRY.jalapeno.vendor).toBe('OpenAI');
    expect(HW_REGISTRY.jalapeno.badgeLabel).toBe('OpenAI Jalapeño');
  });

  it('uses the published Jalapeño and VR200 power and TCO assumptions', () => {
    expect(getGpuSpecs('jalapeno_teacup')).toEqual({
      tdp: 700,
      power: 1.125,
      costh: 1.27,
      costr: 1.27,
    });
    expect(getGpuSpecs('vr200_coreweave-vera-rubin')).toEqual({
      tdp: 2300,
      power: 3.3,
      costh: 3.61,
      costr: 8.5,
    });
  });

  it('labels an unregistered base GPU by its raw name and keeps its parts', () => {
    expect(getHardwareConfig('completelynew')).toMatchObject({
      name: 'completelynew',
      label: 'COMPLETELYNEW',
      suffix: '',
    });
    expect(getHardwareConfig('completelynew_sglang_mtp')).toMatchObject({
      name: 'completelynew-sglang-mtp',
      label: 'COMPLETELYNEW',
      suffix: '(SGLang, MTP)',
    });
  });

  it('always returns an object with required fields (name, label)', () => {
    for (const hwKey of ['h100', 'h200', 'unknown', 'b200', 'gb200']) {
      const config = getHardwareConfig(hwKey);
      expect(typeof config.name).toBe('string');
      expect(typeof config.label).toBe('string');
    }
  });

  it('logs a console.warn for the unknown sentinel key', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getHardwareConfig('unknown').label).toBe('Unknown');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('unknown'));
    warnSpy.mockRestore();
  });

  it('renders M3 mtp configs with the "M3 EAGLE" suffix when model is passed', () => {
    const config = getHardwareConfig('h100_vllm_mtp', 'MiniMax-M3');
    expect(config.suffix).toBe('(vLLM, M3 EAGLE)');
    expect(config.gpu).toContain('M3 EAGLE');
  });

  it('keeps the generic MTP suffix for non-M3 models', () => {
    expect(getHardwareConfig('h100_sglang_mtp', 'DeepSeek-R1-0528').suffix).toBe('(SGLang, MTP)');
  });

  it('keeps the generic MTP suffix when no model is passed (backward compatible)', () => {
    expect(getHardwareConfig('h100_vllm_mtp').suffix).toBe('(vLLM, MTP)');
  });

  it('does not let the model-scoped cache leak into the model-less lookup', () => {
    getHardwareConfig('b200_vllm_mtp', 'MiniMax-M3');
    expect(getHardwareConfig('b200_vllm_mtp').suffix).toBe('(vLLM, MTP)');
  });

  it('registers TDP and all-in power as a positive figure or null for every entry', () => {
    for (const entry of Object.values(HW_REGISTRY)) {
      if (entry.tdp !== null) expect(entry.tdp).toBeGreaterThan(0);
      if (entry.power !== null) expect(entry.power).toBeGreaterThan(0);
    }
  });

  it('registers each cost tier as a positive rate or unpublished (null)', () => {
    for (const entry of Object.values(HW_REGISTRY)) {
      for (const rate of [entry.costh, entry.costr]) {
        if (rate !== null) expect(rate).toBeGreaterThan(0);
      }
    }
  });

  it('never registers the old 9.99 placeholder as a TDP, power or cost value', () => {
    for (const [gpu, entry] of Object.entries(HW_REGISTRY)) {
      expect([gpu, entry.tdp, entry.power, entry.costh, entry.costr]).not.toContain(9.99);
    }
  });

  it('states every cost tier to at most two decimal places', () => {
    for (const [gpu, entry] of Object.entries(HW_REGISTRY)) {
      for (const tier of ['costh', 'costr'] as const) {
        const value = entry[tier];
        if (value === null) continue;
        expect(`${gpu}.${tier}=${value}`).toBe(`${gpu}.${tier}=${Math.round(value * 100) / 100}`);
      }
    }
  });

  it('leaves A100 rental and all-in power unpublished until the TCO model has them', () => {
    expect(HW_REGISTRY.a100).toMatchObject({ power: null, costh: 0.78, costr: null });
  });

  it('registers the pure-SN50 owned rate and all-in power with no rental rate', () => {
    expect(HW_REGISTRY.sn50).toMatchObject({ tdp: 1250, power: 1.33, costh: 2.78, costr: null });
    expect(getGpuSpecs('sn50')).toMatchObject({ power: 1.33, costh: 2.78, costr: 0 });
  });

  it('keeps the assumed SN50 power figure for power maths without calling it a rating', () => {
    expect(HW_REGISTRY.sn50.tdpAssumed).toBe(true);
    expect(publishedTdp(HW_REGISTRY.sn50)).toBeNull();
    expect(getGpuSpecs('sn50').tdp).toBe(1250);
    // A verified rating is published as it is; an unverified one stays null.
    expect(publishedTdp(HW_REGISTRY.b200)).toBe(HW_REGISTRY.b200.tdp);
    expect(publishedTdp(HW_REGISTRY.trn3)).toBeNull();
    expect(GPU_KEYS_WITHOUT_RESULTS.has('sn50')).toBe(false);
    expect([...GPU_KEYS_WITHOUT_RESULTS].every((key) => key in HW_REGISTRY)).toBe(true);
  });

  it('uses the July 2026 TCO rates for modeled datacenter GPUs', () => {
    const expectedRates = {
      h100: [1.17, 2],
      h200: [1.22, 2.9],
      b200: [1.73, 3.7],
      b300: [2.26, 4.25],
      gb200: [1.86, 4],
      gb300: [2.31, 5],
      mi300x: [0.95, 1.3],
      mi325x: [1.1, 1.6],
      mi355x: [1.5, 2.9],
    } as const;

    for (const [gpu, [costh, costr]] of Object.entries(expectedRates)) {
      expect(HW_REGISTRY[gpu]).toMatchObject({ costh, costr });
    }
  });
});

describe('getGpuSpecs', () => {
  it('reads unpublished A100 rental and power as 0, like unregistered hardware', () => {
    expect(getGpuSpecs('a100')).toMatchObject({ power: 0, costh: 0.78, costr: 0 });
  });

  it('returns specs for a base GPU key', () => {
    const specs = getGpuSpecs('h100');
    expect(specs.tdp).toBe(700);
    expect(specs.power).toBe(1.37);
    expect(specs.costh).toBe(1.17);
    expect(specs.costr).toBe(2);
  });

  it('extracts base from compound key (e.g. h100_vllm)', () => {
    const specs = getGpuSpecs('h100_vllm');
    expect(specs.power).toBe(1.37);
  });

  it('extracts base from dash-separated key (e.g. h200-dynamo-trt)', () => {
    const specs = getGpuSpecs('h200-dynamo-trt');
    expect(specs.power).toBe(1.37);
    expect(specs.costh).toBe(1.22);
  });

  it('returns zero power and cost and a null TDP for an unknown GPU', () => {
    const specs = getGpuSpecs('nonexistent');
    expect(specs.power).toBe(0);
    expect(specs.tdp).toBeNull();
    expect(specs.costh).toBe(0);
    expect(specs.costr).toBe(0);
  });

  it('returns registry external rates for all base GPUs in HW_REGISTRY', () => {
    for (const [base, entry] of Object.entries(HW_REGISTRY)) {
      const result = getGpuSpecs(base, 'external');
      expect(result.power).toBe(entry.power ?? 0);
      expect(result.tdp).toBe(entry.tdp);
      expect(result.costh).toBe(entry.costh ?? 0);
    }
  });

  it('switches TPUv7 to owner cost without changing power', () => {
    const external = getGpuSpecs('tpuv7_vllm', 'external');
    const internal = getGpuSpecs('tpuv7_vllm', 'internal');

    expect(external).toMatchObject({
      power: 1.5,
      costh: 1.21,
      costr: 2,
    });
    expect(internal).toMatchObject({
      power: 1.5,
      costh: 1.03,
      costr: 2,
    });
  });

  it('keeps the TPUv7 3-year rental rate at $2/hr on both bases', () => {
    expect(getGpuSpecs('tpuv7_vllm', 'external').costr).toBe(2);
    expect(getGpuSpecs('tpuv7_vllm', 'internal').costr).toBe(2);
  });

  it('defaults to the external customer pricing basis', () => {
    expect(DEFAULT_TCO_BASIS).toBe('external');
    expect(getGpuSpecs('tpuv7_vllm')).toEqual(getGpuSpecs('tpuv7_vllm', 'external'));
    expect(getGpuSpecs('tpuv7_vllm').costh).toBe(1.21);
  });

  it('reads either basis from a URL param and falls back to the default', () => {
    expect(tcoBasisFromParam('internal')).toBe('internal');
    expect(tcoBasisFromParam('external')).toBe('external');
    expect(tcoBasisFromParam(undefined)).toBe('external');
    expect(tcoBasisFromParam('bogus')).toBe('external');
  });

  it('keeps hardware without an owner cost on external rates', () => {
    expect(getGpuSpecs('h100_vllm', 'internal')).toEqual(getGpuSpecs('h100_vllm', 'external'));
  });
});

describe('getModelSortIndex', () => {
  it('extracts base key from compound keys', () => {
    expect(getModelSortIndex('h100_vllm')).toBe(getModelSortIndex('h100'));
    expect(getModelSortIndex('gb200_dynamo-trt')).toBe(getModelSortIndex('gb200'));
  });

  it('gb300 sorts before gb200', () => {
    expect(getModelSortIndex('gb300')).toBeLessThan(getModelSortIndex('gb200'));
  });

  it('b300 sorts before b200', () => {
    expect(getModelSortIndex('b300')).toBeLessThan(getModelSortIndex('b200'));
  });

  it('h200 sorts before h100', () => {
    expect(getModelSortIndex('h200')).toBeLessThan(getModelSortIndex('h100'));
  });

  it('returns a high index for unknown hardware', () => {
    expect(getModelSortIndex('unknown_gpu')).toBeGreaterThanOrEqual(9);
  });

  it('returns a high index for empty string', () => {
    expect(getModelSortIndex('')).toBeGreaterThanOrEqual(9);
  });
});
