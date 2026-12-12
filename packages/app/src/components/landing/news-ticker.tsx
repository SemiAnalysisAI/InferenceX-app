import { ArrowRight, ChartSpline } from 'lucide-react';
import type { CSSProperties } from 'react';

import { LandingTrackedLink } from '@/components/landing/landing-analytics';
import { NewsLogo } from '@/components/news/news-logo';
import { Card } from '@/components/ui/card';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews, type NewsEntry, newsEntryHref } from '@/lib/news/news';

const TICKER_ENTRIES = 12;
const SECONDS_PER_ENTRY = 7;

const STRINGS = {
  en: { title: 'Latest News', all: 'All news', compare: 'Before vs after' },
  zh: { title: '最新动态', all: '查看全部动态', compare: '前后对比' },
} as const;

function TickerItem({
  entry,
  locale,
  duplicate,
}: {
  entry: NewsEntry;
  locale: Locale;
  duplicate: boolean;
}) {
  const href = newsEntryHref(entry) ?? `/news#${entry.id}`;
  const external = !href.startsWith('/');
  return (
    <li className="shrink-0 pr-10" aria-hidden={duplicate || undefined}>
      <LandingTrackedLink
        href={external ? href : localePath(href, locale)}
        analyticsEvent="landing_news_item_clicked"
        urlState={!external}
        tabIndex={duplicate ? -1 : undefined}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="group inline-flex items-center gap-2.5 text-sm whitespace-nowrap"
      >
        <NewsLogo src={entry.logo} className="size-7 [&>img]:size-5" />
        <time dateTime={entry.date} className="text-muted-foreground tabular-nums">
          {formatBlogDate(entry.date, locale)}
        </time>
        <span className="font-medium text-foreground group-hover:underline group-focus-visible:underline">
          {entry[locale].title}
        </span>
        {entry.compare && (
          <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground group-hover:border-brand/60 group-hover:text-brand">
            <ChartSpline aria-hidden="true" className="size-3" />
            {STRINGS[locale].compare}
          </span>
        )}
      </LandingTrackedLink>
    </li>
  );
}

export function NewsTicker({ locale = 'en' }: { locale?: Locale }) {
  const entries = getAllNews().slice(0, TICKER_ENTRIES);
  if (entries.length === 0) return null;
  const t = STRINGS[locale];
  return (
    <section {...analyticsPlacement('landing_section')}>
      <Card className="gap-3" data-testid="landing-news-ticker">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{t.title}</h2>
          <LandingTrackedLink
            href={localePath('/news', locale)}
            analyticsEvent="landing_news_all_clicked"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t.all}
            <ArrowRight aria-hidden="true" className="size-4" />
          </LandingTrackedLink>
        </div>
        <div className="news-ticker">
          <ul
            className="news-ticker-track flex w-max"
            style={
              {
                '--news-ticker-duration': `${entries.length * SECONDS_PER_ENTRY}s`,
              } as CSSProperties
            }
          >
            {[false, true].flatMap((duplicate) =>
              entries.map((entry) => (
                <TickerItem
                  key={`${entry.id}${duplicate ? '-copy' : ''}`}
                  entry={entry}
                  locale={locale}
                  duplicate={duplicate}
                />
              )),
            )}
          </ul>
        </div>
      </Card>
    </section>
  );
}
