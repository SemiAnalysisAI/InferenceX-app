// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { getAllNews } from '@/lib/news/news';
import { get, render } from '@/test/dom';

import { NewsRow } from './news-row';

describe('NewsRow', () => {
  const entries = getAllNews();
  const plain = entries.find((entry) => !entry.compare && !entry.snapshot)!;
  for (const locale of ['en', 'zh'] as const) {
    const path = locale === 'zh' ? '/zh/news' : '/news';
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
          const details = locale === 'zh' ? '查看详情' : 'View details';
          expect(row.textContent!.includes(details)).toBe(!entry.compare && !entry.snapshot);
        });
      });
    }
  }
});
