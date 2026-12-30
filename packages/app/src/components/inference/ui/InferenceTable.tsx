'use client';

import { canReproduce } from '@/lib/reproduce/gpu-vendor';
import { hidesDeployment } from '@/lib/catalog/serving-image';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';

import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import { type DataTableColumn, DataTable } from '@/components/ui/data-table';
import { metricLabel, xAxisLabel } from '@/lib/charts/chart-utils';
import {
  ACTIVE_TOKEN_ENERGY_CONFIG_KEY,
  isAllInMeasuredConfigKey,
  isQueryPercentileConfigKey,
} from '@/components/inference/metric-registry';
import {
  allInMeasuredStatusLabel,
  cachedShareLabel,
  inferenceTableYValue,
  querySplitLabel,
} from '@/components/inference/utils/inference-table-data';
import { inferPowerCompare, powerSeriesLabel } from '@/components/inference/utils/power-compare';
import { canonicalLatencyHeader } from '@/lib/export/latency-headers';
import { getPointLabel, hidesPointParallelism } from '@/components/inference/utils/tooltipUtils';
import { sortRowsByYMetric } from '@/components/inference/ui/inference-table-sort';
import { type Precision, getPrecisionLabel } from '@/lib/catalog/data-mappings';
import { getDisplayLabel } from '@/lib/shared/utils';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { usePowerXSurface } from '@/components/inference/ui/powerx-surface';
import type { PowerXRole } from '@/components/inference/powerx/powerx-role';
import { surfaceMetricText } from '@/components/inference/powerx/powerx-gpu-wording';
import {
  roleGpuCountLabel,
  roleGpuCounts,
  showRoleGpuColumns,
  type RoleGpuCount,
} from '@/components/inference/powerx/powerx-role-split';

const ReproduceDrawer = dynamic(
  () =>
    import('@/components/inference/reproduce/ReproduceDrawer').then(
      (module) => module.ReproduceDrawer,
    ),
  { ssr: false },
);

interface InferenceTableProps {
  data: InferenceData[];
  chartDefinition: ChartDefinition;
  selectedYAxisMetric: string;
  /** PowerX GPU role. Any role but All GPUs adds the Prefill GPUs / Decode GPUs columns. */
  role?: PowerXRole;
}

function roleGpuSortValue(count: RoleGpuCount): number {
  return count === 'aggregated' ? -1 : count;
}

const twoSignificantFigures = new Intl.NumberFormat('en-US', {
  minimumSignificantDigits: 2,
  maximumSignificantDigits: 2,
});

export function formatInferenceTableNumber(value: number | null, decimals?: number): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (decimals === undefined && abs > 0 && abs < 0.01) return twoSignificantFigures.format(value);
  const fixedDecimals = decimals ?? (abs >= 100 ? 0 : abs >= 1 ? 1 : 3);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: fixedDecimals,
    maximumFractionDigits: fixedDecimals,
  }).format(value);
}

export function inferenceTableHeaderLabels(
  chartDefinition: ChartDefinition,
  selectedYAxisMetric: string,
  locale: Locale,
  powerX = false,
) {
  const labels = {
    chip: locale === 'zh' ? '芯片' : 'Chip',
    precision: locale === 'zh' ? '精度' : 'Precision',
    tensorParallelism: 'TP',
    parallelism: locale === 'zh' ? '并行配置' : 'Parallelism',
    physicalChips: locale === 'zh' ? '物理芯片数' : 'Physical Chips',
    concurrency: locale === 'zh' ? '并发数' : 'Conc',
    series: locale === 'zh' ? '系列' : 'Series',
    prefillGpus: locale === 'zh' ? '预填充 GPU' : 'Prefill GPUs',
    decodeGpus: locale === 'zh' ? '解码 GPU' : 'Decode GPUs',
    yMetric: metricLabel(chartDefinition, selectedYAxisMetric, locale),
    xMetric: xAxisLabel(chartDefinition, locale),
    throughput: locale === 'zh' ? '单芯片吞吐量 (tok/s)' : 'Throughput/Chip (tok/s)',
    p90Ttft: locale === 'zh' ? 'P90 首 token 延迟 (s)' : 'P90 TTFT (s)',
    p90E2el: locale === 'zh' ? 'P90 端到端延迟 (s)' : 'P90 E2E Latency (s)',
    measuredGpuPower: locale === 'zh' ? 'GPU 实测功耗 (W/芯片)' : 'Measured GPU Power (W/chip)',
    estimateStatus: locale === 'zh' ? '整体估算状态' : 'All-in Estimate Status',
    totalTokenEnergy: locale === 'zh' ? 'J/总 token' : 'J/total token',
    cachedShare: locale === 'zh' ? '提示词缓存占比' : 'Cached prompt share',
    querySplit: locale === 'zh' ? '分摊依据' : 'Split by',
    queryRequests: locale === 'zh' ? '请求数' : 'Queries',
    reproduce: locale === 'zh' ? '复现' : 'Reproduce',
  };
  // PowerX says GPU where the shared headers say Chip; /infx keeps the shared headers.
  return powerX
    ? (Object.fromEntries(
        Object.entries(labels).map(([key, label]) => [key, surfaceMetricText(label, true, locale)]),
      ) as typeof labels)
    : labels;
}

