import { NewsClickTracking } from '@/components/news/news-click-tracking';
import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { NewsFilters } from '@/components/news/news-filters';
import { NewsRow } from '@/components/news/news-row';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { Heading } from '@/components/ui/heading';
import { READING_LINK_CLASS, READING_PAGE_CLASS } from '@/components/ui/reading-layout';
import { analyticsPlacement } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { groupNewsByDate, newsMonthRange } from '@/lib/news/news-calendar';
import { newsFacets, newsFilterOptions } from '@/lib/news/news-facets';
import { cn } from '@/lib/shared/utils';
import { workbenchNewsItem } from '@/lib/redesign/site-content';
import { WorkbenchNewsChangelog } from '@/components/workbench/workbench-news';

const LIST_ID = 'news-list';

const STRINGS = {
  en: {
    title: 'News',
    intro:
      'Important InferenceX updates, including new hardware, models, major optimizations and results on the dashboard. Subscribe with the',
    feed: 'news RSS feed',
    empty: 'No news yet.',
  },
  zh: {
    title: '动态',
    intro: 'InferenceX 的重要更新，包括仪表板上新增的硬件、模型、重大性能优化和结果。可通过',
    feed: '动态 RSS 订阅源',
    empty: '暂无动态。',
  },
} as const;

export function NewsIndexContent({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const entries = getAllNews();
  const range = newsMonthRange(entries.map((entry) => entry.date));
  const rows = entries.map((entry) => ({ entry, facets: newsFacets(entry) }));
  const { engines, vendors } = newsFilterOptions(rows);
  return (
    <NewsClickTracking
      {...analyticsPlacement('news_index')}
      className={cn(READING_PAGE_CLASS, 'flex flex-col gap-3 pt-3 lg:gap-2')}
      data-testid="news-index-page"
    >
      <SupportersBar locale={locale} placement="news_index" />
      <header className="grid items-center gap-2 sm:grid-cols-[1fr_auto] sm:gap-y-1">
        <Heading as="h1" level="page" className="lg:text-3xl">
          {t.title}
        </Heading>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          {t.intro}{' '}
          <a
            href="/news/feed.xml"
            data-news-event="news_feed_link_clicked"
            className={cn(READING_LINK_CLASS, 'text-brand-fill')}
          >
            {t.feed}
          </a>
          {locale === 'zh' ? '订阅。' : '.'}
        </p>
        <div className="flex sm:col-start-2 sm:row-start-1">
          <NewsFeedPromptButton locale={locale} />
        </div>
      </header>
      {range && (
        <WorkbenchNewsChangelog items={entries.map((entry) => workbenchNewsItem(entry, locale))} />
      )}
      {range ? (
        <div data-wb="news-legacy" className="contents">
          <NewsFilters
            listId={LIST_ID}
            engines={engines}
            vendors={vendors}
            calendar={{ ...range, byDate: groupNewsByDate(entries, locale) }}
            locale={locale}
          />
          <ol
            id={LIST_ID}
            className="divide-y divide-border/30 overflow-hidden rounded-xl border border-border/30 bg-card"
          >
            {rows.map(({ entry, facets }) => (
              <li
                key={entry.id}
                id={entry.id}
                data-engines={facets.engines.join(' ')}
                data-vendors={facets.vendors.join(' ').toLowerCase()}
                tabIndex={-1}
                className="scroll-mt-24 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
              >
                <NewsRow entry={entry} locale={locale} headingAs="h2" />
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="text-base text-muted-foreground">{t.empty}</p>
      )}
    </NewsClickTracking>
  );
}
