import type { InferenceData } from '@/components/inference/types';
import { resolveComparisonEntries } from '@/components/inference/utils/comparisonEntry';
import { applyQuickFilters, type QuickFilters } from '@/components/inference/utils/quickFilters';
import { dedupeRowsToLatestPerConfig as dedupeLatestBenchmarkSeries } from '@/lib/benchmarks/benchmark-run-selection';
import { GPU_ALIAS_TO_CANONICAL, hardwareKeyMatchesAnyBase } from '@/lib/catalog/constants';
import {
  overviewServingSeriesKey,
  type OverviewServingSeriesRow,
} from '@/lib/overview/overview-data';
import type { TokenMetricType } from '@/lib/benchmarks/token-metric-support';
/**
 * Chart x-axis variant selected by the dropdown in the Chart panel. The
 * inference provider and ChartDisplay import this single definition.
 */
export type XAxisMode = 'ttft' | 'e2e' | 'interactivity' | 'e2e-normalized-interactivity';

export const X_AXIS_MODES: readonly XAxisMode[] = [
  'ttft',
  'e2e',
  'interactivity',
  'e2e-normalized-interactivity',
];

/**
 * Modes whose x metric is derived from persisted per-request traces —
 * these only exist for agentic scenarios (fixed-seq rows have no
 * trace_replay blob to derive them from).
 */
export function isAgenticOnlyXAxisMode(mode: XAxisMode): boolean {
  return mode === 'e2e-normalized-interactivity';
}

/**
 * Date the main benchmarks query asks for. The latest run date maps to `''`, so it shares the key
 * the chart reads before availability resolves. A pinned run keeps its date.
 */
export function chartBenchmarkQueryDate(
  selectedRunDate: string | undefined,
  latestAvailableDate: string | undefined,
  asOfRunId: string | undefined,
): string | undefined {
  if (asOfRunId) return selectedRunDate ?? '';
  return selectedRunDate && latestAvailableDate && selectedRunDate === latestAvailableDate
    ? ''
    : selectedRunDate;
}

// A link can arrive cut off in the middle of its last date, which the API rejects.
const COMPLETE_ENTRY = /^\d{4}-\d{2}-\d{2}(?:~r|$)/u;

/** Build deduplicated comparison dates, excluding the main run date. */
export function buildComparisonDates(
  selectedGPUs: string[],
  selectedDates: string[],
  selectedDateRange: { startDate: string; endDate: string },
  selectedRunDate: string | undefined,
): string[] {
  if (selectedGPUs.length === 0) return [];
  // The primary query supplies only a plain-date series and may merge results
  // from other runs. A run-qualified entry always needs its exact snapshot and
  // date~rRUN series key, even when the run picker selected that same run.
  return resolveComparisonEntries(selectedDates, selectedDateRange).filter(
    (entry) => entry !== selectedRunDate && COMPLETE_ENTRY.test(entry),
  );
}

/** Filter data by GPU key, resolving aliases to canonical keys. */
export function filterByGPU<T extends { hwKey: unknown }>(
  data: T[],
  selectedGPUs: string[],
  aliasMap: Record<string, string>,
): T[] {
  if (selectedGPUs.length === 0) return data;
  return data.filter((dp) => {
    const hwKey = String(dp.hwKey);
    const canonical = aliasMap[hwKey];
    return (
      selectedGPUs.includes(hwKey) || (canonical !== undefined && selectedGPUs.includes(canonical))
    );
  });
}

/** Restrict one snapshot to the exact serving envelope selected by Overview. */
export function filterOverviewHistoryRows<T extends OverviewServingSeriesRow>(
  rows: T[],
  configKey: string | undefined,
): T[] {
  return configKey === undefined
    ? rows
    : rows.filter((row) => overviewServingSeriesKey(row) === configKey);
}

export type RooflineDirection = 'upper_left' | 'upper_right' | 'lower_left' | 'lower_right';
export const FLIP_MAP: Record<RooflineDirection, RooflineDirection> = {
  upper_left: 'upper_right',
  upper_right: 'upper_left',
  lower_left: 'lower_right',
  lower_right: 'lower_left',
};

