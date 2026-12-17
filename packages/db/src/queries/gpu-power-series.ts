/**
 * Precomputed PowerX timeline series (`gpu_power_series`, migration 019).
 *
 * `storedPowerSeries` turns an artifact's stored samples into one-second
 * per-GPU watt series. Running it per request means reading every sample of
 * the artifact first, which takes tens of seconds for large runs. Ingest runs
 * it once per artifact instead (`materializePowerSeriesForRun`) and the route
 * reads the stored output (`getPrecomputedPowerSeries`).
 *
 * A stored row is used only when its `format_version` matches
 * `POWER_SERIES_FORMAT_VERSION` and its `input_key` matches the key recomputed
 * from the current series rows, so it can never be staler than the samples.
 * Any miss returns null and the caller keeps today's read-the-samples path.
 */
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

import type { DbClient } from '../connection.js';
import type { Sql } from '../etl/db-utils';
import type { GpuPowerSeries } from '../power-series/power-series';
import {
  storedPowerSeries,
  StoredTelemetryIncompleteError,
} from '../power-series/stored-power-series';
import {
  loadSeriesDetails,
  readSeriesRows,
  seriesVersionKey,
  toWorkflowRun,
  withConsistentSnapshot,
  type GpuMetricsRunPayload,
  type GpuMetricsRunSelection,
  type RawSeriesRow,
} from './gpu-metrics';

/**
 * Bump whenever the output of `power-series/*` changes (bucketing, window cuts,
 * series fields). Stored rows with another version are ignored until
 * `db:backfill-power-series` recomputes them.
 */
export const POWER_SERIES_FORMAT_VERSION = 1;

export interface PrecomputedPowerSeries {
  workflowRun: GpuMetricsRunPayload['workflowRun'];
  series: GpuPowerSeries[];
}

export interface MaterializePowerSeriesResult {
  written: string[];
  unchanged: string[];
  /** Artifacts whose stored telemetry cannot produce a series; readers keep failing them loudly. */
  incomplete: string[];
}

type PowerSeriesInput = Pick<
  RawSeriesRow,
  'id' | 'csv_sha256' | 'sample_count' | 'ingested_at' | 'power_audits'
>;

