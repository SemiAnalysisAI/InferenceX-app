/**
 * Which runs are better, for the theme's boards, read from the stock chart's goals
 * (components/effects/chart-goals). Every caption that names a leader, a top deal, a rank or a
 * run that is beaten goes through here, so a lower-is-better metric (cost, joules, latency) puts
 * its cheapest run first, not its dearest.
 *
 * Pure: callers pass the goals (`readStockGoals()`) and the plotted values. When the page has no
 * goals they skip the caption rather than guess.
 */
import {
  bestByY,
  bestYFirst,
  stockGlobalFrontier,
  type StockGoals,
} from '@/components/effects/chart-goals';

export type Goals = Pick<StockGoals, 'maximizeX' | 'maximizeY'>;

interface Plotted {
  x: number;
  y: number;
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The plotted x and y the chart drew a point from, or null when either is missing. */
export function plottedOf(datum: unknown): Plotted | null {
  const d = datum as { x?: unknown; y?: unknown } | null | undefined;
  const x = num(d?.x);
  const y = num(d?.y);
  return x === null || y === null ? null : { x, y };
}

/**
 * Screen signs of the goals: `sx` is +1 when a larger screen x is better, `sy` is +1 when higher
 * on screen (a smaller screen y) is better.
 */
export function screenSigns(goals: Goals): { sx: 1 | -1; sy: 1 | -1 } {
  return { sx: goals.maximizeX ? 1 : -1, sy: goals.maximizeY ? 1 : -1 };
}

/** Whether `a` beats `b` on both axes: at least as good on each and better on one. */
export function beats(a: Plotted, b: Plotted, goals: Goals): boolean {
  const gx = goals.maximizeX ? a.x - b.x : b.x - a.x;
  const gy = goals.maximizeY ? a.y - b.y : b.y - a.y;
  return gx >= 0 && gy >= 0 && (gx > 0 || gy > 0);
}

/** The point with the best plotted y, or undefined when none has one. */
export function bestPoint<T extends { datum?: unknown }>(
  points: readonly T[],
  goals: Pick<Goals, 'maximizeY'>,
): T | undefined {
  const plotted = points.flatMap((point) => {
    const at = plottedOf(point.datum);
    return at ? [{ point, y: at.y }] : [];
  });
  return bestByY(plotted, goals)?.point;
}

/** The global Pareto frontier of the points the chart draws, as the stock chart highlights it. */
export function frontierPoints<T extends { datum: unknown }>(
  points: readonly T[],
  goals: StockGoals,
): T[] {
  const plotted = points.flatMap((point) => {
    const at = plottedOf(point.datum);
    return at ? [{ ...at, point }] : [];
  });
  return stockGlobalFrontier(plotted, goals).map((entry) => entry.point);
}

/**
 * The run nearest `self` that beats it on both axes, by distance on screen with each axis scaled
 * to the spread of the points. Null when no run beats it.
 */
export function nearestBeater<T extends { x: number; y: number; datum: unknown }>(
  self: T,
  points: readonly T[],
  goals: Goals,
): T | null {
  const mine = plottedOf(self.datum);
  if (!mine) return null;
  const span = Math.max(1, ...points.map((p) => Math.abs(p.x - self.x)));
  const tall = Math.max(1, ...points.map((p) => Math.abs(p.y - self.y)));
  let best: { point: T; far: number } | null = null;
  for (const point of points) {
    if (point === self) continue;
    const theirs = plottedOf(point.datum);
    if (!theirs || !beats(theirs, mine, goals)) continue;
    const far = Math.hypot((point.x - self.x) / span, (point.y - self.y) / tall);
    if (!best || far < best.far) best = { point, far };
  }
  return best?.point ?? null;
}

/**
 * The heat a run draws: the share of the other runs on the board it beats on y. Above the median,
 * one star, the very top four. `pct` is the top share it sits in.
 */
export function heatOf(
  run: { y: number },
  board: readonly { y: number }[],
  goals: Pick<Goals, 'maximizeY'>,
): { level: number; pct: number } {
  const others = board.length - 1;
  const worse = board.filter((other) =>
    goals.maximizeY ? other.y < run.y : other.y > run.y,
  ).length;
  const beaten = others > 0 ? worse / others : 0;
  const level = beaten < 0.5 ? 0 : Math.min(4, 1 + Math.floor(((beaten - 0.5) / 0.5) * 4));
  return { level, pct: Math.max(1, Math.round((1 - beaten) * 100)) };
}

/** Rows best first by their run's y; a row without a run comes last, in its order. */
export function rankRows<T extends { run: { y: number } | null }>(
  rows: readonly T[],
  goals: Pick<Goals, 'maximizeY'>,
): T[] {
  const order = bestYFirst(goals);
  return rows.toSorted((a, b) => {
    if (!a.run || !b.run) return (a.run ? 0 : 1) - (b.run ? 0 : 1);
    return order(a.run, b.run);
  });
}

/** The signed change from one value to another, in percent with one place. */
export const pct = (from: number, to: number): string => {
  if (from === 0) return '–';
  const change = ((to - from) / Math.abs(from)) * 100;
  return `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
};

/**
 * A leader's best y and where it was read: the model's own page and the y metric. Two bests are
 * only compared when both were read on the same model and metric.
 */
export interface LeaderBest {
  best: number | null;
  /** The y axis title, for the line that quotes the change. */
  axis: string;
  yKey: string;
  model: string;
}

/**
 * The new leader's best over the old one's, signed, when both were read on the same model and
 * the same y metric; else null.
 */
export function leaderGain(
  before: LeaderBest | null,
  now: LeaderBest,
): { pct: string; axis: string } | null {
  if (!before || before.best === null || now.best === null || !now.axis || !now.yKey) return null;
  if (before.model !== now.model || before.yKey !== now.yKey) return null;
  return { pct: pct(before.best, now.best), axis: now.axis };
}