/** Flip roofline direction when the x-axis is swapped. */
export function flipRooflineDirection(dir: RooflineDirection): RooflineDirection {
  return FLIP_MAP[dir];
}

/**
 * Roofline corner for a trace-derived x-axis mode. Derived modes render on the
 * e2e chart definition, whose corners assume lower-x-is-better; when the
 * derived metric is higher-is-better (E2E Normalized Interactivity) the corner mirrors
 * horizontally. This keeps the y-metric's own good direction — throughput and
 * tokens-per-dollar purchasing power land on an upper corner, while cost and
 * joules land on a lower one.
 */
export function derivedModeRoofline(
  configuredE2eCorner: RooflineDirection | undefined,
  higherXIsBetter: boolean,
): RooflineDirection | undefined {
  if (!configuredE2eCorner || !higherXIsBetter) return configuredE2eCorner;
  return flipRooflineDirection(configuredE2eCorner);
}

// Statistic words that may already prefix an x-axis label (from chart config
// or the TTFT override label). Trailing whitespace is consumed so a replace
// never doubles the separator space.
const X_LABEL_STAT_PREFIX_RE = /^(?:Median|Mean|P75|P90|P95|P99(?:\.9)?)\b\s*/iu;

/**
 * Agentic sequences plot percentile fields (e.g. `p90_intvty`, `p75_e2el`),
 * so the x-axis label must carry the selected percentile. Replaces an
 * existing leading statistic word (e.g. the TTFT override's "P90 Time To
 * First Token (s)") or prefixes the percentile when the configured label has
 * none (e.g. "Interactivity (tok/s/user)" → "P90 Interactivity (tok/s/user)").
 * Also used for the explicit Mean/Median labels on fixed-sequence service axes.
 */
export function applyAgenticPercentileToXLabel(label: string, pctlWord: string): string {
  return X_LABEL_STAT_PREFIX_RE.test(label)
    ? label.replace(X_LABEL_STAT_PREFIX_RE, `${pctlWord} `)
    : `${pctlWord} ${label}`;
}

/** The dedup key fields a chart series is identified by. */
interface DedupeRow {
  hardware: string;
  framework: string;
  spec_method: string;
  disagg: boolean;
  precision: string;
  offload_mode?: string | null;
  benchmark_type?: string;
  date: string;
  workflow_run_id?: number;
  run_started_at?: string | null;
}

// AgentX replacement scope matches benchmark_curve_scope in the SQL layer.
/**
 * Keep only the newest workflow run for each chart series. AgentX treats topology,
 * speculative decoding and offload as point properties within a complete curve.
 */
export function dedupeRowsToLatestPerConfig<T extends DedupeRow>(rows: T[]): T[] {
  return dedupeLatestBenchmarkSeries(rows);
}

/**
 * Coarse filters that apply to every y-axis metric: the explicit GPU picks, the
 * vendor / deployment / spec quick-filter pills, and the two-GPU compare scope.
 * Deliberately excludes the y-metric coverage filter, so the result is the set
 * of configs the user could have selected regardless of which axis is drawn.
 */
export function applyScopeFilters(
  points: InferenceData[],
  selectedGPUs: string[],
  quickFilters: QuickFilters,
  compareGpuPair?: readonly [string, string] | null,
): InferenceData[] {
  let scoped = filterByGPU(points, selectedGPUs, GPU_ALIAS_TO_CANONICAL);
  scoped = applyQuickFilters(scoped, quickFilters);
  if (compareGpuPair) {
    scoped = scoped.filter((d) => hardwareKeyMatchesAnyBase(String(d.hwKey), compareGpuPair));
  }
  return scoped;
}

/** A source that publishes only output throughput stores output_tput_per_gpu without tput_per_gpu. */
export function supportsPointTokenMetric(
  point: Pick<InferenceData, 'rawMetricKeys'>,
  tokenType: TokenMetricType,
): boolean {
  const keys = point.rawMetricKeys;
  return (
    tokenType === 'output' ||
    keys === undefined ||
    keys.includes('tput_per_gpu') ||
    !keys.includes('output_tput_per_gpu')
  );
}
