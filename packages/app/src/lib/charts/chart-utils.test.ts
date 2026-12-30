import { hsl } from 'd3';
import { generateVendorColors } from './dynamic-colors';
import { describe, it, expect, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

import iwanthue from 'iwanthue';

import type { AggDataEntry, ChartDefinition, InferenceData } from '@/components/inference/types';
import { chartDefinitions } from '@/components/inference/metric-registry';
import {
  buildAvailabilityHwKey,
  getNestedYValue,
  remapInferencePoint,
  requestsPowerChartFields,
  getHardwareKey,
  normalizeEvalHardwareKey,
  createChartDataPoint,
  buildDerivedChartFields,
  deploymentChipCount,
  paretoFrontUpperRight,
  paretoFrontLowerRight,
  paretoFrontLowerLeft,
  paretoFrontUpperLeft,
  metricChartTitle,
  metricTitle,
  metricLabel,
  xAxisLabel,
} from '@/lib/charts/chart-utils';
import { generateHighContrastColors } from '@/lib/charts/high-contrast-colors';

const actual = { ...(await import('@/lib/catalog/constants')) };
mock.module('@/lib/catalog/constants', () => ({
  ...actual,
  getHardwareConfig: vi.fn(() => ({ label: 'H100', suffix: '' })),
  getGpuSpecs: vi.fn(() => ({ power: 700, tdp: 700, costh: 2.8, costr: 0.7 })),
}));

// Keeps iwanthue's real palettes and records each call, as Vitest's spy mode did.
const iwanthueSpy = vi.fn(iwanthue);
mock.module('iwanthue', () => ({ default: iwanthueSpy }));

function pt(
  x: number,
  y: number,
  hwKey = 'h100',
  opts: {
    tpPerGpuY?: number;
    costhY?: number;
    outputTputY?: number;
    inputTputY?: number;
  } = {},
): InferenceData {
  const tpPerGpuY = opts.tpPerGpuY ?? y * 10;
  return {
    date: '2024-01-01',
    x,
    y,
    tp: 1,
    conc: 1,
    hwKey,
    precision: 'fp16',
    tpPerGpu: { y: tpPerGpuY, roof: false },
    tpPerMw: { y: 5, roof: false },
    costh: { y: opts.costhY ?? 1, roof: false },
    costr: { y: 1.2, roof: false },
    costhi: { y: 2, roof: false },
    costri: { y: 2.2, roof: false },
    ...(opts.outputTputY === undefined
      ? {}
      : { outputTputPerGpu: { y: opts.outputTputY, roof: false } }),
    ...(opts.inputTputY === undefined
      ? {}
      : { inputTputPerGpu: { y: opts.inputTputY, roof: false } }),
  } as InferenceData;
}

function entry(overrides: Partial<AggDataEntry> = {}): AggDataEntry {
  return {
    hw: 'h100-sxm',
    framework: '',
    mtp: '',
    spec_decoding: 'none',
    hwKey: 'h100' as any,
    tp: 8,
    conc: 64,
    model: 'test-model',
    precision: 'fp8',
    tput_per_gpu: 1000,
    output_tput_per_gpu: 0,
    input_tput_per_gpu: 0,
    mean_ttft: 100,
    median_ttft: 95,
    std_ttft: 10,
    p99_ttft: 200,
    mean_tpot: 5,
    mean_intvty: 50,
    median_tpot: 4,
    median_intvty: 45,
    std_tpot: 1,
    std_intvty: 5,
    p99_tpot: 8,
    p99_intvty: 80,
    mean_itl: 3,
    median_itl: 2.5,
    std_itl: 0.5,
    p99_itl: 5,
    mean_e2el: 500,
    median_e2el: 480,
    std_e2el: 50,
    p99_e2el: 700,
    disagg: false,
    num_prefill_gpu: 0,
    num_decode_gpu: 0,
    date: '2025-01-15',
    ...overrides,
  } as AggDataEntry;
}

function paretoPt(x: number, y: number, overrides: Partial<InferenceData> = {}): InferenceData {
  return {
    date: '2024-01-01',
    x,
    y,
    tp: 1,
    conc: 1,
    hwKey: 'h100',
    precision: 'fp16',
    tpPerGpu: { y: 100, roof: false },
    tpPerMw: { y: 50, roof: false },
    costh: { y: 1, roof: false },
    costr: { y: 1, roof: false },
    costhi: { y: 1, roof: false },
    costri: { y: 1, roof: false },
    ...overrides,
  };
}

const xy = (pts: InferenceData[]) => pts.map((p) => ({ x: p.x, y: p.y }));

describe('buildAvailabilityHwKey', () => {
  it('returns hardware base when no framework or spec method', () => {
    expect(buildAvailabilityHwKey('h200')).toBe('h200');
  });

  it('strips suffix after hyphen from hardware name', () => {
    expect(buildAvailabilityHwKey('h200-sxm')).toBe('h200');
  });

  it('appends framework with underscore separator', () => {
    expect(buildAvailabilityHwKey('mi355x', 'sglang')).toBe('mi355x_sglang');
  });

  it('builds mori-sglang key when framework is mori-sglang', () => {
    expect(buildAvailabilityHwKey('mi355x', 'mori-sglang', undefined, true)).toBe(
      'mi355x_mori-sglang',
    );
  });

  it('appends _mtp for mtp spec method with mori-sglang', () => {
    expect(buildAvailabilityHwKey('mi355x', 'mori-sglang', 'mtp', true)).toBe(
      'mi355x_mori-sglang_mtp',
    );
  });

  it('non-disagg sglang stays as sglang', () => {
    expect(buildAvailabilityHwKey('mi355x', 'sglang', undefined, false)).toBe('mi355x_sglang');
  });

  it('appends arbitrary spec method', () => {
    expect(buildAvailabilityHwKey('h200', 'trt', 'eagle')).toBe('h200_trt_eagle');
  });

  it('ignores spec method "none"', () => {
    expect(buildAvailabilityHwKey('h200', 'sglang', 'none')).toBe('h200_sglang');
  });

  it('handles undefined framework with mtp spec method', () => {
    expect(buildAvailabilityHwKey('h200', undefined, 'mtp')).toBe('h200_mtp');
  });

  it('omits speculative decoding from agentic availability series keys', () => {
    expect(buildAvailabilityHwKey('h200', 'sglang', 'mtp', false, 'agentic_traces')).toBe(
      'h200_sglang',
    );
    expect(buildAvailabilityHwKey('h200', 'sglang', 'eagle', false, 'agentic_traces')).toBe(
      'h200_sglang',
    );
  });

  it('handles undefined framework and spec method', () => {
    expect(buildAvailabilityHwKey('b200', undefined, undefined)).toBe('b200');
  });

  it('normalizes old sglang-disagg framework to mori-sglang', () => {
    expect(buildAvailabilityHwKey('mi355x', 'sglang-disagg', undefined, true)).toBe(
      'mi355x_mori-sglang',
    );
  });

  it('normalizes sglang-disagg with mtp spec method', () => {
    expect(buildAvailabilityHwKey('mi355x', 'sglang-disagg', 'mtp', true)).toBe(
      'mi355x_mori-sglang_mtp',
    );
  });

  it('appends the framework to hardware the registry does not know, disaggregated or not', () => {
    expect(buildAvailabilityHwKey('foo-x', 'sglang', undefined, true)).toBe('foo_sglang');
    expect(buildAvailabilityHwKey('foo-x', 'sglang', undefined, false)).toBe('foo_sglang');
  });
});

function parseRgb(color: string): [number, number, number] {
  const hex = color.match(/^#(?<r>[0-9a-f]{2})(?<g>[0-9a-f]{2})(?<b>[0-9a-f]{2})$/iu);
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)];
  const rgb = color.match(/rgb\((?<r>\d+),\s*(?<g>\d+),\s*(?<b>\d+)\)/u);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  throw new Error(`Cannot parse color: ${color}`);
}

