import { ArrowRight, ChartSpline } from 'lucide-react';

import { NewsEntryLink } from '@/components/news/news-entry-link';
import { NewsLogo } from '@/components/news/news-logo';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/heading';
import { formatBlogDate } from '@/lib/blog/blog';
import { isZhPathname, type Locale, localePath } from '@/lib/i18n/i18n';
import { NEWS_TAGS, type NewsEntry, newsEntryHref } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    open: 'Open',
    beforeAfter: 'Before vs after',
    compare: 'Compare',
    snapshot: 'Compare that day',
  },
  zh: { open: '查看', beforeAfter: '前后对比', compare: '对比', snapshot: '当日对比' },
} as const;

/** An optimization, or one chip's runs on two dates, rather than two chips side by side. */
function isBeforeAfter({ tag, compare }: NewsEntry): boolean {
  if (tag === 'optimization') return true;
  const chips = new Set(compare?.gpus.map((gpu) => gpu.split('_')[0]));
  return chips.size === 1;
}

const STRETCHED_LINK_CLASS =
  "focus-visible:outline-none before:absolute before:inset-0 before:z-10 before:content-['']";

function EntryTitle({
  entry,
  locale,
  analyticsEvent,
}: {
  entry: NewsEntry;
  locale: Locale;
  analyticsEvent?: string;
}) {
  const title = entry[locale].title;
  const href = newsEntryHref(entry);
  if (!href) return title;
  return href.startsWith('/') ? (
    <NewsEntryLink
      href={isZhPathname(href) ? href : localePath(href, locale)}
      analyticsEvent={analyticsEvent}
      fullPageLoad={entry.compare !== undefined || entry.snapshot !== undefined}
      className={STRETCHED_LINK_CLASS}
    >
      {title}
    </NewsEntryLink>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={STRETCHED_LINK_CLASS}>
      {title}
    </a>
  );
}

function EntryAction({
  entry,
  locale,
  className,
  compact = false,
}: {
  entry: NewsEntry;
  locale: Locale;
  className: string;
  compact?: boolean;
}) {
  const t = STRINGS[locale];
  const labelClass = compact ? 'max-sm:sr-only' : undefined;
  if (entry.compare || entry.snapshot) {
    return (
      <span
        className={cn(
          'inline-flex w-fit items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium whitespace-nowrap text-foreground transition-colors group-hover:border-brand/60 group-hover:text-brand',
          className,
        )}
      >
        <ChartSpline aria-hidden="true" className="size-3.5" />
        <span className={labelClass}>
          {entry.compare ? (isBeforeAfter(entry) ? t.beforeAfter : t.compare) : t.snapshot}
        </span>
      </span>
    );
  }
  if (!newsEntryHref(entry)) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-muted-foreground group-hover:text-brand',
        className,
      )}
    >
      <span className={labelClass}>{t.open}</span>
      <ArrowRight
        aria-hidden="true"
        className="size-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5"
      />
    </span>
  );
}

const ROW_CLASS =
  'group relative transition-colors hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50';

/** One news entry as a row. The title link stretches over the whole row. */
export function NewsRow({
  entry,
  locale,
  headingAs,
  analyticsEvent,
  compact = false,
}: {
  entry: NewsEntry;
  locale: Locale;
  headingAs: 'h2' | 'h3';
  analyticsEvent?: string;
  /** One line per entry, without the summary. */
  compact?: boolean;
}) {
  const logos = newsLogos(entry);
  if (compact) {
    return (
      <article
        data-testid={`news-entry-${entry.id}`}
        className={cn(ROW_CLASS, 'flex items-center gap-3 px-4 py-2 sm:px-6')}
      >
        <NewsLogo {...logos} className="size-7 [&>img]:size-5" />
        <Heading
          as={headingAs}
          level="label"
          className="min-w-0 flex-1 truncate group-hover:text-brand"
        >
          <EntryTitle entry={entry} locale={locale} analyticsEvent={analyticsEvent} />
        </Heading>
        <time
          dateTime={entry.date}
          className="shrink-0 text-xs text-muted-foreground tabular-nums max-sm:hidden"
        >
          {formatBlogDate(entry.date, locale)}
        </time>
        {/* Fixed-width slot so dates line up across rows whatever the action label. */}
        <div className="flex shrink-0 sm:w-40">
          <EntryAction
            entry={entry}
            locale={locale}
            className="max-sm:px-2 sm:w-full sm:justify-center"
            compact
          />
        </div>
      </article>
    );
  }
  return (
    <article
      data-testid={`news-entry-${entry.id}`}
      className={cn(
        ROW_CLASS,
        'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-6',
      )}
    >
      <NewsLogo {...logos} className="sm:self-start" />
      <div className="contents sm:flex sm:min-w-0 sm:flex-col sm:gap-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <time dateTime={entry.date}>{formatBlogDate(entry.date, locale)}</time>
          <Badge variant="secondary">{NEWS_TAGS[entry.tag][locale]}</Badge>
        </p>
        <Heading
          as={headingAs}
          level="card"
          className="text-balance group-hover:text-brand max-sm:col-span-full max-sm:wrap-anywhere"
        >
          <EntryTitle entry={entry} locale={locale} analyticsEvent={analyticsEvent} />
        </Heading>
        <p className="text-sm leading-6 text-muted-foreground max-sm:col-span-full max-sm:wrap-anywhere">
          {entry[locale].summary}
        </p>
      </div>
      <EntryAction entry={entry} locale={locale} className="max-sm:col-span-full" />
    </article>
  );
}
