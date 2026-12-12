/**
 * What the collectives graph draws for one choice of its controls: the series, the runs that
 * have no line, and the table behind the CSV export. Pure, and every value is a column of the
 * result module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  trainium3Table,
  type Trainium3Cell,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import type { Collective, CollectiveGeneration, CollectiveRun } from './result';

export const COLLECTIVE_METRICS = ['bus_bandwidth_gbps', 'time_us'] as const;
export type CollectiveMetric = (typeof COLLECTIVE_METRICS)[number];

/**
 * What the lines of one graph differ by. `world-size`: the size of the job, from the two
 * NeuronCores of one logical NeuronCore (all-gather only) to the 256 ranks of the server.
 * `two-node-connection`: what joins the two nodes of the 128-rank job.
 */
export const COLLECTIVE_COMPARISONS = ['world-size', 'two-node-connection'] as const;
export type CollectiveComparison = (typeof COLLECTIVE_COMPARISONS)[number];

/** The column of the `runs` table that says whether a comparison draws a sweep. */
const COMPARISON_COLUMN = {
  'world-size': 'world_size_comparison',
  'two-node-connection': 'two_node_comparison',
} as const satisfies Record<CollectiveComparison, keyof CollectiveRun>;

export interface CollectivesSelection {
  collective: Collective;
  comparison: CollectiveComparison;
  generations: readonly CollectiveGeneration[];
}

export interface CollectivesPoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface CollectivesSeries {
  /** The key of the series in its collective's chart of the read-only API. */
  key: string;
  run: CollectiveRun;
  points: CollectivesPoint[];
}

/** Every sweep of the result, in legend order. */
export function collectiveRuns(result: Trainium3Result): readonly CollectiveRun[] {
  return trainium3Table(result, 'runs').rows as unknown as readonly CollectiveRun[];
}

/**
 * The sweeps a selection asks for, in legend order, whether or not they have a result: a sweep
 * of the chosen collective that the comparison draws and whose generation is checked.
 */
export function selectedRuns(
  result: Trainium3Result,
  selection: CollectivesSelection,
): CollectiveRun[] {
  const column = COMPARISON_COLUMN[selection.comparison];
  return collectiveRuns(result).filter(
    (run) =>
      run.collective === selection.collective &&
      selection.generations.includes(run.generation) &&
      run[column],
  );
}

/**
 * What makes two sweeps of one collective the same job on the two switch trays: where the ranks
 * are, where the buffers are and how the ranks are grouped.
 */
export function sweepKey(run: CollectiveRun): string {
  return `${run.configuration}/${run.buffer}/${run.replica_groups}`;
}

/**
 * The sweeps a selection draws, in legend order. With one switch tray: its sweeps that have a
 * result. With both: only the jobs that have a result on both, so every line has its counterpart
 * on the other tray; Trainium3n ran a subset of the Trainium3 jobs.
 */
export function drawnRuns(
  result: Trainium3Result,
  selection: CollectivesSelection,
): CollectiveRun[] {
  const measured = selectedRuns(result, selection).filter((run) => run.sizes_passed > 0);
  return measured.filter((run) =>
    selection.generations.every((generation) =>
      measured.some(
        (other) => other.generation === generation && sweepKey(other) === sweepKey(run),
      ),
    ),
  );
}

/**
 * The sweeps that have a result and are still not drawn, because another checked switch tray has
 * none for the same job. Empty with one switch tray.
 */
export function leftOutRuns(
  result: Trainium3Result,
  selection: CollectivesSelection,
): CollectiveRun[] {
  const drawn = new Set(drawnRuns(result, selection).map((run) => run.series));
  return selectedRuns(result, selection).filter(
    (run) => run.sizes_passed > 0 && !drawn.has(run.series),
  );
}

/**
 * The comparisons a collective offers for the checked switch trays. One tray offers both. Two
 * trays offer a comparison only while at least two of its jobs have a result on both; between two
 * nodes Trainium3n ran the same-rack job alone, which leaves nothing to compare.
 */
export function collectiveComparisons(
  result: Trainium3Result,
  collective: Collective,
  generations: readonly CollectiveGeneration[],
): readonly CollectiveComparison[] {
  if (generations.length < 2) return COLLECTIVE_COMPARISONS;
  return COLLECTIVE_COMPARISONS.filter(
    (comparison) =>
      new Set(drawnRuns(result, { collective, comparison, generations }).map(sweepKey)).size > 1,
  );
}

/** The comparison drawn: the reader's choice where it is offered, the first offered where not. */
export function collectiveComparison(
  result: Trainium3Result,
  collective: Collective,
  generations: readonly CollectiveGeneration[],
  preferred: CollectiveComparison,
): CollectiveComparison {
  const offered = collectiveComparisons(result, collective, generations);
  return offered.includes(preferred) ? preferred : (offered[0] ?? COLLECTIVE_COMPARISONS[0]);
}

/** The drawn series of a selection: one per drawn sweep. */
export function collectivesSeries(
  result: Trainium3Result,
  selection: CollectivesSelection,
  metric: CollectiveMetric,
): CollectivesSeries[] {
  const chart = trainium3Chart(result, selection.collective);
  return drawnRuns(result, selection).map((run) => {
    const entry = chart.series.find((candidate) => candidate.key === run.series);
    if (!entry) throw new Error(`Trainium3 chart ${chart.id} has no series ${run.series}`);
    return {
      key: entry.key,
      run,
      points: entry.rows.map((row) => ({
        x: trainium3Number(row, 'message_bytes')!,
        y: trainium3Number(row, metric)!,
        seriesKey: entry.key,
        row,
      })),
    };
  });
}

/**
 * The sweeps of a selection that draw no line: every requested size failed (`failed`), or the
 * sweep does not exist in the public files (`not_run`).
 */
export function missingRuns(
  result: Trainium3Result,
  selection: CollectivesSelection,
): CollectiveRun[] {
  return selectedRuns(result, selection).filter((run) => run.sizes_passed === 0);
}

/** The requested sizes of a sweep that have no result, smallest first. */
export function sizesWithoutResult(result: Trainium3Result, run: CollectiveRun): number[] {
  return trainium3Table(result, 'sizes-without-result')
    .rows.filter((row) => row.collective === run.collective && row.series === run.series)
    .map((row) => trainium3Number(row, 'message_bytes')!)
    .toSorted((a, b) => a - b);
}

/** The CSV table of a selection: every point of its drawn series, one line each. */
export function collectivesCsvTable(
  result: Trainium3Result,
  selection: CollectivesSelection,
): { headers: string[]; rows: Trainium3Cell[][] } {
  const chart = trainium3Chart(result, selection.collective);
  const keys = new Set(drawnRuns(result, selection).map((run) => run.series));
  return trainium3ChartTable({
    ...chart,
    series: chart.series.filter((series) => keys.has(series.key)),
  });
}
