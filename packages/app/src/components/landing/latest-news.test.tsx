// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, mock } from 'bun:test';

import { GET } from '@/app/api/v1/news/route';
import { InfxNews } from '@/components/news/infx-news';
import { NewsDialogFeed } from '@/components/news/news-dialog-feed';
import { NEWS_LABELS } from '@/components/news/news-dialog-footer';
import { DEFAULT_INFERENCE_PATH } from '@/lib/routing/dashboard-routes';
import { get, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import { LatestNews } from './latest-news';

const currentPathname = mock(() => '/');
mock.module('next/navigation', () => ({ usePathname: currentPathname, useRouter: () => ({}) }));

afterEach(() => {
  unstubAllGlobals();
  currentPathname.mockReturnValue('/');
});

describe('News on landing and benchmark pages', () => {
  for (const locale of ['en', 'zh'] as const) {
    const prefix = locale === 'zh' ? '/zh' : '';
    const newsAt = (path: string) => {
      currentPathname.mockReturnValue(prefix + path);
      return (
        <InfxNews locale={locale}>
          <NewsDialogFeed locale={locale} />
        </InfxNews>
      );
    };

    it(`shows the five latest headlines inline on the ${locale} landing page`, async () => {
      const response = await GET(new Request(`https://example.org/api/v1/news?locale=${locale}`));
      const { entries } = await response.json();
      render(
        <QueryClientProvider client={new QueryClient()}>
          <LatestNews locale={locale} />
        </QueryClientProvider>,
      );
      const rows = get('ol').querySelectorAll('li');
      expect(rows).toHaveLength(5);
      rows.forEach((row, index) => {
        const entry = entries[index];
        const anchor = new URL(entry.anchor);
        const link = get('h3 a', row);
        expect(anchor.hash).toBe(`#${entry.id}`);
        expect(link.getAttribute('href')).toBe(`${anchor.pathname}/${entry.id}`);
        expect(link.textContent).toContain(entry.title);
        expect(row.querySelector('time')?.dateTime).toBe(entry.date);
      });
      expect(get(`a[href="${prefix}/news"]`).textContent).toBe(NEWS_LABELS[locale].all);
      expect(document.querySelector('dialog')).toBeNull();
    });

    it(`never schedules a news dialog for ${locale} inference, including client navigation`, () => {
      const request = mock(() => 42);
      const cancel = mock((id: number) => id);
      stubGlobal('requestIdleCallback', request);
      stubGlobal('cancelIdleCallback', cancel);
      const view = render(newsAt('/infx/inference'));
      view.rerender(newsAt(DEFAULT_INFERENCE_PATH));
      expect(request).not.toHaveBeenCalled();
      view.rerender(newsAt('/infx/gpu-specs'));
      expect(request).toHaveBeenCalledTimes(1);
      view.rerender(newsAt(DEFAULT_INFERENCE_PATH));
      expect(cancel).toHaveBeenCalledWith(42);
      expect(request).toHaveBeenCalledTimes(1);
    });
  }
});
