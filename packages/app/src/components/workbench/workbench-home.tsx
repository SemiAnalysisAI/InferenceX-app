'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import {
  InferenceProvider,
  useInferenceData,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import { track } from '@/lib/analytics/analytics';
import {
  getModelLabel,
  getScenarioLabel,
  type Model,
  type Scenario,
} from '@/lib/catalog/data-mappings';
import { metricLabel } from '@/lib/charts/chart-utils';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { DEFAULT_INFERENCE_MODEL_SLUG, getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { getInferenceModelBySlug } from '@/lib/routing/inference-model-slug';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';

import { ChangelogRows } from './changelog-rows';
import { FeaturedSeriesStyle, useFeaturedSeries } from './featured-series';
import { formatMetricValue, rankSeries, type RankedSeries } from './series-ranking';
import { ProofMasthead } from './workbench-chrome';
import { useUiv } from './use-uiv';
import { useWorkbenchContent } from './workbench-context';

const HOME_METRICS = ['y_tokensPerDollarH', 'y_tpPerGpu', 'y_tpPerMw'] as const;
type HomeMetric = (typeof HOME_METRICS)[number];
const MAX_SERIES = 5;

const STRINGS = {
  en: {
    live: 'Live',
    metrics: { y_tokensPerDollarH: 'Tokens per $', y_tpPerGpu: 'Per GPU', y_tpPerMw: 'Per MW' },
    metricGroup: 'Chart metric',
    ranked: 'Top systems on this chart',
    rankedNote: 'Best value each system reaches. Hover or tap a row to feature it.',
    lead: (leader: string, value: string, unit: string, ratio: string, next: string) =>
      `${leader} reaches ${value} ${unit}, ${ratio}x the next system, ${next}.`,
    leadSolo: (leader: string, value: string, unit: string) =>
      `${leader} reaches ${value} ${unit}.`,
    context: (model: string, scenario: string, n: number) =>
      `${model} · ${scenario} · ${n} leading systems`,
    open: 'Open in dashboard',
    loading: 'Loading the latest benchmark data…',
    changes: 'Recent changes',
    allChanges: 'All changes',
  },
  zh: {
    live: '实时',
    metrics: { y_tokensPerDollarH: '每美元 Token', y_tpPerGpu: '单 GPU', y_tpPerMw: '每兆瓦' },
    metricGroup: '图表指标',
    ranked: '本图表领先系统',
    rankedNote: '每个系统达到的最佳值。悬停或点按一行可突出显示。',
    lead: (leader: string, value: string, unit: string, ratio: string, next: string) =>
      `${leader} 达到 ${value}（${unit}），是第二名 ${next} 的 ${ratio} 倍。`,
    leadSolo: (leader: string, value: string, unit: string) =>
      `${leader} 达到 ${value}（${unit}）。`,
    context: (model: string, scenario: string, n: number) =>
      `${model} · ${scenario} · ${n} 个领先系统`,
    open: '在仪表板中打开',
    loading: '正在加载最新基准数据…',
    changes: '最近变化',
    allChanges: '全部变化',
  },
} as const;

const homeModel = getInferenceModelBySlug(DEFAULT_INFERENCE_MODEL_SLUG)?.model;

function useSeriesColor(rootRef: React.RefObject<HTMLElement | null>, hwKey: string | null) {
  const [color, setColor] = useState<string | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !hwKey) return;
    const read = () => {
      const path = root.querySelector<SVGPathElement>(`.roofline-path[data-hw-key="${hwKey}"]`);
      const stroke = path?.getAttribute('stroke') ?? (path ? getComputedStyle(path).stroke : null);
      setColor(stroke || null);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [rootRef, hwKey]);
  return color;
}

/** Reports the systems the chart's data ranks first, once the data has loaded. */
function RankProbe({ onRanked }: { onRanked: (keys: string[]) => void }) {
  const { graphs, loading } = useInferenceData();
  const data = graphs[0]?.data;
  useEffect(() => {
    if (loading || !data || data.length === 0) return;
    const ranked = rankSeries(data, graphs[0]?.model);
    if (ranked.length > 0) onRanked(ranked.slice(0, MAX_SERIES).map((entry) => entry.hwKey));
  }, [data, graphs, loading, onRanked]);
  return null;
}

