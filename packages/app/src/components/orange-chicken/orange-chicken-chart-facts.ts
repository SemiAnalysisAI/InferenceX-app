/**
 * Facts the theme quotes about a chart: who leads it, by the stock chart's own goals
 * (effects/chart-goals), and how many points it draws. Nothing here infers a direction from
 * screen position, legend order or axis text. Without goals there is no leader.
 */
import {
  bestByY,
  stockGlobalFrontier,
  type StockGoals,
  type StockPoint,
} from '@/components/effects/chart-goals';

/**
 * The points a chart draws for the visitor to hover, as the stock hit area counts them, one per
 * interactive point inside the plot box (client pixels).
 */
export function pointsOnPlot(
  points: readonly { clientX: number; clientY: number; interactive: boolean }[],
  plot: { left: number; top: number; right: number; bottom: number },
): number {
  let count = 0;
  for (const p of points)
    if (
      p.interactive &&
      p.clientX >= plot.left &&
      p.clientX <= plot.right &&
      p.clientY >= plot.top &&
      p.clientY <= plot.bottom
    )
      count++;
  return count;
}

/** The run with the best y on the stock global frontier, or undefined without goals or runs. */
export function leadingRun<T extends StockPoint>(
  runs: readonly T[],
  goals: StockGoals | null,
): T | undefined {
  if (!goals) return undefined;
  return bestByY(stockGlobalFrontier(runs, goals), goals);
}

/**
 * The sampled roofline (client pixels, y grows downward) that reaches furthest toward the better
 * y, as an index into `lines`; -1 when there is none. Without goals no line leads, so the longest
 * one is used as a walkway.
 */
export function leadingLineIndex(
  lines: readonly (readonly { y: number }[])[],
  goals: Pick<StockGoals, 'maximizeY'> | null,
): number {
  let best = -1;
  let score = -Infinity;
  lines.forEach((line, index) => {
    if (line.length === 0) return;
    let value = line.length;
    if (goals) {
      let reach = goals.maximizeY ? Infinity : -Infinity;
      for (const p of line) reach = goals.maximizeY ? Math.min(reach, p.y) : Math.max(reach, p.y);
      value = goals.maximizeY ? -reach : reach;
    }
    if (value > score) {
      score = value;
      best = index;
    }
  });
  return best;
}

const goalsKey = (goals: StockGoals) => `${goals.yKey}|${goals.xField}|${goals.direction}`;

/**
 * Remembers the leader of one chart under one set of goals. A change of goals (metric, x mode),
 * an empty chart or a cleared chart starts over silently, so a change is only ever reported
 * between two leaders measured on the same axes.
 */
export class LeaderWatch<P extends { name: string }> {
  private key = '';
  private leader?: P;

  /** Records the current leader; returns the previous one when a different series took over. */
  update(goals: StockGoals | null, leader: P | undefined): P | undefined {
    const key = goals ? goalsKey(goals) : '';
    const before = this.leader;
    this.leader = leader;
    if (key !== this.key || !goals) {
      this.key = key;
      return undefined;
    }
    return before && leader && before.name && leader.name && before.name !== leader.name
      ? before
      : undefined;
  }

  reset() {
    this.key = '';
    this.leader = undefined;
  }
}
