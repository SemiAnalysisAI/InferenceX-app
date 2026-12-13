'use client';

import { Square, SquareCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import { NewsCalendar, type NewsCalendarData } from '@/components/news/news-calendar';
import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';

const STRINGS = {
  en: {
    engine: 'Engine',
    vendor: 'Accelerator vendor',
    clear: 'Clear filters',
    none: 'No news matches these filters.',
  },
  zh: {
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

function FilterGroup({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: readonly NewsFilterOption[];
  selected: readonly string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      {options.map((option) => {
        const pressed = selected.includes(option.value);
        return (
          <Button
            key={option.value}
            type="button"
            variant="outline"
            size="xs"
            aria-pressed={pressed}
            onClick={() => onToggle(option.value)}
            className="aria-pressed:bg-card aria-pressed:text-foreground dark:aria-pressed:bg-input/30"
          >
            {pressed ? <SquareCheck aria-hidden="true" /> : <Square aria-hidden="true" />}
            {option.label}
          </Button>
        );
      })}
    </div>
  );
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

  useEffect(() => {
    // Only known options are kept: the values land in a CSS selector.
    const params = new URLSearchParams(window.location.search);
    const pick = (facet: Facet, options: readonly NewsFilterOption[]) =>
      (params.get(facet) ?? '')
        .split(',')
        .filter((value) => options.some((option) => option.value === value));
    setSelected({ engine: pick('engine', engines), vendor: pick('vendor', vendors) });
  }, [engines, vendors]);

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
  };

  const toggle = (facet: Facet) => (value: string) => {
    const on = !selected[facet].includes(value);
    update({
      ...selected,
      [facet]: on ? [...selected[facet], value] : selected[facet].filter((v) => v !== value),
    });
    if (on) track('news_filter_selected', { facet, value });
  };

  const active = selected.engine.length + selected.vendor.length > 0;
  const revealEntry = (id: string) => {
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
        <FilterGroup
          label={t.engine}
          options={engines}
          selected={selected.engine}
          onToggle={toggle('engine')}
        />
        <FilterGroup
          label={t.vendor}
          options={vendors}
          selected={selected.vendor}
          onToggle={toggle('vendor')}
        />
        {active && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="self-start"
            onClick={() => update({ engine: [], vendor: [] })}
          >
            {t.clear}
          </Button>
        )}
        {empty && <p className="text-base text-muted-foreground">{t.none}</p>}
      </div>
    </>
  );
}
