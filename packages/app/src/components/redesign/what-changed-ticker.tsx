'use client';

import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { extractNewsDelta, formatIsoDate } from '@/lib/redesign/weeks-curve-helpers';
import { useUiVariant } from './use-ui-variant';

export function WhatChangedTicker({ locale }: { locale: Locale }) {
  const variant = useUiVariant();
  const entries = useMemo(() => getAllNews().slice(0, 6), []);
  const [index, setIndex] = useState(0);

  if (!variant || entries.length === 0) return null;

  const entry = entries[index % entries.length];
  const delta = extractNewsDelta(entry, locale);
  const entryHref = localePath(`/news/${entry.id}`, locale);
  const newsHref = localePath('/news', locale);

  return (
    <div
      data-testid="uiv-what-changed-ticker"
      className="uiv-ticker-bar w-full"
      role="region"
      aria-label={locale === 'zh' ? '近期基准更新' : 'Recent benchmark changes'}
    >
      <div className="container mx-auto flex h-8 items-center justify-between gap-2 px-3 text-xs lg:px-8">
        <div className="flex min-w-0 items-center gap-2 overflow-hidden">
          <span className="uiv-accent-pill shrink-0 rounded px-1.5 py-0.5 font-semibold uppercase">
            {locale === 'zh' ? '最新变更' : 'What changed'}
          </span>
          <time
            dateTime={entry.date}
            className="uiv-mono hidden shrink-0 text-muted-foreground sm:inline"
          >
            {formatIsoDate(entry.date, locale)}
          </time>
          {delta && (
            <span className="uiv-mono shrink-0 rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground">
              {delta}
            </span>
          )}
          <Link href={entryHref} className="truncate font-medium text-foreground hover:underline">
            {entry[locale].title}
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setIndex((prev) => (prev - 1 + entries.length) % entries.length)}
            aria-label={locale === 'zh' ? '上一条更新' : 'Previous update'}
            className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setIndex((prev) => (prev + 1) % entries.length)}
            aria-label={locale === 'zh' ? '下一条更新' : 'Next update'}
            className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className="size-3.5" aria-hidden />
          </button>
          <Link
            href={newsHref}
            className="ml-1 hidden items-center gap-1 font-medium text-muted-foreground hover:text-foreground sm:inline-flex"
          >
            {locale === 'zh' ? '更新日志' : 'Changelog'}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}
