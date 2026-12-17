import { ArrowRight, ChevronRight } from 'lucide-react';

import { NewsLogo } from '@/components/news/news-logo';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';

export const LANDING_ENTRIES = 5;

export const NEWS_LABELS = {
  en: { title: 'Latest News', all: 'All news' },
  zh: { title: '最新动态', all: '查看全部动态' },
} as const;

/** Render on the server so the idle dialog doesn't download the full news archive. */
export function NewsDialogFeed({ locale, prompt }: { locale: Locale; prompt: React.ReactNode }) {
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
        {prompt}
        <a
          href={path}
          data-testid="launch-modal-action"
          className="flex min-h-11 items-center justify-center gap-1 text-sm font-medium text-brand hover:underline md:min-h-8"
        >
          {NEWS_LABELS[locale].all}
          <ArrowRight aria-hidden="true" className="size-4" />
        </a>
      </div>
    </>
  );
}
