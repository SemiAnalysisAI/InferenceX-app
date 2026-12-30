import { useLocale } from '@/lib/i18n/use-locale';
import { useMemo, useRef } from 'react';
import {
  FLIP_MAP,
  applyAgenticPercentileToXLabel,
  applyScopeFilters,
  buildComparisonDates,
  chartBenchmarkQueryDate,
  dedupeRowsToLatestPerConfig,
  filterOverviewHistoryRows,
  flipRooflineDirection,
  supportsPointTokenMetric,
  type RooflineDirection,
  type XAxisMode,
} from './chart-data-core';

import {
  type DrafterVariant,
  rowToScenario,
  rowInDrafterVariant,
} from '@semianalysisai/inferencex-constants';
import { useQueries, useQuery } from '@tanstack/react-query';

import chartDefinitions, {
  countsInputTokens,
  isAllInMeasuredConfigKey,
  tokenMetricTypeForConfigKey,
} from '@/components/inference/metric-registry';
import { allInMeasuredTableData } from '@/components/inference/utils/inference-table-data';
import {
  applyTokenRevenuePricing,
  usesTokenSalePricing,
} from '@/components/inference/token-revenue';
import type {
  AggDataEntry,
  ChartDefinition,
  HardwareConfig,
  InferenceData,
  PowerCompare,
  RenderableGraph,
  TokenRevenuePriceSource,
  TokenRevenuePricing,
  YAxisMetricKey,
} from '@/components/inference/types';
import {
  chartAtUtilization,
  partitionChartDataByLimits,
  type ProcessedChartData,
} from '@/components/inference/utils';
import { expandPowerCompareSeries } from '@/components/inference/utils/power-compare';
import { applyUtilization, UTILIZATION_DEFAULT } from '@/components/inference/utils/utilization';
import { parseComparisonEntry } from '@/components/inference/utils/comparisonEntry';
import {
  computeAvailableQuickFilters,
  EMPTY_QUICK_FILTERS,
  type QuickFilters,
} from '@/components/inference/utils/quickFilters';
import {
  resolveXAxisField,
  type FixedSequenceStatistic,
} from '@/components/inference/utils/resolveXAxisField';
import { benchmarkQueryOptions } from '@/hooks/api/use-benchmarks';
import { useVideoHistoryPoints } from '@/hooks/api/use-video-history';
import type { BenchmarkRow } from '@/lib/api/api';
import {
  benchmarkCurveDate,
  dedupeAgenticHistoryRuns,
  keepLatestReleaseRunPerLine,
} from '@/lib/benchmarks/benchmark-run-selection';
import {
  mergeRunScopedRows,
  transformBenchmarkRows,
  type TokenBasis,
} from '@/lib/benchmarks/benchmark-transform';
import { remapInferencePoint, type ParetoDirection } from '@/lib/charts/chart-utils';
import {
  CHIP_BASIS_METRICS,
  DEFAULT_CHIP_BASIS,
  withTotalChipQualifier,
  type ChipBasis,
} from '@/lib/benchmarks/chip-basis';
import {
  applyByUseMemoryCost,
  DEFAULT_MEMORY_BASIS,
  type MemoryBasis,
} from '@/lib/benchmarks/memory-basis';
import { DEFAULT_TCO_BASIS, getModelSortIndex, type TcoBasis } from '@/lib/catalog/constants';
import { Scenario, type Model } from '@/lib/catalog/data-mappings';
import { calculateCostsForGpus, calculatePowerForGpus } from '@/lib/shared/utils';
import { useSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { queryEnergyOmittedRows, queryMeanMetric } from '../measured-metric-config';
import { VIDEO_X_FIELDS, type VideoPowerXXMetric } from '@/lib/power/video-powerx-axis';
import { useVideoPowerXModule, type VideoPowerXModule } from '@/lib/power/use-video-powerx-module';
import { isPreferredVrLine, preferVrDefaultRun, VR_DEFAULT_RUN } from '../default-run-preference';

export {
  applyAgenticPercentileToXLabel,
  applyScopeFilters,
  buildComparisonDates,
  dedupeRowsToLatestPerConfig,
  filterByGPU,
  filterOverviewHistoryRows,
  flipRooflineDirection,
  isAgenticOnlyXAxisMode,
  supportsPointTokenMetric,
  X_AXIS_MODES,
  type RooflineDirection,
  type XAxisMode,
} from './chart-data-core';

/**
 * Rename the token noun of a metric label for the uncached basis (the Horace He Metric), e.g.
 * "Total Tokens per $1 TCO" -> "Uncached Suffix + Output Tokens per $1 TCO" and
 * "Input Token Throughput per Chip" -> "Uncached Suffix Input Token Throughput per Chip".
 */
export function withUncachedQualifier(text: unknown, locale: 'en' | 'zh'): string | undefined {
  if (typeof text !== 'string') return undefined;
  if (locale === 'zh') {
    const zh = text.replace('（含提示词）', '');
    if (zh.includes('总 token')) return zh.replace('总 token', '未缓存 suffix + 输出 token');
    if (zh.includes('输入 token')) return zh.replace('输入 token', '未缓存 suffix 输入 token');
    return zh.replace('token', '未缓存 suffix + 输出 token');
  }
  const en = text.replace(' (incl. prompt)', '');
  if (/\bTotal Token/u.test(en))
    return en.replace(/\bTotal Token/u, 'Uncached Suffix + Output Token');
  if (/\bInput Token/u.test(en)) return en.replace(/\bInput Token/u, 'Uncached Suffix Input Token');
  return en.replace(/\bToken/u, 'Uncached Suffix + Output Token');
}

/**
 * The benchmarks queries `useChartData` runs. `base` reads the chart rows, `latest` starts the
 * latest rows while the sequence resolves and `run` reads a contested run's own rows.
 */
export function chartBenchmarkQueries({
  model,
  queryDate,
  asOfRunId,
  runId,
  enabled,
  prefetchLatestRows,
  scope,
  initialRows,
}: {
  model: Model;
  /** From `chartBenchmarkQueryDate`. */
  queryDate: string | undefined;
  asOfRunId: string | undefined;
  runId: string | undefined;
  enabled: boolean;
  prefetchLatestRows: boolean;
  scope: string | undefined;
  initialRows: BenchmarkRow[] | undefined;
}) {
  return {
    base: benchmarkQueryOptions(
      model,
      queryDate ?? '',
      enabled,
      undefined,
      asOfRunId,
      undefined,
      undefined,
      !asOfRunId && queryDate === '' ? initialRows : undefined,
      scope,
      true,
    ),
    latest: benchmarkQueryOptions(
      model,
      '',
      prefetchLatestRows,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      scope,
    ),
    run: benchmarkQueryOptions(model, '', enabled && Boolean(runId), undefined, runId, true),
  };
}

export function useChartData(
  selectedModel: Model,
  selectedScenario: Scenario,
  selectedPrecisions: string[],
  selectedYAxisMetric: string,
  selectedXAxisMetric: string | null,
  selectedE2eXAxisMetric: string | null,
  selectedGPUs: string[],
  selectedDates: string[],
  selectedDateRange: { startDate: string; endDate: string },
  userCosts: Record<string, number | undefined> | null,
  userPowers: Record<string, number | undefined> | null,
  tokenRevenuePricing: TokenRevenuePricing | null,
  tokenRevenuePriceSource: TokenRevenuePriceSource,
  selectedRunDate?: string,
  enabled = true,
  latestAvailableDate?: string,
  selectedPercentile = 'p90',
  compareGpuPair?: readonly [string, string] | null,
  selectedRunId?: string,
  selectedXAxisMode?: XAxisMode,
  asOfRunId?: string,
  quickFilters: QuickFilters = EMPTY_QUICK_FILTERS,
  overviewHistoryPair?: {
    currentConfigKey: string;
    baselineConfigKey: string;
  },
  benchmarkQueryScope?: string,
  initialBenchmarkRows?: BenchmarkRow[],
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
  allowDefaultRunPreference = false,
  powerCompare: PowerCompare = 'none',
  fixedSequenceStatistic: FixedSequenceStatistic = 'median',
  tokenBasis: TokenBasis = 'total',
  prefetchLatestRows = false,
  chipBasis: ChipBasis = DEFAULT_CHIP_BASIS,
  drafter: DrafterVariant | null = null,
  memoryBasis: MemoryBasis = DEFAULT_MEMORY_BASIS,
  utilization = UTILIZATION_DEFAULT,
  /** The video scenario's x axis and /vgx workload; null for token scenarios. */
  video: { x: VideoPowerXXMetric; workload: string | null } | null = null,
) {
  const locale = useLocale();
  // The video scenario charts VideoGenX History, so no benchmarks query runs for it.
  const videoQuery = useVideoHistoryPoints(enabled && video !== null);
  const { module: videoPowerX, error: videoModuleError } = useVideoPowerXModule(video !== null);
  const tokenEnabled = enabled && !video;
  const queryDate = chartBenchmarkQueryDate(selectedRunDate, latestAvailableDate, asOfRunId);
  const queries = chartBenchmarkQueries({
    model: selectedModel,
    queryDate,
    asOfRunId,
    runId: selectedRunId,
    enabled: tokenEnabled,
    prefetchLatestRows: prefetchLatestRows && !video,
    scope: benchmarkQueryScope,
    initialRows: initialBenchmarkRows,
  });

  const {
    data: queriedBaseRows,
    isLoading: baseLoading,
    isFetching: baseFetching,
    isPlaceholderData: basePlaceholder,
    error: baseError,
  } = useQuery(queries.base);
  // Latest rows depend only on the model, so start them while availability resolves the sequence.
  // The prefetch fills the key the disabled observer above reads, and a disabled observer still
  // returns cached data. Until the sequence resolves those rows would be filtered by the
  // provisional default sequence, so the chart keeps loading instead of painting them.
  useQuery(queries.latest);
  const baseRows = prefetchLatestRows ? undefined : queriedBaseRows;
  const { data: runRows, isLoading: runLoading, error: runError } = useQuery(queries.run);

  const preferVr =
    allowDefaultRunPreference &&
    VR_DEFAULT_RUN.enabled &&
    selectedModel === VR_DEFAULT_RUN.model &&
    selectedScenario === VR_DEFAULT_RUN.sequence &&
    !queryDate &&
    !asOfRunId &&
    !compareGpuPair &&
    !overviewHistoryPair &&
    selectedDates.length === 0 &&
    !selectedDateRange.startDate &&
    !selectedDateRange.endDate &&
    Boolean(baseRows?.some(isPreferredVrLine));
  const { data: preferredRows, isLoading: preferredLoading } = useQuery(
    benchmarkQueryOptions(selectedModel, VR_DEFAULT_RUN.date, tokenEnabled && preferVr, true),
  );

  const allRows = useMemo(() => {
    let scopedRows = baseRows;
    if (selectedRunId) {
      if (!runRows) return undefined;
      scopedRows = baseRows ? mergeRunScopedRows(runRows, baseRows) : runRows;
    }
    return preferVr && scopedRows && preferredRows
      ? preferVrDefaultRun(scopedRows, preferredRows)
      : scopedRows;
  }, [selectedRunId, runRows, baseRows, preferVr, preferredRows]);

  const queryLoading =
    baseLoading || (Boolean(selectedRunId) && runLoading) || (preferVr && preferredLoading);

  const comparisonDates = useMemo(
    () => buildComparisonDates(selectedGPUs, selectedDates, selectedDateRange, selectedRunDate),
    [selectedGPUs, selectedDates, selectedDateRange, selectedRunDate],
  );

  const comparisonQueries = useQueries({
    queries: comparisonDates.map((entry) => {
      const parsed = parseComparisonEntry(entry);
      return parsed.runId
        ? benchmarkQueryOptions(selectedModel, '', tokenEnabled, false, parsed.runId, true)
        : benchmarkQueryOptions(selectedModel, entry, tokenEnabled, true);
    }),
  });

  const comparisonLoading = comparisonQueries.some((q) => q.isLoading);
  const queryError =
    baseError ??
    (selectedRunId ? runError : null) ??
    comparisonQueries.find((q) => q.isLoadingError)?.error;

  // Points carry modeled system power, so the chart waits for the lazily loaded model too.
  const modelSystemPower = useSystemPowerModeler();
  const loading = video
    ? (!videoQuery.data || !videoPowerX) && !videoQuery.error && !videoModuleError
    : !queryError &&
      (queryLoading ||
        !allRows ||
        !modelSystemPower ||
        (comparisonDates.length > 0 && comparisonLoading));
  const refreshing = video
    ? !loading && videoQuery.isFetching
    : !loading && (basePlaceholder || baseFetching);
  const error = video
    ? (videoQuery.error?.message ?? videoModuleError?.message ?? null)
    : queryError
      ? queryError.message
      : null;

  const videoCells = useMemo(
    () =>
      video && videoQuery.data && videoPowerX
        ? videoPowerX.videoPowerXCells(
            videoQuery.data,
            { model: selectedModel, workload: video.workload, precisions: selectedPrecisions },
            locale,
          )
        : null,
    [video?.workload, videoQuery.data, videoPowerX, selectedModel, selectedPrecisions, locale],
  );

  const comparisonDataKey = comparisonQueries.map((q) => q.dataUpdatedAt).join(',');

  const rows = useMemo(() => {
    if (!allRows) return [];
    const seqFilter = (r: {
      isl: number | null;
      osl: number | null;
      benchmark_type: string;
      spec_method: string;
      framework: string;
    }) =>
      rowToScenario(r) === selectedScenario &&
      rowInDrafterVariant(drafter, r.spec_method, r.framework);
    const seqFiltered = filterOverviewHistoryRows(
      allRows.filter(seqFilter),
      overviewHistoryPair?.currentConfigKey,
    );

    const deduped = dedupeRowsToLatestPerConfig(seqFiltered);

    const mainRows = deduped.map((r) => ({
      ...r,
      date: selectedRunDate ?? benchmarkCurveDate(r),
      actualDate: r.date,
    }));
    if (comparisonDates.length === 0) return mainRows;
    const extraRows = comparisonQueries.flatMap((q, i) => {
      const filtered = filterOverviewHistoryRows(
        (q.data ?? []).filter(seqFilter),
        overviewHistoryPair?.baselineConfigKey,
      );
      const snapshot = keepLatestReleaseRunPerLine(filtered);
      const selected =
        selectedScenario === Scenario.AgenticTraces ? dedupeAgenticHistoryRuns(snapshot) : snapshot;
      return selected.map((r) => ({
        ...r,
        date: comparisonDates[i],
        actualDate: r.date,
      }));
    });
    return [...mainRows, ...extraRows];
  }, [
    allRows,
    selectedScenario,
    drafter,
    comparisonDates,
    comparisonDataKey,
    selectedRunDate,
    overviewHistoryPair?.currentConfigKey,
    overviewHistoryPair?.baselineConfigKey,
  ]);

  const { chartData, hardwareConfig: rawHardwareConfig } = useMemo(() => {
    if (video) {
      const { points, hardwareConfig } = videoPowerX
        ? videoPowerX.videoPowerXData(videoCells?.cells ?? [], video.x)
        : { points: [] as InferenceData[], hardwareConfig: {} as HardwareConfig };
      // Both chart definitions read the same rows; the video scenario always draws `e2e`.
      return { chartData: chartDefinitions.map(() => points), hardwareConfig };
    }
    if (rows.length === 0 || !modelSystemPower)
      return {
        chartData: [] as InferenceData[][],
        hardwareConfig: {} as HardwareConfig,
      };
    return transformBenchmarkRows(
      rows,
      selectedPercentile,
      tcoBasis,
      tokenBasis,
      chipBasis,
      modelSystemPower,
    );
  }, [
    video?.x,
    videoPowerX,
    videoCells,
    rows,
    selectedPercentile,
    tcoBasis,
    tokenBasis,
    chipBasis,
    modelSystemPower,
  ]);

  const prevHardwareConfigRef = useRef<{ key: string; config: HardwareConfig }>({
    key: '',
    config: {} as HardwareConfig,
  });
  const hardwareConfig = useMemo(() => {
    const hwKeys = Object.keys(rawHardwareConfig);
    if (hwKeys.length === 0) return rawHardwareConfig;
    const sortedKeys = hwKeys.toSorted(
      (a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b),
    );
    const newKey = JSON.stringify(sortedKeys.map((key) => [key, rawHardwareConfig[key]]));
    if (newKey === prevHardwareConfigRef.current.key) {
      return prevHardwareConfigRef.current.config;
    }
    const config: HardwareConfig = {} as HardwareConfig;
    sortedKeys.forEach((key) => {
      config[key] = rawHardwareConfig[key];
    });
    prevHardwareConfigRef.current = { key: newKey, config };
    return config;
  }, [rawHardwareConfig]);

  const availableQuickFilters = useMemo(
    () =>
      computeAvailableQuickFilters(
        chartData.flat().filter((d) => selectedPrecisions.includes(d.precision)),
      ),
    [chartData, selectedPrecisions],
  );

  const stableChartDefinitions = useMemo(
    () =>
      (chartDefinitions as ChartDefinition[]).map((chartDef) => {
        const metricKey = selectedYAxisMetric.replace('y_', '') as YAxisMetricKey;
        if (video)
          return videoChartDefinition(
            chartDef,
            video.x,
            metricKey,
            selectedYAxisMetric,
            videoPowerX,
          );

        const isAgentic = selectedScenario === Scenario.AgenticTraces;
        const effectiveXMetric =
          chartDef.chartType === 'e2e' ? selectedE2eXAxisMetric : selectedXAxisMetric;
        const resolved = resolveXAxisField(chartDef, selectedYAxisMetric, effectiveXMetric, {
          isAgentic,
          percentile: selectedPercentile,
          xAxisMode: selectedXAxisMode,
          fixedSequenceStatistic,
        });
        const naturalX = resolved.naturalX as keyof AggDataEntry;
        const xAxisField = resolved.xAxisField as keyof AggDataEntry;
        const { isTtftOverride } = resolved;

        const ttftPctl = isTtftOverride ? xAxisField.replace(/_ttft$/u, '') : 'p90';
        const ttftPctlWord =
          ttftPctl === 'median' ? 'Median' : ttftPctl === 'mean' ? 'Mean' : ttftPctl.toUpperCase();
        const ttftLabel = `${ttftPctlWord} Time To First Token (s)`;
        const ttftLabelZh = `${ttftPctlWord} 首 token 延迟 (s)`;

        let xAxisLabel = chartDef.x_label;
        let xAxisLabelZh = chartDef.x_labelZh;
        if (resolved.branch === 'user-input-override') {
          const labelKey = `${selectedYAxisMetric}_x_label` as keyof ChartDefinition;
          const labelZhKey = `${selectedYAxisMetric}_x_labelZh` as keyof ChartDefinition;
          if (effectiveXMetric === chartDef[`${selectedYAxisMetric}_x` as keyof ChartDefinition]) {
            xAxisLabel = (chartDef[labelKey] as string) || chartDef.x_label;
            xAxisLabelZh = (chartDef[labelZhKey] as string) || chartDef.x_labelZh;
          } else {
            xAxisLabel = isTtftOverride ? ttftLabel : chartDef.x_label;
            xAxisLabelZh = isTtftOverride ? ttftLabelZh : chartDef.x_labelZh;
          }
        } else if (resolved.branch === 'config-input-override') {
          const xLabelOverrideKey = `${selectedYAxisMetric}_x_label` as keyof ChartDefinition;
          const xLabelZhOverrideKey = `${selectedYAxisMetric}_x_labelZh` as keyof ChartDefinition;
          xAxisLabel = (chartDef[xLabelOverrideKey] as string) || chartDef.x_label;
          xAxisLabelZh = (chartDef[xLabelZhOverrideKey] as string) || chartDef.x_labelZh;
        } else if (resolved.branch === 'e2e-ttft-override') {
          xAxisLabel = ttftLabel;
          xAxisLabelZh = ttftLabelZh;
        } else if (resolved.branch === 'e2e-normalized-override') {
          xAxisLabel = 'E2E Normalized Interactivity (tok/s/user)';
          xAxisLabelZh = '端到端归一化交互性 (tok/s/user)';
        }

        const headingKey = `${selectedYAxisMetric}_heading` as keyof ChartDefinition;
        let chartHeading = isTtftOverride
          ? `vs. ${ttftPctlWord} Time To First Token`
          : resolved.branch === 'e2e-normalized-override'
            ? 'vs. E2E Normalized Interactivity'
            : selectedXAxisMode === undefined
              ? (chartDef[headingKey] as string) || chartDef.heading
              : chartDef.heading;
        if (isAgentic) {
          const pctlWord = selectedPercentile.toUpperCase();
          xAxisLabel = applyAgenticPercentileToXLabel(xAxisLabel, pctlWord);
          xAxisLabelZh = applyAgenticPercentileToXLabel(xAxisLabelZh, pctlWord);
          chartHeading = chartHeading.replace(
            /^(?<vsPrefix>vs\.\s+)(?:(?:Median|Mean|P75|P90|P95|P99(?:\.9)?)\s+)?/iu,
            `$1${pctlWord} `,
          );
        } else {
          const word = xAxisField.startsWith('mean_')
            ? 'Mean'
            : xAxisField.startsWith('median_')
              ? 'Median'
              : xAxisField.split('_')[0].toUpperCase();
          const wordZh = word === 'Mean' ? '平均' : '中位';
          xAxisLabel = applyAgenticPercentileToXLabel(xAxisLabel, word);
          xAxisLabelZh = applyAgenticPercentileToXLabel(xAxisLabelZh, word).replace(
            /^(?:Mean|Median)\s+/u,
            wordZh,
          );
          chartHeading = chartHeading.replace(
            /^(?<vsPrefix>vs\.\s+)(?:(?:Median|Mean|P75|P90|P95|P99(?:\.9)?)\s+)?/iu,
            `$1${word} `,
          );
        }

        const xAxisFlipped =
          xAxisField !== naturalX && !(chartDef.chartType === 'e2e' && isTtftOverride);

        const rooflineOverrides: Partial<ChartDefinition> = {};
        if (xAxisFlipped) {
          for (const key of Object.keys(chartDef) as (keyof ChartDefinition)[]) {
            if (typeof key === 'string' && key.endsWith('_roofline')) {
              const dir = chartDef[key] as string | undefined;
              if (dir && dir in FLIP_MAP) {
                (rooflineOverrides as any)[key] = flipRooflineDirection(dir as RooflineDirection);
              }
            }
          }
        }

        const usesOpenRouterPricing = tokenRevenuePriceSource === 'openrouter';
        const revenueLabels: Partial<ChartDefinition> =
          selectedYAxisMetric === 'y_tokenRevenuePerGpuHour'
            ? usesOpenRouterPricing
              ? {
                  y_tokenRevenuePerGpuHour_label:
                    'Token Revenue per GPU Hour at OpenRouter Pricing ($/GPU/hr)',
                  y_tokenRevenuePerGpuHour_labelZh:
                    '按 OpenRouter 价格计算的每 GPU 小时 token 收入（$/GPU/hr）',
                  y_tokenRevenuePerGpuHour_title:
                    'Token Revenue per GPU Hour at OpenRouter Pricing',
                  y_tokenRevenuePerGpuHour_titleZh:
                    '按 OpenRouter 价格计算的每 GPU 小时 token 收入',
                  y_tokenRevenuePerGpuHour_chartTitle:
                    'Token Revenue per GPU Hour at OpenRouter Pricing',
                  y_tokenRevenuePerGpuHour_chartTitleZh:
                    '按 OpenRouter 价格计算的每 GPU 小时 token 收入',
                }
              : {
                  y_tokenRevenuePerGpuHour_label:
                    'Token Revenue per GPU Hour at Normalized Pricing ($/GPU/hr)',
                  y_tokenRevenuePerGpuHour_labelZh:
                    '按标准化价格计算的每 GPU 小时 token 收入（$/GPU/hr）',
                  y_tokenRevenuePerGpuHour_title:
                    'Token Revenue per GPU Hour at Normalized Pricing',
                  y_tokenRevenuePerGpuHour_titleZh: '按标准化价格计算的每 GPU 小时 token 收入',
                  y_tokenRevenuePerGpuHour_chartTitle:
                    'Token Revenue per GPU Hour at Normalized Pricing',
                  y_tokenRevenuePerGpuHour_chartTitleZh: '按标准化价格计算的每 GPU 小时 token 收入',
                }
            : {};
        const tokenBasisLabels: Partial<ChartDefinition> =
          tokenBasis === 'uncached' && countsInputTokens(selectedYAxisMetric)
            ? Object.fromEntries(
                (['label', 'title', 'chartTitle'] as const).flatMap((field) => [
                  [
                    `${selectedYAxisMetric}_${field}`,
                    withUncachedQualifier(
                      chartDef[`${selectedYAxisMetric}_${field}` as keyof ChartDefinition],
                      'en',
                    ),
                  ],
                  [
                    `${selectedYAxisMetric}_${field}Zh`,
                    withUncachedQualifier(
                      chartDef[`${selectedYAxisMetric}_${field}Zh` as keyof ChartDefinition],
                      'zh',
                    ),
                  ],
                ]),
              )
            : {};
        const labelled = { ...chartDef, ...revenueLabels, ...tokenBasisLabels } as Record<
          string,
          unknown
        >;
        // Disaggregated rows change with the chip basis; name the denominator so a
        // chart, its PNG export and a share-link viewer can't mistake one for the other.
        const chipBasisLabels: Partial<ChartDefinition> =
          chipBasis === 'total' && CHIP_BASIS_METRICS.has(selectedYAxisMetric)
            ? Object.fromEntries(
                (['label', 'title', 'chartTitle'] as const).flatMap((field) => [
                  [
                    `${selectedYAxisMetric}_${field}`,
                    withTotalChipQualifier(labelled[`${selectedYAxisMetric}_${field}`], 'en'),
                  ],
                  [
                    `${selectedYAxisMetric}_${field}Zh`,
                    withTotalChipQualifier(labelled[`${selectedYAxisMetric}_${field}Zh`], 'zh'),
                  ],
                ]),
              )
            : {};
        const yLabelKey = `${selectedYAxisMetric}_label` as keyof ChartDefinition;
        const dynamicYLabel = { ...labelled, ...chipBasisLabels }[yLabelKey];

        return {
          chartDefinition: {
            ...chartDef,
            ...rooflineOverrides,
            ...revenueLabels,
            ...tokenBasisLabels,
            ...chipBasisLabels,
            heading: chartHeading,
            x_scale_field: xAxisField,
            x_label: xAxisLabel,
            x_labelZh: xAxisLabelZh,
            y_label: dynamicYLabel === null ? undefined : String(dynamicYLabel),
          },
          metricKey,
          xAxisField,
        };
      }),
    [
      selectedYAxisMetric,
      selectedXAxisMode,
      selectedXAxisMetric,
      selectedE2eXAxisMetric,
      selectedPercentile,
      fixedSequenceStatistic,
      selectedScenario,
      tokenRevenuePriceSource,
      tokenBasis,
      chipBasis,
      video?.x,
      videoPowerX,
    ],
  );

  const graphs: RenderableGraph[] = useMemo(() => {
    if (chartData.length === 0 && loading) return [];
    if (
      usesTokenSalePricing(selectedYAxisMetric) &&
      tokenRevenuePriceSource === 'openrouter' &&
      !tokenRevenuePricing
    ) {
      return [];
    }

    let dataSource: InferenceData[][] =
      memoryBasis === 'by-use'
        ? chartData.map((points) => applyByUseMemoryCost(points, tcoBasis))
        : chartData;
    if (
      (selectedYAxisMetric === 'y_costUser' || selectedYAxisMetric === 'y_tokensPerDollarUser') &&
      userCosts
    ) {
      dataSource = chartData.map((d) => calculateCostsForGpus(d, userCosts, tcoBasis));
    }
    if (selectedYAxisMetric === 'y_powerUser' && userPowers) {
      dataSource = chartData.map((d) => calculatePowerForGpus(d, userPowers, tcoBasis));
    }
    if (usesTokenSalePricing(selectedYAxisMetric)) {
      dataSource = chartData.map((d) => applyTokenRevenuePricing(d, tokenRevenuePricing));
    }

    const result = stableChartDefinitions.map(({ chartDefinition, xAxisField }, index) => {
      const isTtftX = typeof xAxisField === 'string' && xAxisField.endsWith('_ttft');
      const isAgentic = selectedScenario === Scenario.AgenticTraces;
      const toChart = (
        points: InferenceData[],
        configKey: string = selectedYAxisMetric,
      ): ProcessedChartData => {
        const key = configKey.slice(2) as YAxisMetricKey;
        const tokenType = tokenMetricTypeForConfigKey(configKey);
        return {
          ...partitionChartDataByLimits(
            expandPowerCompareSeries(
              points
                .filter((d) => key in d && supportsPointTokenMetric(d, tokenType))
                .map((d) => remapInferencePoint(d, key, xAxisField)),
              configKey,
              powerCompare,
            ),
            chartDefinition,
            configKey,
            { isTtftX, isAgentic },
          ),
          ...(isAllInMeasuredConfigKey(configKey)
            ? {
                tableData: expandPowerCompareSeries(
                  allInMeasuredTableData(points, key, xAxisField),
                  configKey,
                  powerCompare,
                ),
              }
            : {}),
        };
      };
      const scoped = applyScopeFilters(
        dataSource[index] || [],
        selectedGPUs,
        quickFilters,
        compareGpuPair,
      );
      const { data, clippedData, tableData, utilizationBaseline } = chartAtUtilization(
        scoped,
        selectedYAxisMetric,
        utilization,
        toChart,
      );
      // A median or P90 per query leaves out what Mean shows at this utilization without a split.
      const meanMetric = queryMeanMetric(selectedYAxisMetric);
      const queryEnergyOmitted =
        meanMetric &&
        queryEnergyOmittedRows(
          toChart(applyUtilization(scoped, meanMetric, utilization).points, meanMetric),
          selectedYAxisMetric,
          (chartDefinition as ChartDefinition)[
            `${meanMetric}_roofline` as keyof ChartDefinition
          ] as ParetoDirection | undefined,
        );

      return {
        model: selectedModel,
        sequence: selectedScenario,
        chartDefinition,
        data,
        clippedData,
        ...(tableData ? { tableData } : {}),
        ...(utilizationBaseline ? { utilizationBaseline } : {}),
        ...(queryEnergyOmitted ? { queryEnergyOmitted } : {}),
      };
    });
    return result;
  }, [
    chartData,
    loading,
    selectedModel,
    selectedScenario,
    selectedYAxisMetric,
    selectedGPUs,
    userCosts,
    userPowers,
    tokenRevenuePricing,
    tokenRevenuePriceSource,
    stableChartDefinitions,
    compareGpuPair,
    selectedPercentile,
    quickFilters,
    powerCompare,
    memoryBasis,
    tcoBasis,
    utilization,
  ]);

  const selectionPoints = useMemo(
    () => applyScopeFilters(chartData[0] ?? [], selectedGPUs, quickFilters, compareGpuPair),
    [chartData, selectedGPUs, quickFilters, compareGpuPair],
  );

  return {
    graphs,
    selectionPoints,
    loading,
    refreshing,
    error,
    hardwareConfig,
    availableQuickFilters,
    videoWorkloads: videoCells?.workloads ?? [],
    videoWorkload: videoCells?.workload ?? null,
  };
}

/**
 * A chart definition plotting the video scenario's x axis, with no token-chart clip limits. Its
 * axis names come from the lazily loaded video module; until it arrives the chart is loading and
 * the names are empty.
 */
export function videoChartDefinition(
  chartDef: ChartDefinition,
  x: VideoPowerXXMetric,
  metricKey: YAxisMetricKey,
  configKey: string,
  videoPowerX:
    | Pick<VideoPowerXModule, 'videoXAxisLabel' | 'videoXAxisName' | 'videoXBetter'>
    | undefined,
) {
  const name = (locale: 'en' | 'zh') => videoPowerX?.videoXAxisName(x, locale) ?? '';
  const label = (locale: 'en' | 'zh') => videoPowerX?.videoXAxisLabel(x, locale) ?? '';
  const xAxisField = VIDEO_X_FIELDS[x] as keyof AggDataEntry;
  const rooflineKey = `${configKey}_roofline`;
  const direction = chartDef[rooflineKey] as RooflineDirection | undefined;
  // Token e2e rooflines assume a lower-is-better x; videos per GPU-hour is higher-is-better.
  const flip = videoPowerX?.videoXBetter(x) === 'higher' && direction && direction in FLIP_MAP;
  return {
    chartDefinition: {
      ...chartDef,
      ...(flip ? { [rooflineKey]: flipRooflineDirection(direction) } : {}),
      heading: `vs. ${name('en')}`,
      headingZh: `vs. ${name('zh')}`,
      x_scale_field: xAxisField,
      x_label: label('en'),
      x_labelZh: label('zh'),
      y_label: String(chartDef[`${configKey}_label`] ?? ''),
      y_cost_limit: undefined,
      y_latency_limit: undefined,
    },
    metricKey,
    xAxisField,
  };
}
