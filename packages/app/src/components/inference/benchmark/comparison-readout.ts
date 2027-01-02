import type { InferenceData } from '../types';
import { rankSystems } from '../utils/system-readings';
import {
  benchmarkCurves,
  compareAt,
  readingsAt,
  sourceGroups,
  speedRanges,
  type BenchmarkRows,
  type BenchmarkSelection,
  type Curve,
  type Reading,
} from './benchmark-data';
import { overlaySource } from './overlay-ranking';

/** A single result for the numeric readout, speed guide and priority line labels. */
export function comparisonReadout(
  selection: BenchmarkSelection,
  rows: BenchmarkRows,
  model: string,
  runIndexByUrl: Record<string, number>,
) {
  const { source, target, pair } = selection;
  const groups = sourceGroups(benchmarkCurves(rows, model, runIndexByUrl), runIndexByUrl);
  const group = groups.get(source);
  if (!target || !group?.curves.length) return null;

  const ranges = speedRanges(group.curves, pair);
  const data = {
    curves: group.curves,
    pair,
    ranges,
    multipleSources: groups.size > 1,
    runIndex: group.runIndex,
  };
  return readoutAt(data, target);
}

// A speed edit only changes the point at which we sample the same eligible curves.
// Keep the hidden series, run and selected hardware fixed until a filter changes.
export function readoutAt(
  data: {
    curves: Curve[];
    pair: BenchmarkSelection['pair'];
    ranges: ReturnType<typeof speedRanges>;
    multipleSources: boolean;
    runIndex: number | null;
  },
  target: number,
) {
  if (
    !Number.isSafeInteger(target) ||
    !data.ranges.some(({ min, max }) => min <= target && target <= max)
  )
    return null;
  const { pair } = data;
  const readings = readingsAt(data.curves, target);
  const match = pair && compareAt(readings, pair);
  // Never substitute the ranking leader when a filter removes either member of a pair.
  const results = match
    ? [match.subject, match.baseline]
    : pair
      ? []
      : rankSystems(readings).slice(0, 1);
  if (results.length === 0) return null;
  return { ...data, target, results, change: match?.change ?? null };
}

export type ComparisonReadout = NonNullable<ReturnType<typeof comparisonReadout>>;

/** Emphasize a chosen pair using the actual plotted paths. No secondary scale,
 * extra markers or synthetic samples at the requested speed. */
export function comparisonLineWidth(
  readout: ComparisonReadout | undefined,
  first: InferenceData | undefined,
  overlay: boolean,
) {
  if (!readout?.pair) return overlay ? 2 : 2.5;
  return isReadoutSeries(readout.results, first, overlay) ? 3.5 : 1.75;
}

export function isReadoutSeries(
  readings: readonly Reading[],
  point: InferenceData | undefined,
  overlay: boolean,
) {
  if (!point) return false;
  const source = overlay ? overlaySource(point) : 'official';
  return readings.some(
    (row) =>
      row.source === source &&
      row.hwKey === point.hwKey &&
      row.precision === point.precision &&
      row.date === (point.curve_date ?? point.date),
  );
}
