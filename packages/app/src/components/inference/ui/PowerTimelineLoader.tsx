'use client';

import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { GpuPowerSeriesResponse } from '@/components/gpu-power/power-series';
import { ChartViewSkeleton } from '@/components/ui/skeleton';
import { useUrlState } from '@/hooks/useUrlState';
import { ApiRequestError } from '@/lib/api/api-request-error';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';

import { useInferenceFilters } from '../InferenceContext';
import { useRequestedPowerTraceFocus } from '../hooks/useRequestedPowerTraceFocus';
import type { PowerXRole } from '../powerx/powerx-role';
import type { InferenceData, OverlayData } from '../types';
import {
  POWER_TIMELINE_MAX_RUNS,
  mostCoveredConcurrency,
  parsePowerTimelineParams,
  planPowerTimelineRequests,
  prioritizeRun,
  prioritizeRuns,
  runIdFromUrl,
  traceKeyForPoint,
  traceKeyRunId,
  type PowerTimelineRequest,
} from '../utils/powerTimeline';
import { matchesQuickFilters } from '../utils/quickFilters';
import { usePowerXSurface } from './powerx-surface';

const PowerTimeline = dynamic(() => import('./PowerTimeline'), { loading: ChartViewSkeleton });

export interface PowerTimelineProps {
  chartId: string;
  data: InferenceData[];
  overlayData?: OverlayData;
  caption?: ReactNode;
  footer?: ReactNode;
  comparison?: boolean;
  runNumbering?: Map<string, number>;
  /** PowerX GPU role: per-GPU mean lanes per worker pool instead of the all-GPU mean. */
  role?: PowerXRole;
  /** Chart height in px (the PowerX plot heights); 600 by default. */
  height?: number;
}

