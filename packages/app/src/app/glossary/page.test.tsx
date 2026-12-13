// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it } from 'bun:test';

import ZhGlossaryPage from '@/app/zh/glossary/page';
import { click, get, render } from '@/test/dom';

import GlossaryPage from './page';

for (const Page of [GlossaryPage, ZhGlossaryPage]) {
  it(`uses high-contrast text for the six related links in ${Page.name}`, () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    const links = document.querySelectorAll('main > div > section:last-child a');
    expect(links).toHaveLength(6);
    for (const link of links) expect(link.classList.contains('text-brand-fill')).toBe(true);
  });
}

it('keeps the selected letter readable when switching away from All', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GlossaryPage />
    </QueryClientProvider>,
  );
  const letters = get('[aria-label="Filter by letter"]');
  const all = letters.querySelector('button[aria-pressed="true"]');
  expect(all?.classList.contains('text-brand-fill')).toBe(true);
  const next = get('[aria-label="Filter by letter"] button[aria-pressed="false"]:enabled');
  click(next);
  expect(next.getAttribute('aria-pressed')).toBe('true');
  expect(next.classList.contains('text-brand-fill')).toBe(true);
  expect(all?.classList.contains('text-brand-fill')).toBe(false);
});
