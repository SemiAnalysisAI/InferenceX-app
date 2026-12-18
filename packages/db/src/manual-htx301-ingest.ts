/** Validate and persist small, manually produced HTX301 benchmark bundles. */

import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import {
  benchmarkPointIngestKey,
  bulkIngestBenchmarkRows,
  bulkUpsertAvailability,
} from './etl/benchmark-ingest.js';
import { mapBenchmarkRow, type BenchmarkParams } from './etl/benchmark-mapper.js';
import { createConfigCache, configCacheKey } from './etl/config-cache.js';
import { createSkipTracker } from './etl/skip-tracker.js';

type Sql = ReturnType<typeof postgres>;

const MAX_RESULTS = 256;
const SAFE_SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const SAFE_RING = /^[A-Za-z0-9][A-Za-z0-9+._-]{0,63}$/u;
const ISO_WITH_TIMEZONE = /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/u;

export interface ManualHtx301Source {
  host: string;
  run_id: string;
  ring: string;
}

export interface ManualHtx301Payload {
  schema_version: 1;
  started_at: string;
  source: ManualHtx301Source;
  results: Record<string, unknown>[];
}

export interface PreparedManualHtx301Ingest {
  bundleId: string;
  date: string;
  digest: string;
  localRunId: number;
  payload: ManualHtx301Payload;
  rows: BenchmarkParams[];
}

export type PrepareManualHtx301Result =
  | { ok: true; value: PreparedManualHtx301Ingest }
  | {
      ok: false;
      error:
        | 'invalid_shape'
        | 'invalid_schema_version'
        | 'invalid_started_at'
        | 'invalid_source'
        | 'invalid_results'
        | 'invalid_result_row'
        | 'duplicate_result';
    };

export interface ManualHtx301IngestResult {
  alreadyIngested: boolean;
  bundleId: string;
  pointCount: number;
  workflowRunId: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).toSorted();
  return actual.length === keys.length && actual.every((key, index) => key === keys[index]);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .toSorted()
      .map((key) => [key, canonicalize(value[key])]),
  );
}

export function manualHtx301BundleDigest(payload: ManualHtx301Payload): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(payload)))
    .digest('hex');
}

function parsePayload(raw: unknown): ManualHtx301Payload | PrepareManualHtx301Result {
  if (
    !isPlainObject(raw) ||
    !hasOnlyKeys(raw, ['results', 'schema_version', 'source', 'started_at'])
  ) {
    return { ok: false, error: 'invalid_shape' };
  }
  if (raw.schema_version !== 1) {
    return { ok: false, error: 'invalid_schema_version' };
  }

  if (typeof raw.started_at !== 'string' || !ISO_WITH_TIMEZONE.test(raw.started_at)) {
    return { ok: false, error: 'invalid_started_at' };
  }
  const started = new Date(raw.started_at);
  if (!Number.isFinite(started.getTime())) {
    return { ok: false, error: 'invalid_started_at' };
  }

  if (
    !isPlainObject(raw.source) ||
    !hasOnlyKeys(raw.source, ['host', 'ring', 'run_id']) ||
    typeof raw.source.host !== 'string' ||
    typeof raw.source.run_id !== 'string' ||
    typeof raw.source.ring !== 'string' ||
    !SAFE_SOURCE_ID.test(raw.source.host) ||
    !SAFE_SOURCE_ID.test(raw.source.run_id) ||
    !SAFE_RING.test(raw.source.ring)
  ) {
    return { ok: false, error: 'invalid_source' };
  }

  if (
    !Array.isArray(raw.results) ||
    raw.results.length === 0 ||
    raw.results.length > MAX_RESULTS ||
    !raw.results.every(isPlainObject)
  ) {
    return { ok: false, error: 'invalid_results' };
  }

  return {
    schema_version: 1,
    started_at: started.toISOString(),
    source: {
      host: raw.source.host,
      run_id: raw.source.run_id,
      ring: raw.source.ring,
    },
    results: raw.results,
  };
}

