// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { GET } from '@/app/api/v1/news/route';
import { get, render } from '@/test/dom';

import { LandingNewsFeed } from './latest-news';

describe('Landing news dialog', () => {
  for (const locale of ['en', 'zh'] as const) {
    it(`links the first five unfiltered headlines to their detail pages in ${locale}`, async () => {
      const response = await GET(new Request(`https://example.org/api/v1/news?locale=${locale}`));
      const { entries } = await response.json();
      render(<LandingNewsFeed locale={locale} />);
      const links = get('ol').querySelectorAll('a');
      expect(links).toHaveLength(5);
      links.forEach((link, index) => {
        const entry = entries[index];
        const anchor = new URL(entry.anchor);
        expect(anchor.hash).toBe(`#${entry.id}`);
        expect(link.getAttribute('href')).toBe(`${anchor.pathname}/${entry.id}`);
        expect(link.textContent).toContain(entry.title);
        expect(link.textContent).toContain(entry.tagLabel);
        expect(link.querySelector('time')?.dateTime).toBe(entry.date);
      });
      expect(get('[data-testid="launch-modal-action"]').getAttribute('href')).toBe(
        locale === 'zh' ? '/zh/news' : '/news',
      );
    });
  }
});
