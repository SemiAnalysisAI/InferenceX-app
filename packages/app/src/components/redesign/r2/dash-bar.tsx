'use client';

import { Settings2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useInferenceFilters } from '@/components/inference/InferenceContext';
import type { Locale } from '@/lib/i18n/i18n';

import { LeaderboardCurator } from './curator';
import { useCuratedSeries } from './curated-store';
import { MetricTabs } from './metric-tabs';
import { ProvenanceRow } from './provenance';
import { RankStrip } from './rank-strip';
import { ResultLine } from './result-line';
import { useVariant } from './use-variant';

const STRINGS = {
  en: {
    settings: 'Settings',
    close: 'Close settings',
    scenario: 'Scenario',
    precision: 'Precision',
    series: 'series',
    filters: 'Filters',
  },
  zh: {
    settings: '设置',
    close: '关闭设置',
    scenario: '场景',
    precision: '精度',
    series: '条曲线',
    filters: '筛选',
  },
} as const;

/**
 * One compact filter bar instead of four fieldsets: what is drawn, which metric, and one Settings
 * button. The shipped config panel becomes the Settings drawer on desktop and a bottom sheet on
 * mobile; the controls themselves are untouched.
 */
export function DashChrome({ locale }: { locale: Locale }) {
  const variant = useVariant();
  const active = variant === '1' || variant === '2' || variant === '3';
  const t = STRINGS[locale];
  const filters = useInferenceFilters();
  const { drawn, total } = useCuratedSeries();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (open) root.dataset.r2Drawer = 'open';
    else delete root.dataset.r2Drawer;
    return () => {
      delete root.dataset.r2Drawer;
    };
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!active) return <LeaderboardCurator />;

  return (
    <div data-r2="dash">
      <LeaderboardCurator />
      <div data-r2="filterbar" data-open={open || undefined}>
        <div data-r2="filterbar-main">
          <span data-r2="filterbar-model">{filters.selectedModel}</span>
          <span data-r2="filterbar-chip" title={t.scenario}>
            {filters.selectedScenario}
          </span>
          <span data-r2="filterbar-chip" title={t.precision}>
            {filters.selectedPrecisions.join(' + ') || '—'}
          </span>
          <span data-r2="filterbar-chip" title={t.filters}>
            {drawn}/{total} {t.series}
          </span>
        </div>
        <MetricTabs locale={locale} />
        <button type="button" data-r2="settings-button" aria-expanded={open} onClick={toggle}>
          <Settings2 aria-hidden className="size-4" />
          <span>{t.settings}</span>
        </button>
      </div>
      <ResultLine locale={locale} />
      <RankStrip locale={locale} limit={5} compact />
      <button
        type="button"
        data-r2="drawer-backdrop"
        data-open={open || undefined}
        aria-label={t.close}
        tabIndex={-1}
        onClick={() => setOpen(false)}
      />
      <button
        type="button"
        data-r2="drawer-close"
        data-open={open || undefined}
        aria-label={t.close}
        onClick={() => setOpen(false)}
      >
        <X aria-hidden className="size-4" />
        <span>{t.close}</span>
      </button>
    </div>
  );
}

/** Provenance and the series switch, under the chart. */
export function DashFoot({ locale }: { locale: Locale }) {
  const variant = useVariant();
  const active = variant === '1' || variant === '2' || variant === '3';
  if (!active) return null;
  return <ProvenanceRow locale={locale} />;
}
