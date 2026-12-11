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
import type { Collective, CollectiveGeneration, CollectiveRun, CollectiveScale } from './result';

export const COLLECTIVE_METRICS = [
  'bus_bandwidth_gbps',
  'algorithm_bandwidth_gbps',
  'time_us',
] as const;
export type CollectiveMetric = (typeof COLLECTIVE_METRICS)[number];

/**
 * Runs that come with a scale but are not the scale's main line, each behind one option of the
 * "Also show" control: `sbuf` (buffers in SBUF, on one chip or one node), `paths` (two nodes in
 * different racks, over NeuronLink or EFA) and `groups` (one rank per node instead of one
 * replica group).
 */
export const COLLECTIVE_VARIANTS = ['sbuf', 'paths', 'groups'] as const;
export type CollectiveVariant = (typeof COLLECTIVE_VARIANTS)[number];

export interface CollectivesSelection {
  collective: Collective;
  scales: readonly CollectiveScale[];
  generations: readonly CollectiveGeneration[];
  variants: readonly CollectiveVariant[];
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
  /**
   * The point a legend entry quotes: the peak for a bandwidth, the lowest time for latency (the
   * first one on a tie).
   */
  best: { value: number; bytes: number };
}

/** Every sweep of the result, in legend order. */
export function collectiveRuns(result: Trainium3Result): readonly CollectiveRun[] {
  return trainium3Table(result, 'runs').rows as unknown as readonly CollectiveRun[];
}

/** The options of "Also show" a run needs before it is drawn; none for a scale's main line. */
export function runVariants(run: CollectiveRun): CollectiveVariant[] {
  return [
    ...(run.buffer === 'sbuf' ? (['sbuf'] as const) : []),
    ...(run.configuration === '2n_cable' || run.configuration === '2n_efa'
      ? (['paths'] as const)
      : []),
    ...(run.replica_groups === 'one_rank_per_node' ? (['groups'] as const) : []),
  ];
}

/**
 * The "Also show" options a collective has: those that at least one existing sweep of it needs.
 * One rank per node was run for all-to-all only.
 */
export function collectiveVariants(
  result: Trainium3Result,
  collective: Collective,
): CollectiveVariant[] {
  const needed = new Set(
    collectiveRuns(result)
      .filter((run) => run.collective === collective && run.status !== 'not_run')
      .flatMap(runVariants),
  );
  return COLLECTIVE_VARIANTS.filter((variant) => needed.has(variant));
}

/**
 * The sweeps a selection asks for, in legend order, whether or not they have a result: a sweep
 * of the chosen collective whose generation and scale are checked and whose variants are all
 * switched on.
 */
export function selectedRuns(
  result: Trainium3Result,
  selection: CollectivesSelection,
): CollectiveRun[] {
  return collectiveRuns(result).filter(
    (run) =>
      run.collective === selection.collective &&
      selection.generations.includes(run.generation) &&
      selection.scales.includes(run.scale) &&
      runVariants(run).every((variant) => selection.variants.includes(variant)),
  );
}

/** A series' row carrying a flag of the result module; throws when the flag is absent. */
function flaggedRow(rows: readonly Trainium3Row[], flag: string, series: string): Trainium3Row {
  const row = rows.find((candidate) => candidate[flag] === true);
  if (!row) throw new Error(`Trainium3 collectives series ${series} has no ${flag} row`);
  return row;
}

/** The drawn series of a selection: its sweeps that have at least one result. */
export function collectivesSeries(
  result: Trainium3Result,
  selection: CollectivesSelection,
  metric: CollectiveMetric,
): CollectivesSeries[] {
  const chart = trainium3Chart(result, selection.collective);
  return selectedRuns(result, selection).flatMap((run) => {
    if (run.sizes_passed === 0) return [];
    const entry = chart.series.find((candidate) => candidate.key === run.series);
    if (!entry) throw new Error(`Trainium3 chart ${chart.id} has no series ${run.series}`);
    // Bus and algorithm bandwidth differ by a constant factor inside a series, so they peak at
    // the same size.
    const best = flaggedRow(
      entry.rows,
      metric === 'time_us' ? 'lowest_time' : 'peak_bus_bandwidth',
      entry.key,
    );
    return [
      {
        key: entry.key,
        run,
        points: entry.rows.map((row) => ({
          x: trainium3Number(row, 'message_bytes')!,
          y: trainium3Number(row, metric)!,
          seriesKey: entry.key,
          row,
        })),
        best: {
          value: trainium3Number(best, metric)!,
          bytes: trainium3Number(best, 'message_bytes')!,
        },
      },
    ];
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
  const keys = new Set(
    selectedRuns(result, selection)
      .filter((run) => run.sizes_passed > 0)
      .map((run) => run.series),
  );
  return trainium3ChartTable({
    ...chart,
    series: chart.series.filter((series) => keys.has(series.key)),
  });
}
