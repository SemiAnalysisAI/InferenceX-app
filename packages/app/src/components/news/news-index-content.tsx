import { NewsCalendar } from '@/components/news/news-calendar';
import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { NewsFilters } from '@/components/news/news-filters';
import { NewsRow } from '@/components/news/news-row';
import { Heading } from '@/components/ui/heading';
import {
  READING_LINK_CLASS,
  READING_PAGE_CLASS,
  READING_TOP_CLASS,
} from '@/components/ui/reading-layout';
import type { Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { groupNewsByDate, newsMonthRange } from '@/lib/news/news-calendar';
import { NEWS_ENGINES, newsFacets } from '@/lib/news/news-facets';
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
  const engines = Object.entries(NEWS_ENGINES)
    .filter(([engine]) => rows.some(({ facets }) => (facets.engines as string[]).includes(engine)))
    .map(([value, label]) => ({ value, label }));
  const vendors = [...new Set(rows.flatMap(({ facets }) => facets.vendors))]
    .toSorted()
    .map((vendor) => ({ value: vendor.toLowerCase(), label: vendor }));
  return (
    <div
      className={cn(READING_PAGE_CLASS, READING_TOP_CLASS, 'flex flex-col gap-8 lg:gap-10')}
      data-testid="news-index-page"
    >
      <header className="flex flex-col gap-3">
        <Heading as="h1" level="reading">
          {t.title}
        </Heading>
        <p className="max-w-measure text-base text-muted-foreground lg:text-lg">
          {t.intro}{' '}
          <a href="/news/feed.xml" className={READING_LINK_CLASS}>
            {t.feed}
          </a>
          {locale === 'zh' ? '订阅。' : '.'}
        </p>
        <NewsFeedPromptButton locale={locale} />
      </header>
      {range && (
        <NewsCalendar
          byDate={groupNewsByDate(entries, locale)}
          first={range.first}
          last={range.last}
          locale={locale}
        />
      )}
      {entries.length === 0 ? (
        <p className="text-base text-muted-foreground">{t.empty}</p>
      ) : (
        <>
          <NewsFilters listId={LIST_ID} engines={engines} vendors={vendors} locale={locale} />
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
                className="scroll-mt-24"
              >
                <NewsRow entry={entry} locale={locale} headingAs="h2" />
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
