'use client';

import { CalendarDays, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { NewsCalendar, type NewsCalendarData } from '@/components/news/news-calendar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { MultiSelect } from '@/components/ui/multi-select';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { addMonths } from '@/lib/news/news-calendar';
import { newsSelection } from '@/lib/news/news-selection';
import { notifyClientSearchChange } from '@/lib/routing/client-navigation';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    dates: 'By date',
    activity: 'News updates per month',
    filters: 'Filters',
    all: 'All',
    engine: 'Engine',
    vendor: 'Accelerator Vendor',
    clear: 'Clear filters',
    none: 'No news matches these filters.',
  },
  zh: {
    dates: '按日期',
    activity: '每月动态数量',
    filters: '筛选',
    all: '全部',
    engine: '推理引擎',
    vendor: '加速器厂商',
    clear: '清除筛选',
    none: '没有符合筛选条件的动态。',
  },
} as const;

export interface NewsFilterOption {
  value: string;
  label: string;
}

type Facet = 'engine' | 'vendor';
type Panel = 'calendar' | 'filters';

/** One bar per archive month, including gaps. The rightmost bar is the latest month. */
function ArchiveActivity({ calendar }: { calendar: NewsCalendarData }) {
  const totals = new Map<string, number>();
  for (const [date, items] of Object.entries(calendar.byDate)) {
    const month = date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + items.length);
  }
  const counts: number[] = [];
  for (let month = calendar.first; month <= calendar.last; month = addMonths(month, 1)) {
    counts.push(totals.get(month) ?? 0);
  }
  const max = Math.max(1, ...counts);
  return (
    <svg
      aria-hidden="true"
      data-testid="news-monthly-activity"
      viewBox={`0 0 ${counts.length * 6} 24`}
      preserveAspectRatio="none"
      className="h-6! w-full! min-w-0 shrink! text-brand"
    >
      {counts.map((count, index) => {
        const height = (count / max) * 24;
        return (
          <rect
            key={index}
            x={index * 6}
            y={24 - height}
            width={4}
            height={height}
            rx={1}
            fill="currentColor"
            opacity={0.35 + (count / max) * 0.65}
          />
        );
      })}
    </svg>
  );
}

const ATTRIBUTE: Record<Facet, string> = { engine: 'data-engines', vendor: 'data-vendors' };

/** Matches rows that feature none of the selected values of a facet. */
function missingSelector(facet: Facet, values: readonly string[]): string {
  return values.map((value) => `:not([${ATTRIBUTE[facet]}~="${value}"])`).join('');
}

function hideRule(listId: string, facet: Facet, values: readonly string[]): string {
  return values.length === 0 ? '' : `#${listId}>li${missingSelector(facet, values)}{display:none}`;
}

/**
 * Multi-select engine and accelerator vendor filters for the news list `listId`. Rows carry the
 * values they feature in `data-engines` and `data-vendors`; the selection lives in the URL
 * (`?engine=vllm,sglang&vendor=nvidia`) so a filtered list can be shared.
 */