/** Headers of metric columns wrap, so that the whole table fits next to unbroken chip names. */
const METRIC_CELL_STYLE = 'tabular-nums min-w-24 whitespace-normal!';
const PLOTTED_CELL_STYLE = `${METRIC_CELL_STYLE} max-md:min-w-28`;

const isPlotted = ({ id }: DataTableColumn<InferenceData>) => id === 'yMetric' || id === 'xMetric';

/** A phone fits little more than two columns, so there the plotted values follow the chip. */
const plottedValuesFirst = ([chip, ...rest]: DataTableColumn<InferenceData>[]) => [
  chip,
  ...rest.filter(isPlotted),
  ...rest.filter((column) => !isPlotted(column)),
];

/** A recorded P90 latency in seconds, or null when the run did not report it. */
export function p90LatencySeconds(row: InferenceData, key: 'p90_ttft' | 'p90_e2el'): number | null {
  if (row.rawMetricKeys && !row.rawMetricKeys.includes(key)) return null;
  const value = row[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export default function InferenceTable({
  data,
  chartDefinition,
  selectedYAxisMetric,
  role,
}: InferenceTableProps) {
  const locale = useLocale();
  // PowerX names the boundaries the way its Count control does.
  const powerX = usePowerXSurface();
  const seriesLabelStyle = powerX ? 'count' : 'basis';
  const yPath = chartDefinition[selectedYAxisMetric as keyof ChartDefinition] as string | undefined;
  const showAllInMeasured = isAllInMeasuredConfigKey(selectedYAxisMetric);
  // J per active token sits beside the J per total token it came from and its cached share's source.
  const showActiveToken = selectedYAxisMetric === ACTIVE_TOKEN_ENERGY_CONFIG_KEY;
  // A median or P90 per query sits beside the request split it came from, Measured or Assumed.
  const showQuerySplit = isQueryPercentileConfigKey(selectedYAxisMetric);
  const headers = useMemo(
    () => inferenceTableHeaderLabels(chartDefinition, selectedYAxisMetric, locale, powerX),
    [chartDefinition, selectedYAxisMetric, locale, powerX],
  );

  const sorted = useMemo(
    () => sortRowsByYMetric(data, chartDefinition, selectedYAxisMetric),
    [data, chartDefinition, selectedYAxisMetric],
  );
  const powerCompare = useMemo(() => inferPowerCompare(data), [data]);
  const showRoleGpus = showRoleGpuColumns(role, powerCompare);
  const isPhone = useIsMobileViewport();
  const [reproducePoint, setReproducePoint] = useState<InferenceData | null>(null);

  const columns = useMemo<DataTableColumn<InferenceData>[]>(
    () => [
      {
        id: 'chip',
        header: headers.chip,
        cell: (row) => getDisplayLabel(getInferenceHardwareConfig(row.hwKey, row.model, [row])),
        sortValue: (row) =>
          getDisplayLabel(getInferenceHardwareConfig(row.hwKey, row.model, [row])),
        keywords: (row) => getInferenceHardwareConfig(row.hwKey, row.model, [row]).gpu,
        className: 'font-medium whitespace-nowrap',
        importance: 'key',
        pinned: true,
      },
      {
        id: 'precision',
        header: headers.precision,
        cell: (row) => (row.precision ? getPrecisionLabel(row.precision as Precision) : ''),
        sortValue: (row) => row.precision ?? '',
        className: 'whitespace-nowrap',
        importance: 'key',
      },
      ...(powerCompare === 'none'
        ? []
        : [
            {
              id: 'series',
              header: headers.series,
              cell: (row: InferenceData) =>
                powerSeriesLabel(row, selectedYAxisMetric, powerCompare, locale, seriesLabelStyle),
              sortValue: (row: InferenceData) =>
                powerSeriesLabel(row, selectedYAxisMetric, powerCompare, locale, seriesLabelStyle),
              className: 'whitespace-nowrap',
              importance: 'key' as const,
            },
          ]),
      {
        id: 'parallelism',
        header: headers.parallelism,
        cell: (row) => getPointLabel(row) || '—',
        sortValue: (row) => getPointLabel(row),
        className: 'whitespace-nowrap',
        importance: 'key',
      },
      {
        id: 'tensorParallelism',
        header: headers.tensorParallelism,
        align: 'right',
        cell: (row) => (hidesPointParallelism(row) ? '—' : (row.decode_tp ?? row.tp)),
        sortValue: (row) => (hidesPointParallelism(row) ? 0 : (row.decode_tp ?? row.tp)),
        className: 'tabular-nums',
        importance: 'secondary',
      },
      {
        id: 'physicalChips',
        header: headers.physicalChips,
        align: 'right',
        cell: (row) => (hidesDeployment(row) ? '—' : (row.physicalChips ?? row.tp)),
        sortValue: (row) => (hidesDeployment(row) ? 0 : (row.physicalChips ?? row.tp)),
        importance: 'secondary',
      },
      {
        id: 'dp',
        header: 'DP',
        align: 'right',
        cell: (row) => (hidesPointParallelism(row) ? '—' : (row.dp ?? '—')),
        sortValue: (row) => (hidesPointParallelism(row) ? 0 : (row.dp ?? 0)),
        importance: 'secondary',
      },
      {
        id: 'concurrency',
        header: headers.concurrency,
        align: 'right',
        cell: (row) => row.conc,
        sortValue: (row) => row.conc,
        className: 'tabular-nums',
        importance: 'secondary',
      },
      {
        id: 'yMetric',
        header: headers.yMetric,
        align: 'right',
        cell: (row) => formatInferenceTableNumber(inferenceTableYValue(row, yPath)),
        sortValue: (row) => inferenceTableYValue(row, yPath) ?? '',
        className: showAllInMeasured ? `${PLOTTED_CELL_STYLE} md:min-w-36` : PLOTTED_CELL_STYLE,
        importance: 'key',
      },
      ...(showAllInMeasured
        ? [
            {
              id: 'measuredGpuPower',
              header: headers.measuredGpuPower,
              align: 'right' as const,
              cell: (row: InferenceData) =>
                formatInferenceTableNumber(row.measuredAvgPower?.y ?? null),
              sortValue: (row: InferenceData) => row.measuredAvgPower?.y ?? '',
              className: METRIC_CELL_STYLE,
              importance: 'key' as const,
            },
            {
              id: 'estimateStatus',
              header: headers.estimateStatus,
              cell: (row: InferenceData) =>
                allInMeasuredStatusLabel(row, selectedYAxisMetric.slice(2), locale),
              sortValue: (row: InferenceData) =>
                allInMeasuredStatusLabel(row, selectedYAxisMetric.slice(2), locale),
              className: 'w-28 min-w-28 sm:w-auto sm:min-w-48',
              importance: 'key' as const,
            },
          ]
        : []),
      ...(showActiveToken
        ? [
            {
              id: 'totalTokenEnergy',
              header: headers.totalTokenEnergy,
              align: 'right' as const,
              cell: (row: InferenceData) =>
                formatInferenceTableNumber(row.active_token_energy?.joulesPerTotalToken ?? null),
              sortValue: (row: InferenceData) => row.active_token_energy?.joulesPerTotalToken ?? '',
              className: METRIC_CELL_STYLE,
              importance: 'key' as const,
            },
            {
              id: 'cachedShare',
              header: headers.cachedShare,
              cell: (row: InferenceData) => cachedShareLabel(row, locale),
              sortValue: (row: InferenceData) => row.active_token_energy?.cachedShare ?? '',
              className: 'tabular-nums whitespace-nowrap',
              importance: 'key' as const,
            },
          ]
        : []),
      ...(showQuerySplit
        ? [
            {
              id: 'querySplit',
              header: headers.querySplit,
              cell: (row: InferenceData) => querySplitLabel(row, locale),
              sortValue: (row: InferenceData) => querySplitLabel(row, locale),
              className: 'whitespace-nowrap',
              importance: 'key' as const,
            },
            {
              id: 'queryRequests',
              header: headers.queryRequests,
              align: 'right' as const,
              cell: (row: InferenceData) =>
                formatInferenceTableNumber(row.query_energy?.requestCount ?? null, 0),
              sortValue: (row: InferenceData) => row.query_energy?.requestCount ?? '',
              className: 'tabular-nums',
              importance: 'key' as const,
            },
          ]
        : []),
      ...(showRoleGpus
        ? (['prefill', 'decode'] as const).map((pool) => ({
            id: pool,
            header: pool === 'prefill' ? headers.prefillGpus : headers.decodeGpus,
            align: 'right' as const,
            cell: (row: InferenceData) => {
              if (hidesPointParallelism(row)) return '—';
              const count = roleGpuCounts(row)[pool];
              const text = roleGpuCountLabel(count, locale);
              return count === 'aggregated' ? (
                <span className="text-muted-foreground" data-role-gpus="aggregated">
                  {text}
                </span>
              ) : (
                text
              );
            },
            sortValue: (row: InferenceData) => roleGpuSortValue(roleGpuCounts(row)[pool]),
            className: 'tabular-nums whitespace-nowrap',
            importance: 'key' as const,
          }))
        : []),
      {
        id: 'xMetric',
        header: headers.xMetric,
        align: 'right',
        cell: (row) => formatInferenceTableNumber(row.x),
        sortValue: (row) => row.x,
        className: PLOTTED_CELL_STYLE,
        importance: 'key',
      },
      {
        id: 'throughput',
        header: headers.throughput,
        align: 'right',
        cell: (row) => formatInferenceTableNumber(row.tput_per_gpu ?? 0, 1),
        sortValue: (row) => row.tput_per_gpu ?? 0,
        className: METRIC_CELL_STYLE,
        importance: 'key',
      },
      ...(['p90_ttft', 'p90_e2el'] as const)
        .filter(
          (key) =>
            canonicalLatencyHeader(xAxisLabel(chartDefinition, 'en')) !==
            (key === 'p90_ttft' ? 'P90 TTFT (s)' : 'P90 E2E Latency (s)'),
        )
        .map((key) => ({
          id: key,
          header: key === 'p90_ttft' ? headers.p90Ttft : headers.p90E2el,
          align: 'right' as const,
          cell: (row: InferenceData) => formatInferenceTableNumber(p90LatencySeconds(row, key), 3),
          sortValue: (row: InferenceData) => p90LatencySeconds(row, key) ?? '',
          className: METRIC_CELL_STYLE,
          importance: 'key' as const,
        })),
      {
        header: headers.reproduce,
        align: 'right',
        cell: (row) =>
          canReproduce(row) ? (
            <Button
              type="button"
              variant="outline"
              size="2xs"
              data-testid="inference-table-reproduce"
              onClick={() => setReproducePoint(row)}
            >
              {headers.reproduce}
            </Button>
          ) : null,
        className: 'whitespace-nowrap',
        importance: 'key',
      },
    ],
    [
      yPath,
      headers,
      chartDefinition,
      showAllInMeasured,
      showActiveToken,
      showQuerySplit,
      powerCompare,
      showRoleGpus,
      selectedYAxisMetric,
      locale,
      seriesLabelStyle,
    ],
  );
  const orderedColumns = useMemo(
    () => (isPhone ? plottedValuesFirst(columns) : columns),
    [columns, isPhone],
  );

  return (
    <>
      <DataTable
        data={sorted}
        columns={orderedColumns}
        testId="inference-results-table"
        analyticsPrefix="inference_table"
      />
      {reproducePoint === null ? null : (
        <ReproduceDrawer
          point={reproducePoint}
          source="table"
          onClose={() => setReproducePoint(null)}
        />
      )}
    </>
  );
}
