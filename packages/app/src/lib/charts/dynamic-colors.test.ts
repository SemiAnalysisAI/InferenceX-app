import { describe, expect, it } from 'bun:test';
import { hsl, rgb } from 'd3';

import {
  AWS_ORANGE,
  GPU_VENDORS,
  VENDOR_OKLCH_ZONES,
  VENDOR_HSL_ZONES,
} from '@semianalysisai/inferencex-constants';

import {
  whiteTextFill,
  generateHighContrastGpuDateColors,
  generateGpuDateColors,
  generateVendorColors,
  getVendor,
  oklchLuminance,
  VENDOR_LABELS,
} from './dynamic-colors';

function hueOf(color: string): number {
  const match = /^oklch\([\d.]+ [\d.]+ (?<hue>[\d.]+)\)$/.exec(color);
  expect(match, `expected oklch color, got ${color}`).not.toBeNull();
  return Number(match!.groups!.hue);
}

describe('getVendor', () => {
  it('classifies registered GPU base keys through GPU_VENDORS', () => {
    expect(getVendor('h100_vllm')).toBe('nvidia');
    expect(getVendor('mi300x_sglang')).toBe('amd');
    expect(getVendor('jalapeno_teacup')).toBe('openai');
    expect(getVendor('tpuv7')).toBe('google');
    expect(getVendor('tpuv7_vllm')).toBe('google');
  });

  it('classifies keys that lead with a literal vendor token', () => {
    expect(getVendor('nvidia_h200-dgxc_normal_ep8')).toBe('nvidia');
    expect(getVendor('amd_mi355x-oam_normal_ep8')).toBe('amd');
    expect(getVendor('google_ironwood_normal_tp8')).toBe('google');
  });

  it('labels every registered chip with its vendor', () => {
    const labels = Object.keys(GPU_VENDORS).map((chip) => [chip, VENDOR_LABELS[getVendor(chip)]]);
    expect(Object.fromEntries(labels)).toEqual(GPU_VENDORS);
  });

  it('falls back to unknown for unclassifiable keys', () => {
    expect(getVendor('h200-dgxc_normal_ep8')).toBe('unknown');
  });
});

describe('generateVendorColors', () => {
  it('places vendor-prefixed keys in their vendor hue zones', () => {
    const colors = generateVendorColors(
      ['nvidia_series-a', 'amd_series-b', 'jalapeno_teacup'],
      'light',
    );
    const nvidia = VENDOR_OKLCH_ZONES.nvidia;
    const amd = VENDOR_OKLCH_ZONES.amd;
    const openai = VENDOR_OKLCH_ZONES.openai;
    expect(hueOf(colors['nvidia_series-a'])).toBeGreaterThanOrEqual(nvidia.start);
    expect(hueOf(colors['nvidia_series-a'])).toBeLessThanOrEqual(nvidia.end);
    expect(hueOf(colors['amd_series-b'])).toBeGreaterThanOrEqual(amd.start);
    expect(hueOf(colors['amd_series-b'])).toBeLessThanOrEqual(amd.end);
    expect(hueOf(colors.jalapeno_teacup)).toBeGreaterThanOrEqual(openai.start);
    expect(hueOf(colors.jalapeno_teacup)).toBeLessThanOrEqual(openai.end);
  });

  it('keeps unclassifiable keys in the unknown zone', () => {
    const colors = generateVendorColors(['mystery_series'], 'dark');
    const unknown = VENDOR_OKLCH_ZONES.unknown;
    expect(hueOf(colors['mystery_series'])).toBeGreaterThanOrEqual(unknown.start);
    expect(hueOf(colors['mystery_series'])).toBeLessThanOrEqual(unknown.end);
  });

  it('places each B and GB chip of a generation next to each other on the ramp', () => {
    const keys = ['gb300_dynamo-vllm', 'gb200_vllm', 'b300_sglang', 'b200_vllm', 'h200_vllm'];
    const colors = generateVendorColors(keys, 'dark');
    const order = [...keys].sort((a, b) => lightnessOf(colors[b]) - lightnessOf(colors[a]));
    expect(order).toEqual([
      'gb300_dynamo-vllm',
      'b300_sglang',
      'gb200_vllm',
      'b200_vllm',
      'h200_vllm',
    ]);
  });
});

