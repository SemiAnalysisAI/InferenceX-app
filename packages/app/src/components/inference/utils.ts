import { getGpuSpecs, hardwareKeyMatchesAnyBase, type TcoBasis } from '@/lib/catalog/constants';

import chartDefinitions, { isAllInMeasuredConfigKey } from '@/components/inference/metric-registry';
import { allInMeasuredTableData } from '@/components/inference/utils/inference-table-data';
import {
  resolveXAxisField,
  type FixedSequenceStatistic,
} from '@/components/inference/utils/resolveXAxisField';
import { remapInferencePoint } from '@/lib/charts/chart-utils';
import { expandPowerCompareSeries } from '@/components/inference/utils/power-compare';
import { scatterPointJoinId } from '@/components/inference/utils/point-identity';
import { applyUtilization } from '@/components/inference/utils/utilization';

import type {
  ChartDefinition,
  ClippedInferenceData,
  HardwareConfig,
  InferenceData,
  OverlayData,
  PowerCompare,
  RenderableGraph,
  UtilizationBaseline,
  YAxisMetricKey,
} from './types';
import type { XAxisMode } from './hooks/useChartData';

export interface ProcessedChartData {
  data: InferenceData[];
  clippedData: ClippedInferenceData[];
  tableData?: InferenceData[];
}

export const filterDataByCostLimit = (
  data: InferenceData[],
  chartDefinition: ChartDefinition,
  selectedYAxisMetric: string,
): InferenceData[] => {
  const isCostMetric = selectedYAxisMetric.includes('cost') && selectedYAxisMetric !== 'y_costUser';

  if (!isCostMetric || !chartDefinition.y_cost_limit) {
    return data;
  }

  const metricKey = selectedYAxisMetric.replace('y_', '');

  const costFieldMap: Record<string, (point: InferenceData) => number | undefined> = {
    costh: (point) => point.costh?.y,
    costr: (point) => point.costr?.y,
    costhOutput: (point) => point.costhOutput?.y,
    costrOutput: (point) => point.costrOutput?.y,
    costhi: (point) => point.costhi?.y,
    costri: (point) => point.costri?.y,
    costUser: (point) => point.costUser?.y,
  };

  const getCostValue = costFieldMap[metricKey];

  if (!getCostValue) {
    return data;
  }

  return data.filter((point) => {
    const costValue = getCostValue(point);
    if (costValue === undefined) {
      return true;
    }
    return costValue <= chartDefinition.y_cost_limit!;
  });
};

export function partitionChartDataByLimits(
  data: InferenceData[],
  chartDefinition: ChartDefinition,
  selectedYAxisMetric: string,
  options: { isTtftX: boolean; isAgentic: boolean },
): ProcessedChartData {
  const costLimitApplies =
    selectedYAxisMetric.includes('cost') &&
    selectedYAxisMetric !== 'y_costUser' &&
    chartDefinition.y_cost_limit !== undefined;
  const latencyLimitApplies =
    options.isTtftX && !options.isAgentic && chartDefinition.y_latency_limit !== undefined;

  const visible: InferenceData[] = [];
  const clippedData: ClippedInferenceData[] = [];

  for (const point of data) {
    if (!Number.isFinite(point.x)) continue;
    const reasons: ClippedInferenceData['reasons'] = [];
    if (costLimitApplies && point.y > chartDefinition.y_cost_limit!) reasons.push('cost');
    if (latencyLimitApplies && point.x > chartDefinition.y_latency_limit!) {
      reasons.push('latency');
    }

    if (reasons.length > 0) clippedData.push({ point, reasons });
    else visible.push(point);
  }

  return { data: visible, clippedData };
}

// Two runs of one config can share a date, so the run and the row tell their points apart.
const datedPointId = (point: InferenceData) =>
  `${scatterPointJoinId(point, true)}|${point.run_url ?? ''}|${point.id ?? ''}`;

/**
 * Charts `rows` at `utilizationPct`. Below 100% it also charts them as measured and marks the
 * points the scaled chart lacks: utilization only removes a field without an idle window, so a
 * missing point lost its idle window, not its place on a frontier.
 */
export function chartAtUtilization(
  rows: InferenceData[],
  metricConfigKey: string,
  utilizationPct: number,
  toChart: (rows: InferenceData[]) => ProcessedChartData,
): ProcessedChartData & { utilizationBaseline?: UtilizationBaseline } {
  const scaled = applyUtilization(rows, metricConfigKey, utilizationPct).points;
  const chart = toChart(scaled);
  if (scaled === rows) return chart;
  const present = new Set(
    [...chart.data, ...chart.clippedData.map(({ point }) => point)].map(datedPointId),
  );
  const baseline = toChart(rows).data;
  const hidden = baseline.filter((point) => !present.has(datedPointId(point)));
  return hidden.length > 0 ? { ...chart, utilizationBaseline: { data: baseline, hidden } } : chart;
}

