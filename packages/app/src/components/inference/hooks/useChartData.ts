import { useCallback, useMemo, useRef } from 'react';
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

import { rowToScenario } from '@semianalysisai/inferencex-constants';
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
import { partitionChartDataByLimits } from '@/components/inference/utils';
import { expandPowerCompareSeries } from '@/components/inference/utils/power-compare';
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
import type { BenchmarkRow } from '@/lib/api/api';
import {
  benchmarkCurveDate,
  dedupeAgenticHistoryRuns,
} from '@/lib/benchmarks/benchmark-run-selection';
import {
  mergeRunScopedRows,
  transformBenchmarkRows,
  type TokenBasis,
} from '@/lib/benchmarks/benchmark-transform';
import { remapInferencePoint } from '@/lib/charts/chart-utils';
import {
  CHIP_BASIS_METRICS,
  DEFAULT_CHIP_BASIS,
  withTotalChipQualifier,
  type ChipBasis,
} from '@/lib/benchmarks/chip-basis';
import { DEFAULT_TCO_BASIS, getModelSortIndex, type TcoBasis } from '@/lib/catalog/constants';
import { Scenario, type Model } from '@/lib/catalog/data-mappings';
import { calculateCostsForGpus, calculatePowerForGpus } from '@/lib/shared/utils';
import { useSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { isPreferredVrLine, preferVrDefaultRun, VR_DEFAULT_RUN } from '../default-run-preference';

export {
  applyAgenticPercentileToXLabel,
  applyScopeFilters,
  buildComparisonDates,
  dedupeRowsToLatestPerConfig,
  derivedModeRoofline,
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
 * Remembers the latest value computed from each `source` object, for as long as that object lives.
 * A page that mounts a fresh provider over rows the query cache still holds (Inference to PowerX
 * and back) reads the chart points built before instead of transforming the rows again. The
 * values are shared between mounts, so nothing may change them in place.
 */
function sharedBySource<Source extends object, Value>() {
  const latest = new WeakMap<Source, { inputs: readonly unknown[]; value: Value }>();
  return (source: Source, inputs: readonly unknown[], compute: () => Value): Value => {
    const held = latest.get(source);
    if (held && held.inputs.every((input, index) => input === inputs[index])) return held.value;
    const value = compute();
    latest.set(source, { inputs, value });
    return value;
  };
}
/** A row as charted: under the date its curve is drawn at, next to the date it ran. */
type ChartRow = BenchmarkRow & { actualDate: string };
const sharedChartRows = sharedBySource<BenchmarkRow[], ChartRow[]>();
const sharedChartData = sharedBySource<ChartRow[], ReturnType<typeof transformBenchmarkRows>>();
/**
 * The graphs last built by each builder. A view switch asks for the next view's graphs before it
 * renders, to pick its hardware; the render then reads them here instead of building them again.
 */
const sharedGraphs = sharedBySource<object, RenderableGraph[]>();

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
) {
  const queryDate = chartBenchmarkQueryDate(selectedRunDate, latestAvailableDate, asOfRunId);
  const queries = chartBenchmarkQueries({
    model: selectedModel,
    queryDate,
    asOfRunId,
    runId: selectedRunId,
    enabled,
    prefetchLatestRows,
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
    benchmarkQueryOptions(selectedModel, VR_DEFAULT_RUN.date, enabled && preferVr, true),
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
  const queryError = baseError ?? (selectedRunId ? runError : null);

  const comparisonDates = useMemo(
    () => buildComparisonDates(selectedGPUs, selectedDates, selectedDateRange, selectedRunDate),
    [selectedGPUs, selectedDates, selectedDateRange, selectedRunDate],
  );

  const comparisonQueries = useQueries({
    queries: comparisonDates.map((entry) => {
      const parsed = parseComparisonEntry(entry);
      return parsed.runId
        ? benchmarkQueryOptions(selectedModel, '', enabled, false, parsed.runId, true)
        : benchmarkQueryOptions(selectedModel, entry, enabled, true);
    }),
  });

  const comparisonLoading = comparisonQueries.some((q) => q.isLoading);

  // Points carry modeled system power, so the chart waits for the lazily loaded model too.
  const modelSystemPower = useSystemPowerModeler();
  const loading =
    queryLoading ||
    !allRows ||
    !modelSystemPower ||
    (comparisonDates.length > 0 && comparisonLoading);
  const refreshing = !loading && (basePlaceholder || baseFetching);
  const error = queryError ? queryError.message : null;

  const comparisonDataKey = comparisonQueries.map((q) => q.dataUpdatedAt).join(',');

  const rows = useMemo(() => {
    if (!allRows) return [];
    const seqFilter = (r: { isl: number | null; osl: number | null; benchmark_type: string }) =>
      rowToScenario(r) === selectedScenario;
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
    if (comparisonDates.length === 0) {
      return sharedChartRows(
        allRows,
        [selectedScenario, selectedRunDate, overviewHistoryPair?.currentConfigKey],
        () => mainRows,
      );
    }
    const extraRows = comparisonQueries.flatMap((q, i) => {
      const filtered = filterOverviewHistoryRows(
        (q.data ?? []).filter(seqFilter),
        overviewHistoryPair?.baselineConfigKey,
      );
      const selected =
        selectedScenario === Scenario.AgenticTraces ? dedupeAgenticHistoryRuns(filtered) : filtered;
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
    comparisonDates,
    comparisonDataKey,
    selectedRunDate,
    overviewHistoryPair?.currentConfigKey,
    overviewHistoryPair?.baselineConfigKey,
  ]);

  const { chartData, hardwareConfig: rawHardwareConfig } = useMemo(() => {
    if (rows.length === 0 || !modelSystemPower)
      return {
        chartData: [] as InferenceData[][],
        hardwareConfig: {} as HardwareConfig,
      };
    return sharedChartData(
      rows,
      [selectedPercentile, tcoBasis, tokenBasis, chipBasis, modelSystemPower],
      () =>
        transformBenchmarkRows(
          rows,
          selectedPercentile,
          tcoBasis,
          tokenBasis,
          chipBasis,
          modelSystemPower,
        ),
    );
  }, [rows, selectedPercentile, tcoBasis, tokenBasis, chipBasis, modelSystemPower]);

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

  const chartDefinitionsFor = useCallback(
    (metric: string) =>
      (chartDefinitions as ChartDefinition[]).map((chartDef) => {
        const metricKey = metric.replace('y_', '') as YAxisMetricKey;

        const isAgentic = selectedScenario === Scenario.AgenticTraces;
        const effectiveXMetric =
          chartDef.chartType === 'e2e' ? selectedE2eXAxisMetric : selectedXAxisMetric;
        const resolved = resolveXAxisField(chartDef, metric, effectiveXMetric, {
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
          const labelKey = `${metric}_x_label` as keyof ChartDefinition;
          const labelZhKey = `${metric}_x_labelZh` as keyof ChartDefinition;
          if (effectiveXMetric === chartDef[`${metric}_x` as keyof ChartDefinition]) {
            xAxisLabel = (chartDef[labelKey] as string) || chartDef.x_label;
            xAxisLabelZh = (chartDef[labelZhKey] as string) || chartDef.x_labelZh;
          } else {
            xAxisLabel = isTtftOverride ? ttftLabel : chartDef.x_label;
            xAxisLabelZh = isTtftOverride ? ttftLabelZh : chartDef.x_labelZh;
          }
        } else if (resolved.branch === 'config-input-override') {
          const xLabelOverrideKey = `${metric}_x_label` as keyof ChartDefinition;
          const xLabelZhOverrideKey = `${metric}_x_labelZh` as keyof ChartDefinition;
          xAxisLabel = (chartDef[xLabelOverrideKey] as string) || chartDef.x_label;
          xAxisLabelZh = (chartDef[xLabelZhOverrideKey] as string) || chartDef.x_labelZh;
        } else if (resolved.branch === 'e2e-ttft-override') {
          xAxisLabel = ttftLabel;
          xAxisLabelZh = ttftLabelZh;
        }

        const headingKey = `${metric}_heading` as keyof ChartDefinition;
        let chartHeading = isTtftOverride
          ? `vs. ${ttftPctlWord} Time To First Token`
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
          metric === 'y_tokenRevenuePerGpuHour'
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
          tokenBasis === 'uncached' && countsInputTokens(metric)
            ? Object.fromEntries(
                (['label', 'title', 'chartTitle'] as const).flatMap((field) => [
                  [
                    `${metric}_${field}`,
                    withUncachedQualifier(
                      chartDef[`${metric}_${field}` as keyof ChartDefinition],
                      'en',
                    ),
                  ],
                  [
                    `${metric}_${field}Zh`,
                    withUncachedQualifier(
                      chartDef[`${metric}_${field}Zh` as keyof ChartDefinition],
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
          chipBasis === 'total' && CHIP_BASIS_METRICS.has(metric)
            ? Object.fromEntries(
                (['label', 'title', 'chartTitle'] as const).flatMap((field) => [
                  [
                    `${metric}_${field}`,
                    withTotalChipQualifier(labelled[`${metric}_${field}`], 'en'),
                  ],
                  [
                    `${metric}_${field}Zh`,
                    withTotalChipQualifier(labelled[`${metric}_${field}Zh`], 'zh'),
                  ],
                ]),
              )
            : {};
        const yLabelKey = `${metric}_label` as keyof ChartDefinition;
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
      selectedXAxisMode,
      selectedXAxisMetric,
      selectedE2eXAxisMetric,
      selectedPercentile,
      fixedSequenceStatistic,
      selectedScenario,
      tokenRevenuePriceSource,
      tokenBasis,
      chipBasis,
    ],
  );

  type Definitions = ReturnType<typeof chartDefinitionsFor>;
  const graphsFor = useCallback(
    (metric: string, compare: PowerCompare, definitions: Definitions) => {
      if (chartData.length === 0 && loading) return [];
      if (
        usesTokenSalePricing(metric) &&
        tokenRevenuePriceSource === 'openrouter' &&
        !tokenRevenuePricing
      ) {
        return [];
      }

      let dataSource: InferenceData[][] = chartData;
      if ((metric === 'y_costUser' || metric === 'y_tokensPerDollarUser') && userCosts) {
        dataSource = chartData.map((d) => calculateCostsForGpus(d, userCosts));
      }
      if (metric === 'y_powerUser' && userPowers) {
        dataSource = chartData.map((d) => calculatePowerForGpus(d, userPowers));
      }
      if (usesTokenSalePricing(metric)) {
        dataSource = chartData.map((d) => applyTokenRevenuePricing(d, tokenRevenuePricing));
      }

      const result = definitions.map(({ chartDefinition, metricKey, xAxisField }, index) => {
        const filteredData = applyScopeFilters(
          dataSource[index] || [],
          selectedGPUs,
          quickFilters,
          compareGpuPair,
        );

        const tokenType = tokenMetricTypeForConfigKey(metric);
        const metricData = filteredData.filter(
          (d) => metricKey in d && supportsPointTokenMetric(d, tokenType),
        );
        const hasMetric = metricData.length > 0;
        const isTtftX = typeof xAxisField === 'string' && xAxisField.endsWith('_ttft');
        const mappedData = hasMetric
          ? expandPowerCompareSeries(
              metricData.map((d) => remapInferencePoint(d, metricKey, xAxisField)),
              metric,
              compare,
            )
          : [];

        const isAgentic = selectedScenario === Scenario.AgenticTraces;

        const { data: processedData, clippedData } = partitionChartDataByLimits(
          mappedData,
          chartDefinition,
          metric,
          { isTtftX, isAgentic },
        );

        return {
          model: selectedModel,
          sequence: selectedScenario,
          chartDefinition,
          data: processedData,
          clippedData,
          ...(isAllInMeasuredConfigKey(metric)
            ? {
                tableData: expandPowerCompareSeries(
                  allInMeasuredTableData(filteredData, metricKey, xAxisField),
                  metric,
                  compare,
                ),
              }
            : {}),
        };
      });
      return result;
    },
    [
      chartData,
      loading,
      selectedModel,
      selectedScenario,
      selectedGPUs,
      userCosts,
      userPowers,
      tokenRevenuePricing,
      tokenRevenuePriceSource,
      compareGpuPair,
      selectedPercentile,
      quickFilters,
    ],
  );
  /** The graphs a metric draws over the loaded rows. */
  const graphsForMetric = useCallback(
    (metric: string, compare: PowerCompare): RenderableGraph[] =>
      sharedGraphs(graphsFor, [metric, compare, chartDefinitionsFor], () =>
        graphsFor(metric, compare, chartDefinitionsFor(metric)),
      ),
    [graphsFor, chartDefinitionsFor],
  );
  const graphs = useMemo(
    () => graphsForMetric(selectedYAxisMetric, powerCompare),
    [graphsForMetric, selectedYAxisMetric, powerCompare],
  );

  const selectionPoints = useMemo(
    () => applyScopeFilters(chartData[0] ?? [], selectedGPUs, quickFilters, compareGpuPair),
    [chartData, selectedGPUs, quickFilters, compareGpuPair],
  );

  return {
    graphs,
    graphsForMetric,
    selectionPoints,
    loading,
    refreshing,
    error,
    hardwareConfig,
    availableQuickFilters,
  };
}
