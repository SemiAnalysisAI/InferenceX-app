/**
 * Ranking of the plotted points by the stock chart's own goals (effects/chart-goals.ts).
 * Every function here is pure. Callers read the goals with readStockGoals() and skip anything
 * that ranks runs as better or worse when it returns null.
 */
import {
  bestByY,
  bestYFirst,
  type StockGoals,
  stockGlobalFrontier,
} from '@/components/effects/chart-goals';
import { isFrontierEligible } from '@/lib/charts/chart-utils';

export type Goals = Pick<StockGoals, 'maximizeX' | 'maximizeY'>;

interface XY {
  x: number;
  y: number;
}

export interface Split<D> {
  /** Points on the stock global frontier, plus any point drawn exactly on one of them. */
  front: D[];
  /** Frontier-eligible points the frontier leaves out. */
  dominated: D[];
}

const weakly = (a: number, b: number, maximize: boolean) => (maximize ? a >= b : a <= b);

/** The stock global frontier and the eligible points below it. Points stock never ranks are in neither list. */
export function splitFront<D extends XY>(dots: readonly D[], goals: StockGoals): Split<D> {
  const onFront = new Set(stockGlobalFrontier(dots, goals).map((dot) => `${dot.x}|${dot.y}`));
  const front: D[] = [];
  const dominated: D[] = [];
  for (const dot of dots) {
    if (!Number.isFinite(dot.y) || !isFrontierEligible(dot)) continue;
    (onFront.has(`${dot.x}|${dot.y}`) ? front : dominated).push(dot);
  }
  return { front, dominated };
}

/** A dominated point within 10% of a frontier point that beats it on both axes. */
export function nearFront(dot: XY, front: readonly XY[], goals: Goals): boolean {
  return front.some(
    (f) =>
      weakly(f.x, dot.x, goals.maximizeX) &&
      weakly(f.y, dot.y, goals.maximizeY) &&
      Math.abs(f.x - dot.x) <= Math.abs(f.x) * 0.1 &&
      Math.abs(f.y - dot.y) <= Math.abs(f.y) * 0.1,
  );
}

export interface SeriesScore<D> {
  id: string;
  /** The series' best point on the y axis. */
  best: D;
  /** Frontier points. */
  kills: number;
  /** Dominated points. */
  deaths: number;
  /** Dominated points near the frontier. */
  assists: number;
}

function bySeries<D>(dots: readonly D[], idOf: (dot: D) => string): Map<string, D[]> {
  const groups = new Map<string, D[]>();
  for (const dot of dots) {
    const id = idOf(dot);
    const list = groups.get(id);
    if (list) list.push(dot);
    else groups.set(id, [dot]);
  }
  return groups;
}

/** One score per series, the series with the best point first. */
export function seriesScores<D extends XY>(
  dots: readonly D[],
  idOf: (dot: D) => string,
  goals: StockGoals,
): SeriesScore<D>[] {
  const { front, dominated } = splitFront(dots, goals);
  const onFront = new Set(front);
  const beaten = new Set(dominated);
  const scores: SeriesScore<D>[] = [];
  for (const [id, list] of bySeries(dots, idOf)) {
    const best = bestByY(list, goals);
    if (!best) continue;
    let kills = 0;
    let deaths = 0;
    let assists = 0;
    for (const dot of list) {
      if (onFront.has(dot)) kills += 1;
      else if (beaten.has(dot)) {
        deaths += 1;
        if (nearFront(dot, front, goals)) assists += 1;
      }
    }
    scores.push({ id, best, kills, deaths, assists });
  }
  const order = bestYFirst(goals);
  return scores.sort((a, b) => order(a.best, b.best));
}

/** Each series' best point, best first. */
export function rankBest<D extends XY>(
  dots: readonly D[],
  idOf: (dot: D) => string,
  goals: Goals,
): D[] {
  const out: D[] = [];
  for (const list of bySeries(dots, idOf).values()) {
    const best = bestByY(list, goals);
    if (best) out.push(best);
  }
  return out.sort(bestYFirst(goals));
}

export interface FrontierShare {
  /** Frontier points on the chart now. */
  total: number;
  /** Frontier points each series holds. */
  held: Map<string, number>;
  /** The series with the best single point on the y axis, or null. */
  leader: string | null;
  /** Two or more series are plotted and the leader holds every frontier point. */
  outright: boolean;
}

export function frontierShare<D extends XY>(
  dots: readonly D[],
  idOf: (dot: D) => string,
  goals: StockGoals,
): FrontierShare {
  const { front } = splitFront(dots, goals);
  const held = new Map<string, number>();
  for (const dot of dots) held.set(idOf(dot), 0);
  for (const dot of front) held.set(idOf(dot), (held.get(idOf(dot)) ?? 0) + 1);
  const best = bestByY(dots, goals);
  const leader = best ? idOf(best) : null;
  const total = front.length;
  const outright = held.size >= 2 && leader !== null && total > 0 && held.get(leader) === total;
  return { total, held, leader, outright };
}

/** The run with the worst y under these goals. */
export function worstByY<T extends { y: number }>(
  points: readonly T[],
  goals: Pick<StockGoals, 'maximizeY'>,
): T | undefined {
  return bestByY(points, { maximizeY: !goals.maximizeY });
}

/**
 * The dominated points, the furthest behind first, with the median shortfall as a negative percent.
 * A point's shortfall is how far its y trails the best frontier y at an x at least as good.
 */
export function shortfall<D extends XY>(split: Split<D>, goals: Goals): { dots: D[]; pct: number } {
  const rated = split.dominated.map((dot) => {
    const reach = split.front.filter((f) => weakly(f.x, dot.x, goals.maximizeX)).map((f) => f.y);
    const best =
      reach.length === 0 ? NaN : goals.maximizeY ? Math.max(...reach) : Math.min(...reach);
    const short =
      best > 0 && dot.y > 0
        ? goals.maximizeY
          ? (best - dot.y) / best
          : (dot.y - best) / dot.y
        : NaN;
    return { dot, short };
  });
  rated.sort(
    (a, b) => (Number.isNaN(b.short) ? -1 : b.short) - (Number.isNaN(a.short) ? -1 : a.short),
  );
  const known = rated.filter((entry) => !Number.isNaN(entry.short) && entry.short > 0);
  const mid = known.length > 0 ? known[Math.floor(known.length / 2)]!.short : 0;
  return { dots: rated.map((entry) => entry.dot), pct: -Math.round(mid * 100) };
}
