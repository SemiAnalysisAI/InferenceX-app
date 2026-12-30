import { benchmarkCurveScope, rowToScenario } from '@semianalysisai/inferencex-constants';

import type { DbClient } from '../connection.js';
import { distinctBy, mergeDistinctRows } from '../lib/distinct-by';
import { readOwnFirst } from '../lib/payload-db';
import { CONFIG_NATURAL_KEY, naturalKey } from '../lib/public-db-sync';
import { getLatestBenchmarks, type BenchmarkRow } from './benchmarks';
import type { DatasetRecord } from './datasets.js';
import type { EvalRow } from './evaluations.js';
import type { LatestImageRow } from './latest-images.js';
import type { ReliabilityRow } from './reliability.js';
import type {
  SubmissionSummaryRow,
  SubmissionSummaryRunRow,
  SubmissionVolumeRow,
  SubmissionVolumeRunRow,
} from './submissions.js';
import type { AvailabilityRow, WorkflowRunRow } from './workflow-info.js';

/** The run behind a row. A promotion leaves it in both databases until the purge commits. */
export interface RunIdentity {
  github_run_id: number;
  run_attempt: number;
}

/**
 * The rows of each run from the database with its latest attempt, the own (last) one on a tie. A
 * promotion copies telemetry and links after the run and purges the own copy only once verified,
 * so the own copy is the complete one.
 */
function eachRunOnce<T extends RunIdentity>(parts: readonly T[][]): readonly T[][] {
  if (parts.length === 1) return parts;
  const holders = new Map<number, { part: number; attempt: number }>();
  parts.forEach((rows, part) => {
    for (const row of rows) {
      const held = holders.get(row.github_run_id);
      if (!held || row.run_attempt >= held.attempt) {
        holders.set(row.github_run_id, { part, attempt: row.run_attempt });
      }
    }
  });
  return parts.map((rows, part) =>
    rows.filter((row) => holders.get(row.github_run_id)!.part === part),
  );
}

function withoutRun<T extends RunIdentity>({
  github_run_id: _githubRunId,
  run_attempt: _runAttempt,
  ...row
}: T): Omit<T, keyof RunIdentity> {
  return row;
}

export async function getLatestBenchmarksAcross(
  dbs: readonly DbClient[],
  modelKey: string | string[],
  date?: string,
  exact?: boolean,
  asOfRunId?: string,
): Promise<BenchmarkRow[]> {
  if (dbs.length === 1) return getLatestBenchmarks(dbs[0]!, modelKey, date, exact, asOfRunId);
  const asOf =
    date && !exact && asOfRunId
      ? { startedAt: await findRunStartedAt(dbs, Number(asOfRunId)) }
      : undefined;
  return mergeLatestBenchmarks(
    await readOwnFirst(dbs, (sql) => getLatestBenchmarks(sql, modelKey, date, exact, asOf)),
  );
}

async function findRunStartedAt(dbs: readonly DbClient[], githubRunId: number) {
  const found = await readOwnFirst(
    dbs,
    (sql) => sql`
      SELECT run_started_at::text AS started_at FROM latest_workflow_runs
      WHERE github_run_id = ${githubRunId}
    `,
  );
  const row = found.flat()[0] as { started_at: string | null } | undefined;
  return row?.started_at ?? null;
}

function snapshotIsNewer(a: BenchmarkRow, b: BenchmarkRow): boolean {
  const dateA = a.curve_date ?? a.date;
  const dateB = b.curve_date ?? b.date;
  if (dateA !== dateB) return dateA > dateB;
  const startedA = a.curve_run_started_at ?? a.run_started_at ?? null;
  const startedB = b.curve_run_started_at ?? b.run_started_at ?? null;
  if (startedA !== startedB) return startedB === null || (startedA !== null && startedA > startedB);
  return (
    (a.curve_workflow_run_id ?? a.workflow_run_id ?? 0) >
    (b.curve_workflow_run_id ?? b.workflow_run_id ?? 0)
  );
}

export function mergeLatestBenchmarks(parts: readonly BenchmarkRow[][]): BenchmarkRow[] {
  if (parts.length === 1) return parts[0]!;
  const newest = new Map<string, { part: number; row: BenchmarkRow }>();
  parts.forEach((rows, part) => {
    for (const row of rows) {
      const scope = benchmarkCurveScope(row);
      const held = newest.get(scope);
      if (!held || snapshotIsNewer(row, held.row)) newest.set(scope, { part, row });
    }
  });
  return parts.flatMap((rows, part) =>
    rows.filter((row) => newest.get(benchmarkCurveScope(row))!.part === part),
  );
}

export function mergeBenchmarkHistory(
  parts: readonly (BenchmarkRow & RunIdentity)[][],
): BenchmarkRow[] {
  if (parts.length === 1) return parts[0]!.map(withoutRun);
  return eachRunOnce(parts)
    .flat()
    .map(withoutRun)
    .sort((a, b) => (a.curve_date ?? a.date).localeCompare(b.curve_date ?? b.date));
}

const OWN_CONFIG_ID_OFFSET = 2 ** 31;

function configKeyOf(row: EvalRow): string {
  return naturalKey(CONFIG_NATURAL_KEY.map((column) => row[column]));
}