export function prepareManualHtx301Ingest(raw: unknown): PrepareManualHtx301Result {
  const parsed = parsePayload(raw);
  if ('ok' in parsed) return parsed;

  const tracker = createSkipTracker();
  const rows: BenchmarkParams[] = [];
  for (const rawRow of parsed.results) {
    if (!['htx301', 'htx301-rack01'].includes(String(rawRow.hw ?? ''))) {
      return { ok: false, error: 'invalid_result_row' };
    }
    const row = mapBenchmarkRow(rawRow, tracker);
    if (
      !row ||
      row.benchmarkType !== 'single_turn' ||
      row.config.isMultinode ||
      ![row.isl, row.osl, row.conc].every(
        (value) => typeof value === 'number' && Number.isInteger(value) && value > 0,
      )
    ) {
      return { ok: false, error: 'invalid_result_row' };
    }
    rows.push(row);
  }
  if (
    tracker.unmappedModels.size > 0 ||
    tracker.unmappedHws.size > 0 ||
    tracker.unmappedPrecisions.size > 0
  ) {
    return { ok: false, error: 'invalid_result_row' };
  }

  const pointKeys = rows.map(({ config, ...point }) =>
    JSON.stringify([
      configCacheKey(config),
      point.benchmarkType,
      point.isl,
      point.osl,
      point.conc,
      point.offloadMode,
      point.recipeFingerprint,
    ]),
  );
  if (new Set(pointKeys).size !== pointKeys.length) {
    return { ok: false, error: 'duplicate_result' };
  }

  const digest = manualHtx301BundleDigest(parsed);
  return {
    ok: true,
    value: {
      bundleId: `sha256:${digest}`,
      date: parsed.started_at.slice(0, 10),
      digest,
      localRunId: -1 - Number.parseInt(digest.slice(0, 13), 16),
      payload: parsed,
      rows,
    },
  };
}

export function persistManualHtx301Ingest(
  sql: Sql,
  prepared: PreparedManualHtx301Ingest,
): Promise<ManualHtx301IngestResult> {
  const { bundleId, date, digest, localRunId, rows } = prepared;
  const { host, ring, run_id: runId } = prepared.payload.source;
  const name = `Manual HTX301 benchmark (${host}/${runId}/${ring}; ${digest})`;

  return sql.begin(async (transaction) => {
    const [inserted] = await transaction`
      insert into workflow_runs
        (github_run_id, run_attempt, name, status, conclusion, date, created_at, run_started_at)
      values
        (${localRunId}, 0, ${name}, 'completed', 'success', ${date}::date,
         ${prepared.payload.started_at}::timestamptz, ${prepared.payload.started_at}::timestamptz)
      on conflict (github_run_id, run_attempt) do nothing
      returning id
    `;

    if (!inserted) {
      const [existing] = await transaction`
        select id, name from workflow_runs
        where github_run_id = ${localRunId} and run_attempt = 0
      `;
      if (!existing || existing.name !== name) {
        throw new Error('Manual ingest run ID collision');
      }
      return {
        alreadyIngested: true,
        bundleId,
        pointCount: rows.length,
        workflowRunId: Number(existing.id),
      };
    }

    // The shared ETL helpers use only the tagged-template subset available on
    // both Sql and TransactionSql, but their legacy signatures name Sql.
    const transactionSql = transaction as unknown as Sql;
    const { getOrCreateConfig } = createConfigCache(transactionSql);
    const points = [];
    for (const { config, ...point } of rows) {
      points.push({ ...point, configId: await getOrCreateConfig(config) });
    }
    if (new Set(points.map(benchmarkPointIngestKey)).size !== points.length) {
      throw new Error('Manual ingest contains duplicate benchmark points');
    }

    const { newCount } = await bulkIngestBenchmarkRows(transactionSql, points, inserted.id, date);
    if (newCount !== rows.length) {
      throw new Error(`Expected ${rows.length} new benchmark points; got ${newCount}`);
    }
    await bulkUpsertAvailability(
      transactionSql,
      rows.map(({ config, benchmarkType, isl, osl }) => ({
        ...config,
        benchmarkType,
        isl,
        osl,
      })),
      date,
    );

    return {
      alreadyIngested: false,
      bundleId,
      pointCount: rows.length,
      workflowRunId: Number(inserted.id),
    };
  });
}

export const MANUAL_HTX301_LIMITS = { MAX_RESULTS } as const;
