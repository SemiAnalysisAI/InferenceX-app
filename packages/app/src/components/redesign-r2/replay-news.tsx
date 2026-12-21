'use client';

import { ArrowUpRight } from 'lucide-react';

import { NewsLogo } from '@/components/news/news-logo';
import { NewsFilters } from '@/components/news/news-filters';
import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { NEWS_TAGS, type NewsEntry } from '@/lib/news/news';
import { groupNewsByDate, newsMonthRange } from '@/lib/news/news-calendar';
import { newsFacets, newsFilterOptions, newsLogos } from '@/lib/news/news-facets';
import { track } from '@/lib/analytics/analytics';

import { useReplayVariant } from './variant';

export interface ReplayNewsItem {
  entry: NewsEntry;
  comparisonHref?: string;
}

function ExactComparison({ item, locale }: { item: ReplayNewsItem; locale: Locale }) {
  const { entry, comparisonHref } = item;
  if (!comparisonHref) return null;
  const href = comparisonHref.startsWith('/') ? localePath(comparisonHref, locale) : comparisonHref;
  return (
    <a
      href={href}
      className="r2-exact-comparison"
      data-news-event="replay_exact_comparison_clicked"
      data-news-entry={entry.id}
      onClick={() => track('replay_exact_comparison_clicked', { result: entry.id })}
    >
      {locale === 'zh' ? '打开已发布对比' : 'Open published comparison'}{' '}
      <ArrowUpRight aria-hidden />
    </a>
  );
}

export function ReplayNewsDetailAction({ item, locale }: { item: ReplayNewsItem; locale: Locale }) {
  const variant = useReplayVariant();
  if (!variant) return null;
  return (
    <div className="r2-news-detail-actions">
      <ExactComparison item={item} locale={locale} />
    </div>
  );
}

export function ReplayNewsIndexGate({
  items,
  locale,
}: {
  items: ReplayNewsItem[];
  locale: Locale;
}) {
  const variant = useReplayVariant();
  if (!variant) return null;
  const entries = items.map(({ entry }) => entry);
  const range = newsMonthRange(entries.map((entry) => entry.date));
  const rows = items.map((item) => ({ ...item, facets: newsFacets(item.entry) }));
  const { engines, vendors } = newsFilterOptions(rows);
  return (
    <main className="r2-news-index r2-only-index" data-testid="news-index-page">
      <header>
        <p className="r2-eyebrow">
          InferenceX / {locale === 'zh' ? '基准回放' : 'Benchmark Replay'}
        </p>
        <h1>{locale === 'zh' ? '结果更新记录' : 'Result changelog'}</h1>
        <p>
          {locale === 'zh'
            ? '每项更新关联其实测曲线和原始已发布对比。'
            : 'Every update opens its measured curve and original published comparison.'}
        </p>
        <NewsFeedPromptButton locale={locale} />
      </header>
      {range ? (
        <NewsFilters
          listId="r2-news-list"
          engines={engines}
          vendors={vendors}
          calendar={{ ...range, byDate: groupNewsByDate(entries, locale) }}
          locale={locale}
        />
      ) : null}
      <ol id="r2-news-list">
        {rows.map(({ entry, facets, ...item }) => (
          <li
            key={entry.id}
            id={entry.id}
            data-engines={facets.engines.join(' ')}
            data-vendors={facets.vendors.join(' ').toLowerCase()}
          >
            <time dateTime={entry.date}>{entry.date}</time>
            <div className="r2-news-row-copy">
              <NewsLogo {...newsLogos(entry)} />
              <div>
                <span>{NEWS_TAGS[entry.tag][locale]}</span>
                <h2>
                  <a
                    href={localePath(`/news/${entry.id}`, locale)}
                    data-news-event="news_entry_clicked"
                    data-news-entry={entry.id}
                  >
                    {entry[locale].title}
                  </a>
                </h2>
                <p>{entry[locale].summary}</p>
              </div>
            </div>
            <ExactComparison item={{ entry, ...item }} locale={locale} />
          </li>
        ))}
      </ol>
    </main>
  );
}
