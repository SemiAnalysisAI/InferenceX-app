import { Rss } from 'lucide-react';

import { NewsClickTracking } from '@/components/news/news-click-tracking';
import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { NewsFilters } from '@/components/news/news-filters';
import { NewsRow } from '@/components/news/news-row';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { EmptyState } from '@/components/ui/empty-state';
import { Heading } from '@/components/ui/heading';
import { READING_PAGE_CLASS } from '@/components/ui/reading-layout';
import { analyticsPlacement } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { groupNewsByDate, newsMonthRange } from '@/lib/news/news-calendar';
import { newsFacets, newsFilterOptions } from '@/lib/news/news-facets';
import { cn } from '@/lib/shared/utils';

const LIST_ID = 'news-list';

const STRINGS = {
  en: {
    title: 'News',
    intro: 'New hardware, models, optimizations and benchmark results.',
    feed: 'RSS feed',
    empty: 'No news yet.',
  },
  zh: {
    title: '动态',
    intro: '新硬件、新模型、性能优化与基准测试结果。',
    feed: 'RSS 订阅',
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
      className={cn(
        READING_PAGE_CLASS,
        'grid grid-cols-1 items-start px-4 pt-1 pb-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-x-10 xl:gap-x-14',
      )}
      data-testid="news-index-page"
    >
      <header className="row-start-1 mt-2 mb-3 grid grid-cols-[1fr_auto] items-center gap-x-2 lg:col-span-full lg:row-start-2 lg:mt-5 lg:mb-6 lg:gap-y-1">
        <Heading as="h1" level="page" className="text-title">
          {t.title}
        </Heading>
        <div className="flex items-center gap-3 sm:gap-5">
          <a
            href="/news/feed.xml"
            data-news-event="news_feed_link_clicked"
            aria-label={t.feed}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 text-sm font-medium text-brand hover:underline"
          >
            <Rss aria-hidden="true" className="size-4" />
            <span className="max-sm:hidden">{t.feed}</span>
            <span className="sm:hidden">RSS</span>
          </a>
          <NewsFeedPromptButton locale={locale} compact archive />
        </div>
        <p className="col-span-full hidden text-sm text-muted-foreground lg:block">{t.intro}</p>
      </header>
      {/* The phone list shares the page grid. Row three belongs to the first visible story,
          even after filtering. Keep one supporter strip and a single list of anchored rows. */}
      <div className="row-start-4 min-w-0 pt-4 lg:col-span-full lg:row-start-1 lg:pt-0">
        <SupportersBar locale={locale} placement="news_index" />
      </div>
      {range ? (
        <>
          <NewsFilters
            listId={LIST_ID}
            engines={engines}
            vendors={vendors}
            calendar={{ ...range, byDate: groupNewsByDate(entries, locale) }}
            locale={locale}
          />
          <ol
            id={LIST_ID}
            role="list"
            className="min-w-0 divide-y divide-border max-lg:contents lg:col-start-1 lg:row-start-3"
          >
            {rows.map(({ entry, facets }, index) => (
              <li
                key={entry.id}
                id={entry.id}
                data-engines={facets.engines.join(' ')}
                data-vendors={facets.vendors.join(' ').toLowerCase()}
                tabIndex={-1}
                className="scroll-mt-24 target:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
              >
                <NewsRow entry={entry} locale={locale} headingAs="h2" lead={index === 0} />
              </li>
            ))}
          </ol>
        </>
      ) : (
        <EmptyState bare className="border-t py-8">
          {t.empty}
        </EmptyState>
      )}
    </NewsClickTracking>
  );
}
