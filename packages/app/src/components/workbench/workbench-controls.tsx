'use client';

import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { track } from '@/lib/analytics/analytics';
import {
  getModelLabel,
  getPrecisionLabel,
  getScenarioLabel,
  type Precision,
} from '@/lib/catalog/data-mappings';
import { metricLabel } from '@/lib/charts/chart-utils';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

import { CuratedSeriesToggle, DashboardFeature, useCuratedSeries } from './workbench-curation';

const BAR_METRICS = ['y_tokensPerDollarH', 'y_tpPerGpu', 'y_tpPerMw'] as const;

const STRINGS = {
  en: {
    filters: 'Chart filters',
    model: 'Model',
    workload: 'Workload',
    precision: 'Precision',
    run: 'Run',
    latest: 'Latest',
    metric: 'Metric',
    settings: 'Settings',
    settingsTitle: 'Chart settings',
    close: 'Close settings',
    metrics: { y_tokensPerDollarH: 'Tokens per $', y_tpPerGpu: 'Per GPU', y_tpPerMw: 'Per MW' },
  },
  zh: {
    filters: '图表筛选',
    model: '模型',
    workload: '负载',
    precision: '精度',
    run: '运行',
    latest: '最新',
    metric: '指标',
    settings: '设置',
    settingsTitle: '图表设置',
    close: '关闭设置',
    metrics: { y_tokensPerDollarH: '每美元 Token', y_tpPerGpu: '单 GPU', y_tpPerMw: '每兆瓦' },
  },
} as const;

/**
 * Variant dashboard controls: one compact filter bar above the chart, and the full original
 * control card kept mounted in a Settings drawer (right side on desktop, bottom sheet on phones)
 * so every option and its state still work.
 */
export function WorkbenchControls({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { graphs } = useInferenceData();
  const { selectedModel, selectedScenario, selectedPrecisions, selectedRunDate } =
    useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { setSelectedYAxisMetric } = useInferenceActions();
  const [open, setOpen] = useState(false);
  const curated = useCuratedSeries();
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A select or popover inside the drawer closes first.
      if (document.querySelector('[data-radix-popper-content-wrapper]')) return;
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const openDrawer = (source: string) => {
    setOpen(true);
    track('redesign_settings_opened', { source });
  };

  const definition = graphs[0]?.chartDefinition;
  const otherMetric = !(BAR_METRICS as readonly string[]).includes(selectedYAxisMetric);
  const pills: [string, string][] = [
    [t.model, getModelLabel(selectedModel)],
    [t.workload, getScenarioLabel(selectedScenario, locale)],
    [t.precision, selectedPrecisions.map((p) => getPrecisionLabel(p as Precision)).join(', ')],
    [t.run, selectedRunDate || t.latest],
  ];

  return (
    <>
      <DashboardFeature hwKey={curated.featured} />
      <section
        data-wb="filter-bar"
        data-testid="wb-filter-bar"
        aria-label={t.filters}
        className="wb-filter-bar relative z-20 flex items-center gap-2 rounded-xl border px-2 py-1.5"
      >
        <div className="wb-filter-pills flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          {pills.map(([label, value], index) => (
            <button
              key={label}
              type="button"
              onClick={() => openDrawer(label)}
              className={cn(
                'wb-pill flex min-w-0 shrink items-baseline gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-sm',
                index > 0 && 'max-md:hidden',
                index > 1 && 'max-xl:hidden',
              )}
            >
              <span className="wb-muted shrink-0 text-2xs max-sm:hidden">{label}</span>
              <span className="truncate font-medium">{value}</span>
            </button>
          ))}
        </div>
        <div
          role="tablist"
          aria-label={t.metric}
          className="wb-tabs hidden shrink-0 rounded-lg border p-0.5 sm:flex"
        >
          {BAR_METRICS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selectedYAxisMetric === key}
              data-active={selectedYAxisMetric === key || undefined}
              onClick={() => {
                setSelectedYAxisMetric(key);
                track('redesign_metric_selected', { metric: key, placement: 'filter_bar' });
              }}
              className="wb-tab-button rounded-md px-2.5 py-1 text-sm font-medium whitespace-nowrap"
            >
              {t.metrics[key]}
            </button>
          ))}
          {otherMetric && definition && (
            <span
              data-active
              className="wb-tab-button max-w-[12rem] truncate rounded-md px-2.5 py-1 text-sm font-medium"
            >
              {metricLabel(definition, selectedYAxisMetric, locale)}
            </span>
          )}
        </div>
        <CuratedSeriesToggle curated={curated} />
        <button
          ref={triggerRef}
          type="button"
          data-testid="wb-settings-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => (open ? setOpen(false) : openDrawer('settings'))}
          className="wb-settings-button flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold"
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {t.settings}
        </button>
      </section>
      {open && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          data-testid="wb-settings-backdrop"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[44] cursor-default bg-black/40"
        />
      )}
      <div
        id={panelId}
        role="dialog"
        aria-modal={open || undefined}
        aria-label={t.settingsTitle}
        data-testid="wb-settings-drawer"
        data-open={open || undefined}
        inert={!open}
        className="wb-drawer fixed z-[45] flex flex-col"
      >
        <div className="wb-drawer-head flex shrink-0 items-center justify-between border-b px-4 py-2">
          <span
            aria-hidden
            className="wb-drawer-grip absolute top-1.5 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full lg:hidden"
          />
          <p className="text-sm font-semibold">{t.settingsTitle}</p>
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              setOpen(false);
              triggerRef.current?.focus({ preventScroll: true });
            }}
            aria-label={t.close}
            className="wb-icon-button flex size-9 items-center justify-center rounded-full"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="wb-drawer-body min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
          {children}
        </div>
      </div>
    </>
  );
}
