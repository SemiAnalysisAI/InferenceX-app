/**
 * Which series leads, which run is best, and what the series are called, the way the stock chart
 * decides them. Direction comes from the shared chart goals (a cost or power chart is won by the
 * lowest value), names from the stock legend's label for the series key.
 */
import { bestByY, bestYFirst, type StockGoals } from '@/components/effects/chart-goals';
import {
  isMetricKey,
  metricCostTier,
  metricForCostTier,
  type CostTier,
} from '@/components/inference/metric-registry';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';

export type YGoal = Pick<StockGoals, 'maximizeY'>;

/**
 * The stock legend's name for a series key, framework included (`b200_trt` and `b200_sglang` are
 * two series, not two "B200"s). Ids that are not hardware keys (bar ticks, colours) stay as they are.
 */
export function seriesName(id: string, model?: string): string {
  if (!/^[a-z0-9][\w.-]*$/iu.test(id)) return id;
  return getDisplayLabel(getHardwareConfig(id, model));
}

/** Screen y grows downward: the best point drawn is the topmost when y is maximised, the lowest when it is minimised. */
export const bestOnScreen = <T extends { y: number }>(points: readonly T[], goals: YGoal) =>
  bestByY(points, { maximizeY: !goals.maximizeY });
/** The worst point drawn under the same goals. */
export const worstOnScreen = <T extends { y: number }>(points: readonly T[], goals: YGoal) =>
  bestByY(points, { maximizeY: goals.maximizeY });

/** Series best first, each by the plotted value of its best run (`best`). Ties keep a stable id order. */
export function rankByBest<T extends { id: string; best: number }>(
  list: readonly T[],
  goals: YGoal,
): T[] {
  const first = bestYFirst(goals);
  return list.toSorted((a, b) => first({ y: a.best }, { y: b.best }) || a.id.localeCompare(b.id));
}

/**
 * The series on the plot, best first: each is represented by its best run (by the plotted value
 * `val`), under the chart's goals. Runs without a plotted value are left out.
 */
export function seriesRanks<T extends { series: string; val?: number }>(
  runs: readonly T[],
  goals: YGoal,
): T[] {
  const first = bestYFirst(goals);
  const top = new Map<string, { run: T; y: number }>();
  for (const run of runs) {
    const y = run.val;
    if (typeof y !== 'number' || !Number.isFinite(y)) continue;
    const held = top.get(run.series);
    if (!held || first({ y }, held) < 0) top.set(run.series, { run, y });
  }
  return [...top.values()]
    .toSorted((a, b) => first(a, b) || a.run.series.localeCompare(b.run.series))
    .map((t) => t.run);
}

export type TollMetric = 'tokensPerDollarH' | 'tokensPerDollarR' | 'tokensPerDollarUser';

/**
 * Total tokens per dollar at the cost tier the chart is priced on. Stock takes the tier from the
 * selected y metric (`y_costr` is the rental tier) and uses hyperscaler when the metric has none.
 */
export function tollMetric(yKey: string | undefined): { metric: TollMetric; tier: CostTier } {
  const key = yKey?.replace(/^y_/u, '') ?? '';
  const tier = (isMetricKey(key) ? metricCostTier(key) : undefined) ?? 'hyperscaler';
  const metric = metricForCostTier('tokensPerDollar', tier) as TollMetric | undefined;
  return metric ? { metric, tier } : { metric: 'tokensPerDollarH', tier: 'hyperscaler' };
}
