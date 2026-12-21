'use client';

import { ArrowUpRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { NewsLogo } from '@/components/news/news-logo';
import { isZhPathname, localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, newsEntryHref, NEWS_TAGS, type NewsTag } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import {
  extractNewsDelta,
  formatIsoDate,
  groupNewsByWeek,
} from '@/lib/redesign/weeks-curve-helpers';
import { cn } from '@/lib/shared/utils';
import { CompactProofMasthead } from './compact-proof-masthead';

const FILTER_TAGS: readonly ('all' | NewsTag)[] = [
  'all',
  'optimization',
  'new-accelerator',
  'new-model',
  'results',
  'feature',
  'article',
];

export function WeeksCurveNewsIndex({ locale }: { locale: Locale }) {
  const allEntries = useMemo(() => getAllNews(), []);
  const [activeTag, setActiveTag] = useState<'all' | NewsTag>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (activeTag !== 'all' && entry.tag !== activeTag) return false;
      if (!q) return true;
      return (
        entry[locale].title.toLowerCase().includes(q) ||
        entry[locale].summary.toLowerCase().includes(q) ||
        entry.date.includes(q)
      );
    });
  }, [activeTag, allEntries, locale, query]);

  const editions = useMemo(() => groupNewsByWeek(filtered, locale), [filtered, locale]);

  return (
    <main
      data-testid="uiv-news-index"
      className="container mx-auto flex max-w-5xl flex-col gap-5 px-3 py-4 lg:px-8"
    >
      <header className="flex flex-col gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="uiv-mono text-xs font-semibold uppercase text-primary">
              {locale === 'zh' ? '周度基准更新日志' : 'Weekly Benchmark Changelog'}
            </p>
            <h1 className="uiv-editorial-title mt-1 text-2xl text-foreground sm:text-3xl">
              {locale === 'zh' ? '每周曲线与硬件里程碑' : "The Week's Curve — Editions & Deltas"}
            </h1>
          </div>
          <a
            href="/news/feed.xml"
            className="uiv-mono rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            RSS Feed
          </a>
        </div>

        {/* Category filter shelf + search */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TAGS.map((tag) => {
              const active = activeTag === tag;
              const label =
                tag === 'all'
                  ? locale === 'zh'
                    ? `全部 (${allEntries.length})`
                    : `All (${allEntries.length})`
                  : NEWS_TAGS[tag][locale];
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(tag)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <label className="relative flex w-full items-center sm:w-60">
            <Search
              className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={locale === 'zh' ? '筛选芯片、模型或优化…' : 'Filter chip, model, delta…'}
              className="h-8 w-full rounded-md border border-border bg-card pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </label>
        </div>
      </header>

      {editions.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {locale === 'zh' ? '没有匹配的周度动态。' : 'No benchmark updates match your filter.'}
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {editions.map((edition) => (
            <section key={edition.weekId} className="flex flex-col gap-2">
              <div className="flex items-center justify-between border-b border-border pb-1.5">
                <h2 className="uiv-mono text-xs font-semibold uppercase text-foreground">
                  {edition.label}
                </h2>
                <span className="uiv-mono text-xs text-muted-foreground">
                  {locale === 'zh'
                    ? `${edition.entries.length} 项变更`
                    : `${edition.entries.length} ${edition.entries.length === 1 ? 'change' : 'changes'}`}
                </span>
              </div>

              <ol className="uiv-surface-card divide-y divide-border overflow-hidden">
                {edition.entries.map((entry) => {
                  const delta = extractNewsDelta(entry, locale);
                  const rawTarget = newsEntryHref(entry);
                  const targetHref =
                    rawTarget?.startsWith('/') && !isZhPathname(rawTarget)
                      ? localePath(rawTarget, locale)
                      : rawTarget;
                  const detailHref = localePath(`/news/${entry.id}`, locale);
                  return (
                    <li
                      key={entry.id}
                      id={entry.id}
                      className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <NewsLogo
                          {...newsLogos(entry)}
                          className="mt-0.5 size-8 shrink-0 [&>img]:size-5"
                        />
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <time dateTime={entry.date} className="uiv-mono text-muted-foreground">
                              {formatIsoDate(entry.date, locale)}
                            </time>
                            <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                              {NEWS_TAGS[entry.tag][locale]}
                            </span>
                            {delta && (
                              <span className="uiv-mono uiv-accent-pill rounded px-1.5 py-0.5 font-semibold">
                                {delta}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold leading-snug text-foreground sm:text-base">
                            <Link href={detailHref} className="hover:underline">
                              {entry[locale].title}
                            </Link>
                          </h3>
                          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                            {entry[locale].summary}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                        <Link
                          href={detailHref}
                          className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          {locale === 'zh' ? '阅读详情' : 'Read finding'}
                        </Link>
                        {targetHref && (
                          <Link
                            href={targetHref}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90"
                          >
                            {locale === 'zh' ? '打开对比' : 'Open comparison'}
                            <ArrowUpRight className="size-3.5" aria-hidden />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      <CompactProofMasthead locale={locale} />
    </main>
  );
}
