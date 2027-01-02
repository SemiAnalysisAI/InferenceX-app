import { ArrowRight, ChartSpline } from 'lucide-react';

import { NewsEntryLink } from '@/components/news/news-entry-link';
import { NewsLogo } from '@/components/news/news-logo';
import { NewsResultLead, resultLead } from '@/components/news/news-result-lead';
import { Heading } from '@/components/ui/heading';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { NEWS_TAGS, type NewsEntry } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    open: 'View details',
    beforeAfter: 'Before vs after',
    compare: 'Compare',
    snapshot: 'Compare that day',
    benchmark: 'Open benchmark',
  },
  zh: {
    open: '查看详情',
    beforeAfter: '前后对比',
    compare: '对比',
    snapshot: '当日对比',
    benchmark: '查看基准测试',
  },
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
  headline,
}: {
  entry: NewsEntry;
  locale: Locale;
  analyticsEvent?: string;
  headline?: string;
}) {
  const title = entry[locale].title;
  const href = localePath(`/news/${entry.id}`, locale);
  // The archive tracks clicks through one delegated listener, with no per-row prefetch listeners.
  return analyticsEvent ? (
    <NewsEntryLink href={href} analyticsEvent={analyticsEvent} className={STRETCHED_LINK_CLASS}>
      {title}
    </NewsEntryLink>
  ) : (
    <a
      href={href}
      aria-label={headline ? `${STRINGS[locale].benchmark} — ${title}` : undefined}
      data-news-event="news_entry_clicked"
      data-news-entry={entry.id}
      className={STRETCHED_LINK_CLASS}
    >
      {headline ?? title}
      {headline && <span className="sr-only">{title.slice(headline.length)}</span>}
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
          'inline-flex w-fit items-center gap-1.5 font-medium whitespace-nowrap',
          compact
            ? 'rounded-md border border-border px-3 py-1.5 text-xs text-foreground transition-colors group-hover:border-brand/60 group-hover:text-brand'
            : 'text-sm text-brand group-hover:underline',
          className,
        )}
      >
        <ChartSpline aria-hidden="true" className={compact ? 'size-3.5' : 'size-4'} />
        <span className={labelClass}>
          {entry.compare ? (isBeforeAfter(entry) ? t.beforeAfter : t.compare) : t.snapshot}
        </span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-medium whitespace-nowrap text-muted-foreground group-hover:text-brand',
        compact ? 'text-xs' : 'text-sm',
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
  lead = false,
}: {
  entry: NewsEntry;
  locale: Locale;
  headingAs: 'h2' | 'h3';
  analyticsEvent?: string;
  /** Title and date without the summary. */
  compact?: boolean;
  lead?: boolean;
}) {
  const logos = newsLogos(entry);
  if (compact) {
    return (
      <article
        data-testid={`news-entry-${entry.id}`}
        className={cn(ROW_CLASS, 'flex items-center gap-3 px-4 py-2 sm:px-6')}
      >
        <NewsLogo {...logos} className="size-7 [&>img]:size-5" />
        <Heading as={headingAs} level="label" className="min-w-0 flex-1 group-hover:text-brand">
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
  const readings = lead ? resultLead(entry, locale) : null;
  const { summary } = entry[locale];
  return (
    <article
      data-testid={`news-entry-${entry.id}`}
      className={cn(
        ROW_CLASS,
        'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring lg:py-6',
        lead && 'gap-y-3 pb-6 lg:pt-0',
      )}
    >
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground sm:text-sm',
          lead && 'col-span-full',
        )}
      >
        <time dateTime={entry.date} className="font-medium tabular-nums">
          {formatBlogDate(entry.date, locale)}
        </time>
        <span className="inline-flex items-center gap-2.5">
          <NewsLogo {...logos} className="size-6 bg-transparent ring-0 [&>img]:size-5" />
          <span>
            {readings && 'AgentX · '}
            {NEWS_TAGS[entry.tag][locale]}
          </span>
        </span>
      </div>
      <div className="col-span-full min-w-0 wrap-anywhere">
        <Heading
          as={headingAs}
          level="card"
          className={cn(
            'text-pretty group-hover:text-brand',
            lead
              ? 'text-2xl leading-tight text-balance sm:text-3xl'
              : 'text-lg leading-snug sm:text-xl',
          )}
        >
          <EntryTitle
            entry={entry}
            locale={locale}
            analyticsEvent={analyticsEvent}
            headline={readings?.headline}
          />
        </Heading>
        {readings && (
          // The complete headline and original summary are already exposed to screen readers.
          <div aria-hidden="true" className="mt-4 mb-3 sm:mt-5 sm:mb-4">
            <NewsResultLead data={readings} locale={locale} />
          </div>
        )}
        {summary && (
          <p className="mt-1.5 text-sm leading-6 text-pretty text-muted-foreground sm:text-base">
            {readings && (
              <span className="sr-only">{summary.slice(0, -readings.method.length)}</span>
            )}
            {readings?.method ?? summary}
          </p>
        )}
      </div>
      {readings ? (
        <span
          aria-hidden="true"
          className="col-span-full inline-flex min-h-11 items-center gap-3 justify-self-start rounded-[0.625rem] bg-primary px-4 text-sm font-medium text-primary-foreground group-hover:bg-primary/90"
        >
          {STRINGS[locale].benchmark}
          <ArrowRight
            aria-hidden
            className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
          />
        </span>
      ) : (
        <EntryAction
          entry={entry}
          locale={locale}
          className={cn(
            'underline-offset-4',
            lead
              ? 'col-span-full min-h-8 justify-self-start text-brand'
              : 'col-start-2 row-start-1 justify-self-end max-sm:[&>span]:sr-only',
          )}
        />
      )}
    </article>
  );
}
