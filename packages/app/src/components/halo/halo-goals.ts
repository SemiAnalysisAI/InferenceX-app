/**
 * Which plotted runs are better, for the Halo cast. Directions come from the stock chart's own
 * goals (effects/chart-goals.ts), never from axis label text. A chart the page's y-metric control
 * does not drive has no goals, and then nothing ranks.
 */
import {
  bestByY,
  bestYFirst,
  readStockGoals,
  type StockGoals,
} from '@/components/effects/chart-goals';

export type Goals = Pick<StockGoals, 'maximizeY'>;

/** Chart surfaces whose plot follows the stock y-metric control. */
const governed =
  '[data-testid="inference-chart-display"], [data-testid="historical-trends-display"]';

/** The stock goals of a chart the page's y-metric control drives, else null. */
export function chartGoals(svg: Element): StockGoals | null {
  return svg.closest(governed) ? readStockGoals() : null;
}

/** The y-metric config key (`y_costh`) a governed chart plots, for the stock value format. */
export function chartMetric(svg: Element): string | undefined {
  if (!svg.closest(governed)) return undefined;
  const value = document.querySelector<HTMLElement>(
    '[data-testid="yaxis-metric-selector"][data-value]',
  )?.dataset.value;
  if (!value) return undefined;
  return value.startsWith('y_') ? value : `y_${value}`;
}

interface Valued {
  /** The plotted y value, as the stock tooltip prints it. */
  value?: number;
}
type WithValue<T> = T & { value: number };
const hasValue = <T extends Valued>(run: T): run is WithValue<T> => Number.isFinite(run.value);
const asPoint = <T extends Valued>(run: WithValue<T>) => ({ y: run.value, run });

/** Whether run `a` has a better plotted value than run `c`. */
export const beats = (goals: Goals, a: Valued, c: Valued) =>
  goals.maximizeY ? a.value! > c.value! : a.value! < c.value!;

/** The run with the best plotted value, or undefined when none has a value. */
export function bestRun<T extends Valued>(runs: readonly T[], goals: Goals): T | undefined {
  return bestByY(runs.filter(hasValue).map(asPoint), goals)?.run;
}

/** The run with the worst plotted value, or undefined when none has a value. */
export function worstRun<T extends Valued>(runs: readonly T[], goals: Goals): T | undefined {
  return bestRun(runs, { maximizeY: !goals.maximizeY });
}

/** Runs with a plotted value, best first. */
export function bestFirst<T extends Valued>(runs: readonly T[], goals: Goals): T[] {
  return runs
    .filter(hasValue)
    .map(asPoint)
    .sort(bestYFirst(goals))
    .map(({ run }) => run);
}

/**
 * Each series' best run, best series first. Runs without a name, hidden from the pointer or
 * without a positive value do not rank.
 */
export function seriesBests<T extends Valued & { name: string; interactive?: boolean }>(
  runs: readonly T[],
  goals: Goals,
): T[] {
  const best = new Map<string, T>();
  for (const run of runs) {
    if (!run.name || run.interactive === false || !(run.value! > 0)) continue;
    const held = best.get(run.name);
    if (!held || beats(goals, run, held)) best.set(run.name, run);
  }
  return bestFirst([...best.values()], goals);
}

/** A value as a whole percentage of the best one: 100 for the best, less for the rest. */
export const shareOfBest = (value: number, best: number, goals: Goals) =>
  Math.round((goals.maximizeY ? value / best : best / value) * 100);

/**
 * The best run of the one chip a stock legend has left switched on, from runs ordered best
 * first. The legend's checkbox id is `checkbox-<hwKey>`, with an optional scope before the key,
 * so the match is by chip key: run names may carry a precision the legend title does not.
 */
export function lastStanding<T extends { datum?: Record<string, unknown> }>(
  runsBestFirst: readonly T[],
  checkboxId: string,
): T | undefined {
  if (!checkboxId.startsWith('checkbox-')) return undefined;
  return runsBestFirst.find((run) => {
    const hwKey = run.datum?.hwKey;
    return typeof hwKey === 'string' && hwKey !== '' && checkboxId.endsWith(`-${hwKey}`);
  });
}
