import type { InferenceData, PowerCompare } from '../types';
import { getMeasuredMetricConfig } from '../measured-metric-config';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { hardwareLegendLabel } from '@/lib/views-api/legend';
import { isPositive, type PowerBasis } from '@/lib/power/power-basis';
import { observedPoints } from './equal-service-comparison';
import {
  allInMeasuredUnavailableReason,
  type AllInUnavailableReason,
} from './inference-table-data';
import { powerBreakdownSeriesKey, type PowerBreakdownSeries } from './power-breakdown';
import { powerCompareVariants } from './power-compare';

// The legend's label, read from all of a chip's rows: one SMG row names the whole chip.
const chipLabel = ([point, ...rest]: readonly InferenceData[]): string =>
  [
    hardwareLegendLabel(point.hwKey, point.model, [point, ...rest]),
    getPrecisionLabel(point.precision as Precision),
  ]
    .filter(Boolean)
    .join(' ');

/**
 * Chips that have measured GPU power on screen but no whole-system breakdown,
 * so the compare bars can say why they are missing instead of silently
 * dropping them. Keyed the same way as the breakdown series (hardware + precision).
 */
export function chipsWithoutSystemModel(
  points: readonly InferenceData[],
  series: readonly Pick<PowerBreakdownSeries, 'key'>[],
): string[] {
  const covered = new Set(series.map((entry) => entry.key));
  const missing = new Map<string, InferenceData[]>();
  for (const point of observedPoints(points)) {
    if (!isPositive(point.measuredAvgPower?.y)) continue;
    const key = powerBreakdownSeriesKey(point);
    if (covered.has(key)) continue;
    const rows = missing.get(key) ?? [];
    rows.push(point);
    missing.set(key, rows);
  }
  return [...missing.values()].map(chipLabel).toSorted((a, b) => a.localeCompare(b));
}

const isModeled = (basis: PowerBasis) => basis === 'it-modeled' || basis === 'utility-modeled';

interface UnplottedPowerChip {
  label: string;
  points: number;
  /** Set on unofficial-run lines so the note can use the run's legend color. */
  overlayRunIndex?: number;
}

export interface UnplottedPowerReason {
  reason: AllInUnavailableReason;
  points: number;
  chips: UnplottedPowerChip[];
}

export interface UnplottedModeledPower {
  /**
   * `points` when the chart's own metric is modeled: the chart drops a point without its own
   * value before it adds compare lines (`useChartData`, `processOverlayChartDataWithClipping`),
   * so even its GPU line is not drawn. `lines` when the own metric is GPU-measured: only their
   * Boundary: All IT and facility lines are missing (Optimal Only may still hide the GPU point).
   */
  missing: 'points' | 'lines';
  /** The modeled boundaries the chart draws, in draw order. */
  bases: PowerBasis[];
  reasons: UnplottedPowerReason[];
}

/**
 * Points with measured GPU power that have no value on a modeled IT or facility series the
 * chart draws, grouped by why. No unavailable reason yields a modeled watt figure, so these
 * points have no honest position on an IT or facility axis: the chart names them instead.
 */
export function unplottedModeledPower(
  official: readonly InferenceData[],
  overlay: readonly InferenceData[],
  metric: string,
  compare: PowerCompare,
  runIndex: (point: InferenceData) => number,
): UnplottedModeledPower | null {
  const basis = getMeasuredMetricConfig(metric)?.basis;
  const own = basis && isModeled(basis) ? [{ basis, field: metric.slice(2) }] : [];
  const series = [
    ...own,
    ...powerCompareVariants(metric, compare).flatMap(({ variant, field }) =>
      variant.kind === 'basis' && field !== null && isModeled(variant.id)
        ? [{ basis: variant.id, field }]
        : [],
    ),
  ];
  if (series.length === 0) return null;
  // One chip per hardware + precision, and per unofficial run, as the legend splits them.
  const chips = new Map<string, { rows: InferenceData[]; run: number | undefined }>();
  const collect = (point: InferenceData, run: number | undefined) => {
    const key = `${powerBreakdownSeriesKey(point)}|${run ?? ''}`;
    const chip = chips.get(key) ?? { rows: [], run };
    chip.rows.push(point);
    chips.set(key, chip);
  };
  for (const point of official) collect(point, undefined);
  for (const point of overlay) collect(point, runIndex(point));
  const groups = new Map<AllInUnavailableReason, UnplottedPowerChip[]>();
  for (const { rows, run } of chips.values()) {
    const counts = new Map<AllInUnavailableReason, number>();
    for (const point of rows) {
      if (point.powerVariant || !isPositive(point.measuredAvgPower?.y)) continue;
      const reason = series
        .map(({ field }) => allInMeasuredUnavailableReason(point, field))
        .find((r) => r !== null);
      if (reason) counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
    for (const [reason, points] of counts) {
      const chip = { label: chipLabel(rows), points, overlayRunIndex: run };
      groups.set(reason, [...(groups.get(reason) ?? []), chip]);
    }
  }
  if (groups.size === 0) return null;
  return {
    missing: own.length > 0 ? 'points' : 'lines',
    bases: [...new Set(series.map((entry) => entry.basis))],
    reasons: [...groups].map(([reason, list]) => ({
      reason,
      points: list.reduce((sum, chip) => sum + chip.points, 0),
      chips: list,
    })),
  };
}
