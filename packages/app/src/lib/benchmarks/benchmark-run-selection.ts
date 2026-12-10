import {
  benchmarkCurveScope,
  benchmarkLineScope,
  DB_MODEL_RELEASE_RANK,
  type BenchmarkCurveInput,
} from '@semianalysisai/inferencex-constants';

export interface BenchmarkSeriesRow extends BenchmarkCurveInput {
  date: string;
  workflow_run_id?: number;
  run_started_at?: string | null;
  curve_date?: string;
  curve_workflow_run_id?: number;
  curve_run_started_at?: string | null;
}

export const benchmarkCurveDate = (row: BenchmarkSeriesRow): string => row.curve_date ?? row.date;

export const benchmarkCurveWorkflowRunId = (row: BenchmarkSeriesRow): number | undefined =>
  row.curve_workflow_run_id ?? row.workflow_run_id;

export const benchmarkCurveRunStartedAt = (row: BenchmarkSeriesRow): string | null | undefined =>
  row.curve_run_started_at ?? row.run_started_at;

const releaseRank = (row: BenchmarkSeriesRow): number =>
  row.model === undefined ? 0 : (DB_MODEL_RELEASE_RANK[row.model] ?? 0);

/**
 * Keep each chart line's newest point release. A model can group several DB keys (`glm5.2`,
 * `glm5.3`) that each hold a curve on the same hardware, framework and precision; a snapshot
 * shows the newest release with a curve there, even when an older release ran more recently.
 */
export function keepNewestReleasePerLine<T extends BenchmarkSeriesRow>(rows: T[]): T[] {
  // Only a later release can supersede another, and most models have a single release.
  if (!rows.some((row) => releaseRank(row) > 0)) return rows;
  const lines = rows.map(benchmarkLineScope);
  const newest = new Map<string, number>();
  rows.forEach((row, i) => {
    const rank = releaseRank(row);
    if (rank > (newest.get(lines[i]) ?? -1)) newest.set(lines[i], rank);
  });
  return rows.filter((row, i) => releaseRank(row) === newest.get(lines[i]));
}

/**
 * The curve date from which a newer point release holds each row's chart line, when one does.
 * A history spans dates, so an older release keeps its line until a newer one first runs there.
 */
export function releaseSupersededDates<T extends BenchmarkSeriesRow>(
  rows: readonly T[],
): (row: T) => string | undefined {
  if (!rows.some((row) => releaseRank(row) > 0)) return () => undefined;
  const firstDates = new Map<string, Map<number, string>>();
  for (const row of rows) {
    const line = benchmarkLineScope(row);
    const rank = releaseRank(row);
    const date = benchmarkCurveDate(row);
    let byRank = firstDates.get(line);
    if (!byRank) {
      byRank = new Map();
      firstDates.set(line, byRank);
    }
    const first = byRank.get(rank);
    if (first === undefined || date < first) byRank.set(rank, date);
  }
  return (row) => {
    const rank = releaseRank(row);
    let superseded: string | undefined;
    for (const [newer, date] of firstDates.get(benchmarkLineScope(row)) ?? []) {
      if (newer > rank && (superseded === undefined || date < superseded)) superseded = date;
    }
    return superseded;
  };
}

/** Drop the runs an older point release made on a line a newer release already held. */
function dropSupersededReleaseRuns<T extends BenchmarkSeriesRow>(rows: T[]): T[] {
  if (!rows.some((row) => releaseRank(row) > 0)) return rows;
  const supersededFrom = releaseSupersededDates(rows);
  return rows.filter((row) => {
    const from = supersededFrom(row);
    return from === undefined || benchmarkCurveDate(row) < from;
  });
}

/** One benchmark configuration: the unit whose latest sweep represents it in a snapshot. */
export const seriesKey = (row: BenchmarkSeriesRow): string =>
  row.benchmark_type === 'agentic_traces'
    ? benchmarkCurveScope(row)
    : JSON.stringify([
        row.hardware,
        row.framework,
        row.spec_method,
        row.disagg,
        row.precision,
        row.offload_mode ?? 'off',
      ]);

function isLaterRun(candidate: BenchmarkSeriesRow, current: BenchmarkSeriesRow): boolean {
  const startedAt = benchmarkCurveRunStartedAt(candidate) ?? '';
  const currentStartedAt = benchmarkCurveRunStartedAt(current) ?? '';
  return (
    startedAt > currentStartedAt ||
    (startedAt === currentStartedAt &&
      (benchmarkCurveWorkflowRunId(candidate) ?? Number.NEGATIVE_INFINITY) >
        (benchmarkCurveWorkflowRunId(current) ?? Number.NEGATIVE_INFINITY))
  );
}

function isWinningRun(row: BenchmarkSeriesRow, winner: BenchmarkSeriesRow): boolean {
  return (
    benchmarkCurveRunStartedAt(row) === benchmarkCurveRunStartedAt(winner) &&
    benchmarkCurveWorkflowRunId(row) === benchmarkCurveWorkflowRunId(winner)
  );
}

export function dedupeRowsToLatestPerConfig<T extends BenchmarkSeriesRow>(allRows: T[]): T[] {
  const rows = keepNewestReleasePerLine(allRows);
  const winnerPerGroup = new Map<string, T>();
  const keys = rows.map(seriesKey);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const current = winnerPerGroup.get(keys[i]);
    if (!current || benchmarkCurveDate(row) > benchmarkCurveDate(current)) {
      winnerPerGroup.set(keys[i], row);
      continue;
    }
    if (
      benchmarkCurveDate(row) === benchmarkCurveDate(current) &&
      row.benchmark_type === 'agentic_traces' &&
      isLaterRun(row, current)
    ) {
      winnerPerGroup.set(keys[i], row);
    }
  }
  return rows.filter((row, i) => {
    const winner = winnerPerGroup.get(keys[i]);
    if (!winner || benchmarkCurveDate(row) !== benchmarkCurveDate(winner)) return false;
    return row.benchmark_type !== 'agentic_traces' || isWinningRun(row, winner);
  });
}

/**
 * A history's rows with each AgentX series' latest run per date. The rows span dates, so a
 * single snapshot (an as-of read) goes through `keepNewestReleasePerLine` first.
 */
export function dedupeAgenticHistoryRuns<T extends BenchmarkSeriesRow>(allRows: T[]): T[] {
  const rows = dropSupersededReleaseRuns(allRows);
  const winnerPerDateAndSeries = new Map<string, T>();
  for (const row of rows) {
    if (row.benchmark_type !== 'agentic_traces') continue;
    const key = `${benchmarkCurveDate(row)}|${seriesKey(row)}`;
    const current = winnerPerDateAndSeries.get(key);
    if (!current || isLaterRun(row, current)) winnerPerDateAndSeries.set(key, row);
  }
  return rows.filter((row) => {
    if (row.benchmark_type !== 'agentic_traces') return true;
    const winner = winnerPerDateAndSeries.get(`${benchmarkCurveDate(row)}|${seriesKey(row)}`);
    return winner !== undefined && isWinningRun(row, winner);
  });
}