function lightnessOf(color: string): number {
  const match = /^oklch\((?<l>[\d.]+) [\d.]+ [\d.]+\)$/u.exec(color);
  expect(match, `expected oklch color, got ${color}`).not.toBeNull();
  return Number(match!.groups!.l);
}

describe('whiteTextFill', () => {
  it('darkens yellow-green pills until white text reaches 4.5:1', () => {
    expect(whiteTextFill('oklch(0.880 0.15 124.2)')).toBe('oklch(0.553 0.137 124.2)');
  });

  it('keeps fills that already pass', () => {
    expect(whiteTextFill('oklch(0.450 0.15 150.0)')).toBe('oklch(0.450 0.15 150.0)');
    expect(whiteTextFill('#1f4e79')).toBe('#1f4e79');
  });

  it('darkens light hex fills', () => {
    expect(lightnessOf(whiteTextFill('#4285F4'))).toBeCloseTo(0.568, 2);
  });

  it('leaves unparseable fills alone', () => {
    expect(whiteTextFill('var(--primary)')).toBe('var(--primary)');
  });
});

describe('generateHighContrastGpuDateColors', () => {
  const bases = { h200_sglang: '#1f77b4', mi355x_vllm: '#d62728' };

  it('gives every date of one GPU the same hue and chroma', () => {
    const colors = generateHighContrastGpuDateColors(bases, 4, 'light');
    const hues = [0, 1, 2, 3].map((di) => hueOf(colors[`${di}_h200_sglang`]));
    expect(new Set(hues).size).toBe(1);
  });

  it('keeps different GPUs on different hues', () => {
    const colors = generateHighContrastGpuDateColors(bases, 3, 'light');
    expect(hueOf(colors['0_h200_sglang'])).not.toBeCloseTo(hueOf(colors['0_mi355x_vllm']), 0);
  });

  it('ramps lightness oldest → newest, matching the non-HC ramp direction', () => {
    const colors = generateHighContrastGpuDateColors(bases, 3, 'light');
    const ls = [0, 1, 2].map((di) => lightnessOf(colors[`${di}_h200_sglang`]));
    expect(ls[0]).toBeGreaterThan(ls[1]);
    expect(ls[1]).toBeGreaterThan(ls[2]);
  });

  it('separates consecutive dates enough to be noticeable', () => {
    for (const theme of ['light', 'dark'] as const) {
      const colors = generateHighContrastGpuDateColors(bases, 4, theme);
      const ls = [0, 1, 2, 3].map((di) => lightnessOf(colors[`${di}_mi355x_vllm`]));
      for (let i = 1; i < ls.length; i++) {
        expect(ls[i - 1] - ls[i], `${theme} step ${i}`).toBeGreaterThan(0.08);
      }
    }
  });

  it('keeps the full span inside theme bounds even for a very dark base', () => {
    const colors = generateHighContrastGpuDateColors({ gpu: '#0a0a1e' }, 2, 'dark');
    const ls = [0, 1].map((di) => lightnessOf(colors[`${di}_gpu`]));
    expect(Math.min(...ls)).toBeGreaterThanOrEqual(0.44);
    expect(Math.max(...ls)).toBeLessThanOrEqual(0.95);
    expect(ls[0] - ls[1]).toBeCloseTo(0.36, 2);
  });

  it('holds a single date at the base lightness', () => {
    const colors = generateHighContrastGpuDateColors(bases, 1, 'light');
    expect(Object.keys(colors)).toEqual(['0_h200_sglang', '0_mi355x_vllm']);
  });

  it('falls back to the base color when it cannot be parsed', () => {
    const colors = generateHighContrastGpuDateColors({ gpu: 'var(--foreground)' }, 2, 'light');
    expect(colors['0_gpu']).toBe('var(--foreground)');
    expect(colors['1_gpu']).toBe('var(--foreground)');
  });
});

