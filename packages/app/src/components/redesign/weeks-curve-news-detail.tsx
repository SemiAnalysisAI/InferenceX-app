'use client';

import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { NewsLogo } from '@/components/news/news-logo';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { NEWS_TAGS, type NewsEntry } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import {
  extractNewsDelta,
  formatIsoDate,
  groupNewsByWeek,
} from '@/lib/redesign/weeks-curve-helpers';
import { CompactProofMasthead } from './compact-proof-masthead';

interface WeeksCurveNewsDetailProps {
  entry: NewsEntry;
  locale: Locale;
  href?: string;
  caption: string;
  chartNode: ReactNode;
}

export function WeeksCurveNewsDetail({
  entry,
  locale,
  href,
  caption,
  chartNode,
}: WeeksCurveNewsDetailProps) {
  const { title, summary } = entry[locale];
  const edition = groupNewsByWeek([entry], locale)[0];
  const delta = extractNewsDelta(entry, locale);

  return (
    <main
      data-testid="uiv-news-detail"
      className="container mx-auto flex max-w-4xl flex-col gap-4 px-3 py-4 pb-10 lg:px-8"
    >
      <article className="flex min-w-0 flex-col gap-4">
        <header className="uiv-surface-card flex flex-col gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <Link
              href={`${localePath('/news', locale)}#${entry.id}`}
              className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              {locale === 'zh' ? '返回周度动态' : 'All weekly editions'}
            </Link>
            {edition && <span className="uiv-mono">{edition.label}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <NewsLogo {...newsLogos(entry)} className="size-7 [&>img]:size-5" />
            <span className="rounded bg-muted px-2 py-0.5 font-medium text-foreground">
              {NEWS_TAGS[entry.tag][locale]}
            </span>
            <time dateTime={entry.date} className="uiv-mono text-muted-foreground">
              {formatIsoDate(entry.date, locale)}
            </time>
            {delta && (
              <span className="uiv-mono uiv-accent-pill rounded px-2 py-0.5 font-semibold">
                {delta}
              </span>
            )}
          </div>

          <h1 className="uiv-editorial-title text-xl text-foreground sm:text-3xl">{title}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{summary}</p>
        </header>

        {/* Embedded real comparison chart + structured evidence caption */}
        <section className="uiv-surface-card uiv-chart-stage overflow-hidden">
          <div className="p-2.5 sm:p-4">{chartNode}</div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-2.5 text-xs">
            <p className="min-w-0 text-muted-foreground">{caption}</p>
            {href && (
              <a
                href={href}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:opacity-90"
              >
                {locale === 'zh' ? '在仪表板打开此对比' : 'Open published comparison'}
                <ArrowUpRight className="size-3.5" aria-hidden />
              </a>
            )}
          </div>
        </section>

        {/* Compact Dark Proof Masthead (Structural Change #6) */}
        <CompactProofMasthead locale={locale} />
      </article>
    </main>
  );
}
