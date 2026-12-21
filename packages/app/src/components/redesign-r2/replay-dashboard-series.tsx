'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import type { RenderableGraph } from '@/components/inference/types';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';

import { replayPeak, replayScopedDashboardHardware, replaySeriesCount } from './replay-result';

interface ReplaySeriesContextValue {
  allSeries: boolean;
  total: number;
  graphs: readonly RenderableGraph[];
  toggle: () => void;
}

const ReplaySeriesContext = createContext<ReplaySeriesContextValue | null>(null);

export function useReplaySeriesToggle(): ReplaySeriesContextValue | null {
  return useContext(ReplaySeriesContext);
}

interface ReplayDashboardSeriesFrameProps extends ComponentProps<'div'> {
  enabled: boolean;
  requestedAll: boolean;
  onRequestedAllChange: (requestedAll: boolean) => void;
  children: ReactNode;
}

/** Preserve explicit comparisons and overlays; only the ordinary dashboard is curated. */
export function ReplayDashboardSeriesFrame({
  enabled,
  requestedAll,
  onRequestedAllChange,
  children,
  ...props
}: ReplayDashboardSeriesFrameProps) {
  const { graphs, loading } = useInferenceData();
  const { activeHwTypes, selectedGPUs } = useInferenceFilters();
  const { selectAllHwTypes } = useInferenceActions();
  const { isUnofficialRun } = useUnofficialRun();
  const [initialExplicitQuery] = useState(
    () =>
      typeof window !== 'undefined' &&
      ['i_active', 'i_gpus'].some((key) => new URLSearchParams(window.location.search).has(key)),
  );
  const explicit = initialExplicitQuery || selectedGPUs.length > 0 || isUnofficialRun;
  const allSeries = !enabled || explicit || requestedAll;
  const hardware = useMemo(
    () => replayScopedDashboardHardware(graphs, activeHwTypes, enabled && !allSeries),
    [activeHwTypes, allSeries, enabled, graphs],
  );
  const visibleGraphs = useMemo(() => {
    if (!hardware) return graphs;
    return graphs.map((graph) => ({
      ...graph,
      data: graph.data.filter((point) => hardware.has(point.hwKey)),
    }));
  }, [graphs, hardware]);
  const featured = allSeries ? null : (replayPeak(visibleGraphs)?.point.hwKey ?? null);
  const selector =
    featured && /^[a-zA-Z0-9_.-]+$/.test(featured) ? `[data-hw-key='${featured}']` : null;

  const value: ReplaySeriesContextValue | null =
    enabled && !explicit
      ? {
          allSeries,
          total: replaySeriesCount(graphs),
          graphs: visibleGraphs,
          toggle: () => {
            const next = !requestedAll;
            onRequestedAllChange(next);
            if (next) selectAllHwTypes();
            track('replay_all_series_toggled', { enabled: next });
          },
        }
      : null;

  return (
    <ReplaySeriesContext.Provider value={value}>
      <div
        {...props}
        data-replay-series={enabled ? (allSeries ? 'all' : 'curated') : undefined}
        data-replay-series-count={
          enabled && !loading ? replaySeriesCount(visibleGraphs) : undefined
        }
        data-replay-featured={enabled ? (featured ?? undefined) : undefined}
      >
        {selector ? (
          <style>{`
            .r2-dashboard-chart[data-replay-series='curated'] .roofline-path:not(${selector}) {
              stroke: var(--r2-muted) !important;
              stroke-opacity: .34 !important;
            }
            .r2-dashboard-chart[data-replay-series='curated'] .roofline-path${selector} {
              stroke-width: 4px !important;
            }
            .r2-dashboard-chart[data-replay-series='curated'] .line-label:not(${selector}) {
              opacity: .64 !important;
            }
            .r2-dashboard-chart[data-replay-series='curated'] .line-label${selector} {
              opacity: 1 !important;
            }
          `}</style>
        ) : null}
        {children}
      </div>
    </ReplaySeriesContext.Provider>
  );
}

export function ReplaySeriesToggle() {
  const series = useReplaySeriesToggle();
  const locale = useLocale();
  if (!series) return null;
  return (
    <button
      type="button"
      className="r2-series-toggle"
      aria-pressed={series.allSeries}
      data-testid="replay-series-toggle"
      onClick={series.toggle}
    >
      {series.allSeries
        ? locale === 'zh'
          ? `精选曲线 (${Math.min(5, series.total)})`
          : `Curated (${Math.min(5, series.total)})`
        : locale === 'zh'
          ? `全部曲线 (${series.total})`
          : `All series (${series.total})`}
    </button>
  );
}