async function fetchPowerSeries(
  request: PowerTimelineRequest,
  signal: AbortSignal,
): Promise<GpuPowerSeriesResponse> {
  const params = new URLSearchParams({ runId: request.runId, series: 'power' });
  if (request.prefix) params.set('prefix', request.prefix);
  const url = `/api/gpu-metrics?${params.toString()}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: request.sources }),
    cache: 'no-store',
    signal,
  });
  const body = (await response.json()) as GpuPowerSeriesResponse | { error: string };
  if (!response.ok) {
    throw new ApiRequestError(
      'error' in body ? body.error : `HTTP ${response.status}`,
      response.status,
      url,
    );
  }
  return body as GpuPowerSeriesResponse;
}

function runIdsOf(points: readonly InferenceData[]): Set<string> {
  return new Set(
    points
      .map((point) => runIdFromUrl(point.run_url))
      .filter((runId): runId is string => runId !== null),
  );
}

function useTimelineRequests({ data, overlayData, comparison }: PowerTimelineProps) {
  const powerXSurface = usePowerXSurface();
  const { activeHwTypes, selectedPrecisions, quickFilters, activeDates } = useInferenceFilters();
  const { activeOverlayHwTypes, localOfficialOverride } = useUnofficialRun();
  const { getUrlParam } = useUrlState();
  const [initialView] = useState(() =>
    parsePowerTimelineParams({
      i_ptaxis: getUrlParam('i_ptaxis'),
      i_ptlines: getUrlParam('i_ptlines'),
      i_ptwindow: getUrlParam('i_ptwindow'),
      i_ptfocus: getUrlParam('i_ptfocus'),
      i_ptutility: getUrlParam('i_ptutility'),
      i_ptconc: getUrlParam('i_ptconc'),
      i_ptraw: getUrlParam('i_ptraw'),
    }),
  );
  const [focusKey, setFocusKey] = useState<string | null>(initialView.focus);
  const requestedFocusRef = useRequestedPowerTraceFocus();

  const plotsHere = useCallback(
    (point: InferenceData) =>
      point.measuredPowerTimeline !== undefined &&
      selectedPrecisions.includes(point.precision) &&
      matchesQuickFilters(point, quickFilters),
    [selectedPrecisions, quickFilters],
  );
  const measuredData = useMemo(() => data.filter(plotsHere), [data, plotsHere]);
  const overlayPoints = useMemo(
    () => (overlayData?.data ?? []).filter(plotsHere),
    [overlayData, plotsHere],
  );
  const overlayPointSet = useMemo(() => new Set<InferenceData>(overlayPoints), [overlayPoints]);
  // Undefined waits for the first official rows to pick a shared load. Null means All.
  const [chosenConcurrency, setConcurrency] = useState<number | null | undefined>(() => {
    if (requestedFocusRef.current) return null;
    if (!powerXSurface || initialView.focus || initialView.concurrency !== null) {
      return initialView.concurrency;
    }
    return measuredData.length > 0 ? mostCoveredConcurrency(measuredData) : undefined;
  });
  const concurrency =
    chosenConcurrency === undefined ? mostCoveredConcurrency(measuredData) : chosenConcurrency;
  // Remember the default if the official rows arrived after mount.
  if (chosenConcurrency === undefined && measuredData.length > 0) setConcurrency(concurrency);
  const allPoints = useMemo(
    () =>
      [...measuredData, ...overlayPoints].filter(
        (point) => concurrency === null || point.conc === concurrency,
      ),
    [measuredData, overlayPoints, concurrency],
  );

  const focus = requestedFocusRef.current ?? focusKey;
  const focusRun = traceKeyRunId(focus);
  const officialHwTypes = localOfficialOverride ?? activeHwTypes;
  const comparisonSeriesOf = useCallback(
    (point: InferenceData) =>
      comparison && !overlayPointSet.has(point) ? `${point.date}_${point.hwKey}` : undefined,
    [comparison, overlayPointSet],
  );
  const isShown = useCallback(
    (point: InferenceData) => {
      if (overlayPointSet.has(point)) return activeOverlayHwTypes.has(point.hwKey);
      const series = comparisonSeriesOf(point);
      return series ? activeDates.has(series) : officialHwTypes.has(point.hwKey);
    },
    [overlayPointSet, activeOverlayHwTypes, comparisonSeriesOf, activeDates, officialHwTypes],
  );
  // Keep every chip in the legend. PowerX only reads telemetry for the selection and its focus.
  const requestPoints = useMemo(
    () =>
      powerXSurface
        ? allPoints.filter(
            (point) => isShown(point) || (focus !== null && traceKeyForPoint(point) === focus),
          )
        : allPoints,
    [allPoints, powerXSurface, isShown, focus],
  );
  const requests = useMemo(() => planPowerTimelineRequests(requestPoints), [requestPoints]);
  const overlayRunIds = useMemo(() => runIdsOf(overlayPoints), [overlayPoints]);
  const shownRunIds = useMemo(() => runIdsOf(allPoints.filter(isShown)), [allPoints, isShown]);
  const fetchedRequests = useMemo(
    () =>
      prioritizeRun(
        prioritizeRuns(prioritizeRuns(requests, overlayRunIds), shownRunIds),
        focusRun,
      ).slice(0, POWER_TIMELINE_MAX_RUNS),
    [requests, overlayRunIds, shownRunIds, focusRun],
  );
  const droppedRuns = requests.length - fetchedRequests.length;
  const combineQueries = useCallback(
    (results: UseQueryResult<GpuPowerSeriesResponse, Error>[]) => ({
      loadingRuns: results.filter((query) => query.isPending).length,
      errors: fetchedRequests.flatMap((request, index) => {
        const result = results[index];
        return result?.error instanceof Error
          ? [{ request, error: result.error, refetch: result.refetch }]
          : [];
      }),
      resolved: fetchedRequests.flatMap((request, index) => {
        const response = results[index]?.data;
        return response ? [[request.runId, response] as const] : [];
      }),
    }),
    [fetchedRequests],
  );
  const runs = useQueries({
    queries: fetchedRequests.map((request) => ({
      queryKey: ['power-timeline', request.runId, request.prefix, request.sources] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchPowerSeries(request, signal),
      staleTime: 0,
      refetchOnWindowFocus: true,
      retry: 1,
    })),
    combine: combineQueries,
  });

  return {
    initialView,
    focusKey,
    setFocusKey,
    requestedFocusRef,
    concurrency,
    setConcurrency,
    measuredData,
    overlayPoints,
    overlayPointSet,
    officialHwTypes,
    comparisonSeriesOf,
    isShown,
    requestPoints,
    fetchedRequests,
    droppedRuns,
    hasAnyArtifact: requests.length > 0 || allPoints.some((point) => traceKeyForPoint(point)),
    runs,
  };
}

export type PowerTimelineChartProps = Omit<PowerTimelineProps, 'data'> & {
  telemetry: ReturnType<typeof useTimelineRequests>;
};

/** Subscribe to the selected runs while the timeline chart code downloads. */
export default function PowerTimelineLoader(props: PowerTimelineProps) {
  const telemetry = useTimelineRequests(props);
  return <PowerTimeline {...props} telemetry={telemetry} />;
}
