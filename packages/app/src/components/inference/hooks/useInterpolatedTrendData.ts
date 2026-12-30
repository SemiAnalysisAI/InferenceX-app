import { useEffect, useMemo, useRef, useState } from 'react';

import { type DrafterVariant, rowInDrafterVariant } from '@semianalysisai/inferencex-constants';

import { DEFAULT_CHIP_BASIS, type ChipBasis } from '@/lib/benchmarks/chip-basis';

import { resolveMetricConfigKey } from '@/components/inference/metric-registry';
import { NORMALIZED_TOKEN_REVENUE_PRICING } from '@/components/inference/token-revenue';
import type {
  TokenRevenuePricing,
  TrendDataPoint,
  YAxisMetricKey,
} from '@/components/inference/types';
import { useTrendHistory } from '@/hooks/api/use-trend-history';
import { DEFAULT_TCO_BASIS, type TcoBasis } from '@/lib/catalog/constants';
import type { Model, Scenario } from '@/lib/catalog/data-mappings';

import {
  buildTrendCurves,
  defaultTrendTarget,
  evaluateTrendCurves,
  groupTrendRows,
  prepareTrendRows,
  trendMetricDependencies,
} from './interpolated-trend-core';
export {
  interpolateMetricAtInteractivity,
  rowSupportsTrendMetric,
  rowToLightweightPoint,
  trendMetricDependencies,
} from './interpolated-trend-core';

const PREFERRED_TARGET_INTERACTIVITY = 35;

interface UseInterpolatedTrendDataParams {
  selectedModel: Model;
  selectedScenario: Scenario;
  selectedPrecisions: string[];
  selectedYAxisMetric: string;
  /** Null until the reader picks a target. */
  pickedTarget: number | null;
  /** The configs on the chart, which the default target follows. */
  activeHwKeys: ReadonlySet<string>;
  availableDates: string[];
  tokenRevenuePricing?: TokenRevenuePricing | null;
  enabled: boolean;
  tcoBasis?: TcoBasis;
  chipBasis?: ChipBasis;
  /** Keeps rows from the model's other drafters off the trend lines. */
  drafter?: DrafterVariant | null;
}

interface UseInterpolatedTrendDataResult {
  targetInteractivity: number;
  trendLines: Map<string, TrendDataPoint[]>;
  hwKeysWithData: string[];
  loading: boolean;
  progress: number;
  error: Error | null;
  refetch: () => Promise<unknown>;
}

export function useInterpolatedTrendData({
  selectedModel,
  selectedScenario,
  selectedPrecisions,
  selectedYAxisMetric,
  pickedTarget,
  activeHwKeys,
  tokenRevenuePricing = NORMALIZED_TOKEN_REVENUE_PRICING,
  enabled,
  tcoBasis = DEFAULT_TCO_BASIS,
  chipBasis = DEFAULT_CHIP_BASIS,
  drafter = null,
}: UseInterpolatedTrendDataParams): UseInterpolatedTrendDataResult {
  const {
    data: allRows,
    isLoading,
    error,
    refetch,
  } = useTrendHistory(enabled ? selectedModel : '', selectedScenario);
  const trendMetricKey = resolveMetricConfigKey(selectedYAxisMetric).slice(2) as YAxisMetricKey;
  const requestedMetrics = useMemo(() => trendMetricDependencies(trendMetricKey), [trendMetricKey]);

  const trendRows = useMemo(
    () =>
      prepareTrendRows(
        (allRows ?? []).filter((row) =>
          rowInDrafterVariant(drafter, row.spec_method, row.framework),
        ),
        chipBasis,
      ),
    [allRows, chipBasis, drafter],
  );

  const dateGroupedData = useMemo(
    () =>
      groupTrendRows(trendRows, {
        selectedPrecisions,
        selectedYAxisMetric,
        requestedMetrics,
        tokenRevenuePricing,
        tcoBasis,
      }),
    [
      trendRows,
      selectedPrecisions,
      selectedYAxisMetric,
      requestedMetrics,
      tokenRevenuePricing,
      tcoBasis,
    ],
  );

  const trendCurves = useMemo(
    () => buildTrendCurves(dateGroupedData, { trendMetricKey, tokenRevenuePricing }),
    [dateGroupedData, trendMetricKey, tokenRevenuePricing],
  );

  const targetInteractivity = useMemo(
    () =>
      pickedTarget ?? defaultTrendTarget(trendCurves, PREFERRED_TARGET_INTERACTIVITY, activeHwKeys),
    [trendCurves, pickedTarget, activeHwKeys],
  );

  const today = new Date().toISOString().slice(0, 10);
  const { trendLines, hwKeysWithData } = useMemo(
    () => evaluateTrendCurves(trendCurves, { targetInteractivity, extendToDate: today }),
    [trendCurves, targetInteractivity, today],
  );

  const [progress, setProgress] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval>>(null);

  useEffect(() => {
    if (isLoading) {
      setProgress(0);
      intervalRef.current = setInterval(() => {
        setProgress((p) => Math.min(p + 0.08 + Math.random() * 0.12, 0.95));
      }, 100);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setProgress(1);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isLoading]);

  if (!enabled) {
    return {
      targetInteractivity,
      trendLines: new Map(),
      hwKeysWithData: [],
      loading: false,
      progress: 0,
      error: null,
      refetch,
    };
  }

  return {
    targetInteractivity,
    trendLines,
    hwKeysWithData,
    loading: isLoading,
    progress,
    error,
    refetch,
  };
}
