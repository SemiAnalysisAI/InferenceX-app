import { describe, expect, it } from 'bun:test';
import type { InferenceData } from '@/components/inference/types';
import { Model } from '@/lib/catalog/data-mappings';
import { getAllNews } from '@/lib/news/news';
import {
  buildUiVariantPrepaintScript,
  getFeaturedPalette,
  parseUiVariant,
  UI_VARIANT_ATTR,
  UI_VARIANT_COOKIE,
} from './ui-variant';
import {
  buildChartCitation,
  buildChartCsv,
  buildPreviewFootnote,
  computeStatedResult,
  extractNewsDelta,
  groupNewsByWeek,
  selectCuratedSeries,
} from './weeks-curve-helpers';

function makePoint(
  overrides: Partial<InferenceData> & { hwKey: string; x: number; y: number },
): InferenceData {
  return {
    date: '2026-12-19',
    hw: overrides.hwKey,
    tp: 8,
    conc: 64,
    precision: 'fp4',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123456',
    ...overrides,
  } as InferenceData;
}

describe('ui-variant', () => {
  it('parses valid Round 2 variant IDs and rejects invalid values', () => {
    expect(parseUiVariant('1')).toBe('1');
    expect(parseUiVariant('2')).toBe('2');
    expect(parseUiVariant('3')).toBe('3');
    expect(parseUiVariant('0')).toBeNull();
    expect(parseUiVariant('4')).toBeNull();
    expect(parseUiVariant(null)).toBeNull();
    expect(parseUiVariant(undefined)).toBeNull();
  });

  it('builds a static-safe prepaint script handling ?uiv=1..3, ?uiv=0, and cookie restore', () => {
    const script = buildUiVariantPrepaintScript();
    expect(script).toContain(UI_VARIANT_COOKIE);
    expect(script).toContain(UI_VARIANT_ATTR);
    expect(script).toContain("p==='0'");
    expect(script).toContain("p==='1'||p==='2'||p==='3'");
    expect(script).toContain('Max-Age=0');
  });

  it('returns distinct featured and muted hex colors for all 3 variants in light and dark', () => {
    for (const id of ['1', '2', '3'] as const) {
      const light = getFeaturedPalette(id, false);
      const dark = getFeaturedPalette(id, true);
      expect(light.featured).toMatch(/^#[0-9a-f]{6}$/i);
      expect(light.muted).toMatch(/^#[0-9a-f]{6}$/i);
      expect(light.featured).not.toBe(light.muted);
      expect(dark.featured).toMatch(/^#[0-9a-f]{6}$/i);
      expect(dark.muted).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('weeks-curve-helpers', () => {
  const samplePoints: InferenceData[] = [
    makePoint({ hwKey: 'gb300-trt', x: 48, y: 15_200_000 }),
    makePoint({ hwKey: 'b200-sglang', x: 44, y: 11_000_000 }),
    makePoint({ hwKey: 'mi355x-vllm', x: 41, y: 9_800_000 }),
    makePoint({ hwKey: 'h200-trt', x: 35, y: 6_200_000 }),
    makePoint({ hwKey: 'mi325x-vllm', x: 30, y: 5_100_000 }),
    makePoint({ hwKey: 'h100-vllm', x: 25, y: 3_400_000 }),
  ];

  it('selects at most 5 curated series with top performer featured', () => {
    const selection = selectCuratedSeries(samplePoints, 'y_tokensPerDollarH', 5);
    expect(selection.keys).toHaveLength(5);
    expect(selection.featuredKey).toBe('gb300-trt');
    expect(selection.totalAvailable).toBe(6);
    expect(selection.keys).not.toContain('h100-vllm');
  });

  it('computes a truthful stated result with real ratio in EN and ZH', () => {
    const en = computeStatedResult(samplePoints, 'y_tokensPerDollarH', Model.DeepSeek_R1, 'en');
    expect(en).not.toBeNull();
    expect(en!.peakValueFormatted).toBe('15.20M');
    expect(en!.ratioFormatted).toBe('1.38x');
    expect(en!.headline).toContain('15.20M');
    expect(en!.headline).toContain('1.38x');

    const zh = computeStatedResult(samplePoints, 'y_tokensPerDollarH', Model.DeepSeek_R1, 'zh');
    expect(zh).not.toBeNull();
    expect(zh!.headline).toContain('15.20M');
    expect(zh!.headline).toContain('1.38x');
  });

  it('groups real repo news entries into descending weekly editions', () => {
    const entries = getAllNews().slice(0, 12);
    const editions = groupNewsByWeek(entries, 'en');
    expect(editions.length).toBeGreaterThan(0);
    for (let i = 1; i < editions.length; i++) {
      expect(editions[i - 1].weekId >= editions[i].weekId).toBe(true);
    }
    expect(editions[0].label).toMatch(/^Week of /);
  });

  it('extracts quantified delta tokens from real news entries without misreading chip names', () => {
    const entries = getAllNews();
    const deltas = entries.map((e) => extractNewsDelta(e, 'en')).filter(Boolean);
    expect(deltas.length).toBeGreaterThan(0);
    for (const d of deltas) {
      expect(d).toMatch(/(?:%|\dx|tok\/s)/i);
      expect(d).not.toBe('355X');
    }
    const mi355 = entries.find((e) => e.en.title.includes('MI355X') && e.en.title.includes('2.4x'));
    if (mi355) {
      expect(extractNewsDelta(mi355, 'en')).toBe('2.4x');
      expect(extractNewsDelta(mi355, 'zh')).toBe('2.4x');
    }
    const tpuRange = entries.find((e) => e.en.title.includes('2.2x to 3.8x'));
    if (tpuRange) {
      expect(extractNewsDelta(tpuRange, 'en')).toBe('2.2x–3.8x');
      expect(extractNewsDelta(tpuRange, 'zh')).toBe('2.2x–3.8x');
    }
    const tpuOnePointFour = entries.find(
      (e) => e.en.title.includes('TPU7x') && e.en.title.includes('1.4x'),
    );
    if (tpuOnePointFour) {
      expect(extractNewsDelta(tpuOnePointFour, 'en')).toBe('1.4x');
      expect(extractNewsDelta(tpuOnePointFour, 'zh')).toBe('1.4x');
    }
  });

  it('builds valid CSV and plain + BibTeX citations from live points', () => {
    const csv = buildChartCsv(
      samplePoints.slice(0, 2),
      'y_tokensPerDollarH',
      'DeepSeek V4.1 Flash',
    );
    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('y_tokensPerDollarH');
    expect(lines[1]).toContain('gb300-trt');

    const cite = buildChartCitation({
      modelLabel: 'DeepSeek V4.1 Flash',
      metricLabel: 'Total Tokens per $1 TCO',
      date: '2026-12-19',
      url: 'https://inferencex.semianalysis.com/infx/inference/deepseek-v41-flash',
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123456',
    });
    expect(cite.plain).toContain('2026-12-19');
    expect(cite.bibtex).toContain('@misc{inferencex_deepseek_v4_1_flash_2026');
  });

  it('builds a single preview footnote line scoped to active preview hardware (EN and ZH)', () => {
    const previewPoints = [
      makePoint({ hwKey: 'vr200_dynamo-vllm', x: 181, y: 2_980_000_000 }),
      makePoint({ hwKey: 'gb300-trt', x: 150, y: 2_100_000_000 }),
      makePoint({ hwKey: 'tpuv7_sglang', x: 120, y: 1_500_000_000 }),
    ];

    const enAll = buildPreviewFootnote(
      previewPoints,
      new Set(['vr200_dynamo-vllm', 'gb300-trt', 'tpuv7_sglang']),
      'DeepSeek V4.1 Flash 552B',
      'en',
    );
    expect(enAll).not.toBeNull();
    expect(enAll?.labels).toEqual(['Vera Rubin NVL72', 'TPU7x']);
    expect(enAll?.text).toContain('Vera Rubin NVL72, TPU7x');
    expect(enAll?.text).toContain('InferenceX Official Preview');

    const zhAll = buildPreviewFootnote(
      previewPoints,
      new Set(['vr200_dynamo-vllm', 'tpuv7_sglang']),
      'DeepSeek V4.1 Flash 552B',
      'zh',
    );
    expect(zhAll?.text).toContain('Vera Rubin NVL72、TPU7x');
    expect(zhAll?.text).toContain('InferenceX 官方预览');

    const noPreviewActive = buildPreviewFootnote(
      previewPoints,
      new Set(['gb300-trt']),
      'DeepSeek V4.1 Flash 552B',
      'en',
    );
    expect(noPreviewActive).toBeNull();
  });
});
