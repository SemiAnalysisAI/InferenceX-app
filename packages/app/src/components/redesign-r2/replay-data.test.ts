import { describe, expect, test } from 'bun:test';

import { getAllNews, newsEntryHref, NEWS_TAGS } from '@/lib/news/news';
import { getReplayEntries, replayComparisonHref } from './replay-data';

describe('Benchmark Replay published-result inventory', () => {
  test('keeps only real dated comparison or snapshot entries in both languages', () => {
    expect(getReplayEntries('en').length).toBeGreaterThan(0);
    for (const locale of ['en', 'zh'] as const) {
      for (const entry of getReplayEntries(locale)) {
        const source = getAllNews().find((item) => item.id === entry.id);
        expect(source).toBeDefined();
        expect(source?.compare ?? source?.snapshot).toBeDefined();
        expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(entry.href).toBe(`${locale === 'zh' ? '/zh' : ''}${newsEntryHref(source!)}`);
        expect(entry.storyHref).toBe(`${locale === 'zh' ? '/zh' : ''}/news/${entry.id}`);
        expect(entry.title).toBe(source![locale].title);
        expect(entry.summary).toBe(source![locale].summary);
        expect(Object.values(NEWS_TAGS).some((tag) => tag[locale] === entry.tag)).toBe(true);
      }
    }
  });

  test('caps both legend selection and visible hardware at two and preserves question state', () => {
    const entry = getReplayEntries('en')[0];
    const url = new URL(replayComparisonHref(entry, 'power', 'en'), 'https://example.test');
    const expected = entry.systems.slice(0, 2).join(',');
    expect(expected.split(',').length).toBeLessThanOrEqual(2);
    expect(url.searchParams.get('i_gpus')).toBe(expected);
    expect(url.searchParams.get('i_active')).toBe(expected);
    expect(url.searchParams.get('i_focus')).toBe(expected.split(',')[0]);
    expect(url.searchParams.get('i_metric')).toBe('y_tpPerMw');
    expect(replayComparisonHref(entry, 'e2e', 'zh')).toMatch(/^\/zh\/infx\//);
    expect(
      new URL(replayComparisonHref(entry, 'e2e', 'zh'), 'https://example.test').searchParams.get(
        'i_xmode',
      ),
    ).toBe('e2e');
    expect(
      new URL(replayComparisonHref(entry, 'e2e', 'en'), 'https://example.test').searchParams.get(
        'i_e2e_xmetric',
      ),
    ).toBe('p90_e2el');
  });
});
