// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

import { GPU_KEYS, GPU_KEYS_WITHOUT_RESULTS } from '@semianalysisai/inferencex-constants';

import { AGENTX_FAQ } from '@/lib/agentx/agentx-faq';
import { localePath, localeTag, type Locale } from '@/lib/i18n/i18n';

import { AboutArticle } from './about-article';
import { ABOUT_CONTENT } from './about-content';
import { FAQ_ITEMS } from './faq-data';
import { FAQ_ITEMS_ZH } from './faq-data-zh';
import { GENERATED_FAQ_DATA } from './faq-shared';
import { PROMO_VIDEO_SRC } from './promo-assets';

function aboutPage(locale: Locale) {
  const markup = renderToStaticMarkup(
    <PathnameContext.Provider value={localePath('/about', locale)}>
      <QueryClientProvider client={new QueryClient()}>
        <AboutArticle locale={locale} />
      </QueryClientProvider>
    </PathnameContext.Provider>,
  );
  return new DOMParser().parseFromString(markup, 'text/html');
}

for (const locale of ['en', 'zh'] as const) {
  describe(`About (${locale})`, () => {
    it('renders the complete localized article, questions and public fragments before hydration', () => {
      const page = aboutPage(locale);
      const about = ABOUT_CONTENT[locale];
      const questions = locale === 'zh' ? FAQ_ITEMS_ZH : FAQ_ITEMS;
      expect(page.querySelector('main')?.lang).toBe(localeTag(locale));
      expect(page.querySelectorAll('h1')).toHaveLength(1);
      expect(page.querySelector('h1')?.textContent).toBe(about.title);
      expect(page.querySelector('header')?.textContent).toContain(about.heading);
      expect(page.querySelector('video source')?.getAttribute('src')).toBe(PROMO_VIDEO_SRC);
      expect(page.querySelector('#agentx h2')?.textContent).toBe(AGENTX_FAQ[locale].title);
      expect(page.querySelectorAll('#agentx [data-testid="agentx-faq-section"]')).toHaveLength(
        AGENTX_FAQ[locale].sections.length,
      );
      expect(page.querySelectorAll('#reproducibility ol li')).toHaveLength(
        about.reproducibility.steps.length,
      );
      for (const { href } of [...about.articles, ...about.reproducibility.links]) {
        expect(page.querySelector(`a[href="${href}"]`)).not.toBeNull();
      }
      for (const id of ['agentx', 'reproducibility', 'faq']) {
        expect(page.querySelector(`nav a[href="#${id}"]`)).not.toBeNull();
        expect(page.querySelectorAll(`#${id}`)).toHaveLength(1);
      }
      for (const { id, question } of questions) {
        expect(page.querySelector(`#${id} dt a[href="#${id}"]`)?.textContent).toBe(question);
      }
      const schema = JSON.parse(
        page.querySelector('script[type="application/ld+json"]')!.textContent!,
      );
      expect(schema.mainEntity.map(({ name }: { name: string }) => name)).toEqual(
        questions.map(({ question }) => question),
      );
    });

    it('links the coverage numbers to matching FAQ lists, excluding prerelease hardware', () => {
      const page = aboutPage(locale);
      const chips = [...GPU_KEYS].filter((key) => !GPU_KEYS_WITHOUT_RESULTS.has(key));
      const countFor = (id: string) =>
        page.querySelector(`dt a[href="#${id}"]`)?.closest('dt')?.nextElementSibling?.textContent;
      expect(countFor('faq-chips')).toBe(String(chips.length));
      expect(countFor('faq-models')).toBe(String(page.querySelectorAll('#faq-models li').length));
      expect(countFor('faq-frameworks-configurations')).toBe(
        String(GENERATED_FAQ_DATA.frameworkNames.length),
      );
      const coverage = page.querySelector('header dl')!;
      expect(coverage.getAttribute('aria-labelledby')).toBe(page.querySelector('header h2')?.id);
      const readings = [...coverage.querySelectorAll('dd')];
      expect(readings).toHaveLength(3);
      for (const reading of readings) {
        const ticks = reading.querySelector('svg[aria-hidden="true"]')!;
        expect(ticks.querySelectorAll('rect')).toHaveLength(Number(reading.textContent));
      }
      expect(
        new Set(readings.map((reading) => reading.querySelector('svg')?.getAttribute('viewBox')))
          .size,
      ).toBe(1);
      const frameworks = page.querySelector('#faq-frameworks-configurations li')?.textContent;
      for (const name of GENERATED_FAQ_DATA.frameworkNames) expect(frameworks).toContain(name);
    });
  });
}
