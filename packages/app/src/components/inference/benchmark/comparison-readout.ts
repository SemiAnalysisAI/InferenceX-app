import type { InferenceData } from '../types';
import { rankSystems } from '../utils/system-readings';
import {
  benchmarkCurves,
  compareAt,
  readingsAt,
  sourceGroups,
  type BenchmarkRows,
  type BenchmarkSelection,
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

  const readings = readingsAt(group.curves, target);
  const match = pair && compareAt(readings, pair);
  // Never substitute the ranking leader when a filter removes either member of a pair.
  const results = match
    ? [match.subject, match.baseline]
    : pair
      ? []
      : rankSystems(readings).slice(0, 1);
  if (results.length === 0) return null;
  return { target, pair, results, multipleSources: groups.size > 1, runIndex: group.runIndex };
}

export type ComparisonReadout = NonNullable<ReturnType<typeof comparisonReadout>>;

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