describe('TPUv7 vendor colors', () => {
  it.each(['light', 'dark'] as const)(
    'keeps Google distinct across normal and historical charts (%s)',
    (theme) => {
      const keys = ['tpuv7_vllm', 'b200_vllm', 'b300_vllm', 'mystery_series'];
      const colors = generateVendorColors(keys, theme);
      expect(colors.tpuv7_vllm).toBe('#4285F4');
      expect(colors.tpuv7_vllm).not.toBe(colors.mystery_series);
      const historical = generateGpuDateColors(keys, 2, theme);
      const hue = hueOf(historical['0_tpuv7_vllm']);
      expect(hue).toBeGreaterThan(255);
      expect(hue).toBeLessThan(265);
      expect(generateGpuDateColors(keys, 1, theme)['0_tpuv7_vllm']).toBe('#4285F4');
      expect(hueOf(historical['1_tpuv7_vllm'])).toBe(hue);
      expect(historical['0_tpuv7_vllm']).not.toBe(historical['1_tpuv7_vllm']);
    },
  );

  it('reserves a separate Google HSL band', () => {
    const hue = hsl('#4285F4').h;
    const [google] = VENDOR_HSL_ZONES.google;
    expect(hue >= google.start && hue < google.start + google.span).toBe(true);
    for (const [vendor, segments] of Object.entries(VENDOR_HSL_ZONES)) {
      if (vendor === 'google') continue;
      for (const segment of segments) {
        expect(
          segment.start >= google.start + google.span ||
            segment.start + segment.span <= google.start,
        ).toBe(true);
      }
    }
  });

  it('keeps Jalapeño purple and apart from Google blue', () => {
    const colors = generateVendorColors(['jalapeno_teacup', 'tpuv7_vllm'], 'light');
    const jalapenoHue = hueOf(colors.jalapeno_teacup);
    expect(jalapenoHue).toBeGreaterThanOrEqual(290);
    expect(jalapenoHue).toBeLessThanOrEqual(330);
    expect(colors.tpuv7_vllm).toBe('#4285F4');
    expect(VENDOR_OKLCH_ZONES.openai.start).toBeGreaterThan(VENDOR_OKLCH_ZONES.google.end);
  });
});

function luminance(css: string): number {
  if (css.startsWith('oklch(')) {
    const [l, c, h] = css.slice(6, -1).split(' ').map(Number);
    return oklchLuminance(l, c, h);
  }
  const c = rgb(css);
  const values = [c.r, c.g, c.b]
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}

