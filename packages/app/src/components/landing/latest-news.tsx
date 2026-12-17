import { ArrowRight, ChevronRight } from 'lucide-react';

import { LandingTrackedLink } from '@/components/landing/landing-analytics';
import { LazyNewsFeedPromptButton } from '@/components/news/lazy-news-feed-prompt-button';
import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { NewsLogo } from '@/components/news/news-logo';
import { NewsRow } from '@/components/news/news-row';
import { Card } from '@/components/ui/card';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';

const LANDING_ENTRIES = 5;

const STRINGS = {
  en: { title: 'Latest News', all: 'All news' },
  zh: { title: '最新动态', all: '查看全部动态' },
} as const;

/** Render on the server so the idle dialog doesn't download the full news archive. */
export function LandingNewsFeed({ locale }: { locale: Locale }) {
  const path = localePath('/news', locale);
  return (
    <>
      <ol className="min-h-0 divide-y divide-border/50 overflow-y-auto overscroll-contain border-y border-border/50">
        {getAllNews()
          .slice(0, LANDING_ENTRIES)
          .map((entry) => (
            <li key={entry.id}>
              <a
                href={localePath(`/news/${entry.id}`, locale)}
                className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-offset-[-2px] sm:gap-4 sm:px-6"
              >
                <NewsLogo {...newsLogos(entry)} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <time dateTime={entry.date}>{formatBlogDate(entry.date, locale)}</time>
                    <span aria-hidden="true">·</span>
                    {NEWS_TAGS[entry.tag][locale]}
                  </span>
                  <span className="mt-1 block text-sm font-medium wrap-anywhere group-hover:text-brand">
                    {entry[locale].title}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground group-hover:text-brand"
                />
              </a>
            </li>
          ))}
      </ol>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 px-3 py-2 sm:px-6">
        <LazyNewsFeedPromptButton locale={locale} compact />
        <a
          href={path}
          data-testid="launch-modal-action"
          className="flex min-h-11 items-center justify-center gap-1 text-sm font-medium text-brand hover:underline md:min-h-8"
        >
          {STRINGS[locale].all}
          <ArrowRight aria-hidden="true" className="size-4" />
        </a>
      </div>
    </>
  );
}

export function LatestNews({ locale = 'en' }: { locale?: Locale }) {
  const entries = getAllNews().slice(0, LANDING_ENTRIES);
  if (entries.length === 0) return null;
  const t = STRINGS[locale];
  return (
    <section {...analyticsPlacement('landing_section')}>
      <Card className="overflow-hidden p-0 md:p-0" data-testid="landing-latest-news">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/30 px-4 py-3 sm:gap-4 sm:px-6">
          <h2 className="basis-full text-lg font-semibold sm:mr-auto sm:basis-auto">{t.title}</h2>
          <NewsFeedPromptButton locale={locale} compact />
          <LandingTrackedLink
            href={localePath('/news', locale)}
            analyticsEvent="landing_news_all_clicked"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t.all}
            <ArrowRight aria-hidden="true" className="size-4" />
          </LandingTrackedLink>
        </div>
        <ol className="divide-y divide-border/30">
          {entries.map((entry) => (
            <li key={entry.id}>
              <NewsRow
                entry={entry}
                locale={locale}
                headingAs="h3"
                analyticsEvent="landing_news_item_clicked"
                compact
              />
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
