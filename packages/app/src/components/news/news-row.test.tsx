// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { formatBlogDate } from '@/lib/blog/blog';
import { getAllNews, NEWS_TAGS } from '@/lib/news/news';
import { get, render } from '@/test/dom';

import { resultLead } from './news-result-lead';
import { NewsRow } from './news-row';

describe('NewsRow', () => {
  const entries = getAllNews();
  const plain = entries.find((entry) => !entry.compare && !entry.snapshot)!;
  const result = entries.find((entry) => entry.id === '2026-12-29-glm-54-mi355x-tokenspeed')!;
  for (const locale of ['en', 'zh'] as const) {
    const path = locale === 'zh' ? '/zh/news' : '/news';
    it(`pairs the two published ${locale} measurements with their request loads`, () => {
      const throughput = locale === 'zh' ? '1.71 万' : '17.1K';
      expect(resultLead(result, locale)).toMatchObject({ throughput, speed: '226', requests: 48 });
      render(<NewsRow entry={result} locale={locale} headingAs="h2" lead />);
      expect(get('h2 a').textContent).toBe(result[locale].title);
      expect(get('article p').textContent).toBe(result[locale].summary);
      const figure = get('[data-testid="news-lead-results"]');
      const [many, single] = [...figure.children];
      expect(many.textContent).toContain(throughput);
      expect(single.textContent).toContain('226');
      expect(single.textContent).toContain('P90');
      expect([many, single].map((grid) => grid.querySelectorAll('rect').length)).toEqual([48, 48]);
      expect([many, single].map((grid) => grid.querySelectorAll('path').length)).toEqual([48, 1]);
    });

    it(`keeps the full ${locale} headline if the summary gives a different reading`, () => {
      const copy = result[locale];
      const changed = {
        ...result,
        [locale]: { ...copy, summary: copy.summary.replaceAll('226', '2260') },
      };
      expect(resultLead(changed, locale)).toBeNull();
      render(<NewsRow entry={changed} locale={locale} headingAs="h2" lead />);
      expect(get('h2 a').textContent).toBe(copy.title);
      expect(document.querySelector('[data-testid="news-lead-results"]')).toBeNull();
    });

    for (const compact of [true, false]) {
      it(`links every entry type to its ${locale} detail page (compact: ${compact})`, () => {
        const cases = [
          { ...plain, href: undefined },
          { ...plain, href: 'https://example.org/news' },
          { ...plain, href: '/overview' },
          entries.find((entry) => entry.compare)!,
          entries.find((entry) => entry.snapshot)!,
        ];
        render(
          <div>
            {cases.map((entry, i) => (
              <NewsRow key={i} entry={entry} locale={locale} headingAs="h2" compact={compact} />
            ))}
          </div>,
        );
        const rows = get('article').parentElement!.querySelectorAll('article');
        expect(rows).toHaveLength(cases.length);
        rows.forEach((row, i) => {
          const entry = cases[i];
          expect(row.querySelectorAll('a')).toHaveLength(1);
          const link = row.querySelector('h2 a')!;
          expect(link.textContent).toBe(entry[locale].title);
          expect(link.getAttribute('href')).toBe(`${path}/${entry.id}`);
          expect(link.hasAttribute('target')).toBe(false);
          const date = row.querySelector('time');
          expect(date?.dateTime).toBe(entry.date);
          expect(date?.textContent).toBe(formatBlogDate(entry.date, locale));
          if (!compact) expect(row.textContent).toContain(NEWS_TAGS[entry.tag][locale]);
          expect(row.querySelector('p')?.textContent).toBe(
            compact || !entry[locale].summary ? undefined : entry[locale].summary,
          );
          const details = locale === 'zh' ? '查看详情' : 'View details';
          expect(row.textContent!.includes(details)).toBe(!entry.compare && !entry.snapshot);
        });
      });
    }
  }
});
