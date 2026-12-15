import { describe, expect, it } from 'bun:test';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { getAllNews } from '@/lib/news/news';
import { GET } from './route';

describe('GET /news/feed.xml', () => {
  it('links every item to its detail page without changing subscriber identities', async () => {
    const response = await GET();
    const xml = await response.text();
    const items = xml.split('<item>').slice(1);
    const entries = getAllNews();
    expect(items).toHaveLength(entries.length);
    for (const [index, { id }] of entries.entries()) {
      expect(items[index]).toContain(`<link>${SITE_URL}/news/${id}</link>`);
      expect(items[index]).toContain(`<guid isPermaLink="false">${SITE_URL}/news#${id}</guid>`);
    }
  });
});
