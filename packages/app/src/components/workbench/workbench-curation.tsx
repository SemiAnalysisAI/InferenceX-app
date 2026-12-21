'use client';

import { Layers } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { track } from '@/lib/analytics/analytics';
import type { ParetoDirection } from '@/lib/charts/chart-utils';
import { useLocale } from '@/lib/i18n/use-locale';

import { FeaturedSeriesStyle, useFeaturedSeries } from './featured-series';
import { rankSeries } from './series-ranking';

/** Series the curated default keeps, the same cap as the home chart. */
export const CURATED_SERIES = 5;

const STRINGS = {
  en: {
    all: (n: number) => `All series (${n})`,
    top: (n: number) => `Top ${n}`,
    showAll: 'Show every series on this chart',
    showTop: 'Show only the leading series',
  },
  zh: {
    all: (n: number) => `全部曲线（${n}）`,
    top: (n: number) => `前 ${n}`,
    showAll: '显示此图表的全部曲线',
    showTop: '只显示领先的曲线',
  },
} as const;

type Mode = 'curated' | 'all';

interface Snapshot {
  scope: string;
  keys: ReadonlySet<string>;
}

const sharedSelection = () =>
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('i_active');

/**
 * The dashboard's curated default under a variant: once a chart scope has loaded, the selection
 * the page picked is remembered and narrowed to the five systems that rank first on the drawn
 * metric. The first is featured in color and the rest are muted. "All series (N)" restores the
 * remembered set. A shared link with its own hardware selection starts on the full set.
 */
export function useCuratedSeries() {
  const { graphs, loading } = useInferenceData();
  const { activeHwTypes, selectedModel, selectedScenario, selectedPrecisions, selectedRunDate } =
    useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { selectHwTypes } = useInferenceActions();
  const [mode, setMode] = useState<Mode>(() => (sharedSelection() ? 'all' : 'curated'));
  const snapshot = useRef<Snapshot | null>(null);
  const appliedFor = useRef<string | null>(null);
  const [total, setTotal] = useState(0);

  const graph = graphs[0];
  const scope = [
    selectedModel,
    selectedScenario,
    selectedPrecisions.join(','),
    selectedRunDate,
  ].join('|');
  const direction = graph?.chartDefinition[`${selectedYAxisMetric}_roofline`] as
    | ParetoDirection
    | undefined;
  const maximize = !direction || direction.startsWith('upper');

  const rankWithin = (keys: ReadonlySet<string>) =>
    graph
      ? rankSeries(
          graph.data.filter((point) => keys.has(String(point.hwKey))),
          graph.model,
          maximize,
        )
      : [];

  useEffect(() => {
    if (loading || !graph || graph.data.length === 0) return;
    // Let the provider finish its own default selection for a new scope before reading it.
    const id = setTimeout(() => {
      if (snapshot.current?.scope !== scope) {
        // An empty selection means every system on the chart.
        const keys =
          activeHwTypes.size > 0
            ? new Set(activeHwTypes)
            : new Set(graph.data.map((point) => String(point.hwKey)));
        snapshot.current = { scope, keys };
        setTotal(keys.size);
      }
      const key = `${scope}|${selectedYAxisMetric}`;
      if (mode !== 'curated' || appliedFor.current === key) return;
      appliedFor.current = key;
      const keys = snapshot.current.keys;
      if (keys.size <= CURATED_SERIES) return;
      const top = rankWithin(keys)
        .slice(0, CURATED_SERIES)
        .map((entry) => entry.hwKey);
      if (top.length > 0) selectHwTypes(top);
    }, 250);
    return () => clearTimeout(id);
    // rankWithin reads the same graph and metric listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, graph, activeHwTypes, scope, selectedYAxisMetric, mode, selectHwTypes]);

  const featured = useMemo(() => {
    if (mode !== 'curated' || activeHwTypes.size === 0 || activeHwTypes.size > CURATED_SERIES) {
      return null;
    }
    if (!graph) return null;
    return (
      rankSeries(
        graph.data.filter((point) => activeHwTypes.has(String(point.hwKey))),
        graph.model,
        maximize,
      )[0]?.hwKey ?? null
    );
  }, [mode, activeHwTypes, graph, maximize]);

  const toggle = () => {
    const keys = snapshot.current?.keys;
    if (!keys) return;
    if (mode === 'curated') {
      setMode('all');
      selectHwTypes(keys);
      track('redesign_series_toggled', { action: 'all' });
      return;
    }
    setMode('curated');
    appliedFor.current = `${scope}|${selectedYAxisMetric}`;
    const top = rankWithin(keys)
      .slice(0, CURATED_SERIES)
      .map((entry) => entry.hwKey);
    if (top.length > 0) selectHwTypes(top);
    track('redesign_series_toggled', { action: 'top' });
  };

  return { mode, total, featured, toggle, canToggle: total > CURATED_SERIES };
}

/** Filter-bar toggle between the curated five and every series the page selected. */
export function CuratedSeriesToggle({ curated }: { curated: ReturnType<typeof useCuratedSeries> }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  if (!curated.canToggle) return null;
  const showingAll = curated.mode === 'all';
  return (
    <button
      type="button"
      data-testid="wb-series-toggle"
      aria-pressed={showingAll}
      title={showingAll ? t.showTop : t.showAll}
      onClick={curated.toggle}
      data-active={showingAll || undefined}
      className="wb-pill flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap"
    >
      <Layers className="size-4" aria-hidden />
      {showingAll ? t.top(CURATED_SERIES) : t.all(curated.total)}
    </button>
  );
}

/** Features the curated leader on the dashboard chart: color for it, muted gray for the rest. */
export function DashboardFeature({ hwKey }: { hwKey: string | null }) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const find = () => {
      const figure = document.querySelector<HTMLElement>('[data-testid="chart-figure"]');
      const root = figure?.parentElement ?? null;
      if (!root) return false;
      root.dataset.wbFeatureScope = 'dash';
      rootRef.current = root;
      setReady(true);
      return true;
    };
    if (find()) return;
    const observer = new MutationObserver(() => {
      if (find()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  useFeaturedSeries(rootRef, ready ? hwKey : null);
  return <FeaturedSeriesStyle scope="dash" hwKey={hwKey} />;
}