/**
 * Moves a chart onto another x axis: `place` gives a point its x there, or null when it has none.
 * The 100% baseline moves with it, so a point the axis cannot place is neither drawn nor hidden.
 */
export function placeChartOnX<T extends RenderableGraph>(
  graph: T,
  place: (point: InferenceData) => InferenceData | null,
): T {
  const placeAll = (points: InferenceData[]) =>
    points.map(place).filter((point): point is InferenceData => point !== null);
  const clippedData = (graph.clippedData ?? []).flatMap((entry) => {
    const point = place(entry.point);
    return point ? [{ ...entry, point }] : [];
  });
  const tableData = graph.tableData?.map((point) => place(point) ?? { ...point, x: NaN });
  const baseline = graph.utilizationBaseline;
  if (!baseline) return { ...graph, data: placeAll(graph.data), clippedData, tableData };
  const placed = new Map(baseline.data.map((point) => [point, place(point)]));
  const kept = (points: InferenceData[]) =>
    points.flatMap((point) => {
      const moved = placed.get(point);
      return moved ? [moved] : [];
    });
  return {
    ...graph,
    data: placeAll(graph.data),
    clippedData,
    tableData,
    utilizationBaseline: { data: kept(baseline.data), hidden: kept(baseline.hidden) },
  };
}

export function processOverlayChartData(
  data: InferenceData[],
  chartType: 'e2e' | 'interactivity',
  selectedYAxisMetric: string,
  selectedXAxisMetric: string | null,
  options?: {
    isAgentic?: boolean;
    selectedPercentile?: string;
    selectedXAxisMode?: XAxisMode;
    fixedSequenceStatistic?: FixedSequenceStatistic;
    restrictToNormalizedFrontier?: boolean;
    tcoBasis?: TcoBasis;
    powerCompare?: PowerCompare;
  },
): InferenceData[] {
  return processOverlayChartDataWithClipping(
    data,
    chartType,
    selectedYAxisMetric,
    selectedXAxisMetric,
    options,
  ).data;
}