/** Ingest updates ingested_at when samples or sidecars change. Point audits can change separately. */
function powerSeriesInputKey(rows: readonly PowerSeriesInput[]): string {
  const parts = [...rows]
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((row) => [seriesVersionKey(row), row.power_audits ?? []]);
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function groupByArtifact(rows: readonly RawSeriesRow[]): Map<string, RawSeriesRow[]> {
  const groups = new Map<string, RawSeriesRow[]>();
  for (const row of rows) {
    const group = groups.get(row.artifact_name);
    if (group) group.push(row);
    else groups.set(row.artifact_name, [row]);
  }
  return groups;
}

function decodeSeries(value: unknown): GpuPowerSeries[] {
  if (!(value instanceof Uint8Array))
    throw new TypeError('gpu_power_series.series_gz is not bytea');
  const parsed: unknown = JSON.parse(gunzipSync(value).toString('utf8'));
  if (!Array.isArray(parsed))
    throw new TypeError('gpu_power_series.series_gz is not a series array');
  return parsed as GpuPowerSeries[];
}

/**
 * Stored timeline series for the artifacts `selection` scopes, in the order the
 * samples path returns them. Null when the run has no stored telemetry or any
 * scoped artifact lacks a current precomputed row. Window-level `sourceResults`
 * filtering is left to the caller, as on the samples path.
 *
 * Read the latest attempt, the inputs to its keys and the matching rows in
 * one snapshot. Group hosts before joining so each gzip crosses the wire once.
 */
export async function getPrecomputedPowerSeries(
  sql: DbClient,
  githubRunId: number,
  {
    prefix = null,
    sourceResults = null,
  }: Pick<GpuMetricsRunSelection, 'prefix' | 'sourceResults'> = {},
): Promise<PrecomputedPowerSeries | null> {
  // Match readSeriesRows: a bundle may contain several requested windows.
  const rows = (await sql`
    with latest as (
      select id, github_run_id, run_attempt, name, date, html_url, head_branch, head_sha,
        conclusion, status, created_at
      from workflow_runs
      where github_run_id = ${githubRunId}
      order by run_attempt desc
      limit 1
    ), artifacts as (
      select s.workflow_run_id, s.artifact_name, jsonb_agg(jsonb_build_object(
        'id', s.id, 'csv_sha256', s.csv_sha256,
        'sample_count', s.sample_count, 'ingested_at', s.ingested_at,
        'power_audits', (
          select jsonb_agg(br.power_audit order by br.id)
          from benchmark_result_gpu_metrics l
          join benchmark_results br on br.id = l.benchmark_result_id
          where l.series_id = s.id and br.power_audit is not null
        )
      )) as inputs
      from latest r
      join gpu_metric_series s on s.workflow_run_id = r.id
      where (${prefix}::text is null or starts_with(s.artifact_name, 'gpu_metrics_' || ${prefix})
        or (starts_with(s.artifact_name, 'power_audit_') and
          (starts_with(s.artifact_name, 'power_audit_' || ${prefix})
            or starts_with('power_audit_' || ${prefix}, s.artifact_name))))
        and (${sourceResults}::text[] is null or exists (
          select 1 from unnest(${sourceResults}::text[]) as requested(result)
          where s.artifact_name = 'gpu_metrics_' || requested.result
            or (starts_with(s.artifact_name, 'power_audit_') and
              (starts_with(s.artifact_name, 'power_audit_' || requested.result)
                or starts_with('power_audit_' || requested.result, s.artifact_name)))
        ))
      group by s.workflow_run_id, s.artifact_name
    )
    select r.*, true as has_series, a.inputs, p.input_key, p.series_gz
    from latest r
    join artifacts a on a.workflow_run_id = r.id
    left join gpu_power_series p on p.workflow_run_id = r.id and p.artifact_name = a.artifact_name
      and p.format_version = ${POWER_SERIES_FORMAT_VERSION}
    order by a.artifact_name
  `) as (Parameters<typeof toWorkflowRun>[0] & {
    inputs: PowerSeriesInput[];
    input_key: string | null;
    series_gz: unknown;
  })[];
  if (rows.length === 0) return null;
  const series: GpuPowerSeries[] = [];
  for (const row of rows) {
    if (row.input_key === null || row.input_key !== powerSeriesInputKey(row.inputs)) return null;
    series.push(...decodeSeries(row.series_gz));
  }
  return { workflowRun: toWorkflowRun(rows[0]!), series };
}

/**
 * Compute and store the timeline series of every telemetry artifact of one
 * workflow run (DB id). Reads one artifact's samples at a time to bound
 * memory. Skips artifacts whose current row already matches unless `force`.
 * Artifacts that `storedPowerSeries` rejects get no row, so the route keeps
 * reporting them as incomplete instead of serving a partial series.
 */
export async function materializePowerSeriesForRun(
  sql: DbClient | Sql,
  workflowRunId: number,
  { force = false }: { force?: boolean } = {},
): Promise<MaterializePowerSeriesResult> {
  const db = sql as unknown as DbClient;
  const result: MaterializePowerSeriesResult = { written: [], unchanged: [], incomplete: [] };
  const groups = groupByArtifact(
    await readSeriesRows(db, { workflowRunId, seriesIds: null, prefix: null, sources: null }),
  );
  const current = (await db`
    select artifact_name, input_key
    from gpu_power_series
    where workflow_run_id = ${workflowRunId} and format_version = ${POWER_SERIES_FORMAT_VERSION}
  `) as { artifact_name: string; input_key: string }[];
  const currentKeys = new Map(current.map((row) => [row.artifact_name, row.input_key]));

  for (const [artifact, listed] of groups) {
    if (!force && currentKeys.get(artifact) === powerSeriesInputKey(listed)) {
      result.unchanged.push(artifact);
      continue;
    }
    const computed = await withConsistentSnapshot(async () => {
      // Re-read the rows with the samples: `loadSeriesDetails` proves they
      // belong to the same series versions the key is computed from.
      const rows = await readSeriesRows(db, {
        workflowRunId,
        seriesIds: listed.map((row) => Number(row.id)),
        prefix: null,
        sources: null,
      });
      const details = await loadSeriesDetails(db, rows);
      try {
        return { key: powerSeriesInputKey(rows), series: storedPowerSeries(details) };
      } catch (error) {
        if (error instanceof StoredTelemetryIncompleteError) return null;
        throw error;
      }
    });
    if (!computed) {
      await db`
        delete from gpu_power_series
        where workflow_run_id = ${workflowRunId} and artifact_name = ${artifact}
      `;
      result.incomplete.push(artifact);
      continue;
    }
    const gz = gzipSync(JSON.stringify(computed.series));
    await db`
      insert into gpu_power_series
        (workflow_run_id, artifact_name, format_version, input_key, series_gz)
      values (${workflowRunId}, ${artifact}, ${POWER_SERIES_FORMAT_VERSION}, ${computed.key}, ${gz})
      on conflict (workflow_run_id, artifact_name) do update set
        format_version = excluded.format_version,
        input_key = excluded.input_key,
        series_gz = excluded.series_gz,
        computed_at = now()
    `;
    result.written.push(artifact);
  }

  // Artifacts that no longer hold telemetry (a re-ingest dropped them).
  await db`
    delete from gpu_power_series
    where workflow_run_id = ${workflowRunId}
      and not (artifact_name = any(${[...groups.keys()]}::text[]))
  `;
  return result;
}
