/**
 * The maths behind the LEGO chart readings, kept apart from the DOM so it can be tested.
 * Which way is better always comes from the stock chart's goals (effects/chart-goals.ts).
 */
import { bestYFirst, type StockGoals } from '@/components/effects/chart-goals';

type Goals = Pick<StockGoals, 'maximizeY'>;

export interface Run {
  key: string;
  /** The plotted y value. */
  value: number;
}

export interface SeriesRun extends Run {
  /** The stock series key, hardware key and precision. */
  series: string;
}

export interface SweepRun extends SeriesRun {
  /** The run's concurrency, as plotted. */
  label: string;
  /** The run's parallelism configuration. Runs of different configs are separate sweeps. */
  config: string;
}

const finite = <T extends Run>(runs: readonly T[]) =>
  runs.filter((run) => Number.isFinite(run.value));

/** Runs with a value, best first under the chart's goals. Ties keep a stable order by key. */
export function rankBest<T extends Run>(runs: readonly T[], goals: Goals): T[] {
  const better = bestYFirst(goals);
  return finite(runs).sort(
    (a, b) => better({ y: a.value }, { y: b.value }) || a.key.localeCompare(b.key),
  );
}

/** The best run under the chart's goals. */
export const leaderOf = <T extends Run>(runs: readonly T[], goals: Goals): T | undefined =>
  rankBest(runs, goals)[0];

/** The best run when no other run shares its value, otherwise undefined. */
export function soleLeader<T extends Run>(runs: readonly T[], goals: Goals): T | undefined {
  const [first, second] = rankBest(runs, goals);
  return first && (!second || second.value !== first.value) ? first : undefined;
}

/** True when no run beats this one under the chart's goals. */
export function leads(run: Run, runs: readonly Run[], goals: Goals): boolean {
  const best = leaderOf(runs, goals);
  return best !== undefined && Number.isFinite(run.value) && run.value === best.value;
}

/** Each series' best run, then the weakest of those. */
export function weakestSeriesBest<T extends SeriesRun>(
  runs: readonly T[],
  goals: Goals,
): T | undefined {
  const bests = new Map<string, T>();
  for (const run of rankBest(runs, goals)) if (!bests.has(run.series)) bests.set(run.series, run);
  return rankBest([...bests.values()], goals).at(-1);
}

/**
 * The concurrency sweeps on the chart, one per series and parallelism config, each ordered by
 * concurrency with one run per concurrency. Neighbours in a sweep are one concurrency step apart.
 */
export function sweeps<T extends SweepRun>(runs: readonly T[]): T[][] {
  const groups = new Map<string, Map<number, T>>();
  for (const run of finite(runs).sort((a, b) => a.key.localeCompare(b.key))) {
    const concurrency = Number(run.label);
    if (!run.label || !Number.isFinite(concurrency)) continue;
    const id = `${run.series}|${run.config}`;
    let byConcurrency = groups.get(id);
    if (!byConcurrency) groups.set(id, (byConcurrency = new Map()));
    if (!byConcurrency.has(concurrency)) byConcurrency.set(concurrency, run);
  }
  return [...groups.values()]
    .map((byConcurrency) =>
      [...byConcurrency.entries()].sort(([a], [b]) => a - b).map(([, run]) => run),
    )
    .filter((sweep) => sweep.length > 1);
}

/** The biggest change in value across one concurrency step of any sweep. */
export function steepestStep<T extends SweepRun>(
  runs: readonly T[],
): { high: T; low: T; drop: number } | undefined {
  let steepest: { high: T; low: T; drop: number } | undefined;
  for (const sweep of sweeps(runs))
    for (let i = 1; i < sweep.length; i++) {
      const a = sweep[i - 1];
      const b = sweep[i];
      const drop = Math.abs(a.value - b.value);
      if (drop <= (steepest?.drop ?? 0)) continue;
      steepest = a.value > b.value ? { high: a, low: b, drop } : { high: b, low: a, drop };
    }
  return steepest;
}

/** The sweep covering the widest concurrency range, with its mean change per concurrency step. */
export function widestSweep<T extends SweepRun>(
  runs: readonly T[],
): { start: T; end: T; steps: number; perStep: number } | undefined {
  let widest: { start: T; end: T; span: number; steps: number } | undefined;
  for (const sweep of sweeps(runs)) {
    const start = sweep[0];
    const end = sweep.at(-1)!;
    const span = Number(end.label) - Number(start.label);
    if (span > (widest?.span ?? 0)) widest = { start, end, span, steps: sweep.length - 1 };
  }
  if (!widest) return undefined;
  const { start, end, steps } = widest;
  return { start, end, steps, perStep: (end.value - start.value) / steps };
}

/** Whole days from a UTC date (YYYY-MM-DD) to the next Tuesday, 0 on a Tuesday. */
export function daysToTuesday(date: string): number | undefined {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return Number.isNaN(day) ? undefined : (9 - day) % 7;
}

/** The countdown phrase in the Taco Tuesday caption. */
export function tacoCountdown(days: number, locale: 'en' | 'zh'): string {
  if (locale === 'zh') return days === 0 ? '当天就是星期二' : `距星期二还有 ${days} 天`;
  if (days === 0) return 'it ran on a Tuesday';
  return days === 1 ? '1 day to Tuesday' : `${days} days to Tuesday`;
}