function contrastAgainst(color: string, background: string): number {
  const a = luminance(color),
    b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('light dashboard series', () => {
  const workspace = { workspacePalette: true };

  it.each([1, 2, 3, 5, 10, 15, 34])('distinguishes %i series per vendor on white', (count) => {
    for (const vendor of ['nvidia', 'amd']) {
      const keys = Array.from({ length: count }, (_, i) => `${vendor}_series-${i}`);
      const colors = generateVendorColors(keys, 'light', workspace);
      expect(generateVendorColors(keys.toReversed(), 'light', workspace)).toEqual(colors);
      const ramp = Object.values(colors);
      expect(new Set(ramp).size).toBe(count);
      const { start, end } = VENDOR_OKLCH_ZONES[vendor];
      for (const [i, color] of ramp.entries()) {
        expect(contrastAgainst(color, '#ffffff')).toBeGreaterThanOrEqual(3);
        expect(hueOf(color)).toBeGreaterThanOrEqual(start);
        expect(hueOf(color)).toBeLessThanOrEqual(end);
        if (i > 0) {
          expect(lightnessOf(color)).toBeLessThan(lightnessOf(ramp[i - 1]));
          expect(Math.abs(hueOf(color) - hueOf(ramp[i - 1]))).toBeGreaterThan(8);
        }
      }
    }
  });

  it('preserves the base palette outside the workspace and other vendors inside it', () => {
    const other = ['trn3_vllm', 'ascend950pr', 'tpuv7_vllm', 'jalapeno_teacup', 'mystery'];
    const keys = ['gb300_dynamo-vllm', 'b300_sglang', 'mi355x_vllm', ...other];
    const standard = generateVendorColors(keys, 'light');
    const dashboard = generateVendorColors(keys, 'light', workspace);
    for (const key of other) expect(dashboard[key]).toBe(standard[key]);
    expect(dashboard.b300_sglang).not.toBe(standard.b300_sglang);
    expect(dashboard.mi355x_vllm).not.toBe(standard.mi355x_vllm);
    expect(generateVendorColors(keys, 'dark', workspace)).toEqual(
      generateVendorColors(keys, 'dark'),
    );
  });
});

describe('Huawei shared identity colors', () => {
  it('recognizes canonical, display, SKU and framework keys without catching unrelated words', () => {
    for (const key of [
      'ascend950pr',
      'Huawei 950PR',
      'Ascend950PR_9579',
      'ascend950pr_torch_npu_linear',
      'huawei_950pr',
      'ascend910b3',
    ])
      expect(getVendor(key)).toBe('huawei');
    expect(getVendor('ascendant')).toBe('unknown');
    expect(getVendor('other_huawei')).toBe('unknown');
  });
  it.each(['light', 'dark'] as const)(
    'uses the same readable amber for aliases and preserves other vendor colors (%s)',
    (theme) => {
      const other = ['mi300x', 'mi355x', 'h100', 'tpuv7', 'jalapeno', 'mystery'];
      const before = generateVendorColors(other, theme),
        after = generateVendorColors([...other, 'ascend950pr'], theme);
      for (const key of other) expect(after[key]).toBe(before[key]);
      const color = after.ascend950pr;
      expect(generateVendorColors(['Huawei 950PR'], theme)['Huawei 950PR']).toBe(color);
      expect(hsl(color).h).toBeGreaterThan(35);
      expect(hsl(color).h).toBeLessThan(55);
      expect(
        contrastAgainst(color, theme === 'light' ? '#ffffff' : '#111214'),
      ).toBeGreaterThanOrEqual(4.5);
      expect(generateGpuDateColors(['ascend950pr'], 1, theme)['0_ascend950pr']).toBe(color);
      const dates = generateGpuDateColors(['ascend950pr'], 3, theme);
      expect(hueOf(dates['0_ascend950pr'])).toBeCloseTo(hueOf(dates['2_ascend950pr']), 6);
      expect(dates['0_ascend950pr']).not.toBe(dates['2_ascend950pr']);
    },
  );
  it('keeps multiple Huawei chips in their own amber family', () => {
    const colors = generateVendorColors(['ascend950pr', 'ascend910b3'], 'dark');
    expect(hueOf(colors.ascend950pr)).toBeGreaterThanOrEqual(80);
    expect(hueOf(colors.ascend950pr)).toBeLessThanOrEqual(100);
    expect(colors.ascend950pr).not.toBe(colors.ascend910b3);
  });
});

describe('Amazon Trainium display keys', () => {
  it('labels Trainium as Amazon and keeps the existing chart colors for grouped history', () => {
    expect(VENDOR_LABELS[getVendor('trn3_vllm')]).toBe('Amazon');
    expect(generateVendorColors(['Amazon'], 'light').Amazon).toBe(AWS_ORANGE);
    expect(getVendor('Amazon')).toBe(getVendor('AWS'));
  });

  it('recognizes Trainium display names beside the registered trn3 key', () => {
    for (const key of [
      'trn3',
      'trn3_vllm',
      'Trainium3',
      'Trainium3 (1 chip)',
      'Trainium3 (1 NeuronCore)',
      'trainium_3',
    ])
      expect(getVendor(key)).toBe('aws');
    expect(getVendor('trainiumish')).toBe('unknown');
    expect(getVendor('other trainium3')).toBe('unknown');
  });
  it.each(['light', 'dark'] as const)(
    'keeps Trainium series in the orange family without moving other vendors (%s)',
    (theme) => {
      const other = ['mi355x', 'h100', 'tpuv7', 'ascend950pr', 'mystery'];
      const trainium = ['Trainium3 (1 chip)', 'Trainium3 (1 NeuronCore)'];
      const before = generateVendorColors(other, theme),
        after = generateVendorColors([...other, ...trainium], theme);
      for (const key of other) expect(after[key]).toBe(before[key]);
      const { start, end } = VENDOR_OKLCH_ZONES.aws;
      for (const key of trainium) {
        expect(hueOf(after[key])).toBeGreaterThanOrEqual(start);
        expect(hueOf(after[key])).toBeLessThanOrEqual(end);
      }
      expect(after[trainium[0]]).not.toBe(after[trainium[1]]);
      expect(generateVendorColors([trainium[0]], theme)[trainium[0]]).toBe(AWS_ORANGE);
    },
  );
});
