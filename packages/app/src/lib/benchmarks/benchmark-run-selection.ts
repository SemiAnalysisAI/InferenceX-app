import {
  benchmarkCurveScope,
  benchmarkLineScope,
  INTERCHANGEABLE_RELEASE_MODEL,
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

const interchangeable = (row: BenchmarkSeriesRow): boolean =>
  row.model !== undefined && row.model in INTERCHANGEABLE_RELEASE_MODEL;

/** Whether `candidate`'s curve is later than `current`'s: by curve date, then by run. */
function isLaterCurve(candidate: BenchmarkSeriesRow, current: BenchmarkSeriesRow): boolean {
  const date = benchmarkCurveDate(candidate);
  const currentDate = benchmarkCurveDate(current);
  return date > currentDate || (date === currentDate && isLaterRun(candidate, current));
}

/**
 * Keep each chart line's latest run across interchangeable point releases. `glm5.2` and
 * `glm5.3` each hold a curve on the same hardware, framework and precision; a snapshot shows
 * the release that ran there last, as it would after a re-run of one release. Rows of other
 * models pass through.
 */
export function keepLatestReleaseRunPerLine<T extends BenchmarkSeriesRow>(rows: T[]): T[] {
  if (!rows.some(interchangeable)) return rows;
  const lines = rows.map(benchmarkLineScope);
  const latest = new Map<string, T>();
  rows.forEach((row, i) => {
    if (!interchangeable(row)) return;
    const current = latest.get(lines[i]);
    if (!current || isLaterCurve(row, current)) latest.set(lines[i], row);
  });
  return rows.filter(
    (row, i) => !interchangeable(row) || row.model === latest.get(lines[i])?.model,
  );
}

/**
 * The curve date from which a later run of another interchangeable release holds each row's
 * chart line, when one does. A history spans dates, so a run keeps its line until then.
 */
export function releaseSupersededDates<T extends BenchmarkSeriesRow>(
  rows: readonly T[],
): (row: T) => string | undefined {
  if (!rows.some(interchangeable)) return () => undefined;
  // One row per release and run on each line: the runs that can take the line over.
  const runs = new Map<string, Map<string, T>>();
  for (const row of rows) {
    if (!interchangeable(row)) continue;
    const line = benchmarkLineScope(row);
    let byRun = runs.get(line);
    if (!byRun) {
      byRun = new Map();
      runs.set(line, byRun);
    }
    const run = JSON.stringify([
      row.model,
      benchmarkCurveDate(row),
      benchmarkCurveRunStartedAt(row) ?? '',
      benchmarkCurveWorkflowRunId(row) ?? null,
    ]);
    if (!byRun.has(run)) byRun.set(run, row);
  }
  return (row) => {
    if (!interchangeable(row)) return undefined;
    let superseded: string | undefined;
    for (const other of runs.get(benchmarkLineScope(row))?.values() ?? []) {
      if (other.model === row.model || !isLaterCurve(other, row)) continue;
      const date = benchmarkCurveDate(other);
      if (superseded === undefined || date < superseded) superseded = date;
    }
    return superseded;
  };
}

/** Drop the runs a later run of another interchangeable release took the line from. */
function dropSupersededReleaseRuns<T extends BenchmarkSeriesRow>(rows: T[]): T[] {
  if (!rows.some(interchangeable)) return rows;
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
  const rows = keepLatestReleaseRunPerLine(allRows);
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
 * single snapshot (an as-of read) goes through `keepLatestReleaseRunPerLine` first.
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