function HomeChartPanel({ locale, metric }: { locale: Locale; metric: HomeMetric }) {
  const t = STRINGS[locale];
  const { graphs, loading } = useInferenceData();
  const { activeHwTypes } = useInferenceFilters();
  const graph = graphs[0];
  // Rank only what the chart draws: the provider can swap a requested system for a compatible one.
  const ranked = useMemo<RankedSeries[]>(
    () =>
      graph
        ? rankSeries(
            graph.data.filter((point) => activeHwTypes.has(String(point.hwKey))),
            graph.model,
          )
        : [],
    [graph, activeHwTypes],
  );
  const [hovered, setHovered] = useState<string | null>(null);
  const featured = hovered ?? ranked[0]?.hwKey ?? null;
  const chartRef = useRef<HTMLDivElement>(null);
  useFeaturedSeries(chartRef, featured);
  const featuredColor = useSeriesColor(chartRef, featured);

  const unit = graph ? metricLabel(graph.chartDefinition, metric, locale) : '';
  const [first, second] = ranked;
  const lead =
    first && second
      ? t.lead(
          first.label,
          formatMetricValue(first.best, locale),
          unit,
          (first.best / second.best).toFixed(2),
          second.label,
        )
      : first
        ? t.leadSolo(first.label, formatMetricValue(first.best, locale), unit)
        : null;
  const context = graph
    ? t.context(
        getModelLabel(graph.model as Model),
        getScenarioLabel(graph.sequence as Scenario, locale),
        Math.min(ranked.length, MAX_SERIES),
      )
    : null;

  return (
    <div className="wb-home-grid grid gap-4">
      <div className="wb-home-main min-w-0">
        <div className="mb-2 min-h-[3.25rem]">
          {context && <p className="wb-muted font-mono text-xs">{context}</p>}
          <h1
            data-testid="wb-home-lead"
            className="wb-lead text-lg leading-snug font-semibold text-balance sm:text-xl"
          >
            {lead ?? (loading ? t.loading : '')}
          </h1>
        </div>
        <div
          ref={chartRef}
          data-wb="home-chart"
          data-wb-feature-scope="home"
          className="wb-home-chart min-w-0"
        >
          <FeaturedSeriesStyle scope="home" hwKey={featured} />
          <InferenceChartDisplay embedded />
        </div>
      </div>
      <aside className="wb-home-side flex min-w-0 flex-col gap-4">
        <section
          data-testid="wb-ranked-legend"
          className="wb-panel wb-ranked rounded-xl border p-3"
        >
          <h2 className="text-sm font-semibold">{t.ranked}</h2>
          <p className="wb-muted mb-2 text-xs">{t.rankedNote}</p>
          <ol className="font-mono text-sm" onMouseLeave={() => setHovered(null)}>
            {ranked.slice(0, MAX_SERIES).map((entry, index) => {
              const active = entry.hwKey === featured;
              return (
                <li key={entry.hwKey}>
                  <button
                    type="button"
                    data-active={active || undefined}
                    onMouseEnter={() => setHovered(entry.hwKey)}
                    onFocus={() => setHovered(entry.hwKey)}
                    onClick={() => {
                      setHovered(entry.hwKey);
                      track('redesign_series_featured', { gpu: entry.hwKey, rank: index + 1 });
                    }}
                    className="wb-ranked-row grid w-full grid-cols-[1.25rem_0.375rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-1.5 py-1.5 text-left"
                  >
                    <span className="wb-muted tabular-nums">{index + 1}</span>
                    <span
                      aria-hidden
                      className="h-4 w-1.5 rounded-full"
                      style={{
                        background: active
                          ? (featuredColor ?? 'currentColor')
                          : 'var(--wb-series-muted)',
                      }}
                    />
                    <span className="truncate font-sans">{entry.label}</span>
                    <span className="tabular-nums">{formatMetricValue(entry.best, locale)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
        <ProofMasthead className="wb-home-proof" />
      </aside>
    </div>
  );
}

function HomeChart({ locale, metric }: { locale: Locale; metric: HomeMetric }) {
  const [top, setTop] = useState<string[] | null>(null);
  return (
    <EphemeralUrlStateContext.Provider value={true}>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider initialModel={homeModel}>
          {top === null ? (
            <InferenceProvider
              key={`${metric}-probe`}
              activeTab="inference"
              initialYAxisMetric={metric}
              autoSelectAllGpus
              minimalChrome
            >
              <RankProbe onRanked={setTop} />
              <div className="wb-home-skeleton grid gap-4">
                <p className="wb-muted text-sm">{STRINGS[locale].loading}</p>
                <div className="wb-panel h-[26rem] animate-pulse rounded-xl border" />
              </div>
            </InferenceProvider>
          ) : (
            <InferenceProvider
              key={`${metric}-${top.join(',')}`}
              activeTab="inference"
              initialYAxisMetric={metric}
              initialActiveHwTypes={top}
              minimalChrome
            >
              <HomeChartPanel locale={locale} metric={metric} />
            </InferenceProvider>
          )}
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </EphemeralUrlStateContext.Provider>
  );
}

/** Variant home: a live chart with the stated result, ranked systems, proof masthead and recent changes. */
export function WorkbenchHome({ locale }: { locale: Locale }) {
  const uiv = useUiv();
  const content = useWorkbenchContent();
  const [metric, setMetric] = useState<HomeMetric>('y_tokensPerDollarH');
  if (!uiv || !content) return null;
  const t = STRINGS[locale];
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  return (
    <section data-wb="home" data-testid="wb-home" className="wb-home flex flex-col gap-5">
      <div className="wb-home-bar flex flex-wrap items-center gap-2">
        <span className="wb-live inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-2xs font-semibold tracking-wide uppercase">
          <span aria-hidden className="wb-live-dot size-1.5 rounded-full" />
          {t.live}
        </span>
        <div
          role="tablist"
          aria-label={t.metricGroup}
          className="wb-tabs flex rounded-lg border p-0.5"
        >
          {HOME_METRICS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={metric === key}
              data-active={metric === key || undefined}
              onClick={() => {
                setMetric(key);
                track('redesign_home_metric_selected', { metric: key });
              }}
              className="wb-tab-button rounded-md px-3 py-1.5 text-sm font-medium"
            >
              {t.metrics[key]}
            </button>
          ))}
        </div>
        <Link
          href={dashboardHref}
          prefetch={false}
          className="wb-link ml-auto text-sm font-medium max-sm:hidden"
        >
          {t.open} →
        </Link>
      </div>
      <HomeChart key={metric} locale={locale} metric={metric} />
      <div className="wb-home-lower grid gap-4">
        <section className="wb-panel rounded-xl border p-3">
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">{t.changes}</h2>
            <Link href={content[locale].newsHref} prefetch={false} className="wb-link text-xs">
              {t.allChanges} →
            </Link>
          </div>
          <ChangelogRows items={content[locale].ticker.slice(0, 5)} compact />
        </section>
      </div>
    </section>
  );
}
