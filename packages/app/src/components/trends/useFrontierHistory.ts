import { useMemo } from 'react';

import type { ChipBasis } from '@/lib/benchmarks/chip-basis';
import {
  type DrafterVariant,
  scenarioToIslOsl,
  rowInDrafterVariant,
} from '@semianalysisai/inferencex-constants';

import { trendMetricDependencies } from '@/components/inference/hooks/interpolated-trend-core';
import { resolveMetricConfigKey } from '@/components/inference/metric-registry';
import type { TokenRevenuePricing, YAxisMetricKey } from '@/components/inference/types';
import { useBenchmarkHistory } from '@/hooks/api/use-benchmark-history';
import type { TcoBasis } from '@/lib/catalog/constants';
import { Scenario, type Model } from '@/lib/catalog/data-mappings';

import {
  buildFrontierHistory,
  vendorsAtOtherPrecisions,
  type BuildFrontierHistoryOptions,
  type FrontierGroupBy,
  type FrontierHistory,
} from './frontier-history-core';

interface UseFrontierHistoryParams {
  selectedModel: Model;
  selectedScenario: Scenario;
  selectedPrecisions: string[];
  selectedYAxisMetric: string;
  higherIsBetter: boolean;
  tokenRevenuePricing?: TokenRevenuePricing | null;
  tcoBasis?: TcoBasis;
  chipBasis?: ChipBasis;
  /** Hardware keys shown in the legend; other series are left out of the frontier. */
  activeHwKeys: ReadonlySet<string>;
  groupBy: FrontierGroupBy;
  enabled: boolean;
  /** Keeps rows from the model's other drafters off the frontier. */
  drafter?: DrafterVariant | null;
}

/** Frontier history for the dashboard's current selection; shares the history query cache. */
export function useFrontierHistory({
  selectedModel,
  selectedScenario,
  selectedPrecisions,
  selectedYAxisMetric,
  higherIsBetter,
  tokenRevenuePricing,
  tcoBasis,
  chipBasis,
  activeHwKeys,
  groupBy,
  enabled,
  drafter = null,
}: UseFrontierHistoryParams): {
  history: FrontierHistory | null;
  /** Vendors with data only at unselected precisions. */
  hiddenVendors: ReturnType<typeof vendorsAtOtherPrecisions>;
  loading: boolean;
  error: Error | null;
} {
  const islOsl = useMemo(() => scenarioToIslOsl(selectedScenario), [selectedScenario]);
  const {
    data: allData,
    isLoading,
    error,
  } = useBenchmarkHistory(
    enabled ? selectedModel : '',
    islOsl?.isl ?? 0,
    islOsl?.osl ?? 0,
    selectedScenario === Scenario.AgenticTraces ? { benchmarkType: 'agentic_traces' } : undefined,
  );
  const data = useMemo(
    () => allData?.filter((row) => rowInDrafterVariant(drafter, row.spec_method, row.framework)),
    [allData, drafter],
  );
  const metricKey = resolveMetricConfigKey(selectedYAxisMetric).slice(2) as YAxisMetricKey;

  const options = useMemo(
    (): BuildFrontierHistoryOptions => ({
      selectedPrecisions,
      selectedYAxisMetric,
      metricKey,
      requestedMetrics: trendMetricDependencies(metricKey),
      higherIsBetter,
      tcoBasis,
      chipBasis,
      tokenRevenuePricing,
      hwKeyFilter: (hwKey) => activeHwKeys.has(hwKey),
      groupBy,
    }),
    [
      enabled,
      data,
      selectedPrecisions,
      selectedYAxisMetric,
      metricKey,
      higherIsBetter,
      tcoBasis,
      chipBasis,
      tokenRevenuePricing,
      activeHwKeys,
      groupBy,
    ],
  );
  const history = useMemo(
    () => (enabled && data ? buildFrontierHistory(data, options) : null),
    [enabled, data, options],
  );
  const hiddenVendors = useMemo(
    () => (enabled && data ? vendorsAtOtherPrecisions(data, options) : []),
    [enabled, data, options],
  );

  return {
    history,
    hiddenVendors,
    loading: enabled && isLoading,
    error: enabled ? error : null,
  };
}
