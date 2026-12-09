/**
 * Which plotted runs are better, read from the stock chart's own goals (chart-goals.ts).
 *
 * The board only ranks runs on the inference scatter, where each run carries its plotted data
 * values. Every other chart, and a metric without a roofline, yields null goals, and callers then
 * skip anything that names a leader, a rank or a frontier.
 */
import {
  bestYFirst,
  readStockGoals,
  stockGlobalFrontier,
  type StockGoals,
} from '@/components/effects/chart-goals';

export type BoardGoals = Pick<StockGoals, 'maximizeX' | 'maximizeY'>;

/** A plotted run, in screen pixels (x, y) and, when known, in data units (rawX, rawY). */
export interface RankedRun {
  x: number;
  y: number;
  rawX?: number;
  rawY?: number;
}

/** Stock goals for the chart behind this svg, or null when it is not the inference scatter. */
export function readBoardGoals(svg: Element): StockGoals | null {
  return svg.matches('svg[data-testid="d3-chart-svg"]') ? readStockGoals() : null;
}

/**
 * Comparator that puts the better run first. Data values decide when both runs have them,
 * otherwise screen height does (a larger data y is drawn higher up).
 */
export function betterRunFirst(goals: Pick<StockGoals, 'maximizeY'>) {
  const byY = bestYFirst(goals);
  return (a: RankedRun, b: RankedRun): number =>
    a.rawY !== undefined && b.rawY !== undefined
      ? byY({ y: a.rawY }, { y: b.rawY })
      : byY({ y: -a.y }, { y: -b.y });
}

/** The best run under these goals, or undefined for an empty list. */
export function bestRun<T extends RankedRun>(
  runs: readonly T[],
  goals: Pick<StockGoals, 'maximizeY'>,
): T | undefined {
  const cmp = betterRunFirst(goals);
  let best: T | undefined;
  for (const run of runs) if (!best || cmp(run, best) < 0) best = run;
  return best;
}

/** The worst run under these goals, or undefined for an empty list. */
export function worstRun<T extends RankedRun>(
  runs: readonly T[],
  goals: Pick<StockGoals, 'maximizeY'>,
): T | undefined {
  const cmp = betterRunFirst(goals);
  let worst: T | undefined;
  for (const run of runs) if (!worst || cmp(run, worst) > 0) worst = run;
  return worst;
}

/** Runs with a finite data y, best first. */
export function rankRunsByY<T extends RankedRun>(
  runs: readonly T[],
  goals: Pick<StockGoals, 'maximizeY'>,
): T[] {
  return runs
    .filter((run) => run.rawY !== undefined && Number.isFinite(run.rawY))
    .toSorted(betterRunFirst(goals));
}

/**
 * The 1-based rank of `focus` among `ranked`, or null when it is not in the list (a stale pin, or
 * a run without a data y). Never guesses a rank for a run it cannot find.
 */
export function rankOf<T>(ranked: readonly T[], focus: T): number | null {
  const index = ranked.indexOf(focus);
  return index === -1 ? null : index + 1;
}

/** The stock global Pareto frontier over the runs' data values, sorted by x. */
export function boardFrontier<T extends RankedRun>(
  runs: readonly T[],
  goals: Pick<StockGoals, 'maximizeX' | 'maximizeY'>,
): T[] {
  const plotted: { x: number; y: number; run: T }[] = [];
  for (const run of runs)
    if (run.rawX !== undefined && run.rawY !== undefined)
      plotted.push({ x: run.rawX, y: run.rawY, run });
  return stockGlobalFrontier(plotted, goals as StockGoals).map((p) => p.run);
}
