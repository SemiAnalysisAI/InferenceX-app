import { describe, expect, it } from 'bun:test';

import type { BlogPostMeta } from '@/lib/blog/blog';

import { articleNewsEntries, getAllNews, newsEntryUrl } from './news';

function post(slug: string, title: string, subtitle: string, date = '2026-11-05'): BlogPostMeta {
  return { slug, title, subtitle, date, readingTime: 1 };
}

describe('articleNewsEntries', () => {
  it('pairs each article with its own translation by slug', () => {
    const entries = articleNewsEntries(
      [post('a', 'Alpha', 'Alpha sub'), post('b', 'Beta', 'Beta sub')],
      [post('b', '乙', '乙摘要'), post('a', '甲', '甲摘要')],
    );
    expect(entries).toEqual([
      {
        id: 'article-a',
        date: '2026-11-05',
        kind: 'article',
        href: '/blog/a',
        en: { title: 'Alpha', summary: 'Alpha sub' },
        zh: { title: '甲', summary: '甲摘要' },
      },
      {
        id: 'article-b',
        date: '2026-11-05',
        kind: 'article',
        href: '/blog/b',
        en: { title: 'Beta', summary: 'Beta sub' },
        zh: { title: '乙', summary: '乙摘要' },
      },
    ]);
  });

  it('uses the seo description over a long subtitle', () => {
    const [entry] = articleNewsEntries(
      [{ ...post('a', 'Alpha', 'x'.repeat(400)), seoDescription: 'Short' }],
      [],
    );
    expect(entry.en.summary).toBe('Short');
  });
});

describe('getAllNews', () => {
  it('lists X posts and articles together, newest first', () => {
    const entries = getAllNews();
    const kinds = new Set(entries.map((entry) => entry.kind));
    expect(kinds).toEqual(new Set(['article', 'x-post']));
    const dates = entries.map((entry) => entry.date);
    expect(dates).toEqual(dates.toSorted().toReversed());
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
  });

  it('points article entries at the site and X posts at x.com', () => {
    const entries = getAllNews();
    const article = entries.find((entry) => entry.kind === 'article');
    const xPost = entries.find((entry) => entry.kind === 'x-post');
    expect(newsEntryUrl(article!)).toMatch(/^https:\/\/[^/]+\/blog\/[a-z0-9-]+$/u);
    expect(newsEntryUrl(xPost!)).toMatch(/^https:\/\/x\.com\/SemiAnalysis_\/status\/\d+$/u);
  });
});