function rgbDist(a: [number, number, number], b: [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

function isNotReddish(rgb: [number, number, number]): boolean {
  const [r, g, b] = rgb;
  return !(r > g * 1.2 && r > b);
}

function isNotGreenish(rgb: [number, number, number]): boolean {
  const [r, g, b] = rgb;
  return !(g > r * 1.2 && g > b * 1.2);
}

function assertMinDist(colors: Record<string, string>, min: number) {
  const rgbs = Object.values(colors).map(parseRgb);
  for (let i = 0; i < rgbs.length; i++) {
    for (let j = i + 1; j < rgbs.length; j++) {
      expect(rgbDist(rgbs[i], rgbs[j])).toBeGreaterThanOrEqual(min);
    }
  }
}

describe('generateHighContrastColors', () => {
  it.each(['light', 'dark'])(
    'gives TPUv7 the Google blue high-contrast color alongside Blackwell (%s)',
    (theme) => {
      const colors = generateHighContrastColors(['tpuv7_vllm', 'b200_vllm', 'b300_vllm'], theme);
      expect(colors.tpuv7_vllm).toBe('#4285F4');
      expect(new Set(Object.values(colors)).size).toBe(3);
    },
  );

  it('returns an empty object for an empty keys array', () => {
    expect(generateHighContrastColors([], 'dark')).toEqual({});
  });

  it('returns a valid hex color for a single key', () => {
    const result = generateHighContrastColors(['gpu-a'], 'dark');
    expect(Object.keys(result)).toHaveLength(1);
    expect(result['gpu-a']).toMatch(/^#[0-9a-f]{6}$/iu);
  });

  it('returns one color per key', () => {
    const keys = ['h100_vllm', 'b200_sglang', 'mi300x_sglang'];
    const result = generateHighContrastColors(keys, 'dark');
    expect(Object.keys(result)).toHaveLength(3);
    for (const key of keys) expect(result[key]).toBeDefined();
  });

  it('is deterministic — same inputs produce same colors', () => {
    const keys = ['h100_vllm', 'b200_sglang', 'mi300x_sglang'];
    expect(generateHighContrastColors(keys, 'dark')).toEqual(
      generateHighContrastColors(keys, 'dark'),
    );
  });

  it('produces different palettes for dark vs light', () => {
    const keys = [
      'h100_vllm',
      'h200_sglang',
      'b200_dynamo-trt',
      'mi300x_sglang',
      'mi355x_mori-sglang',
    ];
    const dark = generateHighContrastColors(keys, 'dark');
    const light = generateHighContrastColors(keys, 'light');
    expect(Object.values(dark).join(',')).not.toEqual(Object.values(light).join(','));
  });

  it('3 NVIDIA GPUs (single vendor) are distinguishable across the full wheel', () => {
    const result = generateHighContrastColors(['h100_vllm', 'h200_vllm', 'b200_vllm'], 'dark');
    expect(Object.keys(result)).toHaveLength(3);
    assertMinDist(result, 30);
  });

  it('2 AMD GPUs (single vendor) are distinguishable across the full wheel', () => {
    const result = generateHighContrastColors(['mi300x_sglang', 'mi325x_sglang'], 'dark');
    expect(Object.keys(result)).toHaveLength(2);
    assertMinDist(result, 30);
  });

  it('4 NVIDIA GPUs (single vendor) use the full wheel and stay well-separated', () => {
    const keys = ['h100_vllm', 'h200_vllm', 'b200_vllm', 'b300_vllm'];
    const result = generateHighContrastColors(keys, 'dark');
    expect(Object.keys(result)).toHaveLength(4);
    assertMinDist(result, 25);
  });

  it('3 NVIDIA + 3 AMD: no color confusion, all distinguishable', () => {
    const keys = [
      'h100_vllm',
      'h200_vllm',
      'b200_vllm',
      'mi300x_sglang',
      'mi325x_sglang',
      'mi355x_sglang',
    ];
    const result = generateHighContrastColors(keys, 'dark');
    for (const k of keys.slice(0, 3)) {
      expect(isNotReddish(parseRgb(result[k]))).toBe(true);
    }
    for (const k of keys.slice(3)) {
      expect(isNotGreenish(parseRgb(result[k]))).toBe(true);
    }
    assertMinDist(result, 25);
  });

  it('10 NVIDIA GPUs (single vendor) are well-separated across the full wheel', () => {
    const gpus = ['h100', 'h200', 'b200', 'b300', 'gb200'];
    const keys = gpus.flatMap((g) => [`${g}_vllm`, `${g}_sglang`]);
    const result = generateHighContrastColors(keys, 'dark');
    expect(Object.keys(result)).toHaveLength(10);
    assertMinDist(result, 20);
  });

  it('15+ NVIDIA items: all colors allowed, well-spaced', () => {
    const gpus = ['h100', 'h200', 'b200', 'b300', 'gb200', 'gb300'];
    const frameworks = ['vllm', 'sglang', 'trt'];
    const keys = gpus.flatMap((g) => frameworks.map((f) => `${g}_${f}`));
    expect(keys.length).toBe(18);
    const result = generateHighContrastColors(keys, 'dark');
    expect(Object.keys(result)).toHaveLength(18);
    assertMinDist(result, 15);
  });

  it('6 NVIDIA + 3 AMD: vendors visually separate, all distinct', () => {
    const nvidia = ['h100_vllm', 'h200_vllm', 'b200_vllm', 'b300_vllm', 'gb200_vllm', 'gb300_vllm'];
    const amd = ['mi300x_sglang', 'mi325x_sglang', 'mi355x_sglang'];
    const result = generateHighContrastColors([...nvidia, ...amd], 'dark');
    assertMinDist(result, 20);
  });

  it('single GPU per vendor: NVIDIA not red, AMD not green', () => {
    const result = generateHighContrastColors(['h100_vllm', 'mi300x_sglang'], 'dark');
    expect(isNotReddish(parseRgb(result['h100_vllm']))).toBe(true);
    expect(isNotGreenish(parseRgb(result['mi300x_sglang']))).toBe(true);
  });

  it('caches palettes — a repeated request does not re-run iwanthue', () => {
    const keys = ['h100_vllm', 'h200_vllm', 'b200_vllm', 'b300_vllm', 'gb200_vllm'];

    const callsBefore = mocked(iwanthue).mock.calls.length;
    const first = generateHighContrastColors(keys, 'light');
    expect(mocked(iwanthue).mock.calls.length).toBe(callsBefore + 1);

    const second = generateHighContrastColors(keys, 'light');
    expect(mocked(iwanthue).mock.calls.length).toBe(callsBefore + 1);
    expect(second).toEqual(first);
  });

  it('cache is key-name independent — same vendor/count/theme reuses the palette', () => {
    const callsBefore = mocked(iwanthue).mock.calls.length;
    const result = generateHighContrastColors(
      ['h100_sglang', 'h200_sglang', 'b200_sglang', 'b300_sglang', 'gb300_sglang'],
      'light',
    );
    expect(mocked(iwanthue).mock.calls.length).toBe(callsBefore);
    expect(Object.keys(result)).toHaveLength(5);
    expect(new Set(Object.values(result)).size).toBe(5);
  });

  it('a different count is a different cache entry', () => {
    const callsBefore = mocked(iwanthue).mock.calls.length;
    generateHighContrastColors(
      ['h100_trt', 'h200_trt', 'b200_trt', 'b300_trt', 'gb200_trt', 'gb300_trt', 'gb200_vllm'],
      'light',
    );
    expect(mocked(iwanthue).mock.calls.length).toBe(callsBefore + 1);
  });
});

describe('getNestedYValue', () => {
  const point = pt(1, 5, 'h100', { tpPerGpuY: 42, costhY: 7 });

  it('returns the flat value for a plain key', () => {
    expect(getNestedYValue(point, 'y')).toBe(5);
    expect(getNestedYValue(point, 'x')).toBe(1);
  });

  it('extracts nested y-value with dot notation (tpPerGpu.y)', () => {
    expect(getNestedYValue(point, 'tpPerGpu.y')).toBe(42);
  });

  it('extracts nested y-value for costh.y', () => {
    expect(getNestedYValue(point, 'costh.y')).toBe(7);
  });

  it('returns 0 when the nested sub-key does not exist', () => {
    expect(getNestedYValue(point, 'tpPerGpu.missing' as never)).toBe(0);
  });

  it('returns 0 when the top-level key does not exist', () => {
    expect(getNestedYValue(point, 'nonExistentField' as never)).toBe(0);
  });

  it('returns 0 when the top-level key maps to a non-object for dot notation', () => {
    expect(getNestedYValue(point, 'x.y' as never)).toBe(0);
  });

  it('returns 0 for a nested key that is present without a value', () => {
    const unset = { ...point, tpPerGpu: { y: undefined } } as unknown as InferenceData;
    expect(getNestedYValue(unset, 'tpPerGpu.y')).toBe(0);
  });
});

const remapSource = (overrides: Record<string, unknown> = {}) =>
  paretoPt(7, 3, { tpPerGpu: { y: 100, roof: true }, ...overrides } as Partial<InferenceData>);

describe('remapInferencePoint', () => {
  it('reads y and roof from the metric and x from the axis field', () => {
    expect(
      remapInferencePoint(remapSource({ median_intvty: 42 }), 'tpPerGpu', 'median_intvty'),
    ).toMatchObject({ x: 42, y: 100, roof: true });
  });

  it('keeps the point’s own x, and its y unroofed, when the axis field or metric is missing', () => {
    expect(remapInferencePoint(remapSource(), 'outputTputPerGpu', 'median_intvty')).toMatchObject({
      x: 7,
      y: 3,
      roof: false,
    });
  });

  it('keeps any number an ordinary axis field holds', () => {
    const zero = remapSource({ median_intvty: 0 });
    expect(remapInferencePoint(zero, 'tpPerGpu', 'median_intvty').x).toBe(0);
  });

  it('hides points without a positive finite measured value on a latency axis', () => {
    for (const field of ['p90_ttft', 'mean_e2el', 'mean_tpot_intvty'] as const) {
      for (const value of [2.5, 0.5]) {
        const { x } = remapInferencePoint(remapSource({ [field]: value }), 'tpPerGpu', field);
        expect(x, `${field} = ${value}`).toBe(value);
      }
      for (const missing of [undefined, 0, -1, Infinity, Number.NaN]) {
        const { x } = remapInferencePoint(remapSource({ [field]: missing }), 'tpPerGpu', field);
        expect(x, `${field} = ${missing}`).toBeNaN();
      }
    }
  });
});

describe('requestsPowerChartFields', () => {
  it('is true only when a measured or power-boundary metric is requested', () => {
    expect(requestsPowerChartFields(['tpPerGpu', 'costh', 'jTotal', 'tpPerMw'])).toBe(false);
    expect(requestsPowerChartFields(['tpPerGpu', 'measuredAvgPower'])).toBe(true);
    expect(requestsPowerChartFields(['reconstructedPrefillJPerOutputToken'])).toBe(true);
    expect(requestsPowerChartFields(['itModeledWatts'])).toBe(true);
  });
});

describe('getHardwareKey', () => {
  it('returns base hardware name from hw field (splits on first dash)', () => {
    expect(getHardwareKey(entry({ hw: 'h100-sxm', framework: '' }))).toBe('h100');
  });

  it('appends framework when present', () => {
    expect(getHardwareKey(entry({ hw: 'h100-sxm', framework: 'vllm' }))).toBe('h100_vllm');
  });

  it('appends _mtp when mtp is "on"', () => {
    expect(getHardwareKey(entry({ hw: 'h100-sxm', framework: '', mtp: 'on' }))).toBe('h100_mtp');
  });

  it('appends _mtp when spec_decoding is "mtp"', () => {
    expect(getHardwareKey(entry({ hw: 'h100-sxm', framework: '', spec_decoding: 'mtp' }))).toBe(
      'h100_mtp',
    );
  });

  it('omits speculative decoding from agentic series identity', () => {
    const base = { hw: 'h100-sxm', framework: 'vllm', benchmark_type: 'agentic_traces' };
    expect(getHardwareKey(entry({ ...base, spec_decoding: 'none' }))).toBe('h100_vllm');
    expect(getHardwareKey(entry({ ...base, spec_decoding: 'mtp' }))).toBe('h100_vllm');
    expect(getHardwareKey(entry({ ...base, spec_decoding: 'eagle' }))).toBe('h100_vllm');
  });

  it('appends spec_decoding suffix when not "none" and not "mtp"', () => {
    expect(getHardwareKey(entry({ hw: 'b200-sxm', framework: '', spec_decoding: 'eagle' }))).toBe(
      'b200_eagle',
    );
  });

  it('does not append spec_decoding when it is "none"', () => {
    expect(getHardwareKey(entry({ hw: 'h100-sxm', framework: '', spec_decoding: 'none' }))).toBe(
      'h100',
    );
  });

  it('combines framework + mtp when both present', () => {
    expect(getHardwareKey(entry({ hw: 'b200-sxm', framework: 'trt', mtp: 'on' }))).toBe(
      'b200_trt_mtp',
    );
  });

  it('combines framework + spec_decoding when both present', () => {
    expect(
      getHardwareKey(entry({ hw: 'b200-sxm', framework: 'trt', spec_decoding: 'eagle' })),
    ).toBe('b200_trt_eagle');
  });

  it('mtp takes precedence over non-mtp spec_decoding when mtp is "on"', () => {
    expect(
      getHardwareKey(entry({ hw: 'h100-sxm', framework: '', mtp: 'on', spec_decoding: 'eagle' })),
    ).toBe('h100_mtp');
  });

  it('handles hw with no dashes', () => {
    expect(getHardwareKey(entry({ hw: 'h100', framework: '' }))).toBe('h100');
  });

  it('resolves aliased frameworks to canonical keys (atom-disagg → mooncake-atom)', () => {
    expect(getHardwareKey(entry({ hw: 'mi355x', framework: 'atom-disagg', disagg: true }))).toBe(
      'mi355x_mooncake-atom',
    );
  });

  it('keeps the non-aliased atom framework distinct from atom-disagg', () => {
    expect(getHardwareKey(entry({ hw: 'mi355x', framework: 'atom', disagg: true }))).toBe(
      'mi355x_atom',
    );
  });

  it('appends the framework to hardware the registry does not know, disaggregated or not', () => {
    expect(getHardwareKey(entry({ hw: 'foo-x', framework: 'sglang', disagg: true }))).toBe(
      'foo_sglang',
    );
    expect(getHardwareKey(entry({ hw: 'foo-x', framework: 'sglang', disagg: false }))).toBe(
      'foo_sglang',
    );
  });
});

describe('normalizeEvalHardwareKey', () => {
  it('lowercases and replaces dashes with underscores', () => {
    expect(normalizeEvalHardwareKey('H100')).toBe('h100');
    expect(normalizeEvalHardwareKey('GB200-NVL72', 'dynamo-trt', 'MTP')).toBe(
      'gb200_nvl72_dynamo_trt_mtp',
    );
  });

  it('strips qualifier suffixes like "NB", "CW", "NV"', () => {
    expect(normalizeEvalHardwareKey('B200 NB')).toBe('b200');
  });

  it('appends framework to form a specific config key', () => {
    expect(normalizeEvalHardwareKey('H100', 'vllm')).toBe('h100_vllm');
  });

  it('appends spec_decoding after framework', () => {
    expect(normalizeEvalHardwareKey('H100', 'vllm', 'mtp')).toBe('h100_vllm_mtp');
  });

  it('returns "unknown" when hardware is not in HARDWARE_CONFIG', () => {
    expect(normalizeEvalHardwareKey('NONEXISTENT_GPU')).toBe('unknown');
  });

  it('does not append spec_decoding when it is "none"', () => {
    expect(normalizeEvalHardwareKey('H100', 'vllm', 'none')).toBe('h100_vllm');
  });

  it('handles empty framework gracefully', () => {
    expect(normalizeEvalHardwareKey('H100', '')).toBe('h100');
  });

  it('strips "amd" qualifier', () => {
    expect(normalizeEvalHardwareKey('MI300X AMD')).toBe('mi300x');
  });
});

describe('createChartDataPoint', () => {
  it('sets date, x, y, and hwKey on the returned point', () => {
    const e = entry({ median_e2el: 200, tput_per_gpu: 500 });
    const point = createChartDataPoint('2025-06-15', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.date).toBe('2025-06-15');
    expect(point.x).toBe(200);
    expect(point.y).toBe(500);
    expect(point.hwKey).toBe('h100');
  });

  it('computes tp from prefill+decode GPU counts when disagg is true', () => {
    const e = entry({
      disagg: true,
      num_prefill_gpu: 4,
      num_decode_gpu: 2,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      tp: 99,
    });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.tp).toBe(6);
  });

  it('counts a legacy unsplit disaggregated deployment once, not once per pool', () => {
    const e = entry({
      disagg: true,
      num_prefill_gpu: 36,
      num_decode_gpu: 36,
      prefill_num_workers: 0,
      decode_num_workers: 0,
      tp: 36,
    });
    expect(
      createChartDataPoint('2025-11-01', e, 'median_intvty', 'tput_per_gpu', 'gb200_dynamo-trt')
        .physicalChips,
    ).toBe(36);
  });

  it('uses original tp when disagg is false', () => {
    const e = entry({ disagg: false, tp: 8 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.tp).toBe(8);
  });

  it('sets tpPerGpu roofline metric from tput_per_gpu', () => {
    const e = entry({ tput_per_gpu: 2000 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.tpPerGpu).toEqual({ y: 2000, roof: false });
  });

  it('computes token revenue per GPU hour at the normalized $1/M token price', () => {
    const e = entry({ tput_per_gpu: 2000 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.tokenRevenuePerGpuHour).toEqual({ y: 7.2, roof: false });
  });

  it('sets outputTputPerGpu when output_tput_per_gpu > 0', () => {
    const e = entry({ output_tput_per_gpu: 800 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.outputTputPerGpu).toEqual({ y: 800, roof: false });
  });

  it('omits outputTputPerGpu when output_tput_per_gpu is 0', () => {
    const e = entry({ output_tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.outputTputPerGpu).toBeUndefined();
  });

  it('sets inputTputPerGpu when input_tput_per_gpu > 0', () => {
    const e = entry({ input_tput_per_gpu: 300 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.inputTputPerGpu).toEqual({ y: 300, roof: false });
  });

  it('computes tpPerMw from throughput and hardware power', () => {
    const e = entry({ tput_per_gpu: 1000 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.tpPerMw.y).toBeCloseTo((1000 * 1000) / 700, 5);
  });

  it('computes inputTputPerMw when input_tput_per_gpu > 0', () => {
    const e = entry({ input_tput_per_gpu: 300 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.inputTputPerMw).toBeDefined();
    expect(point.inputTputPerMw!.y).toBeCloseTo((300 * 1000) / 700, 5);
    expect(point.inputTputPerMw!.roof).toBe(false);
  });

  it('omits inputTputPerMw when input_tput_per_gpu is 0', () => {
    const e = entry({ input_tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.inputTputPerMw).toBeUndefined();
  });

  it('computes outputTputPerMw when output_tput_per_gpu > 0', () => {
    const e = entry({ output_tput_per_gpu: 800 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.outputTputPerMw).toBeDefined();
    expect(point.outputTputPerMw!.y).toBeCloseTo((800 * 1000) / 700, 5);
    expect(point.outputTputPerMw!.roof).toBe(false);
  });

  it('omits outputTputPerMw when output_tput_per_gpu is 0', () => {
    const e = entry({ output_tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.outputTputPerMw).toBeUndefined();
  });

  it('keeps cost-per-million fields and adds infrastructure total tokens-per-dollar fields', () => {
    const e = entry({ tput_per_gpu: 1000 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.costh.y).toBeCloseTo(2.8 / 3.6, 5);
    expect(point.costr.y).toBeCloseTo(0.7 / 3.6, 5);
    expect(point.tokensPerDollarH!.y).toBeCloseTo(3_600_000 / 2.8, 5);
    expect(point.tokensPerDollarR!.y).toBeCloseTo(3_600_000 / 0.7, 5);
  });

  it('leaves cost fields off when throughput is 0', () => {
    const e = entry({ tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.costh).toBeUndefined();
    expect(point.costr).toBeUndefined();
  });

  it('adds output tokens-per-dollar fields without replacing output cost fields', () => {
    const e = entry({ output_tput_per_gpu: 500 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.costhOutput!.y).toBeCloseTo(2.8 / 1.8, 5);
    expect(point.outputTokensPerDollarH!.y).toBeCloseTo(1_800_000 / 2.8, 5);
    expect(point.outputTokensPerDollarR!.y).toBeCloseTo(1_800_000 / 0.7, 5);
  });

  it('adds input tokens-per-dollar fields without replacing input cost fields', () => {
    const e = entry({ input_tput_per_gpu: 200 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.costhi.y).toBeCloseTo(2.8 / 0.72, 5);
    expect(point.inputTokensPerDollarH!.y).toBeCloseTo(720_000 / 2.8, 5);
    expect(point.inputTokensPerDollarR!.y).toBeCloseTo(720_000 / 0.7, 5);
  });

  it('narrows dp_attention string "true" to boolean true', () => {
    const e = entry({ dp_attention: 'true' });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.dp_attention).toBe(true);
  });

  it('narrows dp_attention boolean false to false', () => {
    const e = entry({ dp_attention: false });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.dp_attention).toBe(false);
  });

  it('sets dp_attention to undefined when not present', () => {
    const e = entry();
    delete (e as any).dp_attention;
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.dp_attention).toBeUndefined();
  });

  it('sets disagg fields only when disagg is true', () => {
    const e = entry({ disagg: true, num_prefill_gpu: 4, num_decode_gpu: 2 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.disagg).toBe(true);
    expect(point.num_prefill_gpu).toBe(4);
    expect(point.num_decode_gpu).toBe(2);
  });

  it('sets disagg fields to undefined when disagg is false', () => {
    const e = entry({ disagg: false, num_prefill_gpu: 4, num_decode_gpu: 2 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.disagg).toBeUndefined();
    expect(point.num_prefill_gpu).toBeUndefined();
    expect(point.num_decode_gpu).toBeUndefined();
  });

  it('passes through image field when present', () => {
    const e = entry({ image: 'vllm-v0.6.0' });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.image).toBe('vllm-v0.6.0');
  });

  it('sets image to undefined when not in entry', () => {
    const e = entry();
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.image).toBeUndefined();
  });

  it('defaults x to 0 when xKey field is missing', () => {
    const e = entry();
    delete (e as any).nonexistent_field;
    const point = createChartDataPoint(
      '2025-01-01',
      e,
      'nonexistent_field' as any,
      'tput_per_gpu',
      'h100',
    );
    expect(point.x).toBe(0);
  });
});

describe('power-normalized derived fields', () => {
  const powered = entry({
    tput_per_gpu: 900,
    output_tput_per_gpu: 600,
    input_tput_per_gpu: 300,
    avg_power_w: 400,
  });
  const powerKeys = [
    'tpPerMw',
    'inputTputPerMw',
    'outputTputPerMw',
    'jTotal',
    'jOutput',
    'jInput',
    'measuredPowerPercentTdp',
  ] as const;
  const point = (power: number, tdp: number) =>
    createChartDataPoint('2025-01-01', powered, 'median_e2el', 'tput_per_gpu', 'h100', {
      power,
      tdp,
      costh: 2.8,
      costr: 0.7,
    });

  it('omits them for hardware without a power figure', () => {
    const unpowered = point(0, 0);
    for (const key of powerKeys) expect(unpowered[key], key).toBeUndefined();
  });

  it('derives them for hardware below one kilowatt', () => {
    const light = point(0.5, 0.5);
    expect(light.tpPerMw?.y).toBeCloseTo((900 * 1000) / 0.5, 9);
    expect(light.inputTputPerMw?.y).toBeCloseTo((300 * 1000) / 0.5, 9);
    expect(light.outputTputPerMw?.y).toBeCloseTo((600 * 1000) / 0.5, 9);
    expect(light.jTotal?.y).toBeCloseTo((0.5 * 1000) / 900, 9);
    expect(light.jOutput?.y).toBeCloseTo((0.5 * 1000) / 600, 9);
    expect(light.jInput?.y).toBeCloseTo((0.5 * 1000) / 300, 9);
    expect(light.measuredPowerPercentTdp?.y).toBeCloseTo((400 / 0.5) * 100, 9);
  });
});

describe('buildDerivedChartFields', () => {
  it('matches full inference formulas while emitting only requested history fields', () => {
    const e = entry({
      tput_per_gpu: 900,
      output_tput_per_gpu: 600,
      input_tput_per_gpu: 300,
    });
    const fullPoint = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    const historicalFields = buildDerivedChartFields(e, 'h100', [
      'outputTputPerGpu',
      'costhOutput',
    ]);

    expect(historicalFields).toEqual({
      outputTputPerGpu: fullPoint.outputTputPerGpu,
      costhOutput: fullPoint.costhOutput,
    });
  });

  it('selectively derives normalized token revenue for historical trends', () => {
    const historicalFields = buildDerivedChartFields(entry({ tput_per_gpu: 1250 }), 'h100', [
      'tokenRevenuePerGpuHour',
    ]);

    expect(historicalFields).toEqual({
      tokenRevenuePerGpuHour: { y: 4.5, roof: false },
    });
  });

  it('selectively derives infrastructure total tokens per dollar', () => {
    const historicalFields = buildDerivedChartFields(entry({ tput_per_gpu: 1250 }), 'h100', [
      'tokensPerDollarH',
    ]);

    expect(historicalFields).toEqual({
      tokensPerDollarH: { y: 4_500_000 / 2.8, roof: false },
    });
  });

  it('preserves missing measured metrics in selective output', () => {
    const historicalFields = buildDerivedChartFields(entry(), 'h100', [
      'tpPerGpu',
      'measuredJPerTotalToken',
    ]);

    expect(historicalFields.tpPerGpu).toEqual({ y: 1000, roof: false });
    expect(historicalFields.measuredJPerTotalToken).toBeUndefined();
    expect(Object.keys(historicalFields)).toEqual(['tpPerGpu']);
  });

  it('emits exactly the requested measured and power-boundary key', () => {
    const measured = entry({
      output_tput_per_gpu: 600,
      avg_power_w: 500,
      joules_per_successful_query: 7200,
      disagg: true,
      num_prefill_gpu: 2,
      num_decode_gpu: 4,
      benchmark_type: 'single_turn',
      power_valid: 1,
      power_metric_schema_version: 2,
      joules_per_input_token: 0.5,
      joules_per_output_token: 2,
      prefill_joules_per_input_token: 0.4,
      decode_joules_per_output_token: 1.5,
    });
    const full = buildDerivedChartFields(measured, 'h100');
    for (const key of [
      'measuredAvgPower',
      'measuredPowerTimeline',
      'measuredJPerSuccessfulQuery',
      'measuredWhPerSuccessfulQuery',
      'reconstructedPrefillJPerOutputToken',
      'gpuProvisionedJPerOutputToken',
      'gpuProvisionedJPerTotalToken',
    ] as const) {
      expect(full[key]).toBeDefined();
      expect(buildDerivedChartFields(measured, 'h100', [key])).toEqual({ [key]: full[key] });
    }
  });
});

describe('deploymentChipCount', () => {
  it('counts TPU v7 deployments by allocated chips, keyed on the exact tpuv7 base', () => {
    const topology = { disagg: false, num_prefill_gpu: 0, num_decode_gpu: 4, tp: 8, pp: 1 };
    expect(deploymentChipCount(topology, 'tpuv7')).toBe(4);
    expect(deploymentChipCount(topology, 'tpuv7_vllm')).toBe(4);
    expect(deploymentChipCount(topology, 'tpuv7x_vllm')).toBe(8);
  });

  it('adds the pools of a real prefill/decode split', () => {
    const split = { disagg: true, num_prefill_gpu: 4, num_decode_gpu: 8, tp: 8, pp: 1 };
    expect(deploymentChipCount(split, 'h100')).toBe(12);
  });

  it('counts a legacy unsplit disaggregated deployment once', () => {
    const legacy = { disagg: true, num_prefill_gpu: 16, num_decode_gpu: 16, tp: 8, pp: 1 };
    expect(deploymentChipCount(legacy, 'h100')).toBe(16);
  });

  it('counts tp × pp without recorded pools, and the prefill pool without a decode pool', () => {
    const noPools = { disagg: false, num_prefill_gpu: 0, num_decode_gpu: 0, tp: 4 };
    expect(deploymentChipCount({ ...noPools, pp: 2 }, 'h100')).toBe(8);
    expect(deploymentChipCount({ ...noPools, pp: 1 }, 'h100')).toBe(4);
    expect(deploymentChipCount(noPools, 'h100')).toBe(4);
    expect(deploymentChipCount({ ...noPools, num_prefill_gpu: 6, pp: 1 }, 'h100')).toBe(6);
    expect(deploymentChipCount({ ...noPools, tp: 0, pp: 1 }, 'h100')).toBe(0);
  });

  it('counts even one allocated TPU v7 chip, and tp × pp when none is recorded', () => {
    const tpu = { disagg: false, num_prefill_gpu: 0, num_decode_gpu: 0, tp: 8, pp: 1 };
    expect(deploymentChipCount({ ...tpu, num_decode_gpu: 1 }, 'tpuv7')).toBe(1);
    expect(deploymentChipCount({ ...tpu, num_prefill_gpu: 1 }, 'tpuv7')).toBe(1);
    expect(deploymentChipCount({ ...tpu, num_prefill_gpu: 2 }, 'tpuv7')).toBe(2);
    expect(deploymentChipCount(tpu, 'tpuv7')).toBe(8);
  });
});

describe('getHardwareKey edge cases', () => {
  it('handles undefined spec_decoding (field absent)', () => {
    const e = entry({ hw: 'b200-sxm', framework: '', mtp: '' });
    delete (e as any).spec_decoding;
    expect(getHardwareKey(e)).toBe('b200');
  });

  it('handles empty string spec_decoding', () => {
    const e = entry({ hw: 'mi300x-amd', framework: '', mtp: '', spec_decoding: '' });
    expect(getHardwareKey(e)).toBe('mi300x');
  });

  it('combines framework + spec_decoding mtp via mtp field taking precedence', () => {
    const e = entry({
      hw: 'gb200-nvl72',
      framework: 'sglang',
      mtp: 'on',
      spec_decoding: 'eagle',
    });
    expect(getHardwareKey(e)).toBe('gb200_sglang_mtp');
  });

  it('appends spec_decoding via mtp field when spec_decoding is "mtp" with framework', () => {
    const e = entry({
      hw: 'h200-sxm',
      framework: 'trt',
      mtp: '',
      spec_decoding: 'mtp',
    });
    expect(getHardwareKey(e)).toBe('h200_trt_mtp');
  });

  it('handles hw with multiple dashes (only splits on first)', () => {
    const e = entry({ hw: 'gb200-nvl72-special', framework: '', mtp: '' });
    expect(getHardwareKey(e)).toBe('gb200');
  });
});

describe('createChartDataPoint energy fields', () => {
  it('computes jTotal from hardware power and tput_per_gpu', () => {
    const e = entry({ tput_per_gpu: 2000 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.jTotal).toBeDefined();
    expect(point.jTotal!.y).toBeCloseTo((700 * 1000) / 2000, 5);
    expect(point.jTotal!.roof).toBe(false);
  });

  it('sets jTotal.y to 0 when tput_per_gpu is 0', () => {
    const e = entry({ tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.jTotal!.y).toBe(0);
  });

  it('computes jOutput when output_tput_per_gpu > 0', () => {
    const e = entry({ output_tput_per_gpu: 400 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.jOutput).toBeDefined();
    expect(point.jOutput!.y).toBeCloseTo((700 * 1000) / 400, 5);
  });

  it('omits jOutput when output_tput_per_gpu is 0', () => {
    const e = entry({ output_tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.jOutput).toBeUndefined();
  });

  it('computes jInput when input_tput_per_gpu > 0', () => {
    const e = entry({ input_tput_per_gpu: 150 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.jInput).toBeDefined();
    expect(point.jInput!.y).toBeCloseTo((700 * 1000) / 150, 5);
  });

  it('omits jInput when input_tput_per_gpu is 0', () => {
    const e = entry({ input_tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.jInput).toBeUndefined();
  });
});

const boundaryPoint = (e: AggDataEntry) =>
  createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');

describe('createChartDataPoint power-boundary fields', () => {
  const supportedModel = {
    status: 'supported' as const,
    unit: 'chassis' as const,
    hardware: 'h100',
    modelRevision: 'test',
    operatingState: { workload: 'agentic' as const, scaleOut: true },
    gpuCount: 8,
    chassisCount: 2,
    modeledGpuCount: 16,
    measuredGpuWattsPerGpu: 500,
    itWatts: 10_400,
    itWattsPerGpu: 650,
    facilityWatts: 13_520,
    deploymentItWatts: 5400,
    deploymentFacilityWatts: 7020,
    deploymentBreakdownWatts: {
      gpu: 4000,
      measuredCpu: 0,
      cpu: 300,
      memory: 120,
      nic: 200,
      nvswitch: 100,
      storage: 50,
      other: 30,
      fans: 150,
      psuLoss: 150,
      network: 300,
      facility: 1620,
    },
    pue: 1.3,
    telemetryBasis: 'validated-v2' as const,
    topologyBasis: 'worker-hosts' as const,
    chassisBasis: 'extrapolated' as const,
    cpuBasis: 'modeled' as const,
    measuredCpuSocketWatts: null,
    idle: null,
  };
  const validated = {
    power_valid: 1,
    power_metric_schema_version: 2,
    avg_power_w: 500,
    joules_per_output_token: 10,
    modeledSystemPower: supportedModel,
  };
  it('emits the boundary energies and All in Measured watts for a validated official row', () => {
    const p = boundaryPoint(
      entry({ output_tput_per_gpu: 400, benchmark_type: 'single_turn', ...validated }),
    );
    expect(p).not.toHaveProperty('gpuProvisionedWatts');
    expect(p.gpuProvisionedJPerOutputToken?.y).toBeCloseTo(700 / 400, 10);
    expect(p).not.toHaveProperty('utilityProvisionedWatts');
    expect(p.utilityProvisionedJPerOutputToken?.y).toBeCloseTo(700_000 / 400, 10);
    expect(p.utilityModeledWatts).toEqual({ y: 877.5, roof: false });
    expect(p.utilityModeledJPerOutputToken?.y).toBeCloseTo((10 * 877.5) / 500, 10);
    expect(p.measuredAvgPower).toEqual({ y: 500, roof: false });
    expect(p.measuredJPerOutputToken).toEqual({ y: 10, roof: false });
  });

  it('normalizes disaggregated energy by all GPUs while jOutput stays per decode GPU', () => {
    const p = boundaryPoint(
      entry({
        output_tput_per_gpu: 400,
        disagg: true,
        prefill_num_workers: 1,
        decode_num_workers: 1,
        benchmark_type: 'single_turn',
        num_prefill_gpu: 4,
        num_decode_gpu: 4,
      }),
    );
    expect(p.gpuProvisionedJPerOutputToken?.y).toBeCloseTo((700 * 8) / (400 * 4), 10);
    expect(p.utilityProvisionedJPerOutputToken?.y).toBeCloseTo((700_000 * 8) / (400 * 4), 10);
    expect(p.jOutput?.y).toBeCloseTo(700_000 / 400, 10);
    expect(p.utilityProvisionedJPerOutputToken?.y).toBeCloseTo(2 * p.jOutput!.y, 10);

    const agentic = boundaryPoint(
      entry({
        output_tput_per_gpu: 400,
        disagg: true,
        prefill_num_workers: 1,
        decode_num_workers: 1,
        benchmark_type: 'agentic_traces',
        num_prefill_gpu: 4,
        num_decode_gpu: 4,
      }),
    );
    expect(agentic.gpuProvisionedJPerOutputToken?.y).toBeCloseTo((700 * 8) / (400 * 4), 10);
    expect(agentic.utilityProvisionedJPerOutputToken?.y).toBeCloseTo((700_000 * 8) / (400 * 4), 10);

    const totalBasis = boundaryPoint(
      entry({
        output_tput_per_gpu: 200,
        disagg: true,
        prefill_num_workers: 1,
        decode_num_workers: 1,
        chip_basis: 'total',
        benchmark_type: 'single_turn',
        num_prefill_gpu: 4,
        num_decode_gpu: 4,
      }),
    );
    expect(totalBasis.gpuProvisionedJPerOutputToken?.y).toBeCloseTo(
      p.gpuProvisionedJPerOutputToken!.y,
      10,
    );
    expect(totalBasis.jOutput?.y).toBeCloseTo(700_000 / 200, 10);
  });
});

describe('createChartDataPoint measured power fields', () => {
  it('uses measured percentiles independently from average power and omits them when absent', () => {
    const point = createChartDataPoint(
      '2025-01-01',
      entry({ avg_power_w: 500, p75_power_w: 575, p90_power_w: 620 }),
      'median_e2el',
      'tput_per_gpu',
      'h100',
    );
    expect(point.measuredP75Power?.y).toBe(575);
    expect(point.measuredP90Power?.y).toBe(620);
    const missing = createChartDataPoint(
      '2025-01-01',
      entry({ avg_power_w: 500 }),
      'median_e2el',
      'tput_per_gpu',
      'h100',
    );
    expect(missing.measuredP75Power).toBeUndefined();
    expect(missing.measuredP90Power).toBeUndefined();
  });

  it('derives J/query, Wh/query, and percent TDP from validated source fields', () => {
    const e = entry({ avg_power_w: 560, joules_per_successful_query: 1800 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');

    expect(point.measuredJPerSuccessfulQuery?.y).toBe(1800);
    expect(point.measuredWhPerSuccessfulQuery?.y).toBe(0.5);
    expect(point.measuredPowerPercentTdp?.y).toBe(80);
  });

  it('omits derived query and TDP axes when their inputs are absent', () => {
    const point = createChartDataPoint(
      '2025-01-01',
      entry(),
      'median_e2el',
      'tput_per_gpu',
      'h100',
    );

    expect(point.measuredJPerSuccessfulQuery).toBeUndefined();
    expect(point.measuredWhPerSuccessfulQuery).toBeUndefined();
    expect(point.measuredPowerPercentTdp).toBeUndefined();
  });

  it('omits both fields when neither is on the entry', () => {
    const point = createChartDataPoint(
      '2025-01-01',
      entry(),
      'median_e2el',
      'tput_per_gpu',
      'h100',
    );
    expect(point.measuredAvgPower).toBeUndefined();
    expect(point.measuredJPerOutputToken).toBeUndefined();
  });

  it('emits one and omits the other when only one is present', () => {
    const e = entry({ avg_power_w: 500 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredAvgPower).toBeDefined();
    expect(point.measuredJPerOutputToken).toBeUndefined();
  });

  it('preserves a zero measured power value (not falsy-coerced away)', () => {
    const e = entry({ avg_power_w: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredAvgPower).toBeDefined();
    expect(point.measuredAvgPower!.y).toBe(0);
  });

  it('emits J/output and J/total independently — different denominators', () => {
    const e = entry({ joules_per_output_token: 2.04, joules_per_total_token: 0.23 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredJPerOutputToken!.y).toBe(2.04);
    expect(point.measuredJPerTotalToken!.y).toBe(0.23);
  });

  it('omits measuredJPerTotalToken on rows that predate the field', () => {
    const e = entry({ avg_power_w: 458, joules_per_output_token: 2.04 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredAvgPower).toBeDefined();
    expect(point.measuredJPerOutputToken).toBeDefined();
    expect(point.measuredJPerTotalToken).toBeUndefined();
  });
});

describe('createChartDataPoint per-stage measured power fields', () => {
  it('omits all per-stage fields on legacy rows predating per-stage attribution', () => {
    const e = entry({ avg_power_w: 685.5 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredPrefillAvgPower).toBeUndefined();
    expect(point.measuredDecodeAvgPower).toBeUndefined();
    expect(point.measuredJPerInputToken).toBeUndefined();
  });

  it('preserves a zero per-stage power value (not falsy-coerced away)', () => {
    const e = entry({ prefill_avg_power_w: 0, decode_avg_power_w: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredPrefillAvgPower).toBeDefined();
    expect(point.measuredPrefillAvgPower!.y).toBe(0);
    expect(point.measuredDecodeAvgPower).toBeDefined();
    expect(point.measuredDecodeAvgPower!.y).toBe(0);
  });

  it('carries total and per-stage power together on a full disagg row', () => {
    const e = entry({
      avg_power_w: 853,
      prefill_avg_power_w: 948,
      decode_avg_power_w: 631,
      joules_per_input_token: 0.18,
      joules_per_output_token: 1.64,
    });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredAvgPower!.y).toBe(853);
    expect(point.measuredPrefillAvgPower!.y).toBe(948);
    expect(point.measuredDecodeAvgPower!.y).toBe(631);
    expect(point.measuredJPerInputToken!.y).toBe(0.18);
    expect(point.measuredJPerOutputToken!.y).toBe(1.64);
  });

  it('emits role-local energy fields when the role joules scalars are present', () => {
    const e = entry({ prefill_joules_per_input_token: 0.4, decode_joules_per_output_token: 5.1 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredPrefillJPerInputToken).toBeDefined();
    expect(point.measuredPrefillJPerInputToken!.y).toBe(0.4);
    expect(point.measuredPrefillJPerInputToken!.roof).toBe(false);
    expect(point.measuredDecodeJPerOutputToken).toBeDefined();
    expect(point.measuredDecodeJPerOutputToken!.y).toBe(5.1);
    expect(point.measuredDecodeJPerOutputToken!.roof).toBe(false);
  });

  it('omits role-local energy fields on rows without the role joules scalars', () => {
    const e = entry({ avg_power_w: 685.5, joules_per_output_token: 8.4 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredPrefillJPerInputToken).toBeUndefined();
    expect(point.measuredDecodeJPerOutputToken).toBeUndefined();
  });

  it('preserves a zero role-local energy value (not falsy-coerced away)', () => {
    const e = entry({ prefill_joules_per_input_token: 0, decode_joules_per_output_token: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.measuredPrefillJPerInputToken).toBeDefined();
    expect(point.measuredPrefillJPerInputToken!.y).toBe(0);
    expect(point.measuredDecodeJPerOutputToken).toBeDefined();
    expect(point.measuredDecodeJPerOutputToken!.y).toBe(0);
  });
});

describe('createChartDataPoint boolean narrowing', () => {
  it('narrows prefill_dp_attention string "true" to boolean true', () => {
    const e = entry({ prefill_dp_attention: 'true' });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.prefill_dp_attention).toBe(true);
  });

  it('narrows prefill_dp_attention boolean true to true', () => {
    const e = entry({ prefill_dp_attention: true });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.prefill_dp_attention).toBe(true);
  });

  it('narrows prefill_dp_attention string "false" to false', () => {
    const e = entry({ prefill_dp_attention: 'false' });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.prefill_dp_attention).toBe(false);
  });

  it('sets prefill_dp_attention to undefined when field is null/undefined', () => {
    const e = entry();
    delete (e as any).prefill_dp_attention;
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.prefill_dp_attention).toBeUndefined();
  });

  it('narrows decode_dp_attention string "true" to boolean true', () => {
    const e = entry({ decode_dp_attention: 'true' });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.decode_dp_attention).toBe(true);
  });

  it('narrows decode_dp_attention boolean false to false', () => {
    const e = entry({ decode_dp_attention: false });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.decode_dp_attention).toBe(false);
  });

  it('sets decode_dp_attention to undefined when field is absent', () => {
    const e = entry();
    delete (e as any).decode_dp_attention;
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.decode_dp_attention).toBeUndefined();
  });

  it('narrows is_multinode truthy value to true', () => {
    const e = entry({ is_multinode: true });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.is_multinode).toBe(true);
  });

  it('narrows is_multinode false to false', () => {
    const e = entry({ is_multinode: false });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.is_multinode).toBe(false);
  });

  it('sets is_multinode to undefined when field is absent', () => {
    const e = entry();
    delete (e as any).is_multinode;
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.is_multinode).toBeUndefined();
  });
});

describe('createChartDataPoint output cost edge cases', () => {
  it('leaves output and total cost fields off when their throughput is 0', () => {
    const noOutput = createChartDataPoint(
      '2025-01-01',
      entry({ output_tput_per_gpu: 0 }),
      'median_e2el',
      'tput_per_gpu',
      'h100',
    );
    expect(noOutput.costhOutput).toBeUndefined();
    expect(noOutput.costrOutput).toBeUndefined();
    expect(noOutput.costh.y).toBeGreaterThan(0);
    const noTotal = createChartDataPoint(
      '2025-01-01',
      entry({ tput_per_gpu: 0 }),
      'median_e2el',
      'tput_per_gpu',
      'h100',
    );
    expect(noTotal.costh).toBeUndefined();
    expect(noTotal.costr).toBeUndefined();
  });

  it('leaves input cost fields off when input_tput_per_gpu is 0', () => {
    // No input throughput has no cost per input token; $0 would read as free.
    const e = entry({ input_tput_per_gpu: 0 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    expect(point.costhi).toBeUndefined();
    expect(point.costri).toBeUndefined();
  });

  it('computes infrastructure total, input, and output tokens-per-dollar fields', () => {
    const e = entry({
      tput_per_gpu: 1000,
      output_tput_per_gpu: 500,
      input_tput_per_gpu: 200,
    });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');

    expect(point.tokensPerDollarH!.y).toBeCloseTo(3_600_000 / 2.8, 5);
    expect(point.tokensPerDollarR!.y).toBeCloseTo(3_600_000 / 0.7, 5);

    expect(point.outputTokensPerDollarH!.y).toBeCloseTo(1_800_000 / 2.8, 5);
    expect(point.outputTokensPerDollarR!.y).toBeCloseTo(1_800_000 / 0.7, 5);

    expect(point.inputTokensPerDollarH!.y).toBeCloseTo(720_000 / 2.8, 5);
    expect(point.inputTokensPerDollarR!.y).toBeCloseTo(720_000 / 0.7, 5);
  });

  it('prices output and input tokens at both rates', () => {
    const e = entry({ tput_per_gpu: 1000, output_tput_per_gpu: 400, input_tput_per_gpu: 600 });
    const point = createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100');
    // 400 and 600 tok/s are 1.44 and 2.16 M tok/h.
    expect(point.costhOutput!.y).toBeCloseTo(2.8 / 1.44, 9);
    expect(point.costrOutput!.y).toBeCloseTo(0.7 / 1.44, 9);
    expect(point.costhi.y).toBeCloseTo(2.8 / 2.16, 9);
    expect(point.costri.y).toBeCloseTo(0.7 / 2.16, 9);
  });

  it('plots no cost or tokens per dollar for hardware without a price', () => {
    const e = entry({ tput_per_gpu: 1000, output_tput_per_gpu: 400, input_tput_per_gpu: 600 });
    const keys = [
      'costh',
      'costr',
      'tokensPerDollarH',
      'tokensPerDollarR',
      'outputTokensPerDollarH',
      'outputTokensPerDollarR',
      'inputTokensPerDollarH',
      'inputTokensPerDollarR',
    ] as const;
    const unpriced = { power: 700, tdp: 700, costh: 0, costr: 0 };
    expect(buildDerivedChartFields(e, 'h100', keys, undefined, unpriced)).toEqual({});
  });

  it('keeps the published owner rate when only the rental rate is unpublished', () => {
    const e = entry({ tput_per_gpu: 1000 });
    const ownerOnly = { power: 0, tdp: 400, costh: 0.78, costr: 0 };
    const keys = ['costh', 'costr', 'tokensPerDollarH', 'tokensPerDollarR', 'jTotal'] as const;
    const fields = buildDerivedChartFields(e, 'a100', keys, undefined, ownerOnly);
    expect(fields.costh?.y).toBeGreaterThan(0);
    expect(fields.tokensPerDollarH?.y).toBeGreaterThan(0);
    expect(fields.costr).toBeUndefined();
    expect(fields.tokensPerDollarR).toBeUndefined();
    expect(fields.jTotal).toBeUndefined();
  });

  it('treats missing throughputs as zero and omits cost and the output and input series', () => {
    const e = entry({
      tput_per_gpu: undefined,
      output_tput_per_gpu: undefined,
      input_tput_per_gpu: undefined,
    });
    expect(
      buildDerivedChartFields(e, 'h100', [
        'tpPerGpu',
        'outputTputPerGpu',
        'inputTputPerGpu',
        'costh',
        'jTotal',
      ]),
    ).toEqual({
      tpPerGpu: { y: 0, roof: false },
      // No throughput has no cost per token: the requested cost is left off, not $0.
      jTotal: { y: 0, roof: false },
    });
    expect(createChartDataPoint('2025-01-01', e, 'median_e2el', 'tput_per_gpu', 'h100').y).toBe(0);
  });
});

describe('normalizeEvalHardwareKey trtllm substitution', () => {
  it('replaces trtllm with trt in framework key', () => {
    const result = normalizeEvalHardwareKey('H100', 'trtllm');
    expect(result).not.toContain('trtllm');
  });

  it('replaces dynamo-trtllm with dynamo-trt in framework key', () => {
    const result = normalizeEvalHardwareKey('H100', 'dynamo-trtllm');
    expect(result).not.toContain('trtllm');
  });

  it('strips "cr" qualifier suffix', () => {
    const result = normalizeEvalHardwareKey('H100 CR');
    expect(result).not.toContain('cr');
  });

  it('strips "dgxc" qualifier suffix', () => {
    const result = normalizeEvalHardwareKey('H200 DGXC');
    expect(result).not.toContain('dgxc');
  });
});

describe('paretoFrontUpperRight', () => {
  it('returns empty array for empty input', () => {
    expect(paretoFrontUpperRight([])).toEqual([]);
  });

  it('returns single point unchanged', () => {
    const result = paretoFrontUpperRight([paretoPt(3, 7)]);
    expect(xy(result)).toEqual([{ x: 3, y: 7 }]);
  });

  it('returns both points when neither dominates (x increases, y increases)', () => {
    const result = paretoFrontUpperRight([paretoPt(1, 2), paretoPt(3, 5)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 5 },
    ]);
  });

  it('drops the second point when it has higher x but lower y than the first', () => {
    const result = paretoFrontUpperRight([paretoPt(1, 5), paretoPt(3, 3)]);
    expect(xy(result)).toEqual([{ x: 1, y: 5 }]);
  });

  it('drops points where y decreases as x increases', () => {
    const result = paretoFrontUpperRight([paretoPt(1, 5), paretoPt(2, 3), paretoPt(3, 1)]);
    expect(xy(result)).toEqual([{ x: 1, y: 5 }]);
  });

  it('keeps all points when y strictly increases with x', () => {
    const result = paretoFrontUpperRight([paretoPt(1, 1), paretoPt(2, 3), paretoPt(3, 7)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 3 },
      { x: 3, y: 7 },
    ]);
  });

  it('handles unsorted input (sorts by x ascending internally)', () => {
    const result = paretoFrontUpperRight([paretoPt(3, 7), paretoPt(1, 1), paretoPt(2, 3)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 3 },
      { x: 3, y: 7 },
    ]);
  });

  it('keeps all points with same y at increasing x (flat roofline extends rightward)', () => {
    const result = paretoFrontUpperRight([paretoPt(1, 5), paretoPt(2, 5), paretoPt(3, 5)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 3, y: 5 },
    ]);
  });

  it('keeps only highest y when multiple points share the same x', () => {
    const result = paretoFrontUpperRight([paretoPt(2, 3), paretoPt(2, 7), paretoPt(2, 1)]);
    expect(xy(result)).toEqual([{ x: 2, y: 7 }]);
  });

  it('handles the general scattered cloud case', () => {
    const result = paretoFrontUpperRight([
      paretoPt(1, 2),
      paretoPt(2, 5),
      paretoPt(3, 3),
      paretoPt(4, 6),
    ]);
    expect(xy(result)).toEqual([
      { x: 1, y: 2 },
      { x: 2, y: 5 },
      { x: 4, y: 6 },
    ]);
  });

  it('sorts the input array in-place as a side effect', () => {
    const input = [paretoPt(3, 7), paretoPt(1, 1), paretoPt(2, 3)];
    paretoFrontUpperRight(input);
    expect(input.map((p) => p.x)).toEqual([1, 2, 3]);
  });

  it('preserves the original InferenceData object references in the result', () => {
    const a = paretoPt(1, 2);
    const b = paretoPt(2, 5);
    const result = paretoFrontUpperRight([a, b]);
    expect(result[0]).toBe(a);
    expect(result[1]).toBe(b);
  });

  it('keeps the first of identical points', () => {
    const result = paretoFrontUpperRight([
      paretoPt(1, 2, { conc: 0 }),
      paretoPt(2, 5, { conc: 1 }),
      paretoPt(2, 5, { conc: 2 }),
    ]);
    expect(result.map((p) => p.conc)).toEqual([0, 1]);
  });
});

describe('paretoFrontUpperLeft', () => {
  it('returns empty array for empty input', () => {
    expect(paretoFrontUpperLeft([])).toEqual([]);
  });

  it('returns single point unchanged', () => {
    expect(xy(paretoFrontUpperLeft([paretoPt(3, 7)]))).toEqual([{ x: 3, y: 7 }]);
  });

  it('returns both points when y strictly decreases as x increases', () => {
    const result = paretoFrontUpperLeft([paretoPt(1, 5), paretoPt(3, 2)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 3, y: 2 },
    ]);
  });

  it('returns only the highest-y point when all points have non-decreasing y', () => {
    const result = paretoFrontUpperLeft([paretoPt(1, 1), paretoPt(2, 2), paretoPt(3, 5)]);
    expect(xy(result)).toEqual([{ x: 3, y: 5 }]);
  });

  it('returns only the rightmost point when all points share the same y', () => {
    const result = paretoFrontUpperLeft([paretoPt(1, 3), paretoPt(2, 3), paretoPt(3, 3)]);
    expect(xy(result)).toEqual([{ x: 3, y: 3 }]);
  });

  it('keeps only highest y for duplicate x values', () => {
    const result = paretoFrontUpperLeft([
      paretoPt(1, 3),
      paretoPt(1, 7),
      paretoPt(1, 5),
      paretoPt(2, 2),
    ]);
    expect(xy(result)).toEqual([
      { x: 1, y: 7 },
      { x: 2, y: 2 },
    ]);
  });

  it('removes a middle point that is dominated by a later (higher-x) higher-y point', () => {
    const result = paretoFrontUpperLeft([paretoPt(1, 5), paretoPt(2, 2), paretoPt(3, 4)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 3, y: 4 },
    ]);
  });

  it('handles unsorted input', () => {
    const result = paretoFrontUpperLeft([paretoPt(3, 2), paretoPt(1, 5), paretoPt(2, 3)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 2, y: 3 },
      { x: 3, y: 2 },
    ]);
  });

  it('handles the general scattered cloud case', () => {
    const result = paretoFrontUpperLeft([
      paretoPt(1, 5),
      paretoPt(2, 2),
      paretoPt(3, 4),
      paretoPt(4, 1),
    ]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 3, y: 4 },
      { x: 4, y: 1 },
    ]);
  });

  it('sorts the input array in-place as a side effect', () => {
    const input = [paretoPt(3, 2), paretoPt(1, 5), paretoPt(2, 3)];
    paretoFrontUpperLeft(input);
    expect(input.map((p) => p.x)).toEqual([1, 2, 3]);
  });

  it('keeps the first of identical points and drops lower points at an x already on the front', () => {
    const result = paretoFrontUpperLeft([
      paretoPt(1, 5, { conc: 0 }),
      paretoPt(2, 3, { conc: 1 }),
      paretoPt(2, 3, { conc: 2 }),
      paretoPt(2, 1, { conc: 3 }),
    ]);
    expect(result.map((p) => p.conc)).toEqual([0, 1]);
  });
});

describe('paretoFrontLowerLeft', () => {
  it('returns empty array for empty input', () => {
    expect(paretoFrontLowerLeft([])).toEqual([]);
  });

  it('returns single point unchanged', () => {
    expect(xy(paretoFrontLowerLeft([paretoPt(3, 7)]))).toEqual([{ x: 3, y: 7 }]);
  });

  it('keeps all points when y strictly decreases as x increases', () => {
    const result = paretoFrontLowerLeft([paretoPt(1, 5), paretoPt(2, 3), paretoPt(3, 1)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 2, y: 3 },
      { x: 3, y: 1 },
    ]);
  });

  it('returns only the first point when y strictly increases with x', () => {
    const result = paretoFrontLowerLeft([paretoPt(1, 1), paretoPt(2, 3), paretoPt(3, 7)]);
    expect(xy(result)).toEqual([{ x: 1, y: 1 }]);
  });

  it('returns only the first point when all points share the same y', () => {
    const result = paretoFrontLowerLeft([paretoPt(1, 3), paretoPt(2, 3), paretoPt(3, 3)]);
    expect(xy(result)).toEqual([{ x: 1, y: 3 }]);
  });

  it('keeps only lowest y for duplicate x values (sorted y asc for ties)', () => {
    const result = paretoFrontLowerLeft([paretoPt(1, 5), paretoPt(1, 3), paretoPt(2, 2)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 3 },
      { x: 2, y: 2 },
    ]);
  });

  it('skips points above current minimum y', () => {
    const result = paretoFrontLowerLeft([
      paretoPt(1, 3),
      paretoPt(2, 5),
      paretoPt(3, 1),
      paretoPt(4, 2),
    ]);
    expect(xy(result)).toEqual([
      { x: 1, y: 3 },
      { x: 3, y: 1 },
    ]);
  });

  it('handles unsorted input', () => {
    const result = paretoFrontLowerLeft([paretoPt(3, 1), paretoPt(1, 5), paretoPt(2, 3)]);
    expect(xy(result)).toEqual([
      { x: 1, y: 5 },
      { x: 2, y: 3 },
      { x: 3, y: 1 },
    ]);
  });

  it('sorts the input array in-place as a side effect', () => {
    const input = [paretoPt(3, 1), paretoPt(1, 5), paretoPt(2, 3)];
    paretoFrontLowerLeft(input);
    expect(input.map((p) => p.x)).toEqual([1, 2, 3]);
  });
});

describe('paretoFrontLowerRight', () => {
  it('returns empty array for empty input', () => {
    expect(paretoFrontLowerRight([])).toEqual([]);
  });

  it('returns single point unchanged', () => {
    expect(xy(paretoFrontLowerRight([paretoPt(3, 7)]))).toEqual([{ x: 3, y: 7 }]);
  });

  it('keeps all points when y strictly decreases as x decreases (ideal staircase)', () => {
    const result = paretoFrontLowerRight([paretoPt(1, 1), paretoPt(2, 3), paretoPt(3, 5)]);
    expect(xy(result)).toEqual([
      { x: 3, y: 5 },
      { x: 2, y: 3 },
      { x: 1, y: 1 },
    ]);
  });

  it('returns only the point with highest x when y increases as x decreases', () => {
    const result = paretoFrontLowerRight([paretoPt(1, 5), paretoPt(2, 2), paretoPt(3, 1)]);
    expect(xy(result)).toEqual([{ x: 3, y: 1 }]);
  });

  it('returns only one point when all share the same y', () => {
    const result = paretoFrontLowerRight([paretoPt(1, 3), paretoPt(2, 3), paretoPt(3, 3)]);
    expect(xy(result)).toEqual([{ x: 3, y: 3 }]);
  });

  it('returns only one point when all share the same x', () => {
    const result = paretoFrontLowerRight([paretoPt(1, 5), paretoPt(1, 3), paretoPt(1, 1)]);
    expect(xy(result)).toEqual([{ x: 1, y: 1 }]);
  });

  it('skips points with y above current minimum when scanning right-to-left', () => {
    const result = paretoFrontLowerRight([
      paretoPt(1, 2),
      paretoPt(2, 5),
      paretoPt(3, 1),
      paretoPt(4, 3),
    ]);
    expect(xy(result)).toEqual([
      { x: 4, y: 3 },
      { x: 3, y: 1 },
    ]);
  });

  it('handles unsorted input', () => {
    const result = paretoFrontLowerRight([paretoPt(1, 1), paretoPt(3, 5), paretoPt(2, 3)]);
    expect(xy(result)).toEqual([
      { x: 3, y: 5 },
      { x: 2, y: 3 },
      { x: 1, y: 1 },
    ]);
  });

  it('sorts the input array in-place as a side effect (x descending)', () => {
    const input = [paretoPt(1, 1), paretoPt(3, 5), paretoPt(2, 3)];
    paretoFrontLowerRight(input);
    expect(input.map((p) => p.x)).toEqual([3, 2, 1]);
  });
});

describe('metricTitle', () => {
  const chartDef = {
    chartType: 'interactivity',
    heading: 'vs. Interactivity',
    x: 'median_intvty',
    x_scale_field: 'median_intvty',
    x_label: 'Interactivity (tok/s/user)',
    x_labelZh: '交互性 (tok/s/user)',
    y: 'tput_per_gpu',
    y_tpPerGpu_title: 'Token Throughput per GPU',
    y_tpPerGpu_titleZh: '每 GPU token 吞吐量',
    y_tokensPerDollarH_title: 'Total Tokens per $1 TCO',
  } as ChartDefinition;

  it('returns English title for locale en', () => {
    expect(metricTitle(chartDef, 'y_tpPerGpu', 'en')).toBe('Token Throughput per GPU');
  });

  it('returns Chinese title for locale zh', () => {
    expect(metricTitle(chartDef, 'y_tpPerGpu', 'zh')).toBe('每 GPU token 吞吐量');
  });

  it('falls back to English when Zh field is missing', () => {
    expect(metricTitle(chartDef, 'y_tokensPerDollarH', 'zh')).toBe('Total Tokens per $1 TCO');
  });

  it('returns empty string for unknown metric', () => {
    expect(metricTitle(chartDef, 'y_unknown', 'en')).toBe('');
  });
});

describe('metricLabel', () => {
  const chartDef = {
    chartType: 'interactivity',
    heading: 'vs. Interactivity',
    x: 'median_intvty',
    x_scale_field: 'median_intvty',
    x_label: 'Interactivity (tok/s/user)',
    x_labelZh: '交互性 (tok/s/user)',
    y: 'tput_per_gpu',
    y_tpPerGpu_label: 'Token Throughput per GPU (tok/s/gpu)',
    y_tpPerGpu_labelZh: '每 GPU token 吞吐量（tok/s/gpu）',
    y_tokensPerDollarH_label: 'Total Tokens per $1 TCO (tok/$)',
  } as ChartDefinition;

  it('returns English label for locale en', () => {
    expect(metricLabel(chartDef, 'y_tpPerGpu', 'en')).toBe('Token Throughput per GPU (tok/s/gpu)');
  });

  it('returns Chinese label for locale zh', () => {
    expect(metricLabel(chartDef, 'y_tpPerGpu', 'zh')).toBe('每 GPU token 吞吐量（tok/s/gpu）');
  });

  it('falls back to English when Zh field is missing', () => {
    expect(metricLabel(chartDef, 'y_tokensPerDollarH', 'zh')).toBe(
      'Total Tokens per $1 TCO (tok/$)',
    );
  });

  it('returns empty string for unknown metric', () => {
    expect(metricLabel(chartDef, 'y_unknown', 'en')).toBe('');
  });
});

describe('xAxisLabel', () => {
  it('preserves exact English and resolves the Chinese sibling for every consumer', () => {
    const chartDef = {
      x_label: 'End-to-end Latency (s)',
      x_labelZh: '端到端延迟 (s)',
    } as ChartDefinition;

    expect(xAxisLabel(chartDef, 'en')).toBe('End-to-end Latency (s)');
    expect(xAxisLabel(chartDef, 'zh')).toBe('端到端延迟 (s)');
  });
});

describe('metricChartTitle', () => {
  const [interactivity] = chartDefinitions;

  it('reads the tier-free heading while metricTitle keeps the option label', () => {
    expect(metricChartTitle(interactivity, 'y_tokensPerDollarH', 'en')).toBe(
      'Total Tokens per $1 TCO',
    );
    expect(metricTitle(interactivity, 'y_tokensPerDollarH', 'en')).toBe(
      'Total Tokens per $1 TCO (Owning at Large Hyperscaler Volume)',
    );
    expect(metricChartTitle(interactivity, 'y_tokensPerDollarH', 'zh')).toBe(
      '每 1 美元 TCO 对应的总 token 数',
    );
  });

  it('honors per-graph heading overrides such as the token-revenue price source', () => {
    const patched = {
      ...interactivity,
      y_tokenRevenuePerGpuHour_chartTitle: 'Token Revenue per GPU Hour at OpenRouter Pricing',
      y_tokenRevenuePerGpuHour_chartTitleZh: '按 OpenRouter 价格计算的每 GPU 小时 token 收入',
    };
    expect(metricChartTitle(patched, 'y_tokenRevenuePerGpuHour', 'en')).toBe(
      'Token Revenue per GPU Hour at OpenRouter Pricing',
    );
    expect(metricChartTitle(patched, 'y_tokenRevenuePerGpuHour', 'zh')).toBe(
      '按 OpenRouter 价格计算的每 GPU 小时 token 收入',
    );
  });

  it('falls back to the option title when a definition has no chart title', () => {
    const bare = { ...interactivity, y_tpPerGpu_chartTitle: undefined };
    expect(metricChartTitle(bare, 'y_tpPerGpu', 'en')).toBe('Token Throughput per Chip');
  });
});

it.each(['light', 'dark'] as const)(
  'keeps Huawei high-contrast colors consistent and amber (%s)',
  (theme) => {
    const one = generateHighContrastColors(['ascend950pr', 'mi355x', 'h100'], theme);
    expect(one.ascend950pr).toBe(generateVendorColors(['ascend950pr'], theme).ascend950pr);
    const many = generateHighContrastColors(
      ['ascend950pr_bf16', 'ascend950pr_fp8', 'ascend910b3'],
      theme,
    );
    expect(new Set(Object.values(many)).size).toBe(3);
    for (const color of Object.values(many)) {
      const [r, g, b] = parseRgb(color);
      expect(r).toBeGreaterThan(b);
      expect(g).toBeGreaterThan(b);
    }
  },
);

it('reserves amber from other high-contrast series when Huawei is present, including cached palettes', () => {
  const other = [...Array.from({ length: 8 }, (_, i) => `nvidia_series${i}`), 'amd_series'];
  generateHighContrastColors(other, 'dark');
  const colors = generateHighContrastColors([...other, 'ascend950pr'], 'dark');
  for (const key of other) {
    const hue = hsl(colors[key]).h;
    expect(hue < 35 || hue > 65, `${key}: ${colors[key]}`).toBe(true);
  }
});
