// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { publishedTdp } from '@semianalysisai/inferencex-constants';
import { expect, it } from 'bun:test';

import { getAllChipVsPages } from '@/lib/catalog/chip-pages';
import { basicChipProfiles, chipProfile, relatedChipBenchmarks } from '@/lib/catalog/chip-profiles';
import { getAllNews } from '@/lib/news/news';
import { DEFAULT_INFERENCE_PATH } from '@/lib/routing/dashboard-routes';
import { GET } from '@/app/api/v1/content/route';
import { findContaining, render } from '@/test/dom';

import { ChipDetailContent, ChipProfileContent, ChipVsContent } from './chip-page-sections';

it('links a measured comparison from the chip pinned alongside the main system', () => {
  const id = '2026-12-14-agentx-jalapeno-muse-spark';
  const snapshot = getAllNews().find((entry) => entry.id === id)!;
  const links = relatedChipBenchmarks(chipProfile('vr200')!, 'en', [snapshot]);
  expect(links.map((link) => link.href)).toContain(`/news/${id}`);
});

it('keeps the hardware key readable after a guide gets its own slug', async () => {
  const res = await GET(new Request('https://example.org/api/v1/content?path=/chips/gb300'));
  expect(res.status).toBe(200);
  const { entries } = await res.json();
  expect(entries[0].path).toBe('/chips/gb300-nvl72');
  expect(entries[0].title).toBe(chipProfile('gb300')?.title);
});

for (const locale of ['en', 'zh'] as const) {
  // Includes chips whose registry TDP is only a modeling assumption (SN50).
  for (const profile of basicChipProfiles().filter(({ hw }) => publishedTdp(hw) === null)) {
    it(`keeps the ${locale} ${profile.slug} profile and its public read in sync without inventing a TDP`, async () => {
      const res = await GET(
        new Request(
          `https://example.org/api/v1/content?path=/chips/${profile.slug}&locale=${locale}`,
        ),
      );
      const {
        entries: [entry],
      } = await res.json();
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ChipProfileContent profile={profile} locale={locale} />
        </QueryClientProvider>,
      );
      expect(entry.title).toBe(document.querySelector('h1')?.textContent);
      expect(entry.detail.tdp).toBeNull();
      expect(entry.summary).not.toContain('TDP');
      expect(document.querySelector('dl')?.textContent).not.toContain('TDP');
      const link = document.querySelector('section a');
      if (link) {
        expect(entry.detail.relatedBenchmarks[0]).toMatchObject({
          href: link.getAttribute('href'),
          title: link.textContent,
        });
      } else {
        expect(entry.detail.relatedBenchmarks).toHaveLength(0);
      }
    });
  }

  const page = getAllChipVsPages()[0];
  it(`opens the ${locale} dashboard from its link on a chip page`, () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ChipDetailContent entry={page.a} locale={locale} />
      </QueryClientProvider>,
    );
    const name = locale === 'zh' ? '实时推理仪表板' : 'Live inference dashboard';
    expect(findContaining('a', name)?.getAttribute('href')).toBe(
      `${locale === 'zh' ? '/zh' : ''}${DEFAULT_INFERENCE_PATH}`,
    );
  });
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
