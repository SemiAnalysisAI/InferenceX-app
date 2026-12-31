import { group as groupBy } from 'd3';
import { hermiteInterpolate, monotoneSlopes } from '@/components/calculator/interpolation';

export type ReadingScale = 'linear' | 'log';

/**
 * A drawn curve's y at `x`, or null outside its measured points. The chart draws the monotone
 * spline in pixels, so on a log x axis the spline runs over log x. Like `d3.curveMonotoneX`,
 * two points are joined by a straight segment instead of the spline's one-sided end slopes.
 */
export function readCurveAt(
  points: readonly { readonly x: number; readonly y: number }[],
  x: number,
  scale: ReadingScale = 'linear',
): number | null {
  if (points.length < 2 || x < points[0].x || x > points.at(-1)!.x) return null;
  const project = scale === 'log' ? Math.log : (value: number) => value;
  const xs = points.map((point) => project(point.x));
  const ys = points.map((point) => point.y);
  const slopes =
    points.length === 2 ? xs.map(() => (ys[1] - ys[0]) / (xs[1] - xs[0])) : monotoneSlopes(xs, ys);
  const value = hermiteInterpolate(xs, ys, slopes, project(x));
  return Number.isFinite(value) ? value : null;
}

interface SystemReading {
  readonly source: string;
  readonly hwKey: string;
  readonly precision: string;
  readonly date: string;
  readonly value: number | null;
}

/** The GPU identity in the inference view. Keep variants such as h100-sxm separate. */
export function systemGpu(hwKey: string): string {
  return hwKey.split('_')[0];
}

export function supportsSystemRanking(metric: string): boolean {
  return (
    metric === 'y_tokensPerDollarH' || metric === 'y_tokensPerDollarR' || metric === 'y_tpPerGpu'
  );
}

// Compare identifiers by code unit so a browser's language cannot affect ties.
const compareKey = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);

/**
 * One target, higher is better. Return one winning curve per GPU, keeping sources in
 * encounter order. In each source order by value, then by hwKey, precision and date.
 * Keep the original objects so callers can still inspect the winning measurements.
 */
export function rankSystems<T extends SystemReading>(readings: readonly T[]): T[] {
  const winners: T[] = [];
  for (const rows of groupBy(readings, (row) => row.source).values()) {
    const seen = new Set<string>();
    const ranked = rows
      .filter((row) => Number.isFinite(row.value))
      .sort(
        (a, b) =>
          b.value! - a.value! ||
          compareKey(a.hwKey, b.hwKey) ||
          compareKey(a.precision, b.precision) ||
          compareKey(a.date, b.date),
      );
    for (const row of ranked) {
      const gpu = systemGpu(row.hwKey);
      if (seen.has(gpu)) continue;
      seen.add(gpu);
      winners.push(row);
    }
  }
  return winners;
}

/** Fractional change at the same speed. A missing reading or invalid baseline has no delta. */
export function relativeChange(value: number | null, baseline: number | null): number | null {
  if (value === null || baseline === null || baseline <= 0 || !Number.isFinite(baseline))
    return null;
  const change = value / baseline - 1;
  return Number.isFinite(change) ? change : null;
}
