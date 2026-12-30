import { hermiteInterpolate, monotoneSlopes } from '@/components/calculator/interpolation';
import { resolveScatterXAxisScale } from '@/components/inference/utils/x-axis-scale';

import { ViewsApiParamError } from './errors';
import type { InferenceCurve, InferenceSeriesResult } from './series';

/** `official`, a comparison entry, or an unofficial run URL: the CSV `source` column. */
export interface CurveScope {
  readonly source: string;
  readonly curves: readonly InferenceCurve[];
}

export interface CurveReading {
  readonly at: number;
  /** Opaque curve key accepted by `readBaseline`. */
  readonly curve: string;
  readonly source: string;
  readonly hwKey: string;
  readonly precision: string;
  readonly powerRole: 'prefill' | 'decode' | null;
  readonly label: string;
  readonly date: string;
  /** Measured x range of the curve. */
  readonly xMin: number;
  readonly xMax: number;
  /** The curve's y at `at`; null outside its measured range. */
  readonly value: number | null;
  readonly ratioToBaseline: number | null;
  readonly xMaxRatioToBaseline: number | null;
}

export type ReadingScale = 'linear' | 'log';

/**
 * A drawn curve's y at `x`, or null outside its measured points. The chart draws the monotone
 * spline in pixels, so on a log x axis the spline runs over log x. Like `d3.curveMonotoneX`,
 * two points are joined by a straight segment instead of the spline's one-sided end slopes.
 */
export function readCurveAt(
  points: InferenceCurve['points'],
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

/** The x scale the chart draws by default over the points of these scopes. */
export function readingScale(
  results: readonly Pick<InferenceSeriesResult, 'series'>[],
  metricConfigKey: string,
  xAxisField: string,
): ReadingScale {
  const xs = results.flatMap(({ series }) =>
    series.flatMap((entry) => entry.points.map((point) => point.x)),
  );
  if (xs.length === 0) return 'linear';
  return resolveScatterXAxisScale({
    extent: [Math.min(...xs), Math.max(...xs)],
    selectedYAxisMetric: metricConfigKey,
    xAxisField,
    scaleType: 'auto',
  });
}

const curveKey = (source: string, curve: InferenceCurve) =>
  [source, curve.hwKey, curve.precision, curve.powerRole ?? 'all', curve.date].join('|');

const ratio = (value: number | null, baseline: number | null) =>
  value !== null && baseline !== null && value > 0 && baseline > 0 ? value / baseline : null;

/** Read every drawn curve at each x, with the ratio to one curve when a baseline is given. */
export function buildCurveReadings(
  scopes: readonly CurveScope[],
  at: readonly number[],
  baselineParam: string | null,
  scale: ReadingScale,
): { readings: CurveReading[]; baseline: string | null } {
  // The chart draws no line for a single point, so its ruler has nothing to read there.
  const curves = scopes.flatMap(({ source, curves: scoped }) =>
    scoped
      .filter((curve) => curve.points.length >= 2)
      .map((curve) => ({ key: curveKey(source, curve), source, curve })),
  );
  const baseline = baselineParam === null ? null : resolveBaseline(curves, baselineParam);
  const readings = at.flatMap((x) => {
    const base = baseline && readCurveAt(baseline.curve.points, x, scale);
    return curves.map(({ key, source, curve }): CurveReading => {
      const value = readCurveAt(curve.points, x, scale);
      const xMax = curve.points.at(-1)!.x;
      return {
        at: x,
        curve: key,
        source,
        hwKey: curve.hwKey,
        precision: curve.precision,
        powerRole: curve.powerRole,
        label: curve.label,
        date: curve.date,
        xMin: curve.points[0].x,
        xMax,
        value,
        ratioToBaseline: ratio(value, base),
        xMaxRatioToBaseline: baseline ? ratio(xMax, baseline.curve.points.at(-1)!.x) : null,
      };
    });
  });
  return { readings, baseline: baseline?.key ?? null };
}

function resolveBaseline<T extends { key: string; source: string; curve: InferenceCurve }>(
  curves: readonly T[],
  param: string,
): T {
  const exact = curves.find(({ key }) => key === param);
  if (exact) return exact;
  // A bare hwKey (or hwKey|precision) is enough while it names one official curve.
  const named = curves.filter(
    ({ source, curve }) =>
      source === 'official' &&
      (param === curve.hwKey || param === `${curve.hwKey}|${curve.precision}`),
  );
  if (named.length === 1) return named[0];
  throw new ViewsApiParamError(
    'readBaseline',
    named.length > 1
      ? `readBaseline matches ${named.length} curves: ${param}`
      : `Unknown readBaseline: ${param}`,
    curves.map(({ key }) => key),
  );
}
