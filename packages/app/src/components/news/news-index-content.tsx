import { ArrowRight, ChartSpline } from 'lucide-react';
import type { ReactNode } from 'react';

import { NewsLogo } from '@/components/news/news-logo';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/heading';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import {
  READING_LINK_CLASS,
  READING_PAGE_CLASS,
  READING_TOP_CLASS,
} from '@/components/ui/reading-layout';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews, type NewsEntry, newsEntryHref } from '@/lib/news/news';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    title: 'News',
    intro:
      'Important InferenceX updates, including new hardware, models, major improvements and results on the dashboard. Subscribe with the',
    feed: 'news RSS feed',
    open: 'Open',
    compare: 'Before vs after',
    improvement: 'Improvement',
    empty: 'No news yet.',
  },
  zh: {
    title: '动态',
    intro: 'InferenceX 的重要更新，包括仪表板上新增的硬件、模型、重大性能提升和结果。可通过',
    feed: '动态 RSS 订阅源',
    open: '查看',
    compare: '前后对比',
    improvement: '性能提升',
    empty: '暂无动态。',
  },
} as const;

const ROW_CLASS =
  'group grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:px-5';

function RowLink({
  href,
  locale,
  children,
}: {
  href: string | undefined;
  locale: Locale;
  children: ReactNode;
}) {
  if (!href) return <div className={ROW_CLASS}>{children}</div>;
  const className = cn(
    ROW_CLASS,
    'transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none',
  );
  return href.startsWith('/') ? (
    <IntentPrefetchLink href={localePath(href, locale)} className={className}>
      {children}
    </IntentPrefetchLink>
  ) : (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function EntryAction({ entry, locale }: { entry: NewsEntry; locale: Locale }) {
  const t = STRINGS[locale];
  if (entry.compare) {
    return (
      <span className="col-start-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium whitespace-nowrap text-foreground transition-colors group-hover:border-brand/60 group-hover:text-brand sm:col-start-auto">
        <ChartSpline aria-hidden="true" className="size-3.5" />
        {t.compare}
      </span>
    );
  }
  if (!newsEntryHref(entry)) return null;
  return (
    <span className="col-start-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-brand sm:col-start-auto">
      {t.open}
      <ArrowRight
        aria-hidden="true"
        className="size-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5"
      />
    </span>
  );
}

function NewsRow({ entry, locale }: { entry: NewsEntry; locale: Locale }) {
  const t = STRINGS[locale];
  return (
    <li id={entry.id} className="scroll-mt-24" data-testid={`news-entry-${entry.id}`}>
      <RowLink href={newsEntryHref(entry)} locale={locale}>
        <NewsLogo src={entry.logo} className="sm:self-start" />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <time dateTime={entry.date} className="tabular-nums">
              {formatBlogDate(entry.date, locale)}
            </time>
            {entry.compare && (
              <Badge variant="outline" className="border-brand/40 text-brand">
                {t.improvement}
              </Badge>
            )}
          </span>
          <span className="text-base leading-snug font-medium text-foreground group-hover:underline group-focus-visible:underline">
            {entry[locale].title}
          </span>
          <span className="text-sm leading-5 text-muted-foreground">{entry[locale].summary}</span>
        </span>
        <EntryAction entry={entry} locale={locale} />
      </RowLink>
    </li>
  );
}

export function NewsIndexContent({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const entries = getAllNews();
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
      </header>
      {entries.length === 0 ? (
        <p className="text-base text-muted-foreground">{t.empty}</p>
      ) : (
        <ol className="divide-y divide-border/30 overflow-hidden rounded-xl border border-border/30 bg-card">
          {entries.map((entry) => (
            <NewsRow key={entry.id} entry={entry} locale={locale} />
          ))}
        </ol>
      )}
    </div>
  );
}
