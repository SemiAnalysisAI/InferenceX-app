'use client';

import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import type { WorkbenchNewsItem } from '@/lib/redesign/site-content';
import { cn } from '@/lib/shared/utils';

import { ChangelogRows } from './changelog-rows';
import { useUiv } from './use-uiv';

const STRINGS = {
  en: {
    all: 'All',
    filter: 'Filter changes',
    changelog: 'Changelog',
    count: (n: number) => `${n} changes`,
    open: 'Open the exact comparison',
    newer: 'Newer',
    older: 'Older',
  },
  zh: {
    all: '全部',
    filter: '筛选变化',
    changelog: '变化日志',
    count: (n: number) => `${n} 条变化`,
    open: '打开对应的对比视图',
    newer: '较新',
    older: '较早',
  },
} as const;

const monthLabel = (date: string, locale: 'en' | 'zh') =>
  new Date(`${date.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString(
    locale === 'zh' ? 'zh-CN' : 'en-US',
    { year: 'numeric', month: 'long', timeZone: 'UTC' },
  );

/** Variant news index: a dated changelog grouped by month, with tag filters and delta badges. */
export function WorkbenchNewsChangelog({ items }: { items: readonly WorkbenchNewsItem[] }) {
  const uiv = useUiv();
  const locale = useLocale();
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => [...new Set(items.map((item) => item.tag))], [items]);
  const months = useMemo(() => {
    const shown = tag ? items.filter((item) => item.tag === tag) : items;
    const groups = new Map<string, WorkbenchNewsItem[]>();
    for (const item of shown) {
      const key = item.date.slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()];
  }, [items, tag]);
  if (!uiv) return null;
  const t = STRINGS[locale];
  const total = months.reduce((sum, [, rows]) => sum + rows.length, 0);
  return (
    <section
      data-wb="news-changelog"
      data-testid="wb-news-changelog"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t.filter}>
        {[null, ...tags].map((value) => (
          <button
            key={value ?? 'all'}
            type="button"
            aria-pressed={tag === value}
            data-active={tag === value || undefined}
            onClick={() => {
              setTag(value);
              track('redesign_news_filtered', { tag: value ?? 'all' });
            }}
            className="wb-chip rounded-full border px-3 py-1 text-xs font-medium"
          >
            {value ?? t.all}
          </button>
        ))}
        <span className="wb-muted ml-auto font-mono text-xs">{t.count(total)}</span>
      </div>
      {months.map(([month, rows]) => (
        <div key={month} className="wb-panel rounded-xl border px-3">
          <h2 className="wb-month sticky top-14 z-10 -mx-3 border-b px-3 py-2 font-mono text-xs font-semibold tracking-wide uppercase">
            {monthLabel(`${month}-01`, locale)}
          </h2>
          <ChangelogRows items={rows} />
        </div>
      ))}
    </section>
  );
}

/** Variant news detail: a changelog bar with the delta, the exact comparison and neighbors. */
export function WorkbenchNewsBar({
  item,
  backHref,
  newer,
  older,
}: {
  item: WorkbenchNewsItem;
  backHref: string;
  newer: WorkbenchNewsItem | null;
  older: WorkbenchNewsItem | null;
}) {
  const uiv = useUiv();
  const locale = useLocale();
  if (!uiv) return null;
  const t = STRINGS[locale];
  return (
    <div
      data-wb="news-bar"
      data-testid="wb-news-bar"
      className="wb-panel flex flex-col gap-2 rounded-xl border p-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <Link
          href={backHref}
          prefetch={false}
          className="wb-link inline-flex items-center gap-1 font-medium"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {t.changelog}
        </Link>
        <time dateTime={item.date} className="font-mono tabular-nums">
          {item.date}
        </time>
        <span className="wb-tag">{item.tag}</span>
        {item.delta && <span className="wb-delta font-mono">{item.delta}</span>}
        <span className="ml-auto flex items-center gap-1">
          <NeighborLink item={newer} label={t.newer} dir="newer" />
          <NeighborLink item={older} label={t.older} dir="older" />
        </span>
      </div>
      {item.evidenceHref && (
        <Link
          href={item.evidenceHref}
          prefetch={false}
          className="wb-settings-button inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-lg px-3 text-sm font-semibold"
          onClick={() =>
            track('redesign_change_clicked', { news_id: item.id, target: 'comparison' })
          }
        >
          {t.open}
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

function NeighborLink({
  item,
  label,
  dir,
}: {
  item: WorkbenchNewsItem | null;
  label: string;
  dir: 'newer' | 'older';
}) {
  const Icon = dir === 'newer' ? ChevronLeft : ChevronRight;
  if (!item) {
    return (
      <span
        aria-disabled
        className="wb-muted inline-flex min-h-8 items-center gap-0.5 px-1.5 opacity-50"
      >
        {dir === 'newer' && <Icon className="size-3.5" aria-hidden />}
        {label}
        {dir === 'older' && <Icon className="size-3.5" aria-hidden />}
      </span>
    );
  }
  return (
    <Link
      href={item.href}
      prefetch={false}
      title={item.title}
      className={cn('wb-prov-action inline-flex min-h-8 items-center gap-0.5 rounded-md px-1.5')}
    >
      {dir === 'newer' && <Icon className="size-3.5" aria-hidden />}
      {label}
      {dir === 'older' && <Icon className="size-3.5" aria-hidden />}
    </Link>
  );
}