export function mergeEvalResults(parts: readonly (EvalRow & RunIdentity)[][]): EvalRow[] {
  if (parts.length === 1) return parts[0]!.map(withoutRun);
  const [everyPublicRow = []] = parts;
  const publicConfigIds = new Map(everyPublicRow.map((row) => [configKeyOf(row), row.config_id]));
  const [publicRows = [], ...ownParts] = eachRunOnce(parts);
  const ownRows = ownParts.flat().map((row) => ({
    ...withoutRun(row),
    config_id: publicConfigIds.get(configKeyOf(row)) ?? OWN_CONFIG_ID_OFFSET + row.config_id,
  }));
  return [...publicRows.map(withoutRun), ...ownRows].sort(
    (a, b) => b.date.localeCompare(a.date) || a.hardware.localeCompare(b.hardware),
  );
}

export function mergeReliabilityStats(
  parts: readonly (ReliabilityRow & RunIdentity)[][],
): ReliabilityRow[] {
  if (parts.length === 1) return parts[0]!.map(withoutRun);
  return eachRunOnce(parts)
    .flat()
    .map(withoutRun)
    .sort((a, b) => b.date.localeCompare(a.date));
}

const SUMMARY_GROUP = [
  'model',
  'hardware',
  'framework',
  'precision',
  'spec_method',
  'disagg',
  'is_multinode',
  'num_prefill_gpu',
  'num_decode_gpu',
  'prefill_tp',
  'prefill_ep',
  'decode_tp',
  'decode_ep',
  'date',
] as const satisfies readonly (keyof SubmissionSummaryRow)[];

function sequenceScenario(sequence: string): string | null {
  const [benchmark_type = '', isl, osl] = sequence.split('/');
  return rowToScenario({ benchmark_type, isl: Number(isl), osl: Number(osl) });
}

export function mergeSubmissionSummaries(
  parts: readonly SubmissionSummaryRunRow[][],
): SubmissionSummaryRow[] {
  const merged = new Map<
    string,
    { row: SubmissionSummaryRow; sequences: Set<string>; concurrencies: Set<number> }
  >();
  for (const runRow of eachRunOnce(parts).flat()) {
    const { sequences, concurrencies, ...row } = withoutRun(runRow);
    const key = JSON.stringify(SUMMARY_GROUP.map((column) => row[column]));
    const held = merged.get(key);
    if (!held) {
      merged.set(key, {
        row: { ...row, distinct_sequences: 0, scenarios: [], distinct_concurrencies: 0 },
        sequences: new Set(sequences),
        concurrencies: new Set(concurrencies),
      });
      continue;
    }
    held.row.total_datapoints += row.total_datapoints;
    held.row.max_concurrency = Math.max(held.row.max_concurrency, row.max_concurrency);
    held.row.image ??= row.image;
    for (const sequence of sequences) held.sequences.add(sequence);
    for (const concurrency of concurrencies) held.concurrencies.add(concurrency);
  }
  return [...merged.values()]
    .map(({ row, sequences, concurrencies }) => ({
      ...row,
      distinct_sequences: sequences.size,
      scenarios: [...sequences].map(sequenceScenario).filter((scenario) => scenario !== null),
      distinct_concurrencies: concurrencies.size,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.total_datapoints - a.total_datapoints);
}

export function mergeSubmissionVolumes(
  parts: readonly SubmissionVolumeRunRow[][],
): SubmissionVolumeRow[] {
  const merged = new Map<string, SubmissionVolumeRow>();
  for (const { date, hardware, datapoints } of eachRunOnce(parts).flat()) {
    const key = JSON.stringify([date, hardware]);
    const held = merged.get(key);
    if (held) held.datapoints += datapoints;
    else merged.set(key, { date, hardware, datapoints });
  }
  return [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function mergeLatestImages(parts: readonly LatestImageRow[][]): LatestImageRow[] {
  if (parts.length === 1) return parts[0]!;
  const latest = new Map<string, LatestImageRow>();
  for (const row of parts.flat()) {
    const { image: _image, date: _date, ...line } = row;
    const key = JSON.stringify(line);
    const held = latest.get(key);
    if (!held || row.date > held.date) latest.set(key, row);
  }
  return [...latest.values()];
}

export function mergeWorkflowRuns(parts: readonly WorkflowRunRow[][]): WorkflowRunRow[] {
  if (parts.length === 1) return parts[0]!;
  return distinctBy(parts.flat(), (run) => `${run.github_run_id}#${run.run_attempt}`).toSorted(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.created_at.localeCompare(b.created_at) ||
      a.github_run_id - b.github_run_id,
  );
}

export function mergeAvailabilityRows(parts: readonly AvailabilityRow[][]): AvailabilityRow[] {
  if (parts.length === 1) return parts[0]!;
  return mergeDistinctRows(parts).toSorted((a, b) => a.date.localeCompare(b.date));
}

export function mergeDatasetLists(parts: readonly DatasetRecord[][]): DatasetRecord[] {
  if (parts.length === 1) return parts[0]!;
  return distinctBy(parts.flat(), (dataset) => dataset.slug).toSorted(
    (a, b) => b.ingested_at.localeCompare(a.ingested_at) || a.slug.localeCompare(b.slug),
  );
}
