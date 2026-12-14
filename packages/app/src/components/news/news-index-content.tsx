import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { NewsFilters } from '@/components/news/news-filters';
import { NewsRow } from '@/components/news/news-row';
import { Heading } from '@/components/ui/heading';
import { READING_LINK_CLASS, READING_PAGE_CLASS } from '@/components/ui/reading-layout';
import type { Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { groupNewsByDate, newsMonthRange } from '@/lib/news/news-calendar';
import { newsFacets, newsFilterOptions } from '@/lib/news/news-facets';
import { cn } from '@/lib/shared/utils';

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
    <div
      className={cn(READING_PAGE_CLASS, 'flex flex-col gap-3 pt-3')}
      data-testid="news-index-page"
    >
      <header className="grid items-center gap-2 lg:grid-cols-[auto_1fr_auto] lg:gap-5">
        <Heading as="h1" level="page">
          {t.title}
        </Heading>
        <p className="max-w-measure text-sm text-muted-foreground lg:text-base">
          {t.intro}{' '}
          <a href="/news/feed.xml" className={cn(READING_LINK_CLASS, 'text-brand-fill')}>
            {t.feed}
          </a>
          {locale === 'zh' ? '订阅。' : '.'}
        </p>
        <div className="flex">
          <NewsFeedPromptButton locale={locale} />
        </div>
      </header>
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
        </>
      ) : (
        <p className="text-base text-muted-foreground">{t.empty}</p>
      )}
    </div>
  );
}
