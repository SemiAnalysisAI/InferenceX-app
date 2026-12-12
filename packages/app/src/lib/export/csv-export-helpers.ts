import {
  ACTIVE_TOKEN_ENERGY_CONFIG_KEY,
  isAllInMeasuredConfigKey,
  isQueryPercentileConfigKey,
} from '@/components/inference/metric-registry';
import {
  allInMeasuredStatusLabel,
  cachedShareSourceLabel,
  inferenceTableYValue,
  querySplitLabel,
} from '@/components/inference/utils/inference-table-data';
import type { InferenceData, TrendDataPoint } from '@/components/inference/types';
import { inferPowerCompare, powerSeriesLabel } from '@/components/inference/utils/power-compare';
import type { PowerXRole } from '@/components/inference/powerx/powerx-role';
import {
  roleGpuCountLabel,
  roleGpuCounts,
  showRoleGpuColumns,
} from '@/components/inference/powerx/powerx-role-split';
import type { SubmissionVolumeRow } from '@/lib/submissions/submissions-types';

import { scenarioToIslOsl } from '@semianalysisai/inferencex-constants';

interface CsvData {
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

export interface InferenceCsvDisplayedMetrics {
  yHeader: string;
  yPath: string;
  xHeader: string;
}

function nestedMetric(point: InferenceData, path: string): number | '' {
  const [key, nestedKey] = path.split('.');
  const value = point[key as keyof InferenceData];
  if (nestedKey && typeof value === 'object' && value !== null && nestedKey in value) {
    const nestedValue = (value as Record<string, unknown>)[nestedKey];
    return typeof nestedValue === 'number' && Number.isFinite(nestedValue) ? nestedValue : '';
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : '';
}

function benchmarkMetric(point: InferenceData, key: string): number | '' {
  if (point.rawMetricKeys && !point.rawMetricKeys.includes(key)) return '';
  const value = point[key as keyof InferenceData];
  return typeof value === 'number' ? value : '';
}

function roleGpuCsvValue(point: InferenceData, pool: 'prefill' | 'decode'): number | string {
  const count = roleGpuCounts(point)[pool];
  return count === 'aggregated' ? roleGpuCountLabel(count, 'en') : count;
}

export function inferenceChartToCsv(
  data: InferenceData[],
  model: string,
  sequence: string,
  overlayData: InferenceData[] = [],
  displayedMetrics?: InferenceCsvDisplayedMetrics,
  role: PowerXRole = 'all',
): CsvData {
  const islOsl = scenarioToIslOsl(sequence);
  const allPoints = [...data, ...overlayData];
  const powerCompare = inferPowerCompare(allPoints);
  const showPowerSeries = powerCompare !== 'none';
  // PowerX GPU roles: pool sizes per row; aggregated rows read "aggregated", never 0.
  const showRoleGpus = showRoleGpuColumns(role, powerCompare);
  const plottedMetric = displayedMetrics ? `y_${displayedMetrics.yPath.split('.')[0]}` : '';
  const showAllInMeasured = isAllInMeasuredConfigKey(plottedMetric);
  const showActiveToken = plottedMetric === ACTIVE_TOKEN_ENERGY_CONFIG_KEY;
  const showQuerySplit = isQueryPercentileConfigKey(plottedMetric);
  const headers = [
    'Model',
    'ISL',
    'OSL',
    'Hardware',
    'Hardware Key',
    'Framework',
    'Precision',
    'TP',
    'Concurrency',
    'Date',
    'Throughput/Chip (tok/s)',
    'Output Throughput/Chip (tok/s)',
    'Input Throughput/Chip (tok/s)',
    'Mean TTFT (s)',
    'Median TTFT (s)',
    'P99 TTFT (s)',
    'Std TTFT (s)',
    'Mean TPOT (s)',
    'Median TPOT (s)',
    'P99 TPOT (s)',
    'Std TPOT (s)',
    'Mean Interactivity (tok/s/user)',
    'Median Interactivity (tok/s/user)',
    'P99 Interactivity (tok/s/user)',
    'Std Interactivity (tok/s/user)',
    'Mean ITL (s)',
    'Median ITL (s)',
    'P99 ITL (s)',
    'Std ITL (s)',
    'Mean E2E Latency (s)',
    'Median E2E Latency (s)',
    'P99 E2E Latency (s)',
    'Std E2E Latency (s)',
    'Disaggregated',
    'Num Prefill Chips',
    'Num Decode Chips',
    'Spec Decoding',
    'EP',
    'DP Attention',
    'Is Multinode',
    'Run URL',
    'Physical Chips',
    'DP',
    ...(showPowerSeries ? ['Power Series'] : []),
    ...(showRoleGpus ? ['Prefill GPUs', 'Decode GPUs'] : []),
    ...(showAllInMeasured ? ['Measured GPU Power (W/chip)', 'All-in Estimate Status'] : []),
    ...(showActiveToken
      ? ['Measured J per Total Token (J/tok)', 'Cached Prompt Share', 'Cached Share Source']
      : []),
    ...(showQuerySplit ? ['Per-Query Split', 'Per-Query Requests'] : []),
  ];

  const displayedColumns = displayedMetrics
    ? [
        {
          header: displayedMetrics.yHeader,
          value: (point: InferenceData) =>
            point.powerVariant
              ? (inferenceTableYValue(point) ?? '')
              : nestedMetric(point, displayedMetrics.yPath),
        },
        {
          header: displayedMetrics.xHeader,
          value: (point: InferenceData) => (Number.isFinite(point.x) ? point.x : ''),
        },
      ].filter(
        (column, index, columns) =>
          !headers.includes(column.header) &&
          columns.findIndex((candidate) => candidate.header === column.header) === index,
      )
    : [];
  headers.splice(10, 0, ...displayedColumns.map((column) => column.header));

  const rows = allPoints
    .filter((d) => !d.hidden)
    .map((d) => {
      const row = [
        model,
        islOsl?.isl ?? '',
        islOsl?.osl ?? '',
        d.hw ?? '',
        d.hwKey,
        d.framework ?? '',
        d.precision,
        d.decode_tp ?? d.tp,
        d.conc,
        d.date,
        benchmarkMetric(d, 'tput_per_gpu'),
        benchmarkMetric(d, 'output_tput_per_gpu'),
        benchmarkMetric(d, 'input_tput_per_gpu'),
        benchmarkMetric(d, 'mean_ttft'),
        benchmarkMetric(d, 'median_ttft'),
        benchmarkMetric(d, 'p99_ttft'),
        benchmarkMetric(d, 'std_ttft'),
        benchmarkMetric(d, 'mean_tpot'),
        benchmarkMetric(d, 'median_tpot'),
        benchmarkMetric(d, 'p99_tpot'),
        benchmarkMetric(d, 'std_tpot'),
        benchmarkMetric(d, 'mean_intvty'),
        benchmarkMetric(d, 'median_intvty'),
        benchmarkMetric(d, 'p99_intvty'),
        benchmarkMetric(d, 'std_intvty'),
        benchmarkMetric(d, 'mean_itl'),
        benchmarkMetric(d, 'median_itl'),
        benchmarkMetric(d, 'p99_itl'),
        benchmarkMetric(d, 'std_itl'),
        benchmarkMetric(d, 'mean_e2el'),
        benchmarkMetric(d, 'median_e2el'),
        benchmarkMetric(d, 'p99_e2el'),
        benchmarkMetric(d, 'std_e2el'),
        d.disagg ?? false,
        showRoleGpus ? roleGpuCsvValue(d, 'prefill') : (d.num_prefill_gpu ?? ''),
        showRoleGpus ? roleGpuCsvValue(d, 'decode') : (d.num_decode_gpu ?? ''),
        d.spec_decoding ?? '',
        d.ep ?? '',
        d.dp_attention ?? '',
        d.is_multinode ?? '',
        d.run_url ?? '',
        d.physicalChips ?? d.tp,
        d.dp ?? '',
        ...(showPowerSeries ? [powerSeriesLabel(d, plottedMetric, powerCompare, 'en')] : []),
        ...(showRoleGpus ? [roleGpuCsvValue(d, 'prefill'), roleGpuCsvValue(d, 'decode')] : []),
        ...(showAllInMeasured
          ? [d.measuredAvgPower?.y ?? '', allInMeasuredStatusLabel(d, plottedMetric.slice(2), 'en')]
          : []),
        ...(showActiveToken ? activeTokenCsvValues(d) : []),
        ...(showQuerySplit ? [querySplitLabel(d, 'en'), d.query_energy?.requestCount ?? ''] : []),
      ];
      row.splice(10, 0, ...displayedColumns.map((column) => column.value(d)));
      return row;
    });

  return { headers, rows };
}

function activeTokenCsvValues(point: InferenceData): (number | string)[] {
  const energy = point.active_token_energy;
  return energy
    ? [
        energy.joulesPerTotalToken,
        energy.cachedShare,
        cachedShareSourceLabel(energy.cachedShareSource, 'en'),
      ]
    : ['', '', ''];
}

export function evaluationChartToCsv(
  data: {
    configLabel: string;
    physicalChips?: number;
    dp?: number;
    hwKey: string | number;
    score: number;
    scoreError?: number;
    minScore?: number;
    maxScore?: number;
    model: string;
    benchmark: string;
    specDecode: string;
    precision: string;
    framework: string;
    tp: number;
    ep: number;
    dp_attention: boolean;
    conc: number;
    date: string;
  }[],
): CsvData {
  const headers = [
    'Configuration',
    'Hardware Key',
    'Model',
    'Benchmark',
    'Mean Score',
    'Score Error',
    'Min Score',
    'Max Score',
    'Precision',
    'Framework',
    'Spec Decoding',
    'TP',
    'EP',
    'DP Attention',
    'Concurrency',
    'Date',
    'Physical Chips',
    'DP',
  ];

  const rows = data.map((d) => [
    d.configLabel.replaceAll('\n', ' '),
    d.hwKey,
    d.model,
    d.benchmark,
    d.score,
    d.scoreError ?? '',
    d.minScore ?? '',
    d.maxScore ?? '',
    d.precision,
    d.framework,
    d.specDecode,
    d.tp,
    d.ep,
    d.dp_attention,
    d.conc,
    d.date,
    d.physicalChips ?? '',
    d.dp ?? '',
  ]);

  return { headers, rows };
}

export function calculatorChartToCsv(
  results: {
    resultKey: string;
    hwKey: string;
    precision?: string;
    value: number;
    outputTputValue?: number;
    inputTputValue?: number;
    cost?: number;
    costInput?: number;
    costOutput?: number;
    tpPerMw?: number;
    inputTpPerMw?: number;
    outputTpPerMw?: number;
    concurrency?: number;
  }[],
  targetInteractivity: number,
  getLabel?: (hwKey: string) => string,
): CsvData {
  const headers = [
    'Chip',
    'Hardware Key',
    'Precision',
    'Total Throughput (tok/s/chip)',
    'Output Throughput (tok/s/chip)',
    'Input Throughput (tok/s/chip)',
    'Cost per Million Total Tokens ($)',
    'Cost per Million Input Tokens ($)',
    'Cost per Million Output Tokens ($)',
    'Total tok/s/MW',
    'Input tok/s/MW',
    'Output tok/s/MW',
    'Concurrency at Operating Point',
    'Target Interactivity (tok/s/user)',
  ];

  const rows = results.map((r) => [
    getLabel ? getLabel(r.hwKey) : r.resultKey,
    r.hwKey,
    r.precision ?? '',
    r.value,
    r.outputTputValue ?? '',
    r.inputTputValue ?? '',
    r.cost ?? '',
    r.costInput ?? '',
    r.costOutput ?? '',
    r.tpPerMw ?? '',
    r.inputTpPerMw ?? '',
    r.outputTpPerMw ?? '',
    r.concurrency ?? '',
    targetInteractivity,
  ]);

  return { headers, rows };
}

export function historicalTrendToCsv(
  trendLines: Map<string, TrendDataPoint[]>,
  lineConfigs: { id: string; label: string; precision?: string }[],
  metricLabel: string,
  targetInteractivity: number,
  interactivityStatistic: 'median' | 'p90' = 'median',
): CsvData {
  const headers = [
    'Chip',
    'Hardware Key',
    'Precision',
    'Date',
    metricLabel,
    `${interactivityStatistic === 'p90' ? 'P90 ' : ''}Interactivity (tok/s/user)`,
    'Synthetic',
    `Target ${interactivityStatistic === 'p90' ? 'P90 ' : ''}Interactivity (tok/s/user)`,
  ];

  const configById = new Map(lineConfigs.map((c) => [c.id, c]));

  const rows: (string | number | boolean | null | undefined)[][] = [];
  for (const [groupKey, points] of trendLines) {
    const config = configById.get(groupKey);
    if (!config) continue;
    const baseHwKey = groupKey.includes('__') ? groupKey.split('__')[0] : groupKey;
    for (const p of points) {
      rows.push([
        config.label,
        baseHwKey,
        config.precision ?? '',
        p.date,
        p.value,
        p.x,
        p.synthetic ?? false,
        targetInteractivity,
      ]);
    }
  }

  return { headers, rows };
}

export function submissionsVolumeToCsv(volume: SubmissionVolumeRow[]): CsvData {
  const headers = ['Date', 'Hardware', 'Datapoints'];

  const rows = [...volume]
    .toSorted((a, b) => a.date.localeCompare(b.date) || a.hardware.localeCompare(b.hardware))
    .map((r) => [r.date, r.hardware, r.datapoints]);

  return { headers, rows };
}
