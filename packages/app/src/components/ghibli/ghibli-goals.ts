import {
  bestByY,
  readStockGoals,
  stockGlobalFrontier,
  type StockGoals,
  type StockPoint,
} from '@/components/effects/chart-goals';

/** A plotted run as the film captions hold it, with the stock datum under it. */
export interface GoalRun {
  datum: StockPoint & { x: number; y: number };
}

/**
 * The stock goals for a chart on the page. Null when the chart is not the inference chart or its
 * metric has no direction, and then nothing should be ranked as better or worse.
 */
export function chartGoals(svg: Element | null | undefined): StockGoals | null {
  return svg?.closest('[data-testid="inference-chart-display"]') ? readStockGoals() : null;
}

/** The runs on the chart's global Pareto frontier in the stock directions, sorted by x. */
export function frontierRuns<P extends GoalRun>(runs: readonly P[], goals: StockGoals): P[] {
  const byDatum = new Map(runs.map((run) => [run.datum, run]));
  return stockGlobalFrontier(
    runs.map((run) => run.datum),
    goals,
  ).flatMap((datum) => byDatum.get(datum) ?? []);
}

/** The run with the best y in the stock direction, or undefined for no runs. */
export function bestRun<P extends GoalRun>(
  runs: readonly P[],
  goals: Pick<StockGoals, 'maximizeY'>,
): P | undefined {
  const best = bestByY(
    runs.map((run) => run.datum),
    goals,
  );
  return best && runs.find((run) => run.datum === best);
}
