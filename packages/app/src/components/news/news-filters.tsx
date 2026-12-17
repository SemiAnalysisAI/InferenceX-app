'use client';

import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { NewsCalendar, type NewsCalendarData } from '@/components/news/news-calendar';
import { Button } from '@/components/ui/button';
import { MultiSelect } from '@/components/ui/multi-select';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { newsTimelineMonths } from '@/lib/news/news-calendar';
import { newsSelection } from '@/lib/news/news-selection';
import { notifyClientSearchChange } from '@/lib/routing/client-navigation';

// Keep the timeline out of the calendar's initial bundle and reserve its grid slot.
const NewsTimeline = lazy(() =>
  import('./news-timeline').then(({ NewsTimeline: Timeline }) => ({ default: Timeline })),
);

const STRINGS = {
  en: {
    all: 'All',
    engine: 'Engine',
    vendor: 'Accelerator Vendor',
    clear: 'Clear filters',
    none: 'No news matches these filters.',
  },
  zh: {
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
  children,
  listId,
  engines,
  vendors,
  calendar,
  locale,
}: {
  children?: React.ReactNode;
  listId: string;
  engines: readonly NewsFilterOption[];
  vendors: readonly NewsFilterOption[];
  calendar: NewsCalendarData;
  locale: Locale;
}) {
  const t = STRINGS[locale];
  const [selected, setSelected] = useState<Record<Facet, string[]>>({ engine: [], vendor: [] });
  const [visible, setVisible] = useState<Set<string>>();
  const months = useMemo(
    () => newsTimelineMonths(calendar.byDate, visible),
    [calendar.byDate, visible],
  );
  const pendingFragment = useRef('');
  // null reads the initial URL once; an empty string means the reader left the target.
  const timelineFragment = useRef<string | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      timelineFragment.current = window.location.hash;
      notifyClientSearchChange(window.location.href);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    // Only known options are kept: the values land in a CSS selector.
    const params = new URLSearchParams(window.location.search);
    const next = {
      engine: newsSelection(params, 'engine', engines),
      vendor: newsSelection(params, 'vendor', vendors),
    };
    pendingFragment.current =
      next.engine.length + next.vendor.length > 0 ? window.location.hash : '';
    setSelected(next);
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

  useLayoutEffect(() => {
    if (selected.engine.length + selected.vendor.length === 0) {
      setVisible(undefined);
      return;
    }
    const rows = document.querySelectorAll<HTMLElement>(`#${listId}>li`);
    const ids = new Set([...rows].filter((row) => row.offsetParent !== null).map((row) => row.id));
    const fragment = timelineFragment.current ?? window.location.hash;
    if (fragment && !ids.has(fragment.slice(1))) timelineFragment.current = '';
    setVisible(ids);
  }, [listId, selected, calendar.byDate]);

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

  const active = selected.engine.length + selected.vendor.length > 0;
  const revealEntry = (id: string) => {
    timelineFragment.current = `#${id}`;
    if (window.location.hash === timelineFragment.current)
      notifyClientSearchChange(window.location.href);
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
      <NewsCalendar {...calendar} locale={locale} onSelectEntry={revealEntry} />
      <div className="flex flex-col gap-3" data-testid="news-filters">
        <style>
          {hideRule(listId, 'engine', selected.engine) +
            hideRule(listId, 'vendor', selected.vendor)}
        </style>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,15rem)_auto] lg:flex lg:items-center lg:gap-5">
          {(['vendor', 'engine'] as const).map((facet) => (
            <div
              key={facet}
              className="grid min-w-0 gap-1.5 lg:grid-cols-[auto_15rem] lg:items-center lg:gap-2"
            >
              <span className="block text-sm text-muted-foreground">{t[facet]}</span>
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
              variant="ghost"
              size="xs"
              className="justify-self-start self-end lg:self-center"
              onClick={() => {
                update({ engine: [], vendor: [] });
                track('news_filters_cleared');
              }}
            >
              {t.clear}
            </Button>
          )}
        </div>
        {visible?.size === 0 && <p className="text-base text-muted-foreground">{t.none}</p>}
      </div>
      {children && (
        <div
          className={
            months.length === 0
              ? 'invisible h-0'
              : 'grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-5'
          }
        >
          {months.length > 0 && (
            <Suspense fallback={<div aria-hidden className="h-14 lg:h-0" />}>
              <NewsTimeline months={months} locale={locale} fragment={timelineFragment} />
            </Suspense>
          )}
          {children}
        </div>
      )}
    </>
  );
}
