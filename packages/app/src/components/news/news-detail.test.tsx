// @test-environment jsdom
import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'bun:test';

import { getAllNews } from '@/lib/news/news';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { get, render } from '@/test/dom';
import { NEWS_ABOUT_FACTS } from './news-about';
import { NewsDetail } from './news-detail';

describe('News article detail', () => {
  const entry = getAllNews().find(
    (item) => item.tag === 'article' && item.href?.startsWith('/blog/'),
  )!;

  for (const locale of ['en', 'zh'] as const) {
    it(`distinguishes the two published request counts above the ${locale} chart`, () => {
      const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
      render(
        <QueryClientProvider client={client}>
          <NewsDetail slug="2026-12-29-glm-54-mi355x-tokenspeed" locale={locale} />
        </QueryClientProvider>,
      );
      const header = get('article > header').textContent;
      expect(header).toContain(
        locale === 'zh' ? '总吞吐量 · 48 个并发请求' : 'Throughput · 48 concurrent requests',
      );
      expect(header).toContain(
        locale === 'zh' ? 'P90 单用户速度 · 1 个请求' : 'P90 user speed · 1 request',
      );
      const { title } = getAllNews().find(
        (item) => item.id === '2026-12-29-glm-54-mi355x-tokenspeed',
      )![locale];
      expect(get('article h1').textContent).toBe(title);
      const readings = get('article header [data-testid="news-lead-results"]');
      const [throughput, speed] = [...readings.children];
      expect(throughput.querySelector('dt')?.textContent).toContain('48');
      expect(throughput.querySelector('dd')?.textContent).toContain(
        locale === 'zh' ? '1.71 万' : '17.1K',
      );
      expect(throughput.querySelector('dd')?.textContent).toContain(
        locale === 'zh' ? 'tok/s' : 'total tok/s per GPU',
      );
      expect(speed.querySelector('dt')?.textContent).toContain(
        locale === 'zh' ? '1 个请求' : '1 request',
      );
      expect(speed.querySelector('dd')?.textContent).toContain('226');
      expect(speed.querySelector('dd')?.textContent).toContain('tok/s/user');
    });

    it(`keeps the ${locale} archive anchor, article and benchmark references together`, () => {
      const prefix = locale === 'zh' ? '/zh' : '';
      const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
      render(
        <QueryClientProvider client={client}>
          <NewsDetail slug={entry.id} locale={locale} />
        </QueryClientProvider>,
      );

      expect(get('article h1').textContent).toBe(entry[locale].title);
      expect(get('article header p').textContent).toBe(entry[locale].summary);
      expect(get('article time').getAttribute('datetime')).toBe(entry.date);
      expect(get('[data-news-event="news_back_clicked"]').getAttribute('href')).toBe(
        `${prefix}/news#${entry.id}`,
      );
      expect(get('[data-news-event="news_cta_clicked"]').getAttribute('href')).toBe(
        `${prefix}${entry.href}`,
      );
      const about = get('[data-testid="news-about"]');
      expect(get('[data-news-event="news_methodology_clicked"]', about).getAttribute('href')).toBe(
        `${prefix}${AGENTX_ROUTE.path}/methodology`,
      );
      expect(
        about.querySelector(`a[href="https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}"]`),
      ).toBeTruthy();
      expect([...about.querySelectorAll('dl dd')].map((value) => value.textContent)).toEqual([
        String(NEWS_ABOUT_FACTS.chips),
        String(NEWS_ABOUT_FACTS.models),
        '88,000+',
      ]);
    });
  }
});
