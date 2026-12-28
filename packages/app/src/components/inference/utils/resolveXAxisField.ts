/**
 * @file resolveXAxisField.ts
 * @description Single source of truth for which data field a chart's x-axis
 * plots. Both the official pipeline (`useChartData.stableChartDefinitions`)
 * and the `?unofficialrun=` overlay pipeline (`processOverlayChartData`) call
 * this — they previously each carried a copy of the branch ladder held in sync
 * only by "must mirror" comments, and three of the four overlay-misalignment
 * bugs fixed on this branch were exactly that mirror drifting. Change the
 * resolution logic here and both paths move together.
 *
 * (`buildReplayTimeline.resolveXAxisField` is a third, older copy — replay is
 * fixed-seq-only today so its missing percentile handling is inert, but it
 * should adopt this resolver if replay ever grows agentic support.)
 */
import { withPercentile } from '@/lib/benchmarks/benchmark-transform';

import { isInputMetric as isInputMetricKey } from '../metric-registry';
import type { AggDataEntry, ChartDefinition } from '../types';
import type { XAxisMode } from '../hooks/useChartData';

export type FixedSequenceStatistic = 'mean' | 'median';

/** Which rung of the branch ladder chose the x field (drives label choice). */
export type XAxisBranch =
  | 'natural'
  | 'user-input-override'
  | 'config-input-override'
  | 'e2e-ttft-override'
  | 'e2e-normalized-override';

export interface ResolvedXAxis {
  /** The data field the x-axis plots (percentile-adjusted for agentic). */
  xAxisField: keyof AggDataEntry;
  /** The chart's natural latency metric, percentile-adjusted. */
  naturalX: keyof AggDataEntry;
  isInputMetric: boolean;
  isTtftOverride: boolean;
  branch: XAxisBranch;
}

/**
 * A service-metric field at the selected statistic: the percentile for agentic
 * rows, mean or median for fixed sequences. Fixed-sequence mean interactivity
 * is reciprocal mean TPOT, never the raw arithmetic-mean interactivity field.
 */
export function resolveServiceField(
  field: string,
  opts: { isAgentic: boolean; percentile: string; fixedSequenceStatistic?: FixedSequenceStatistic },
): keyof AggDataEntry {
  const { isAgentic, percentile, fixedSequenceStatistic = 'median' } = opts;
  const resolved = withPercentile(field, isAgentic ? percentile : fixedSequenceStatistic);
  return (
    !isAgentic && resolved === 'mean_intvty' ? 'mean_tpot_intvty' : resolved
  ) as keyof AggDataEntry;
}

/**
 * Resolve the x-axis data field for a chart definition + metric selection.
 *
 * Rules, in order:
 * - The global x-axis mode takes precedence over legacy per-input-metric
 *   overrides. Fixed-sequence service axes use the selected mean/median statistic.
 * - Natural x = the chart's latency metric at the selected percentile for
 *   agentic, mean or median for fixed-sequence. Mean interactivity uses
 *   reciprocal mean TPOT, never the raw arithmetic-mean interactivity field.
 * - Without a global mode, input metrics on the interactivity chart override x to a TTFT column:
 *   the user-picked metric for fixed-seq (the manual dropdown is hidden in
 *   agentic mode), else the config default.
 * - Any *_ttft `effectiveXMetric` overrides the e2e chart's x (the 'ttft'
 *   x-axis mode) — the percentile prefix was already reconciled by the
 *   x-axis-mode picker.
 * - The agentic 'e2e-normalized-interactivity' mode plots that field on the e2e chart.
 * - Agentic: the resolved field is rewritten to the selected percentile.
 *   Idempotent for overrides that already carry it (e.g. p90_ttft), and
 *   carries it onto config-default overrides (median_ttft → p90_ttft) and
 *   the natural intvty/e2el field.
 */
export function resolveXAxisField(
  chartDef: ChartDefinition,
  selectedYAxisMetric: string,
  effectiveXMetric: string | null,
  opts: {
    isAgentic: boolean;
    percentile: string;
    xAxisMode?: XAxisMode;
    fixedSequenceStatistic?: FixedSequenceStatistic;
  },
): ResolvedXAxis {
  const { isAgentic, percentile, xAxisMode } = opts;
  const serviceField = (field: string) => resolveServiceField(field, opts);
  const naturalX = serviceField(chartDef.x);

  const isInputMetric = isInputMetricKey(selectedYAxisMetric);
  // Any *_ttft metric counts — the x-axis-mode picker can select any
  // percentile (median/p75/p90/p99) depending on sequence kind.
  const hasTtftOverride =
    typeof effectiveXMetric === 'string' && effectiveXMetric.endsWith('_ttft');

  let xAxisField: keyof AggDataEntry = naturalX;
  let branch: XAxisBranch = 'natural';
  if (xAxisMode !== undefined) {
    if (xAxisMode === 'ttft' && chartDef.chartType === 'e2e') {
      xAxisField = serviceField('median_ttft');
      branch = 'e2e-ttft-override';
    } else if (
      isAgentic &&
      xAxisMode === 'e2e-normalized-interactivity' &&
      chartDef.chartType === 'e2e'
    ) {
      xAxisField = 'p90_e2e_norm_intvty';
      branch = 'e2e-normalized-override';
    }
  } else if (
    effectiveXMetric &&
    chartDef.chartType === 'interactivity' &&
    isInputMetric &&
    !isAgentic
  ) {
    xAxisField = effectiveXMetric as keyof AggDataEntry;
    branch = 'user-input-override';
  } else if (chartDef.chartType === 'interactivity' && isInputMetric) {
    const xOverrideKey = `${selectedYAxisMetric}_x` as keyof ChartDefinition;
    xAxisField = ((chartDef[xOverrideKey] as string) || chartDef.x) as keyof AggDataEntry;
    branch = 'config-input-override';
  } else if (chartDef.chartType === 'e2e' && hasTtftOverride) {
    xAxisField = effectiveXMetric as keyof AggDataEntry;
    branch = 'e2e-ttft-override';
  }

  if (isAgentic) {
    xAxisField = withPercentile(xAxisField, percentile) as keyof AggDataEntry;
  }

  return {
    xAxisField,
    naturalX,
    isInputMetric,
    isTtftOverride: xAxisField.endsWith('_ttft'),
    branch,
  };
}
