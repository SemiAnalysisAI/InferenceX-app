/**
 * Which visible run is better, in the stock chart's own directions.
 * Everything here builds on the shared chart-goals helper. Callers read the goals once
 * with readStockGoals() and skip any ranked caption when it returns null.
 */
import {
  bestByY,
  bestYFirst,
  stockGlobalFrontier,
  type StockGoals,
} from '@/components/effects/chart-goals';
import type { Dot } from './chart-rail';

export type Goals = Pick<StockGoals, 'maximizeX' | 'maximizeY'>;
export type Measured = Dot & { row: NonNullable<Dot['row']> & { x: number; y: number } };

export const measured = (p: Dot): p is Measured =>
  Number.isFinite(p.row?.x) && Number.isFinite(p.row?.y);

/** Data rows keyed by their plotted value, so the shared helpers never see screen y. */
const byValue = <T extends Measured>(points: readonly T[]) =>
  points.map((point) => ({ x: point.row.x, y: point.row.y, point }));

/** The visible run with the best y reading. */
export const bestRun = <T extends Measured>(
  points: readonly T[],
  goals: Pick<Goals, 'maximizeY'>,
): T | undefined => bestByY(byValue(points), goals)?.point;

/** The visible run with the weakest y reading. */
export const worstRun = <T extends Measured>(
  points: readonly T[],
  goals: Pick<Goals, 'maximizeY'>,
): T | undefined => bestRun(points, { maximizeY: !goals.maximizeY });

/** Runs ordered best y first. */
export const rankRuns = <T extends Measured>(
  points: readonly T[],
  goals: Pick<Goals, 'maximizeY'>,
): T[] =>
  byValue(points)
    .sort(bestYFirst(goals))
    .map((entry) => entry.point);

/** True when `a` is at least as good as `b` on both axes and strictly better on one. */
export function beats(a: { x: number; y: number }, b: { x: number; y: number }, goals: Goals) {
  const dx = goals.maximizeX ? a.x - b.x : b.x - a.x,
    dy = goals.maximizeY ? a.y - b.y : b.y - a.y;
  return dx >= 0 && dy >= 0 && (dx > 0 || dy > 0);
}

/** The visible runs on the global Pareto frontier the stock chart highlights, sorted by x. */
export const frontierRuns = <T extends Measured>(points: readonly T[], goals: StockGoals): T[] =>
  stockGlobalFrontier(byValue(points), goals).map((entry) => entry.point);

/**
 * The weak spots along one series, in x order. These are local minima of the reading when
 * higher is better, local maxima when lower is better. A run at either end counts when its
 * one neighbour is better. On a plateau only the first run is marked.
 */
export function weakSpots<T extends Measured>(
  series: readonly T[],
  goals: Pick<Goals, 'maximizeY'>,
  tolerance = 0,
): T[] {
  const score = (p: T) => (goals.maximizeY ? p.row.y : -p.row.y);
  return series.filter(
    (p, i, all) =>
      (i === 0 || score(p) < score(all[i - 1]) - tolerance) &&
      (i === all.length - 1 || score(p) <= score(all[i + 1]) + tolerance),
  );
}

/**
 * How far a run sits on the worse side of its series line, in screen pixels at its x.
 * Positive means behind the line. Screen y grows downward, so a maximised y is behind
 * when it is drawn below the line.
 */
export const behindLine = (screenY: number, lineY: number, goals: Pick<Goals, 'maximizeY'>) =>
  goals.maximizeY ? screenY - lineY : lineY - screenY;