export function NewsFilters({
  listId,
  engines,
  vendors,
  calendar,
  locale,
}: {
  listId: string;
  engines: readonly NewsFilterOption[];
  vendors: readonly NewsFilterOption[];
  calendar: NewsCalendarData;
  locale: Locale;
}) {
  const t = STRINGS[locale];
  const [selected, setSelected] = useState<Record<Facet, string[]>>({ engine: [], vendor: [] });
  const [empty, setEmpty] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const pendingFragment = useRef('');
  const toggle = (name: Panel) => {
    const enabled = panel !== name;
    setPanel(enabled ? name : null);
    track('news_archive_panel_toggled', { panel: name, enabled });
  };

  useEffect(() => {
    const onHashChange = () => notifyClientSearchChange(window.location.href);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    // Only known options are kept: the values land in a CSS selector.
    const fromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      return {
        engine: newsSelection(params, 'engine', engines),
        vendor: newsSelection(params, 'vendor', vendors),
      };
    };
    const next = fromUrl();
    pendingFragment.current =
      next.engine.length + next.vendor.length > 0 ? window.location.hash : '';
    setSelected(next);
    // Calendar days push fragment entries that keep the page mounted, so Back can restore a filter.
    const onPopState = () => setSelected(fromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [engines, vendors]);

  useLayoutEffect(() => {
    // Native fragment navigation can run before the URL filters hide preceding rows.
    // Only realign the initial selection, never a subsequent in-page filter change.
    if (selected.engine.length + selected.vendor.length === 0) return;
    const hash = pendingFragment.current;
    pendingFragment.current = '';
    if (hash !== window.location.hash || !/^#[\w.-]+$/.test(hash)) return;
    const entry = document.querySelector<HTMLElement>(`#${listId}>li[id="${hash.slice(1)}"]`);
    if (entry && entry.offsetParent !== null) {
      entry.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [listId, selected]);

  useEffect(() => {
    const rows = document.querySelectorAll<HTMLElement>(`#${listId}>li`);
    setEmpty(rows.length > 0 && [...rows].every((row) => row.offsetParent === null));
  }, [listId, selected]);

  const update = (next: Record<Facet, string[]>) => {
    setSelected(next);
    const url = new URL(window.location.href);
    for (const facet of ['engine', 'vendor'] as const) {
      if (next[facet].length > 0) url.searchParams.set(facet, next[facet].join(','));
      else url.searchParams.delete(facet);
    }
    window.history.replaceState(window.history.state, '', url);
    notifyClientSearchChange(url.href);
  };

  const change = (facet: Facet, values: string[]) => {
    // MultiSelect defers changes, but the next pick or calendar click needs the current filters.
    flushSync(() => update({ ...selected, [facet]: values }));
    for (const value of values) {
      if (!selected[facet].includes(value)) track('news_filter_selected', { facet, value });
    }
    for (const value of selected[facet]) {
      if (!values.includes(value)) track('news_filter_deselected', { facet, value });
    }
  };

  const selectedCount = selected.engine.length + selected.vendor.length;
  const active = selectedCount > 0;
  const revealEntry = (id: string) => {
    // Let the browser resolve the native fragment after the calendar has folded away.
    if (panel) flushSync(() => setPanel(null));
    if (!active) return;
    const row = document.querySelector(`#${listId}>li[id="${id}"]`);
    if (!row) return;
    const next = { ...selected };
    for (const facet of ['engine', 'vendor'] as const) {
      const missing = missingSelector(facet, selected[facet]);
      if (missing && row.matches(missing)) next[facet] = [];
    }
    // Remove only the rules hiding this entry before the browser follows the fragment.
    if (next.engine !== selected.engine || next.vendor !== selected.vendor) {
      flushSync(() => update(next));
    }
  };

  return (
    <>
      <aside
        className="row-start-2 flex min-w-0 flex-col gap-3 border-b border-border pb-3 lg:col-start-2 lg:row-start-3 lg:gap-5 lg:border-b-0 lg:border-l lg:pl-5"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !panel) return;
          if (event.currentTarget.querySelector('[role="combobox"][aria-expanded="true"]')) return;
          const button = event.currentTarget.querySelector<HTMLButtonElement>(
            `[aria-controls="${listId}-${panel}"]`,
          );
          if (!button?.offsetWidth) return;
          toggle(panel);
          button.focus();
        }}
      >
        <style>
          {hideRule(listId, 'engine', selected.engine) +
            hideRule(listId, 'vendor', selected.vendor)}
        </style>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 lg:hidden">
          <Button
            type="button"
            variant="outline"
            data-testid="news-calendar-trigger"
            aria-expanded={panel === 'calendar'}
            aria-controls={`${listId}-calendar`}
            title={t.activity}
            className="min-h-11 min-w-0 justify-between rounded-lg shadow-none aria-expanded:border-brand aria-expanded:bg-accent"
            onClick={() => toggle('calendar')}
          >
            <CalendarDays aria-hidden className="size-4" />
            {t.dates}
            <span className="min-w-0 flex-1 px-1">
              <ArchiveActivity calendar={calendar} />
            </span>
            <ChevronDown
              aria-hidden
              className={cn('size-4', panel === 'calendar' && 'rotate-180')}
            />
          </Button>
          <Button
            type="button"
            variant="outline"
            data-testid="news-filters-trigger"
            aria-expanded={panel === 'filters'}
            aria-controls={`${listId}-filters`}
            className="min-h-11 rounded-lg shadow-none aria-expanded:border-brand aria-expanded:bg-accent"
            onClick={() => toggle('filters')}
          >
            <SlidersHorizontal aria-hidden className="size-4" />
            {t.filters}
            {active && (
              <span className="font-semibold text-brand tabular-nums">{selectedCount}</span>
            )}
          </Button>
        </div>
        <div
          id={`${listId}-filters`}
          data-testid="news-filters"
          className={cn(
            'grid grid-cols-2 items-start gap-x-3 gap-y-1 lg:grid-cols-1 lg:gap-y-3',
            panel !== 'filters' && 'max-lg:hidden',
          )}
        >
          {(['vendor', 'engine'] as const).map((facet) => (
            <div key={facet} className="grid min-w-0 gap-1">
              <span className="text-xs font-medium text-muted-foreground lg:text-sm">
                {t[facet]}
              </span>
              <MultiSelect
                ariaLabel={t[facet]}
                options={[...(facet === 'engine' ? engines : vendors)]}
                value={selected[facet]}
                onChange={(values) => change(facet, values)}
                placeholder={t.all}
                searchable={false}
                closeOnSelect={false}
                showClearAll={false}
                plainSelectedText
                wrapSelectedChips
                className="text-left [&_[title]]:wrap-anywhere [&_[title]]:whitespace-normal"
                contentClassName={
                  facet === 'engine'
                    ? 'max-sm:right-0 max-sm:min-w-48 max-sm:max-h-[40dvh]'
                    : 'max-sm:left-0 max-sm:min-w-48 max-sm:max-h-[40dvh]'
                }
              />
            </div>
          ))}
          {active && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="justify-self-start self-end px-0 lg:self-center"
              onClick={() => {
                update({ engine: [], vendor: [] });
                track('news_filters_cleared');
              }}
            >
              {t.clear}
            </Button>
          )}
        </div>
        <div
          id={`${listId}-calendar`}
          className={panel === 'calendar' ? undefined : 'max-lg:hidden'}
        >
          <NewsCalendar {...calendar} locale={locale} onSelectEntry={revealEntry} />
        </div>
      </aside>
      {empty && (
        <EmptyState bare role="status" className="row-start-3 py-8 lg:col-start-1">
          {t.none}
        </EmptyState>
      )}
    </>
  );
}
