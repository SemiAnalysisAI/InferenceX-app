// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it } from 'bun:test';

import { getAllChipVsPages } from '@/lib/catalog/chip-pages';
import { render } from '@/test/dom';

import { ChipDetailContent, ChipVsContent } from './chip-page-sections';

for (const locale of ['en', 'zh'] as const) {
  const page = getAllChipVsPages()[0];
  for (const view of ['detail', 'comparison'] as const) {
    it(`keeps ${locale} ${view} links underlined before hover`, () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          {view === 'detail' ? (
            <ChipDetailContent entry={page.a} locale={locale} />
          ) : (
            <ChipVsContent page={page} locale={locale} />
          )}
        </QueryClientProvider>,
      );
      const links = document.querySelectorAll(
        view === 'detail' ? '[aria-labelledby="chip-live-results"] a' : 'header p a',
      );
      expect(links).toHaveLength(view === 'detail' ? 4 : 2);
      for (const link of links) {
        expect(link.classList.contains('underline')).toBe(true);
        expect(link.classList.contains('text-brand-fill')).toBe(true);
        expect(link.classList.contains('hover:decoration-brand-fill')).toBe(true);
      }
    });
  }
}
