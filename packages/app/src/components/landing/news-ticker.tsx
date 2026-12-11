import { ArrowRight } from 'lucide-react';
import type { CSSProperties } from 'react';

import { LandingTrackedLink } from '@/components/landing/landing-analytics';
import { Card } from '@/components/ui/card';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews, type NewsEntry } from '@/lib/news/news';

const TICKER_ENTRIES = 12;
const SECONDS_PER_ENTRY = 7;

const STRINGS = {
  en: {
    title: 'Latest News',
    all: 'All news',
    kind: { article: 'Article', 'x-post': 'X' },
  },
  zh: {
    title: '最新动态',
    all: '查看全部动态',
    kind: { article: '文章', 'x-post': 'X' },
  },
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
  const href = entry.href ?? `/news#${entry.id}`;
  const external = !href.startsWith('/');
  return (
    <li className="shrink-0 pr-10" aria-hidden={duplicate || undefined}>
      <LandingTrackedLink
        href={external ? href : localePath(href, locale)}
        analyticsEvent="landing_news_item_clicked"
        tabIndex={duplicate ? -1 : undefined}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="group inline-flex items-baseline gap-2 text-sm whitespace-nowrap"
      >
        <time dateTime={entry.date} className="text-muted-foreground tabular-nums">
          {formatBlogDate(entry.date, locale)}
        </time>
        <span className="font-medium text-brand">{STRINGS[locale].kind[entry.kind]}</span>
        <span className="text-foreground group-hover:underline">{entry[locale].title}</span>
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