export function processOverlayChartDataWithClipping(
  data: InferenceData[],
  chartType: 'e2e' | 'interactivity',
  selectedYAxisMetric: string,
  selectedXAxisMetric: string | null,
  options?: {
    isAgentic?: boolean;
    selectedPercentile?: string;
    selectedXAxisMode?: XAxisMode;
    fixedSequenceStatistic?: FixedSequenceStatistic;
    restrictToNormalizedFrontier?: boolean;
    tcoBasis?: TcoBasis;
    powerCompare?: PowerCompare;
  },
): ProcessedChartData {
  const chartDef = (chartDefinitions as ChartDefinition[]).find((d) => d.chartType === chartType);
  if (!chartDef) return { data: [], clippedData: [] };

  const metricKey = selectedYAxisMetric.replace('y_', '') as YAxisMetricKey;
  const isAgentic = options?.isAgentic === true;
  const selectedPercentile = options?.selectedPercentile ?? 'median';
  const sourceData =
    options?.tcoBasis === 'internal'
      ? data.map((point) => {
          const external = getGpuSpecs(point.hwKey, 'external');
          const internal = getGpuSpecs(point.hwKey, 'internal');
          const repriced = { ...point };
          for (const [provider, suffix] of [
            ['costh', 'H'],
            ['costr', 'R'],
          ] as const) {
            if (external[provider] <= 0 || internal[provider] <= 0) continue;
            const ratio = internal[provider] / external[provider];
            const costs = [provider, `${provider}i`, `${provider}Output`] as const;
            const purchasingPower = [
              `tokensPerDollar${suffix}`,
              `inputTokensPerDollar${suffix}`,
              `outputTokensPerDollar${suffix}`,
            ] as const;
            for (const key of [...costs, ...purchasingPower]) {
              const value = point[key];
              if (value)
                repriced[key] = {
                  ...value,
                  y: value.y * (key.startsWith('cost') ? ratio : 1 / ratio),
                };
            }
          }
          return repriced;
        })
      : data;

  const { xAxisField } = resolveXAxisField(chartDef, selectedYAxisMetric, selectedXAxisMetric, {
    isAgentic,
    percentile: selectedPercentile,
    xAxisMode: options?.selectedXAxisMode,
    fixedSequenceStatistic: options?.fixedSequenceStatistic,
  });

  const isTtftX = xAxisField.endsWith('_ttft');

  const processedData = expandPowerCompareSeries(
    sourceData
      .filter((d) => metricKey in d)
      .map((d) => remapInferencePoint(d, metricKey, xAxisField)),
    selectedYAxisMetric,
    options?.powerCompare ?? 'none',
  );

  const rooflineKey = `${selectedYAxisMetric}_roofline` as keyof ChartDefinition;
  if (options?.restrictToNormalizedFrontier && chartDef[rooflineKey]) {
    for (const point of processedData) {
      point.isOnNormalizedInteractivityFrontier = false;
    }
  }

  const partition = partitionChartDataByLimits(
    processedData,
    { ...chartDef, x_scale_field: xAxisField },
    selectedYAxisMetric,
    {
      isTtftX,
      isAgentic,
    },
  );
  const tableData = isAllInMeasuredConfigKey(selectedYAxisMetric)
    ? expandPowerCompareSeries(
        allInMeasuredTableData(sourceData, metricKey, xAxisField),
        selectedYAxisMetric,
        options?.powerCompare ?? 'none',
      )
    : undefined;
  if (
    !isAgentic ||
    chartType !== 'e2e' ||
    options?.selectedXAxisMode !== 'e2e-normalized-interactivity'
  ) {
    return { ...partition, ...(tableData ? { tableData } : {}) };
  }

  // Overlay rows are not persisted, so they carry the run's own normalized value.
  const normalizedField =
    selectedPercentile === 'p75' ? 'p75_e2e_norm_intvty' : 'p90_e2e_norm_intvty';
  const normalizedX = (point: InferenceData): number | undefined => {
    const x = point[normalizedField];
    return typeof x === 'number' && Number.isFinite(x) ? x : undefined;
  };
  return {
    data: partition.data.flatMap((point) => {
      const x = normalizedX(point);
      return x === undefined ? [] : [{ ...point, x }];
    }),
    clippedData: partition.clippedData.flatMap((entry) => {
      const x = normalizedX(entry.point);
      return x === undefined ? [] : [{ ...entry, point: { ...entry.point, x } }];
    }),
    ...(tableData
      ? { tableData: tableData.map((point) => ({ ...point, x: normalizedX(point) ?? NaN })) }
      : {}),
  };
}

/**
 * One chart's unofficial-run overlay from its priced rows; null when it has nothing to draw, list
 * or count as hidden by utilization.
 */
export function overlayChartData(
  rows: InferenceData[],
  hardwareConfig: HardwareConfig,
  chartType: 'e2e' | 'interactivity',
  selectedYAxisMetric: string,
  selectedXAxisMetric: string | null,
  options: NonNullable<Parameters<typeof processOverlayChartDataWithClipping>[4]> & {
    utilization: number;
    compareGpuPair?: readonly string[] | null;
  },
): Pick<
  OverlayData,
  'data' | 'clippedData' | 'tableData' | 'utilizationBaseline' | 'hardwareConfig'
> | null {
  const { utilization, compareGpuPair, ...processOptions } = options;
  const pair = compareGpuPair?.length === 2 ? compareGpuPair : null;
  const inPair = (point: InferenceData) =>
    !pair || hardwareKeyMatchesAnyBase(String(point.hwKey), pair);
  const chart = chartAtUtilization(rows, selectedYAxisMetric, utilization, (points) => {
    const processed = processOverlayChartDataWithClipping(
      points,
      chartType,
      selectedYAxisMetric,
      selectedXAxisMetric,
      processOptions,
    );
    return {
      data: processed.data.filter(inPair),
      clippedData: processed.clippedData.filter(({ point }) => inPair(point)),
      tableData: processed.tableData?.filter(inPair),
    };
  });
  if (
    chart.data.length === 0 &&
    chart.clippedData.length === 0 &&
    !chart.tableData?.length &&
    !chart.utilizationBaseline
  ) {
    return null;
  }

  // Utilization hides points, not hardware: a series it empties keeps its entry.
  const keys = new Set([
    ...(chart.tableData ?? chart.data).map((point) => String(point.hwKey)),
    ...chart.clippedData.map(({ point }) => String(point.hwKey)),
    ...(chart.utilizationBaseline?.hidden ?? []).map((point) => String(point.hwKey)),
  ]);
  return {
    ...chart,
    hardwareConfig: Object.fromEntries(
      Object.entries(hardwareConfig).filter(([key]) => keys.has(key)),
    ) as HardwareConfig,
  };
}
