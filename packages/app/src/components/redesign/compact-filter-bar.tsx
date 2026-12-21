'use client';

import { Layers, SlidersHorizontal, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  useInferenceActions,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import {
  getModelLabel,
  getPrecisionLabel,
  isModelVisible,
  MODEL_OPTIONS,
  type Precision,
} from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { replaceRouterPathname } from '@/lib/routing/client-navigation';
import { inferenceModelRouteForSelection } from '@/lib/routing/inference-model-slug';
import { cn } from '@/lib/shared/utils';

export const QUICK_METRICS = [
  { key: 'y_tokensPerDollarH', en: 'Tokens / $1 TCO', zh: 'Token / $1 TCO' },
  { key: 'y_tpPerGpu', en: 'Throughput / Chip', zh: '每芯片吞吐' },
  { key: 'y_tpPerMw', en: 'Tokens / MW', zh: '每兆瓦吞吐' },
] as const;

interface CompactFilterBarProps {
  curatedActive: boolean;
  totalSeries: number;
  visibleSeriesCount: number;
  onToggleCurated: () => void;
  drawerContent: ReactNode;
}

export function CompactFilterBar({
  curatedActive,
  totalSeries,
  visibleSeriesCount,
  onToggleCurated,
  drawerContent,
}: CompactFilterBarProps) {
  const locale = useLocale();
  const { selectedModel, selectedPrecisions } = useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { setSelectedModel, setSelectedYAxisMetric } = useInferenceActions();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const visibleModels = MODEL_OPTIONS.filter((model) => isModelVisible(model));

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const handleModelChange = (nextModel: (typeof MODEL_OPTIONS)[number]) => {
    setSelectedModel(nextModel);
    const nextPath = inferenceModelRouteForSelection(
      typeof window === 'undefined' ? '/infx/inference' : window.location.pathname,
      nextModel,
    );
    if (nextPath) replaceRouterPathname(nextPath);
  };

  const precisionText =
    selectedPrecisions.length > 0
      ? selectedPrecisions.map((p) => getPrecisionLabel(p as Precision)).join(' · ')
      : 'ALL';

  return (
    <>
      <div
        data-testid="uiv-compact-filter-bar"
        className="uiv-surface-card flex flex-nowrap items-center justify-between gap-1.5 px-2 py-1.5 sm:gap-2 sm:px-2.5"
      >
        {/* Left: Model select + Precision badge */}
        <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
          <label className="sr-only" htmlFor="uiv-compact-model-select">
            {locale === 'zh' ? '选择模型' : 'Model'}
          </label>
          <select
            id="uiv-compact-model-select"
            value={selectedModel}
            onChange={(event) =>
              handleModelChange(event.target.value as (typeof MODEL_OPTIONS)[number])
            }
            className="h-8 w-full min-w-0 truncate rounded-md border border-border bg-background px-1.5 text-xs font-semibold text-foreground sm:px-2 md:w-auto md:max-w-56 md:text-sm"
          >
            {visibleModels.map((model) => (
              <option key={model} value={model}>
                {getModelLabel(model)}
              </option>
            ))}
          </select>

          <span className="uiv-mono hidden rounded bg-muted px-2 py-1 text-xs font-medium text-muted-foreground sm:inline-flex">
            {precisionText}
          </span>
        </div>

        {/* Middle: Metric tabs (desktop) / Metric select (mobile) */}
        <div className="hidden items-center gap-1 rounded-md bg-muted p-0.5 md:flex" role="tablist">
          {QUICK_METRICS.map((metric) => {
            const active = selectedYAxisMetric === metric.key;
            return (
              <button
                key={metric.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedYAxisMetric(metric.key)}
                className={cn(
                  'rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap',
                  active
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {locale === 'zh' ? metric.zh : metric.en}
              </button>
            );
          })}
        </div>

        {/* Mobile compact metric picker */}
        <div className="flex shrink-0 items-center md:hidden">
          <label className="sr-only" htmlFor="uiv-compact-metric-select">
            {locale === 'zh' ? '选择指标' : 'Metric'}
          </label>
          <select
            id="uiv-compact-metric-select"
            value={
              QUICK_METRICS.some((m) => m.key === selectedYAxisMetric)
                ? selectedYAxisMetric
                : QUICK_METRICS[0].key
            }
            onChange={(event) => setSelectedYAxisMetric(event.target.value)}
            className="h-8 max-w-28 truncate rounded-md border border-border bg-background px-1.5 text-xs font-medium text-foreground"
          >
            {QUICK_METRICS.map((metric) => (
              <option key={metric.key} value={metric.key}>
                {locale === 'zh' ? metric.zh : metric.en}
              </option>
            ))}
          </select>
        </div>

        {/* Right: Top-5 / All toggle + Settings drawer / Mobile bottom sheet button */}
        <div className="flex shrink-0 items-center gap-1.5">
          {totalSeries > 5 && (
            <button
              type="button"
              onClick={onToggleCurated}
              data-testid="uiv-series-curation-toggle"
              className={cn(
                'hidden h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors lg:inline-flex',
                curatedActive
                  ? 'uiv-accent-pill'
                  : 'border-border bg-background text-foreground hover:bg-muted',
              )}
            >
              <Layers className="size-3.5" aria-hidden />
              {curatedActive
                ? locale === 'zh'
                  ? `精选前 ${visibleSeriesCount} / 共 ${totalSeries}`
                  : `Top ${visibleSeriesCount} of ${totalSeries}`
                : locale === 'zh'
                  ? `全部 ${totalSeries} 条`
                  : `All ${totalSeries} series`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            data-testid="uiv-settings-drawer-trigger"
            aria-expanded={drawerOpen}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <SlidersHorizontal className="size-3.5 text-primary" aria-hidden />
            <span>{locale === 'zh' ? '筛选与设置' : 'Settings'}</span>
          </button>
        </div>
      </div>

      {/* Closed by default: Desktop right slide-over Settings drawer + Mobile bottom sheet */}
      {drawerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            data-testid="uiv-settings-drawer"
            aria-label={locale === 'zh' ? '图表筛选与设置' : 'Chart settings and filters'}
            className="fixed inset-0 z-[90] flex items-end justify-end bg-black/55 backdrop-blur-[1px] md:items-stretch"
            onClick={() => setDrawerOpen(false)}
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="flex max-h-[84dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl md:h-full md:max-h-none md:w-[460px] md:max-w-[92vw] md:rounded-none md:border-t-0 md:border-l"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="size-4 text-primary" aria-hidden />
                  <h2 className="text-sm font-semibold text-foreground">
                    {locale === 'zh' ? '筛选、对比与运行设置' : 'Chart Filters & Settings'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  data-testid="uiv-settings-drawer-close"
                  aria-label={locale === 'zh' ? '关闭设置' : 'Close settings'}
                  className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              {totalSeries > 5 && (
                <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5">
                  <span className="text-xs font-medium text-foreground">
                    {locale === 'zh' ? '曲线密度' : 'Curve focus'}
                  </span>
                  <button
                    type="button"
                    onClick={onToggleCurated}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs font-medium',
                      curatedActive
                        ? 'uiv-accent-pill'
                        : 'border-border bg-background text-foreground',
                    )}
                  >
                    {curatedActive
                      ? locale === 'zh'
                        ? `显示全部 (${totalSeries})`
                        : `Show all ${totalSeries} series`
                      : locale === 'zh'
                        ? '恢复精选前 5'
                        : 'Focus top 5 series'}
                  </button>
                </div>
              )}

              <div className="uiv-drawer-controls grow overflow-y-auto p-4">{drawerContent}</div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
