import { describe, expect, it } from 'bun:test';

import { GPU_SPECS } from '@/lib/catalog/gpu-specs';
import { getPostBySlug } from '@/lib/blog/blog';
import { getGlossaryEntry } from '@/lib/content/glossary';
import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import {
  buildChipFaq,
  buildChipVsFaq,
  buildChipVsHighlights,
  CHIP_VS_HIGHLIGHT_LABELS_EN,
  CHIP_VS_PAIRS,
  chipVsSlug,
  getAllChipPages,
  getAllChipRouteSlugs,
  getAllChipVsPages,
  getChipPage,
  getChipVsPage,
} from './chip-pages';
import {
  assertZhChipParity,
  buildZhChipFaq,
  buildZhChipVsFaq,
  CHIP_VS_HIGHLIGHT_LABELS_ZH,
  getAllZhChipSlugs,
  getZhChipTranslation,
  localizeVsHighlightValueZh,
} from './chip-pages-zh';

describe('chip page registry integrity', () => {
  it('resolves every hwKey in HW_REGISTRY and every specName in GPU_SPECS', () => {
    for (const entry of getAllChipPages()) {
      expect(HW_REGISTRY[entry.hwKey], `hwKey ${entry.hwKey}`).toBeDefined();
      expect(
        GPU_SPECS.find((spec) => spec.name === entry.specName),
        `specName ${entry.specName}`,
      ).toBeDefined();
    }
  });

  it('has unique slugs across chip and versus pages', () => {
    const slugs = getAllChipRouteSlugs();
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('covers 9 chips and 12 versus pages (44 localized URLs with the index)', () => {
    expect(getAllChipPages()).toHaveLength(9);
    expect(getAllChipVsPages()).toHaveLength(12);
    expect(2 * (1 + getAllChipRouteSlugs().length)).toBe(44);
  });

  it('only pairs known chips and never a chip with itself', () => {
    for (const { a, b } of CHIP_VS_PAIRS) {
      expect(a).not.toBe(b);
      expect(getChipPage(a), `pair member ${a}`).toBeDefined();
      expect(getChipPage(b), `pair member ${b}`).toBeDefined();
      expect(getChipVsPage(chipVsSlug(a, b))).toBeDefined();
    }
  });

  it('links only to blog posts and glossary terms that exist', () => {
    for (const entry of getAllChipPages()) {
      for (const slug of entry.relatedBlogSlugs) {
        expect(getPostBySlug(slug), `blog ${slug} on ${entry.slug}`).not.toBeNull();
      }
      for (const slug of entry.relatedGlossarySlugs) {
        expect(getGlossaryEntry(slug), `glossary ${slug} on ${entry.slug}`).toBeDefined();
      }
      for (const slug of entry.relatedChipSlugs) {
        expect(getChipPage(slug), `related chip ${slug} on ${entry.slug}`).toBeDefined();
      }
    }
  });

  it('builds a ratio-bearing highlight table for every versus page', () => {
    for (const page of getAllChipVsPages()) {
      const highlights = buildChipVsHighlights(page);
      expect(highlights.length).toBeGreaterThanOrEqual(5);
      for (const row of highlights) {
        expect(CHIP_VS_HIGHLIGHT_LABELS_EN[row.key]).toBeDefined();
        expect(CHIP_VS_HIGHLIGHT_LABELS_ZH[row.key]).toBeDefined();
        expect(row.aValue.length).toBeGreaterThan(0);
        expect(row.bValue.length).toBeGreaterThan(0);
        if (row.key !== 'fp4') {
          expect(row.ratio, `${page.slug} ${row.key} ratio`).toBeDefined();
        }
      }
    }
  });
});

describe('chip page content quality', () => {
  it('has non-empty keyword-bearing prose and FAQs on every English page', () => {
    for (const entry of getAllChipPages()) {
      expect(entry.summary.length).toBeGreaterThan(80);
      expect(entry.overview.length).toBeGreaterThanOrEqual(2);
      expect(entry.keywords.length).toBeGreaterThanOrEqual(5);
      const faq = buildChipFaq(entry);
      expect(faq.length).toBeGreaterThanOrEqual(4);
      for (const item of faq) {
        expect(item.question.length).toBeGreaterThan(0);
        expect(item.answer.length).toBeGreaterThan(0);
      }
    }
    for (const page of getAllChipVsPages()) {
      expect(buildChipVsFaq(page).length).toBeGreaterThanOrEqual(3);
    }
  });
});

function fasterAnswers(slug: string) {
  const page = getChipVsPage(slug)!;
  return [buildChipVsFaq(page)[2].answer, buildZhChipVsFaq(page)[2].answer];
}

describe('compute comparison of two chips', () => {
  it('leads with FP4 when both chips have it, because the lead can flip', () => {
    const [en, zh] = fasterAnswers('mi355x-vs-b300');
    expect(en).toContain('MI355X has 0.75x the dense FP4 compute of B300 and 1.12x at FP8');
    expect(zh).toContain('MI355X 的稠密 FP4 算力是 B300 的 0.75x，FP8 算力为 1.12x');
  });

  it('compares FP8 when one chip has no FP4', () => {
    const [en, zh] = fasterAnswers('b200-vs-h100');
    expect(en).toContain('B200 has 2.27x the dense FP8 compute of H100, but');
    expect(zh).toContain('B200 的稠密 FP8 算力是 H100 的 2.27x，但');
  });
});

describe('Chinese chip page parity', () => {
  it('ships a zh translation for every English page and nothing extra', () => {
    expect(() => assertZhChipParity()).not.toThrow();
    expect(getAllZhChipSlugs().length).toBe(getAllChipPages().length);
  });

  it('keeps SKUs in English while translating the prose', () => {
    for (const entry of getAllChipPages()) {
      const zh = getZhChipTranslation(entry.slug);
      expect(zh).toBeDefined();
      if (!zh) continue;
      expect(zh.summary).toMatch(/[\u4E00-\u9FFF]/u);
      expect(zh.summary).toContain(entry.label);
      expect(zh.keywords.length).toBeGreaterThanOrEqual(5);
      for (const text of [zh.summary, ...zh.overview, zh.benchmarkContext]) {
        expect(text).not.toMatch(/(?<![A-Za-z])[Cc]hips?(?![A-Za-z])/u);
      }
    }
  });

  it('preserves pricing basis, exact domain capacity and throughput units in Chinese FAQs', () => {
    const chip = getChipPage('b200')!;
    const faq = buildZhChipFaq(chip);
    expect(faq[0].answer).toContain('批量采购并自有设备');
    expect(faq[0].answer).toContain('$1.73');
    expect(faq[1].answer).toContain('8 颗芯片');
    expect(faq[1].answer).toContain('合计 1,440 GB');
    const comparison = buildZhChipVsFaq(getChipVsPage('b300-vs-b200')!);
    expect(comparison[1].answer).toContain('B300 为 $2.26/hr');
    expect(comparison[1].answer).not.toContain('租价');
    expect(comparison[2].answer).toContain('每秒');
  });

  it('localizes generated FAQ answers and highlight values', () => {
    expect(localizeVsHighlightValueZh('Not supported')).toBe('不支持');
    expect(localizeVsHighlightValueZh('72 chips')).toBe('72 颗芯片');
    expect(localizeVsHighlightValueZh('8 TB/s')).toBe('8 TB/s');
    for (const entry of getAllChipPages()) {
      for (const item of buildZhChipFaq(entry)) {
        expect(item.question).toMatch(/[\u4E00-\u9FFF]/u);
        expect(item.answer).toMatch(/[\u4E00-\u9FFF]/u);
      }
    }
    for (const page of getAllChipVsPages()) {
      for (const item of buildZhChipVsFaq(page)) {
        expect(item.answer).toMatch(/[\u4E00-\u9FFF]/u);
      }
    }
  });
});
