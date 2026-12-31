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
import { mixedPoolHardware } from '@/lib/catalog/pool-specs';
import { inferPowerCompare, powerSeriesLabel } from '@/components/inference/utils/power-compare';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { chartFrontier, isPowerCurveMetric } from '@/components/inference/utils/powerCurves';
import type { PowerXRole } from '@/components/inference/powerx/powerx-role';
import {
  roleGpuCountLabel,
  roleGpuCounts,
  showRoleGpuColumns,
} from '@/components/inference/powerx/powerx-role-split';
import type { SubmissionVolumeRow } from '@/lib/submissions/submissions-types';

import { scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { canonicalLatencyHeader } from '@/lib/export/latency-headers';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import type { ParetoDirection } from '@/lib/charts/chart-utils';
import { getDisplayLabel } from '@/lib/shared/utils';
import { pointParallelismLabel } from '@/components/inference/utils/parallelism-label';
import { pointTopologyKey, topologyLabel } from '@/components/inference/utils/topology-filter';

interface CsvData {
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

export interface InferenceCsvDisplayedMetrics {
  yHeader: string;
  yPath: string;
  xHeader: string;
  /** The plotted metric's frontier direction. Adds the Optimal column. */
  direction?: ParetoDirection;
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
  return typeof value === 'number' && Number.isFinite(value) ? value : '';
}

/** The rows on their line's frontier: all the chart draws while Optimal Only is on. */
function optimalRows(
  official: InferenceData[],
  overlay: InferenceData[],
  direction: ParetoDirection,
): Set<InferenceData> {
  const lines: Record<string, InferenceData[]> = {};
  const add = (point: InferenceData, line: string | undefined) => {
    (lines[`${scatterSeriesKey(point)}|${line}`] ??= []).push(point);
  };
  for (const point of official) add(point, point.date);
  for (const point of overlay) add(point, point.run_url);
  return new Set(
    Object.values(lines).flatMap((points) => {
      const frontier = new Set(chartFrontier(points, direction).map(({ x, y }) => `${x}|${y}`));
      return points.filter(({ x, y }) => frontier.has(`${x}|${y}`));
    }),
  );
}

function roleGpuCsvValue(point: InferenceData, pool: 'prefill' | 'decode'): number | string {
  const count = roleGpuCounts(point)[pool];
  return count === 'aggregated' ? roleGpuCountLabel(count, 'en') : count;
}

// The dashboard plots P90 by default, so P90 leads each family.
const LATENCY_STATS = [
  ['P90', 'p90'],
  ['Mean', 'mean'],
  ['Median', 'median'],
  ['P99', 'p99'],
  ['Std', 'std'],
] as const;
const LATENCY_FAMILIES = [
  ['TTFT (s)', 'ttft'],
  ['TPOT (s)', 'tpot'],
  ['Interactivity (tok/s/user)', 'intvty'],
  ['ITL (s)', 'itl'],
  ['E2E Latency (s)', 'e2el'],
] as const;
const ALL_LATENCY_COLUMNS = LATENCY_FAMILIES.flatMap(([label, field]) =>
  LATENCY_STATS.map(([stat, prefix]) => ({
    header: `${stat} ${label}`,
    key: `${prefix}_${field}`,
  })),
);
// The P90 metrics the dashboard reads first sit right after Date, in this order.
const LEAD_KEYS = ['p90_intvty', 'p90_ttft', 'p90_e2el'];
const LEAD_COLUMNS = LEAD_KEYS.map((key) =>
  ALL_LATENCY_COLUMNS.find((column) => column.key === key)!,
);
const LATENCY_COLUMNS = ALL_LATENCY_COLUMNS.filter((column) => !LEAD_KEYS.includes(column.key));
// Plotted columns follow the lead latencies.
const DISPLAYED_COLUMN_INDEX = 10 + LEAD_COLUMNS.length;

const runIdFromUrl = (url: string | undefined): string =>
  url?.match(/\/runs\/(?<runId>\d+)/u)?.groups?.runId ?? '';
const runAttemptFromUrl = (url: string | undefined): string =>
  url?.match(/\/attempts\/(?<attempt>\d+)/u)?.groups?.attempt ?? '';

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
  const optimal =
    displayedMetrics?.direction && !isPowerCurveMetric(plottedMetric)
      ? optimalRows(data, overlayData, displayedMetrics.direction)
      : null;
  // Only an export holding a row whose pools run on different chips names each pool's chip.
  const showPoolHardware = allPoints.some((d) => !d.hidden && mixedPoolHardware(d));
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
    ...LEAD_COLUMNS.map((column) => column.header),
    'Throughput/Chip (tok/s)',
    'Output Throughput/Chip (tok/s)',
    'Input Throughput/Chip (tok/s)',
    ...LATENCY_COLUMNS.map((column) => column.header),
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
    'Scenario',
    'Benchmark ID',
    'Run Date',
    'GitHub Run ID',
    'Run Attempt',
    'Benchmark Type',
    'Image',
    'Offload Mode',
    'Prefill Workers',
    'Decode Workers',
    'KV Offloading',
    'Spec Algorithm',
    'Spec Draft Model',
    'PP',
    'Recipe Fingerprint',
    'Configuration',
    'Parallelism',
    'Topology',
    'Prefill TP',
    'Prefill EP',
    'Prefill PP',
    'Prefill DP Attention',
    'Prefill DCP',
    'Prefill PCP',
    'Prefill DWDP',
    'Decode TP',
    'Decode EP',
    'Decode PP',
    'Decode DP Attention',
    'Decode DCP',
    'Decode PCP',
    ...(showPowerSeries ? ['Power Series'] : []),
    ...(showRoleGpus ? ['Prefill GPUs', 'Decode GPUs'] : []),
    ...(showAllInMeasured ? ['Measured GPU Power (W/chip)', 'All-in Estimate Status'] : []),
    ...(showActiveToken
      ? ['Measured J per Total Token (J/tok)', 'Cached Prompt Share', 'Cached Share Source']
      : []),
    ...(showQuerySplit ? ['Per-Query Split', 'Per-Query Requests'] : []),
    ...(showPoolHardware ? ['Prefill Hardware Key', 'Decode Hardware Key'] : []),
    ...(optimal ? ['Optimal'] : []),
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
          !headers.includes(canonicalLatencyHeader(column.header)) &&
          columns.findIndex((candidate) => candidate.header === column.header) === index,
      )
    : [];
  headers.splice(DISPLAYED_COLUMN_INDEX, 0, ...displayedColumns.map((column) => column.header));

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
        ...LEAD_COLUMNS.map((column) => benchmarkMetric(d, column.key)),
        benchmarkMetric(d, 'tput_per_gpu'),
        benchmarkMetric(d, 'output_tput_per_gpu'),
        benchmarkMetric(d, 'input_tput_per_gpu'),
        ...LATENCY_COLUMNS.map((column) => benchmarkMetric(d, column.key)),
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
        sequence,
        d.id ?? '',
        d.actualDate ?? d.date,
        runIdFromUrl(d.run_url),
        runAttemptFromUrl(d.run_url),
        d.benchmark_type ?? '',
        d.image ?? '',
        d.offload_mode ?? '',
        d.prefill_num_workers ?? '',
        d.decode_num_workers ?? '',
        d.kv_offloading ?? '',
        d.spec_algorithm ?? '',
        d.spec_draft_model ?? '',
        d.pp ?? '',
        d.recipe_fingerprint ?? '',
        getDisplayLabel(getInferenceHardwareConfig(d.hwKey, d.model, [d])),
        pointParallelismLabel(d),
        topologyLabel(pointTopologyKey(d), 'en'),
        d.prefill_tp ?? '',
        d.prefill_ep ?? '',
        d.prefill_pp ?? '',
        d.prefill_dp_attention ?? '',
        d.prefill_dcp_size ?? '',
        d.prefill_pcp_size ?? '',
        d.prefill_dwdp_size ?? '',
        d.decode_tp ?? '',
        d.decode_ep ?? '',
        d.decode_pp ?? '',
        d.decode_dp_attention ?? '',
        d.decode_dcp_size ?? '',
        d.decode_pcp_size ?? '',
        ...(showPowerSeries ? [powerSeriesLabel(d, plottedMetric, powerCompare, 'en')] : []),
        ...(showRoleGpus ? [roleGpuCsvValue(d, 'prefill'), roleGpuCsvValue(d, 'decode')] : []),
        ...(showAllInMeasured
          ? [d.measuredAvgPower?.y ?? '', allInMeasuredStatusLabel(d, plottedMetric.slice(2), 'en')]
          : []),
        ...(showActiveToken ? activeTokenCsvValues(d) : []),
        ...(showQuerySplit ? [querySplitLabel(d, 'en'), d.query_energy?.requestCount ?? ''] : []),
        ...(showPoolHardware
          ? mixedPoolHardware(d)
            ? [d.prefill_hw ?? '', d.decode_hw ?? '']
            : ['', '']
          : []),
        ...(optimal ? [optimal.has(d)] : []),
      ];
      row.splice(DISPLAYED_COLUMN_INDEX, 0, ...displayedColumns.map((column) => column.value(d)));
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

/** A calculator cost of 0 means the tier publishes no rate: an empty cell, never 0. */
const pricedCost = (cost: number | undefined): number | string =>
  cost !== undefined && cost > 0 ? cost : '';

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
    pricedCost(r.cost),
    pricedCost(r.costInput),
    pricedCost(r.costOutput),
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
