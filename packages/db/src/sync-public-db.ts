/**
 * Copy benchmark runs the public InferenceX database has and a downstream
 * deployment's database lacks, so downstream submissions are compared against
 * current public results.
 *
 * Insert-only: rows already in the target are never updated or deleted, and
 * target-only runs (downstream submissions) are left untouched. Every query
 * against the source is a SELECT. Rows match on natural keys because serial ids
 * differ between the databases. A run is synced when it is absent from the
 * target or when the target holds fewer child rows for it; within such a run
 * only the missing rows are inserted, and a matched benchmark row gains its
 * server log, log files, or trace replay when the target lacks them.
 * `datasets` and `dataset_conversations` are synced in full; `availability` is
 * synced in full only when every run synced and neither `--limit` nor
 * `--run-id` was passed; `--run-id` copies only the configs and datasets of the
 * selected runs. Values already in the target are not refreshed, so
 * public backfills of existing rows (e.g. recomputed `aggregate_stats`) do not
 * propagate. Source columns the target schema lacks (newer public migrations)
 * are skipped and reported. Copied server-log text is sanitized as ingest does,
 * and further for runs from repositories that are not public. Those runs are
 * stored without `html_url`; the URL is first appended to an operator-only JSONL
 * file (`--url-map <path>`, default under `~/.inferencex/redacted-run-urls/`).
 *
 * Each run commits in its own transaction, so an interrupted sync resumes by
 * rerunning the command.
 *
 * `--to-public` promotes runs: it copies them into the public database,
 * compares their rows there with this database's by content, then deletes them
 * from this deployment's database unless they changed here since the comparison.
 *
 * Env:
 *   PUBLIC_DATABASE_READONLY_URL  public InferenceX database (source, read-only)
 *   DATABASE_WRITE_URL            downstream database (target; source with --to-public)
 *   PUBLIC_DATABASE_WRITE_URL     public InferenceX database (target with --to-public)
 *
 * Usage:
 *   bun run --cwd packages/db db:sync-public --dry-run
 *   bun run --cwd packages/db db:sync-public --yes
 *   bun run --cwd packages/db db:sync-public --run-id 12345678901,12345678902#2 --yes
 *   bun run --cwd packages/db db:sync-public --limit 5 --yes
 *   bun run --cwd packages/db db:sync-public --max-value-bytes 25000000 --yes
 *   bun run --cwd packages/db db:promote-to-public --run-id 12345678901 --yes
 */

import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import { hasNoSslFlag } from './cli-utils.js';
import { createAdminSql, type Sql } from './etl/db-utils.js';
import { nonPublicRepository, sanitizeLogText } from './etl/repo-visibility.js';
import { writeTextAsBlocks } from './etl/server-log-block-writer.js';
import { confirmProceed, parseLimitForceFlags, runBackfillMain } from './lib/backfill-runner.js';
import { purgeRuns } from './lib/run-purge';
import {
  CONFIG_NATURAL_KEY,
  configKey,
  findDriftedRuns,
  naturalKey,
  parseRunSelectors,
  planRunSync,
  RUN_SUMMARY_COUNTS,
  type RunId,
  runKey,
  selectRuns,
  type RunSelector,
  type RunSummary,
  type RunSyncPlan,
} from './lib/public-db-sync.js';
import { recordRedactedRunUrls, redactedRunUrlsPath } from './lib/redacted-run-urls.js';
import { repositoryFromRunUrl } from './lib/runtime-metadata-artifacts';
import { materializePowerSeriesForRun } from './queries/gpu-power-series';

type Row = Record<string, postgres.ParameterOrJSON<never>>;
type Db = Sql | postgres.TransactionSql;

const SYNCED_TABLES = [
  'configs',
  'workflow_runs',
  'server_logs',
  'server_log_files',
  'agentic_trace_replay',
  'agentic_trace_profile_chunks',
  'benchmark_results',
  'eval_results',
  'eval_samples',
  'run_stats',
  'changelog_entries',
  'run_datasets',
  'availability',
  'datasets',
  'dataset_conversations',
  'gpu_metric_series',
  'gpu_metric_samples',
  'gpu_metric_sample_blobs',
  'benchmark_result_gpu_metrics',
] as const;
type Table = (typeof SYNCED_TABLES)[number];

const BENCHMARK_NATURAL_KEY = [
  'config_id',
  'benchmark_type',
  'isl',
  'osl',
  'conc',
  'offload_mode',
  'recipe_fingerprint',
] as const;
const EVAL_NATURAL_KEY = ['config_id', 'task', 'isl', 'osl', 'conc'] as const;

/** Postgres caps a statement at 65535 bind parameters. */
const MAX_BIND_PARAMS = 60_000;
const MAX_BATCH_ROWS = 1000;

/** Transaction options for reads that must all see one state of the source. */
const SNAPSHOT = 'isolation level repeatable read read only';

/**
 * Pass json/jsonb, dates, timestamps, numerics, and arrays through as their
 * Postgres text form. Re-inserting the text verbatim avoids JSON re-encoding,
 * timezone shifts, numeric precision loss, and postgres.js serializing a
 * jsonb array as a Postgres array.
 */
const PASSTHROUGH_TYPES = {
  passthrough: {
    to: 25,
    from: [114, 3802, 1082, 1114, 1184, 1700, 1005, 1007, 1009, 1016, 1015, 199, 3807],
    serialize: (value: string) => value,
    parse: (value: string) => value,
  },
};

const { limit } = parseLimitForceFlags();
const dryRun = process.argv.includes('--dry-run');
const toPublic = process.argv.includes('--to-public');
const urlMapFile = redactedRunUrlsPath();
const runIdIndex = process.argv.indexOf('--run-id');
let runSelectors: RunSelector[] | null = null;
if (runIdIndex !== -1) {
  try {
    runSelectors = parseRunSelectors(process.argv[runIdIndex + 1] ?? '');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
if (toPublic && !runSelectors) {
  console.error('--to-public requires --run-id');
  process.exit(1);
}
/**
 * Skip server logs, log files, and trace-replay payloads larger than this many
 * bytes. A small target compute cannot hold, or parse as jsonb, a single
 * value of tens to hundreds of MB. Skipped `aggregate_stats`, `chart_series`,
 * and `request_timeline` are derived and can be rebuilt with the matching
 * `db:backfill-*` script.
 */
const maxValueBytesArg = process.argv[process.argv.indexOf('--max-value-bytes') + 1];
const maxValueBytes = process.argv.includes('--max-value-bytes') ? Number(maxValueBytesArg) : null;
if (maxValueBytes !== null && !(maxValueBytes > 0)) {
  console.error('--max-value-bytes requires a positive byte count');
  process.exit(1);
}
if (toPublic && maxValueBytes !== null) {
  console.error('--to-public copies runs in full; --max-value-bytes is not allowed');
  process.exit(1);
}
const skippedValues: Record<string, number> = {};
const source = createAdminSql({
  envVar: toPublic ? 'DATABASE_WRITE_URL' : 'PUBLIC_DATABASE_READONLY_URL',
  noSsl: toPublic && hasNoSslFlag(),
  max: 2,
  types: PASSTHROUGH_TYPES,
  onnotice: () => {},
});
const target = createAdminSql({
  envVar: toPublic ? 'PUBLIC_DATABASE_WRITE_URL' : 'DATABASE_WRITE_URL',
  noSsl: !toPublic && hasNoSslFlag(),
  max: 1,
  types: PASSTHROUGH_TYPES,
  onnotice: () => {},
});

/** Copyable columns per table: present in both schemas, excluding an `id` the target generates. */
let columns = {} as Record<Table, string[]>;
const inserted: Record<string, number> = {};

/** Columns per table, plus the tables whose `id` the database generates (serial or identity). */
async function readColumns(
  sql: Sql,
): Promise<{ byTable: Map<string, string[]>; generatedIds: Set<string> }> {
  const rows = await sql<
    {
      table_name: string;
      column_name: string;
      column_default: string | null;
      is_identity: string;
    }[]
  >`
    select table_name, column_name, column_default, is_identity
    from information_schema.columns
    where table_schema = 'public' and table_name in ${sql(SYNCED_TABLES)}
    order by table_name, ordinal_position
  `;
  const byTable = new Map<string, string[]>();
  const generatedIds = new Set<string>();
  for (const row of rows) {
    const list = byTable.get(row.table_name) ?? [];
    list.push(row.column_name);
    byTable.set(row.table_name, list);
    if (row.column_name === 'id' && (row.column_default !== null || row.is_identity === 'YES')) {
      generatedIds.add(row.table_name);
    }
  }
  return { byTable, generatedIds };
}

async function resolveColumns(): Promise<void> {
  const [sourceColumns, { byTable: targetColumns, generatedIds }] = await Promise.all([
    readColumns(source).then((result) => result.byTable),
    readColumns(target),
  ]);
  columns = {} as Record<Table, string[]>;
  for (const table of SYNCED_TABLES) {
    const sourceList = sourceColumns.get(table);
    const targetList = targetColumns.get(table);
    if (!sourceList || !targetList) {
      throw new Error(`table ${table} is missing from the ${sourceList ? 'target' : 'source'}`);
    }
    const targetSet = new Set(targetList);
    const skipped = sourceList.filter((column) => !targetSet.has(column));
    if (skipped.length > 0) {
      if (toPublic) {
        throw new Error(
          `public ${table} lacks ${skipped.join(', ')}; migrate the public database first`,
        );
      }
      console.log(`  ! ${table}: target schema lacks ${skipped.join(', ')} (not copied)`);
    }
    // Serial ids differ between databases; natural-key ids (e.g. datasets.id) are copied.
    const generated = generatedIds.has(table);
    columns[table] = sourceList.filter(
      (column) => targetSet.has(column) && !(generated && column === 'id'),
    );
  }
}

function pick(row: Row, cols: readonly string[], overrides: Row = {}): Row {
  const out: Row = {};
  for (const column of cols) out[column] = column in overrides ? overrides[column] : row[column];
  return out;
}

/** Batched `insert … on conflict do nothing`; returns the number of rows written. */
async function insertRows(db: Db, table: Table, rows: readonly Row[]): Promise<number> {
  const cols = columns[table];
  const batchSize = Math.max(
    1,
    Math.min(MAX_BATCH_ROWS, Math.floor(MAX_BIND_PARAMS / cols.length)),
  );
  let written = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize).map((row) => pick(row, cols));
    const result = await db`insert into ${db(table)} ${db(batch, cols)} on conflict do nothing`;
    written += result.count;
  }
  inserted[table] = (inserted[table] ?? 0) + written;
  return written;
}

/** Insert one row that must be new and return its target id. */
async function insertReturningId(db: Db, table: Table, row: Row): Promise<string> {
  const cols = columns[table];
  const [created] = await db<{ id: string }[]>`
    insert into ${db(table)} ${db(pick(row, cols), cols)} returning id::text
  `;
  inserted[table] = (inserted[table] ?? 0) + 1;
  return created!.id;
}

interface RunScope {
  configIds: Set<string>;
  datasetSlugs: Set<string>;
}

async function readRunScope(runs: readonly RunSummary[]): Promise<RunScope> {
  const runIds = `{${runs.map((run) => run.github_run_id).join(',')}}`;
  const attempts = `{${runs.map((run) => run.run_attempt).join(',')}}`;
  const rows = await source<{ config_id: string | null; dataset_slug: string | null }[]>`
    with selected as (
      select wr.id from workflow_runs wr
      join unnest(
        ${runIds}::bigint[],
        ${attempts}::smallint[]
      ) as wanted(github_run_id, run_attempt)
        on wanted.github_run_id = wr.github_run_id and wanted.run_attempt = wr.run_attempt
    )
    select config_id::text, null::text as dataset_slug from benchmark_results
    where workflow_run_id in (select id from selected)
    union
    select config_id::text, null from eval_results
    where workflow_run_id in (select id from selected)
    union
    select null, dataset_slug from run_datasets
    where workflow_run_id in (select id from selected)
  `;
  const scope: RunScope = { configIds: new Set(), datasetSlugs: new Set() };
  for (const row of rows) {
    if (row.config_id !== null) scope.configIds.add(row.config_id);
    if (row.dataset_slug !== null) scope.datasetSlugs.add(row.dataset_slug);
  }
  return scope;
}

async function syncConfigs(
  scope: RunScope | null,
): Promise<{ ids: Map<string, string>; missing: number }> {
  const cols = columns.configs;
  const readAll = (db: Sql) => db<Row[]>`select id::text, ${db(cols)} from configs`;
  const allSourceConfigs = await readAll(source);
  const sourceConfigs = allSourceConfigs.filter(
    (config) => !scope || scope.configIds.has(String(config.id)),
  );
  let targetConfigs = await readAll(target);
  const known = new Set(targetConfigs.map(configKey));
  const missing = sourceConfigs.filter((config) => !known.has(configKey(config)));
  if (!dryRun && missing.length > 0) {
    await insertRows(target, 'configs', missing);
    targetConfigs = await readAll(target);
  }
  const targetIdByKey = new Map(targetConfigs.map((config) => [configKey(config), config.id]));
  const ids = new Map<string, string>();
  for (const config of sourceConfigs) {
    const id = targetIdByKey.get(configKey(config));
    if (id !== undefined) ids.set(String(config.id), String(id));
  }
  return { ids, missing: missing.length };
}

/** With `published`, runs whose first ingest has not finished (migration 035) are left out. */
function readRunSummaries(db: Sql, published: boolean): Promise<RunSummary[]> {
  return db<RunSummary[]>`
    select
      wr.github_run_id::text as github_run_id,
      wr.run_attempt,
      (select count(*)::int from benchmark_results b where b.workflow_run_id = wr.id)
        as benchmark_results,
      (select count(*)::int from benchmark_results b
        where b.workflow_run_id = wr.id and b.server_log_id is not null) as server_logs,
      (select count(*)::int from benchmark_results b
        join server_log_files f on f.server_log_id = b.server_log_id
        where b.workflow_run_id = wr.id) as server_log_files,
      (select count(*)::int from benchmark_results b
        where b.workflow_run_id = wr.id and b.trace_replay_id is not null) as trace_replays,
      (select coalesce(sum(num_nonnulls(${db(TRACE_REPLAY_PAYLOADS.map((column) => `a.${column}`))})), 0)::int
        from benchmark_results b join agentic_trace_replay a on a.id = b.trace_replay_id
        where b.workflow_run_id = wr.id) as trace_payloads,
      (select count(*)::int from eval_results e where e.workflow_run_id = wr.id) as eval_results,
      (select count(*)::int from eval_results e
        join eval_samples s on s.eval_result_id = e.id
        where e.workflow_run_id = wr.id) as eval_samples,
      (select count(*)::int from run_stats r where r.workflow_run_id = wr.id) as run_stats,
      (select count(*)::int from changelog_entries c where c.workflow_run_id = wr.id)
        as changelog_entries,
      (select count(*)::int from run_datasets d where d.workflow_run_id = wr.id) as run_datasets
    from workflow_runs wr
    ${
      published
        ? db`where not exists (
            select 1 from pending_run_ingests p
            where p.github_run_id = wr.github_run_id and p.run_attempt = wr.run_attempt
          )`
        : db``
    }
    order by wr.created_at, wr.id
  `;
}

/**
 * Copy a server log and its files once per run; shared logs stay shared.
 * Returns null when the log exceeds `--max-log-bytes`.
 */
async function copyServerLog(
  db: postgres.TransactionSql,
  sourceLogId: string,
  logIds: Map<string, string>,
  repositories: readonly string[],
): Promise<string | null> {
  const known = logIds.get(sourceLogId);
  if (known) return known;
  if (maxValueBytes !== null) {
    const [size] = await source<{ bytes: string }[]>`
      select octet_length(server_log)::text as bytes from server_logs where id = ${sourceLogId}
    `;
    if (size && Number(size.bytes) > maxValueBytes) {
      skippedValues.server_logs = (skippedValues.server_logs ?? 0) + 1;
      return null;
    }
  }
  const [log] = await source<Row[]>`
    select ${source(columns.server_logs)} from server_logs where id = ${sourceLogId}
  `;
  if (!log) throw new Error(`source server_logs row ${sourceLogId} vanished`);
  const text = sanitizeLogText(String(log.server_log), repositories);
  const id = await insertReturningId(db, 'server_logs', { ...log, server_log: text });
  await writeTextAsBlocks(db, id, String(log.file_name), text);
  logIds.set(sourceLogId, id);
  await copyServerLogFiles(db, sourceLogId, id, repositories);
  return id;
}

async function copyServerLogFiles(
  db: postgres.TransactionSql,
  sourceLogId: string,
  targetLogId: string,
  repositories: readonly string[],
): Promise<void> {
  const present = await db<{ file_name: string }[]>`
    select file_name from server_log_files where server_log_id = ${targetLogId}
  `;
  const presentNames = new Set(present.map((file) => file.file_name));
  const files = await source<{ file_name: string; bytes: string }[]>`
    select file_name, octet_length(log_text)::text as bytes
    from server_log_files where server_log_id = ${sourceLogId}
  `;
  for (const { file_name, bytes } of files) {
    if (presentNames.has(file_name)) continue;
    if (maxValueBytes !== null && Number(bytes) > maxValueBytes) {
      skippedValues.server_log_files = (skippedValues.server_log_files ?? 0) + 1;
      continue;
    }
    // One file at a time: bundles can hold hundreds of MB of log text.
    const [file] = await source<Row[]>`
      select ${source(columns.server_log_files)} from server_log_files
      where server_log_id = ${sourceLogId} and file_name = ${file_name}
    `;
    if (!file) throw new Error(`source server_log_files row ${sourceLogId} ${file_name} vanished`);
    const text = sanitizeLogText(String(file.log_text), repositories);
    await insertRows(db, 'server_log_files', [
      { ...file, server_log_id: targetLogId, log_text: text },
    ]);
    await writeTextAsBlocks(db, targetLogId, file_name, text);
  }
}

/**
 * Nullable payload columns written one statement each: a whole replay row can
 * exceed 1 GB, and bytea travels hex-encoded, which exhausts a small target
 * compute when sent in a single INSERT.
 */
const TRACE_REPLAY_PAYLOADS = [
  'profile_export_jsonl_gz',
  'server_metrics_csv',
  'server_metrics_json_gz',
  'request_timeline_gz',
  'request_chart_data_gz',
  'chart_series_summary_gz',
  'aggregate_stats',
  'chart_series',
  'request_timeline',
];
/**
 * Bytea payloads are moved in bounded slices: a several-hundred-MB value
 * cannot be emitted whole because its hex text form passes Postgres's 1 GB
 * allocation limit.
 */
const BINARY_PAYLOADS: Record<string, true> = {
  profile_export_jsonl_gz: true,
  server_metrics_csv: true,
  server_metrics_json_gz: true,
  request_timeline_gz: true,
  request_chart_data_gz: true,
  chart_series_summary_gz: true,
};
/** Matches `TRACE_REPLAY_UPLOAD_CHUNK_BYTES` and the 018 chunk-table check. */
const PAYLOAD_CHUNK_BYTES = 4 * 1024 * 1024;

async function copyBinaryPayload(
  src: Db,
  db: Db,
  column: string,
  sourceId: string,
  targetId: string,
  bytes: number,
): Promise<void> {
  await db`
    create temporary table if not exists sync_payload_parts (
      part integer primary key,
      data bytea not null
    ) on commit drop
  `;
  await db`delete from pg_temp.sync_payload_parts`;
  for (let part = 0; part * PAYLOAD_CHUNK_BYTES < bytes; part += 1) {
    const [slice] = await src<{ data: Buffer }[]>`
      select substring(${src(column)} from ${part * PAYLOAD_CHUNK_BYTES + 1}::integer
        for ${PAYLOAD_CHUNK_BYTES}::integer) as data
      from agentic_trace_replay where id = ${sourceId}
    `;
    await db`insert into pg_temp.sync_payload_parts (part, data) values (${part}, ${slice!.data})`;
  }
  // Assemble server-side in one pass; appending per chunk would rewrite the value each time.
  await db`
    update agentic_trace_replay set ${db(column)} = (
      select coalesce(string_agg(data, ''::bytea order by part), ''::bytea)
      from pg_temp.sync_payload_parts
    )
    where id = ${targetId}
  `;
}

async function copyProfileChunks(
  src: Db,
  db: Db,
  sourceId: string,
  targetId: string,
): Promise<void> {
  const parts = await src<{ part: number }[]>`
    select part from agentic_trace_profile_chunks where trace_replay_id = ${sourceId} order by part
  `;
  for (const { part } of parts) {
    const rows = await src<Row[]>`
      select ${src(columns.agentic_trace_profile_chunks)} from agentic_trace_profile_chunks
      where trace_replay_id = ${sourceId} and part = ${part}
    `;
    await insertRows(
      db,
      'agentic_trace_profile_chunks',
      rows.map((row) => ({ ...row, trace_replay_id: targetId })),
    );
  }
}

async function payloadBytes(src: Db, column: string, sourceId: string): Promise<number | null> {
  // Never cast bytea to text to size it: that hex-expands the value past 1 GB.
  const [size] = BINARY_PAYLOADS[column]
    ? await src<{ bytes: string | null }[]>`
        select octet_length(${src(column)})::text as bytes
        from agentic_trace_replay where id = ${sourceId}
      `
    : await src<{ bytes: string | null }[]>`
        select octet_length(${src(column)}::text)::text as bytes
        from agentic_trace_replay where id = ${sourceId}
      `;
  return size?.bytes === null || size?.bytes === undefined ? null : Number(size.bytes);
}

function copyTraceReplay(db: Db, sourceId: string): Promise<string> {
  const payloads = TRACE_REPLAY_PAYLOADS.filter((column) =>
    columns.agentic_trace_replay.includes(column),
  );
  const scalars = columns.agentic_trace_replay.filter((column) => !payloads.includes(column));
  // One snapshot for the whole replay, so a concurrent rewrite cannot pair old scalars or slices
  // with new ones.
  return source.begin(SNAPSHOT, async (src) => {
    // Read payloads one column at a time: even the source cannot emit a whole oversized row.
    const [replay] = await src<Row[]>`
      select ${src(scalars)} from agentic_trace_replay where id = ${sourceId}
    `;
    if (!replay) throw new Error(`source agentic_trace_replay row ${sourceId} vanished`);
    const id = await insertReturningId(db, 'agentic_trace_replay', {
      ...replay,
      ...Object.fromEntries(payloads.map((column) => [column, null])),
    });
    // Chunked raw profiles (018): chunk_count and sha256 were copied as scalars,
    // so the parts must follow or profile reads fail their integrity checks.
    await copyProfileChunks(src, db, sourceId, id);
    await copyTraceReplayPayloads(src, db, sourceId, id, payloads);
    return id;
  });
}

async function copyTraceReplayPayloads(
  src: Db,
  db: Db,
  sourceId: string,
  targetId: string,
  payloads: readonly string[],
): Promise<void> {
  for (const column of payloads) {
    const bytes = await payloadBytes(src, column, sourceId);
    if (bytes === null) continue;
    if (maxValueBytes !== null && bytes > maxValueBytes) {
      skippedValues[column] = (skippedValues[column] ?? 0) + 1;
      continue;
    }
    if (BINARY_PAYLOADS[column]) {
      await copyBinaryPayload(src, db, column, sourceId, targetId, bytes);
      continue;
    }
    const [payload] = await src<Row[]>`
      select ${src(column)} from agentic_trace_replay where id = ${sourceId}
    `;
    await db`update agentic_trace_replay set ${db(payload!, column)} where id = ${targetId}`;
  }
}

/**
 * Fill payload columns an earlier capped sync left null on an existing replay.
 * Values already present in the target are never overwritten.
 */
async function fillTraceReplayPayloads(db: Db, sourceId: string, targetId: string): Promise<void> {
  const payloads = TRACE_REPLAY_PAYLOADS.filter((column) =>
    columns.agentic_trace_replay.includes(column),
  );
  const [nulls] = await db<Record<string, boolean>[]>`
    select ${db.unsafe(payloads.map((column) => `${column} is null as "${column}"`).join(', '))}
    from agentic_trace_replay where id = ${targetId}
  `;
  const empty = payloads.filter((column) => nulls?.[column]);
  if (empty.length === 0) return;
  await source.begin(SNAPSHOT, (src) =>
    copyTraceReplayPayloads(src, db, sourceId, targetId, empty),
  );
  const [after] = await db<{ filled: number }[]>`
    select ${empty.length}::int - num_nulls(${db(empty)}) as filled
    from agentic_trace_replay where id = ${targetId}
  `;
  inserted['payloads filled'] = (inserted['payloads filled'] ?? 0) + Number(after?.filled ?? 0);
}

async function copyEvalSamples(db: Db, sourceEvalId: string, targetEvalId: string): Promise<void> {
  const cursor = source<Row[]>`
    select ${source(columns.eval_samples)} from eval_samples
    where eval_result_id = ${sourceEvalId} order by id
  `.cursor(MAX_BATCH_ROWS);
  for await (const rows of cursor) {
    await insertRows(
      db,
      'eval_samples',
      rows.map((row) => ({ ...row, eval_result_id: targetEvalId })),
    );
  }
}

async function copyGpuSamples(db: Db, sourceSeriesId: string, targetSeriesId: string) {
  const cursor = source<Row[]>`
    select ${source(columns.gpu_metric_samples)} from gpu_metric_samples
    where series_id = ${sourceSeriesId}
  `.cursor(MAX_BATCH_ROWS);
  for await (const rows of cursor) {
    await insertRows(
      db,
      'gpu_metric_samples',
      rows.map((row) => ({ ...row, series_id: targetSeriesId })),
    );
  }
  const blobs = await source<Row[]>`
    select ${source(columns.gpu_metric_sample_blobs)} from gpu_metric_sample_blobs
    where series_id = ${sourceSeriesId}
  `;
  await insertRows(
    db,
    'gpu_metric_sample_blobs',
    blobs.map((row) => ({ ...row, series_id: targetSeriesId })),
  );
}

async function copyGpuTelemetry(
  db: Db,
  run: RunSummary,
  configIds: Map<string, string>,
): Promise<number> {
  const findRun = (sql: Db) => sql<{ id: string }[]>`
    select id::text from workflow_runs
    where github_run_id = ${run.github_run_id} and run_attempt = ${run.run_attempt}
  `;
  const [[sourceRun], [targetRun]] = await Promise.all([findRun(source), findRun(db)]);
  if (!sourceRun || !targetRun) throw new Error('run is missing from one database');

  const seriesKey = (row: Row) => naturalKey([row.artifact_name, row.file_name]);
  const [sourceSeries, targetSeries] = await Promise.all([
    source<Row[]>`
      select id::text, ${source(columns.gpu_metric_series)} from gpu_metric_series
      where workflow_run_id = ${sourceRun.id}
    `,
    db<Row[]>`
      select id::text, artifact_name, file_name from gpu_metric_series
      where workflow_run_id = ${targetRun.id}
    `,
  ]);
  const targetSeriesIds = new Map(targetSeries.map((row) => [seriesKey(row), String(row.id)]));
  const seriesIds = new Map<string, string>();
  for (const row of sourceSeries) {
    let targetId = targetSeriesIds.get(seriesKey(row));
    if (!targetId) {
      targetId = await insertReturningId(db, 'gpu_metric_series', {
        ...row,
        workflow_run_id: targetRun.id,
      });
      await copyGpuSamples(db, String(row.id), targetId);
    }
    seriesIds.set(String(row.id), targetId);
  }

  const [links, targetPoints] = await Promise.all([
    source<Row[]>`
      select l.series_id::text, ${source(BENCHMARK_NATURAL_KEY.map((column) => `b.${column}`))}
      from benchmark_result_gpu_metrics l
      join benchmark_results b on b.id = l.benchmark_result_id
      where b.workflow_run_id = ${sourceRun.id}
    `,
    db<Row[]>`
      select id::text, ${db(BENCHMARK_NATURAL_KEY)} from benchmark_results
      where workflow_run_id = ${targetRun.id}
    `,
  ]);
  const pointKey = (row: Row, configId: unknown) =>
    naturalKey(BENCHMARK_NATURAL_KEY.map((c) => (c === 'config_id' ? String(configId) : row[c])));
  const pointIds = new Map(targetPoints.map((row) => [pointKey(row, row.config_id), row.id]));
  await insertRows(
    db,
    'benchmark_result_gpu_metrics',
    links.flatMap((row) => {
      const configId = configIds.get(String(row.config_id));
      const pointId = configId === undefined ? undefined : pointIds.get(pointKey(row, configId));
      const seriesId = seriesIds.get(String(row.series_id));
      return pointId && seriesId ? [{ benchmark_result_id: pointId, series_id: seriesId }] : [];
    }),
  );
  return Number(targetRun.id);
}

interface TargetBenchmark {
  id: string;
  server_log_id: string | null;
  trace_replay_id: string | null;
}

async function syncBenchmarks(
  db: postgres.TransactionSql,
  plan: RunSyncPlan,
  sourceRunId: string,
  targetRunId: string,
  configIds: Map<string, string>,
  repositories: readonly string[],
): Promise<void> {
  const sourceRows = await source<Row[]>`
    select id::text, ${source(columns.benchmark_results)} from benchmark_results
    where workflow_run_id = ${sourceRunId} order by id
  `;
  const targetRows = await db<Row[]>`
    select id::text, server_log_id::text, trace_replay_id::text, ${db(BENCHMARK_NATURAL_KEY)}
    from benchmark_results where workflow_run_id = ${targetRunId}
  `;
  const keyOf = (row: Row, configId: unknown) =>
    naturalKey(BENCHMARK_NATURAL_KEY.map((c) => (c === 'config_id' ? String(configId) : row[c])));
  const targetByKey = new Map<string, TargetBenchmark>(
    targetRows.map((row) => [keyOf(row, row.config_id), row as unknown as TargetBenchmark]),
  );

  const matches: [Row, TargetBenchmark][] = [];
  const additions: [Row, string][] = [];
  for (const row of sourceRows) {
    const configId = configIds.get(String(row.config_id));
    if (configId === undefined) throw new Error(`config ${String(row.config_id)} was not synced`);
    const existing = targetByKey.get(keyOf(row, configId));
    if (existing) matches.push([row, existing]);
    else additions.push([row, configId]);
  }

  // Seed the log and replay maps from matched rows so new rows reuse what the target holds.
  const logIds = new Map<string, string>();
  const replayIds = new Map<string, string>();
  for (const [row, existing] of matches) {
    if (row.server_log_id !== null && existing.server_log_id !== null) {
      logIds.set(String(row.server_log_id), existing.server_log_id);
    }
    if (row.trace_replay_id !== null && existing.trace_replay_id !== null) {
      replayIds.set(String(row.trace_replay_id), existing.trace_replay_id);
    }
  }
  // One replay row can back several points; copy and fill each one once.
  const replayFor = async (sourceReplayId: string): Promise<string> => {
    const known = replayIds.get(sourceReplayId);
    if (known) return known;
    const id = await copyTraceReplay(db, sourceReplayId);
    replayIds.set(sourceReplayId, id);
    return id;
  };
  const filledReplays = new Set<string>();

  for (const [row, existing] of matches) {
    if (row.server_log_id !== null) {
      const sourceLogId = String(row.server_log_id);
      if (existing.server_log_id === null) {
        const logId = await copyServerLog(db, sourceLogId, logIds, repositories);
        if (logId !== null) {
          await db`update benchmark_results set server_log_id = ${logId} where id = ${existing.id}`;
        }
      } else if (plan.shortTables.includes('server_log_files')) {
        await copyServerLogFiles(db, sourceLogId, existing.server_log_id, repositories);
      }
    }
    if (row.trace_replay_id !== null && existing.trace_replay_id === null) {
      const replayId = await replayFor(String(row.trace_replay_id));
      await db`update benchmark_results set trace_replay_id = ${replayId} where id = ${existing.id}`;
    } else if (
      row.trace_replay_id !== null &&
      existing.trace_replay_id !== null &&
      plan.shortTables.includes('trace_payloads') &&
      !filledReplays.has(existing.trace_replay_id)
    ) {
      filledReplays.add(existing.trace_replay_id);
      await fillTraceReplayPayloads(db, String(row.trace_replay_id), existing.trace_replay_id);
    }
  }

  for (const [row, configId] of additions) {
    const serverLogId =
      row.server_log_id === null
        ? null
        : await copyServerLog(db, String(row.server_log_id), logIds, repositories);
    const traceReplayId =
      row.trace_replay_id === null ? null : await replayFor(String(row.trace_replay_id));
    await insertReturningId(db, 'benchmark_results', {
      ...row,
      workflow_run_id: targetRunId,
      config_id: configId,
      server_log_id: serverLogId,
      trace_replay_id: traceReplayId,
    });
  }
}

async function syncEvals(
  db: Db,
  plan: RunSyncPlan,
  sourceRunId: string,
  targetRunId: string,
  configIds: Map<string, string>,
): Promise<void> {
  const sourceRows = await source<Row[]>`
    select e.id::text,
      (select count(*)::int from eval_samples s where s.eval_result_id = e.id) as sample_count,
      ${source(columns.eval_results.map((column) => `e.${column}`))}
    from eval_results e where e.workflow_run_id = ${sourceRunId} order by e.id
  `;
  const targetRows = await db<Row[]>`
    select e.id::text, e.config_id, e.task, e.isl, e.osl, e.conc,
      (select count(*)::int from eval_samples s where s.eval_result_id = e.id) as sample_count
    from eval_results e where e.workflow_run_id = ${targetRunId}
  `;
  // Built in code, not `on conflict`: eval_results_unique treats NULL isl/osl/conc as distinct.
  const keyOf = (row: Row, configId: unknown) =>
    naturalKey(EVAL_NATURAL_KEY.map((c) => (c === 'config_id' ? String(configId) : row[c])));
  const targetByKey = new Map(targetRows.map((row) => [keyOf(row, row.config_id), row]));

  for (const row of sourceRows) {
    const configId = configIds.get(String(row.config_id));
    if (configId === undefined) throw new Error(`config ${String(row.config_id)} was not synced`);
    const existing = targetByKey.get(keyOf(row, configId));
    if (!existing) {
      const id = await insertReturningId(db, 'eval_results', {
        ...row,
        workflow_run_id: targetRunId,
        config_id: configId,
      });
      await copyEvalSamples(db, String(row.id), id);
    } else if (
      plan.shortTables.includes('eval_samples') &&
      Number(row.sample_count) > Number(existing.sample_count)
    ) {
      await copyEvalSamples(db, String(row.id), String(existing.id));
    }
  }
}

async function syncRunChildren(
  db: Db,
  table: 'run_stats' | 'changelog_entries' | 'run_datasets',
  sourceRunId: string,
  targetRunId: string,
): Promise<void> {
  const rows = await source<Row[]>`
    select ${source(columns[table])} from ${source(table)} where workflow_run_id = ${sourceRunId}
    ${table === 'changelog_entries' ? source`order by id` : source``}
  `;
  await insertRows(
    db,
    table,
    rows.map((row) => ({ ...row, workflow_run_id: targetRunId })),
  );
}

async function syncRun(plan: RunSyncPlan, configIds: Map<string, string>): Promise<void> {
  const { github_run_id, run_attempt } = plan.summary;
  const [sourceRun] = await source<Row[]>`
    select id::text, ${source(columns.workflow_runs)} from workflow_runs
    where github_run_id = ${github_run_id} and run_attempt = ${run_attempt}
  `;
  if (!sourceRun) throw new Error('source run vanished');
  const sourceRunId = String(sourceRun.id);
  const runUrl = sourceRun.html_url;
  const repository = await nonPublicRepository(typeof runUrl === 'string' ? runUrl : null);
  const repositories = repository === null ? [] : [repository];
  if (repository !== null && !dryRun) {
    // The target stores no URL for this run, and --to-public deletes the source run afterwards.
    recordRedactedRunUrls(urlMapFile, [
      { github_run_id: String(github_run_id), run_attempt, html_url: String(runUrl) },
    ]);
    console.log(`  run ${github_run_id}: private repository URL recorded in ${urlMapFile}`);
  }

  // Restore counters on rollback so the summary reports committed rows only.
  const committed = { ...inserted };
  try {
    await target.begin(async (tx) => {
      await insertRows(tx, 'workflow_runs', [
        repository === null ? sourceRun : { ...sourceRun, html_url: null },
      ]);
      const [targetRun] = await tx<{ id: string }[]>`
        select id::text from workflow_runs
        where github_run_id = ${github_run_id} and run_attempt = ${run_attempt}
      `;
      const targetRunId = targetRun!.id;
      await syncBenchmarks(tx, plan, sourceRunId, targetRunId, configIds, repositories);
      await syncEvals(tx, plan, sourceRunId, targetRunId, configIds);
      await syncRunChildren(tx, 'run_stats', sourceRunId, targetRunId);
      await syncRunChildren(tx, 'changelog_entries', sourceRunId, targetRunId);
      await syncRunChildren(tx, 'run_datasets', sourceRunId, targetRunId);
    });
  } catch (error) {
    for (const table of Object.keys(inserted)) inserted[table] = committed[table] ?? 0;
    throw error;
  }
}

/** Rows of `table` whose full column tuple is absent from the target. */
async function missingByValue(table: Table, keyColumns: readonly string[]): Promise<Row[]> {
  const cols = columns[table];
  const [sourceRows, targetRows] = await Promise.all([
    source<Row[]>`select ${source(cols)} from ${source(table)}`,
    target<Row[]>`select ${target(keyColumns)} from ${target(table)}`,
  ]);
  const present = new Set(targetRows.map((row) => naturalKey(keyColumns.map((c) => row[c]))));
  return sourceRows.filter((row) => !present.has(naturalKey(keyColumns.map((c) => row[c]))));
}

/** Insert the availability rows the target's benchmark rows imply for these runs. */
async function insertAvailabilityForRuns(runs: readonly RunSummary[]): Promise<number> {
  if (runs.length === 0) return 0;
  // Array OIDs map to the passthrough string serializer, so bind array literals; both are integers.
  const runIds = `{${runs.map((run) => run.github_run_id).join(',')}}`;
  const attempts = `{${runs.map((run) => run.run_attempt).join(',')}}`;
  const rows = await target<{ inserted: number }[]>`
    insert into availability
      (model, isl, osl, precision, hardware, framework, spec_method, disagg, benchmark_type, date)
    select distinct c.model, b.isl, b.osl, c.precision, c.hardware, c.framework, c.spec_method,
      c.disagg, b.benchmark_type, b.date
    from benchmark_results b
    join configs c on c.id = b.config_id
    join workflow_runs wr on wr.id = b.workflow_run_id
    join unnest(
      ${runIds}::bigint[],
      ${attempts}::smallint[]
    ) as selected(github_run_id, run_attempt)
      on selected.github_run_id = wr.github_run_id and selected.run_attempt = wr.run_attempt
    on conflict do nothing
    returning 1 as inserted
  `;
  return rows.length;
}

async function syncDatasets(
  scope: RunScope | null,
): Promise<{ datasets: number; conversations: number }> {
  const inScope = (slug: unknown) => !scope || scope.datasetSlugs.has(String(slug));
  const allMissingDatasets = await missingByValue('datasets', ['slug']);
  const missingDatasets = allMissingDatasets.filter((row) => inScope(row.slug));
  if (!dryRun) await insertRows(target, 'datasets', missingDatasets);

  const readSlugs = 'select id::text, slug from datasets';
  const [sourceDatasets, targetDatasets] = await Promise.all([
    source.unsafe<{ id: string; slug: string }[]>(readSlugs),
    target.unsafe<{ id: string; slug: string }[]>(readSlugs),
  ]);
  const targetIdBySlug = new Map(targetDatasets.map((d) => [d.slug, d.id]));
  let conversations = 0;
  for (const { id: sourceId, slug } of sourceDatasets) {
    if (!inScope(slug)) continue;
    const targetId = targetIdBySlug.get(slug);
    const present = targetId
      ? await target<{ conv_id: string }[]>`
          select conv_id from dataset_conversations where dataset_id = ${targetId}
        `
      : [];
    const presentIds = new Set(present.map((row) => String(row.conv_id)));
    const rows = await source<Row[]>`
      select ${source(columns.dataset_conversations)} from dataset_conversations
      where dataset_id = ${sourceId}
    `;
    const missing = rows.filter((row) => !presentIds.has(String(row.conv_id)));
    conversations += missing.length;
    if (!dryRun && targetId && missing.length > 0) {
      await insertRows(
        target,
        'dataset_conversations',
        missing.map((row) => ({ ...row, dataset_id: targetId })),
      );
    }
  }
  return { datasets: missingDatasets.length, conversations };
}

function describePlan(plan: RunSyncPlan): string {
  const { summary } = plan;
  const detail = plan.missing
    ? `${summary.benchmark_results} benchmarks, ${summary.eval_results} evals`
    : `short: ${plan.shortTables.join(', ')}`;
  return `${runKey(summary)} ${plan.missing ? 'missing' : 'partial'} (${detail})`;
}

async function runRowId(db: Db, run: RunSummary): Promise<string | null> {
  const [row] = await db<{ id: string }[]>`
    select id::text from workflow_runs
    where github_run_id = ${run.github_run_id} and run_attempt = ${run.run_attempt}
  `;
  return row?.id ?? null;
}

const quote = (column: string) => `"${column.replaceAll('"', '""')}"`;
/** Row ids differ between the databases, so rows are compared by what they reference. */
const REFERENCE_IDS: Record<string, true> = {
  workflow_run_id: true,
  config_id: true,
  server_log_id: true,
  trace_replay_id: true,
  eval_result_id: true,
  series_id: true,
  benchmark_result_id: true,
};
/** Values compared by their md5, so no row text holds a whole log or payload. */
const DIGESTED: Record<string, 'bytea' | 'text'> = {
  ...Object.fromEntries(
    TRACE_REPLAY_PAYLOADS.map((column) => [
      `agentic_trace_replay.${column}`,
      BINARY_PAYLOADS[column] ? 'bytea' : 'text',
    ]),
  ),
  'server_logs.server_log': 'text',
  'server_log_files.log_text': 'text',
  'agentic_trace_profile_chunks.data': 'bytea',
  'gpu_metric_sample_blobs.data': 'bytea',
};

/** Compared column expressions of `table`, minus reference ids and `skip`. */
function compared(table: Table, alias: string, skip: readonly string[] = []): string[] {
  return columns[table]
    .filter((column) => !REFERENCE_IDS[column] && !skip.includes(column))
    .map((column) => {
      const value = `${alias}.${quote(column)}`;
      const digested = DIGESTED[`${table}.${column}`];
      if (!digested) return value;
      return digested === 'bytea' ? `md5(${value})` : `md5(${value}::text)`;
    });
}

const CONFIG_KEY_SQL = `row(${CONFIG_NATURAL_KEY.map((column) => `c.${quote(column)}`).join(', ')})`;
const naturalKeySql = (alias: string, keyColumns: readonly string[]) =>
  `row(${[
    CONFIG_KEY_SQL,
    ...keyColumns.filter((column) => column !== 'config_id').map((c) => `${alias}.${quote(c)}`),
  ].join(', ')})`;
const POINT_KEY_SQL = naturalKeySql('b', BENCHMARK_NATURAL_KEY);
const EVAL_KEY_SQL = naturalKeySql('e', EVAL_NATURAL_KEY);
const SERIES_KEY_SQL = 'row(s.artifact_name, s.file_name)';
const POINTS_SQL = 'benchmark_results b join configs c on c.id = b.config_id';
const EVALS_SQL = 'eval_results e join configs c on c.id = e.config_id';
const ofRun = (alias: string) => `where ${alias}.workflow_run_id = $1`;
const RUN_LOG_IDS = 'select server_log_id from benchmark_results where workflow_run_id = $1';
const RUN_REPLAY_IDS = 'select trace_replay_id from benchmark_results where workflow_run_id = $1';

/**
 * Trace replays and their chunks of run `$1`, hashed once each. Many points can share one, so
 * the per-point rows join these instead of hashing a payload once per point.
 */
function sharedRowsSql(): string {
  // The target's trigger derives request_timeline_sha256 from the compared payload.
  return `with replays as materialized (
      select t.id, row(${compared('agentic_trace_replay', 't', ['request_timeline_sha256']).join(', ')})::text as r
      from agentic_trace_replay t where t.id in (${RUN_REPLAY_IDS})
    ), chunks as materialized (
      select p.trace_replay_id as id, row(${compared('agentic_trace_profile_chunks', 'p').join(', ')})::text as r
      from agentic_trace_profile_chunks p where p.trace_replay_id in (${RUN_REPLAY_IDS})
    )`;
}

/** Per table, the rows of run `$1` as [values, from and where]. */
function runRowsSql(): Record<string, [string[], string]> {
  return {
    // Runs from repositories that are not public are copied without their URL.
    workflow_runs: [
      compared('workflow_runs', 'w', ['html_url']),
      'workflow_runs w where w.id = $1',
    ],
    benchmark_results: [
      [POINT_KEY_SQL, ...compared('benchmark_results', 'b')],
      `${POINTS_SQL} ${ofRun('b')}`,
    ],
    agentic_trace_replay: [
      [POINT_KEY_SQL, 'x.r'],
      `${POINTS_SQL} join replays x on x.id = b.trace_replay_id ${ofRun('b')}`,
    ],
    agentic_trace_profile_chunks: [
      [POINT_KEY_SQL, 'x.r'],
      `${POINTS_SQL} join chunks x on x.id = b.trace_replay_id ${ofRun('b')}`,
    ],
    eval_results: [[EVAL_KEY_SQL, ...compared('eval_results', 'e')], `${EVALS_SQL} ${ofRun('e')}`],
    eval_samples: [
      [EVAL_KEY_SQL, ...compared('eval_samples', 's')],
      `${EVALS_SQL} join eval_samples s on s.eval_result_id = e.id ${ofRun('e')}`,
    ],
    run_stats: [compared('run_stats', 'r'), `run_stats r ${ofRun('r')}`],
    changelog_entries: [compared('changelog_entries', 'r'), `changelog_entries r ${ofRun('r')}`],
    run_datasets: [compared('run_datasets', 'r'), `run_datasets r ${ofRun('r')}`],
    gpu_metric_series: [compared('gpu_metric_series', 's'), `gpu_metric_series s ${ofRun('s')}`],
    gpu_metric_samples: [
      [SERIES_KEY_SQL, ...compared('gpu_metric_samples', 'm')],
      `gpu_metric_series s join gpu_metric_samples m on m.series_id = s.id ${ofRun('s')}`,
    ],
    gpu_metric_sample_blobs: [
      [SERIES_KEY_SQL, ...compared('gpu_metric_sample_blobs', 'm')],
      `gpu_metric_series s join gpu_metric_sample_blobs m on m.series_id = s.id ${ofRun('s')}`,
    ],
    benchmark_result_gpu_metrics: [
      [POINT_KEY_SQL, SERIES_KEY_SQL],
      `${POINTS_SQL} join benchmark_result_gpu_metrics l on l.benchmark_result_id = b.id
        join gpu_metric_series s on s.id = l.series_id ${ofRun('b')}`,
    ],
  };
}

/** Order-independent digest of a set of rows, made of their count and the sum of 64-bit row hashes. */
const digestSql = (rows: string) =>
  `(select count(*)::text || ' ' ||
    coalesce(sum(('x' || left(md5(r::text), 16))::bit(64)::bigint::numeric), 0)::text
    from (${rows}) t)`;

interface LogRow {
  log_table: 'server_logs' | 'server_log_files';
  id: string;
  file_name: string | null;
  key: string;
  hash: string;
}

interface RunContent {
  tables: Record<string, string>;
  logs: LogRow[];
}

const logEntry = (row: LogRow, hash: string) => `${row.log_table} ${row.key} ${hash}`;

/** Everything `--to-public` copies of the run with row id `runId`, in a form both databases share. */
async function readRunContent(tx: Db, runId: string | null): Promise<RunContent> {
  // Make the text of equal values equal on both servers.
  await tx`
    select set_config('TimeZone', 'UTC', true), set_config('DateStyle', 'ISO, YMD', true),
      set_config('IntervalStyle', 'postgres', true), set_config('extra_float_digits', '1', true),
      set_config('bytea_output', 'hex', true)
  `;
  const digests = Object.entries(runRowsSql()).map(
    ([table, [values, from]]) =>
      `${digestSql(`select row(${values.join(', ')}) as r from ${from}`)} as ${quote(table)}`,
  );
  const [tables] = await tx.unsafe<Record<string, string>[]>(
    `${sharedRowsSql()} select ${digests.join(',\n')}`,
    [runId],
  );
  // Log text is compared per log because the copy sanitizes it. Each log is hashed once.
  const logs = await tx.unsafe<LogRow[]>(
    `with logs as materialized (
        select l.id, row(${compared('server_logs', 'l', ['server_log']).join(', ')})::text as meta,
          encode(sha256(convert_to(l.server_log, 'UTF8')), 'hex') as hash
        from server_logs l where l.id in (${RUN_LOG_IDS})
      ), files as materialized (
        select f.server_log_id as id, f.file_name,
          row(${compared('server_log_files', 'f', ['log_text']).join(', ')})::text as meta,
          encode(sha256(convert_to(f.log_text, 'UTF8')), 'hex') as hash
        from server_log_files f where f.server_log_id in (${RUN_LOG_IDS})
      )
      select 'server_logs' as log_table, x.id::text as id, null::text as file_name,
        row(${POINT_KEY_SQL}, x.meta)::text as key, x.hash
      from ${POINTS_SQL} join logs x on x.id = b.server_log_id ${ofRun('b')}
      union all
      select 'server_log_files', x.id::text, x.file_name, row(${POINT_KEY_SQL}, x.meta)::text, x.hash
      from ${POINTS_SQL} join files x on x.id = b.server_log_id ${ofRun('b')}`,
    [runId],
  );
  return { tables: tables!, logs };
}

/**
 * Tables whose rows of the run differ between this database (`src`, inside the snapshot `here`
 * was read in) and public. A log whose text differs is compared again as the copy writes it.
 */
async function differingTables(
  src: Db,
  runId: string,
  here: RunContent,
  there: RunContent,
): Promise<string[]> {
  const differing = new Set(
    Object.keys(here.tables).filter((table) => here.tables[table] !== there.tables[table]),
  );
  const unmatched = new Map<string, number>();
  for (const row of there.logs) {
    const key = logEntry(row, row.hash);
    unmatched.set(key, (unmatched.get(key) ?? 0) + 1);
  }
  let redactions: string[][] | null = null;
  const sanitized = new Map<string, string[]>();
  for (const row of here.logs) {
    let key = logEntry(row, row.hash);
    if (!unmatched.get(key)) {
      const textKey = `${row.log_table} ${row.id} ${row.file_name}`;
      let hashes = sanitized.get(textKey);
      if (hashes === undefined) {
        if (redactions === null) {
          // The copy also redacts the repository name when GitHub then reported it private.
          // Either form matches, so the comparison needs no visibility check of its own.
          const [run] = await src<{ html_url: string | null }[]>`
            select html_url from workflow_runs where id = ${runId}
          `;
          const repository = repositoryFromRunUrl(run?.html_url ?? null);
          redactions = repository === null ? [[]] : [[], [repository]];
        }
        const [log] =
          row.log_table === 'server_logs'
            ? await src<{ text: string }[]>`
                select server_log as text from server_logs where id = ${row.id}
              `
            : await src<{ text: string }[]>`
                select log_text as text from server_log_files
                where server_log_id = ${row.id} and file_name = ${row.file_name}
              `;
        hashes = redactions.map((repositories) =>
          createHash('sha256').update(sanitizeLogText(log!.text, repositories)).digest('hex'),
        );
        sanitized.set(textKey, hashes);
      }
      key = hashes.map((hash) => logEntry(row, hash)).find((entry) => unmatched.get(entry)) ?? key;
    }
    const left = unmatched.get(key) ?? 0;
    if (left === 0) differing.add(row.log_table);
    else unmatched.set(key, left - 1);
  }
  for (const [key, left] of unmatched) {
    if (left > 0) differing.add(key.slice(0, key.indexOf(' ')));
  }
  return [...differing];
}

/**
 * Rows of run `$1`, parents before children. Once a level is locked, a row of the next level can
 * neither be added (its foreign key check waits for the lock) nor changed.
 */
const RUN_ROW_LOCKS: [string, string][] = [
  ['workflow_runs', 'workflow_runs x where x.id = $1'],
  ['benchmark_results', 'benchmark_results x where x.workflow_run_id = $1'],
  ['eval_results', 'eval_results x where x.workflow_run_id = $1'],
  ['run_stats', 'run_stats x where x.workflow_run_id = $1'],
  ['changelog_entries', 'changelog_entries x where x.workflow_run_id = $1'],
  ['run_datasets', 'run_datasets x where x.workflow_run_id = $1'],
  ['gpu_metric_series', 'gpu_metric_series x where x.workflow_run_id = $1'],
  [
    'server_logs',
    'server_logs x where x.id in (select server_log_id from benchmark_results where workflow_run_id = $1)',
  ],
  [
    'agentic_trace_replay',
    'agentic_trace_replay x where x.id in (select trace_replay_id from benchmark_results where workflow_run_id = $1)',
  ],
  [
    'eval_samples',
    'eval_samples x where x.eval_result_id in (select id from eval_results where workflow_run_id = $1)',
  ],
  [
    'gpu_metric_samples',
    'gpu_metric_samples x where x.series_id in (select id from gpu_metric_series where workflow_run_id = $1)',
  ],
  [
    'gpu_metric_sample_blobs',
    'gpu_metric_sample_blobs x where x.series_id in (select id from gpu_metric_series where workflow_run_id = $1)',
  ],
  [
    'benchmark_result_gpu_metrics',
    'benchmark_result_gpu_metrics x where x.benchmark_result_id in (select id from benchmark_results where workflow_run_id = $1)',
  ],
  [
    'server_log_files',
    'server_log_files x where x.server_log_id in (select server_log_id from benchmark_results where workflow_run_id = $1)',
  ],
  [
    'agentic_trace_profile_chunks',
    'agentic_trace_profile_chunks x where x.trace_replay_id in (select trace_replay_id from benchmark_results where workflow_run_id = $1)',
  ],
];

/**
 * Digest of the physical versions (ctid, xmin) of every row of the run, per table. Any insert,
 * update or delete changes it, without reading log text or payloads. With `lock`, each level is
 * locked against writers until the transaction ends.
 */
async function readRunVersions(tx: Db, runId: string, lock: boolean): Promise<Map<string, string>> {
  const versions = new Map<string, string>();
  for (const [table, rows] of RUN_ROW_LOCKS) {
    const [row] = await tx.unsafe<{ digest: string }[]>(
      `select ${digestSql(
        `select row(x.ctid, x.xmin) as r from ${rows}${lock ? ' for update of x' : ''}`,
      )} as digest`,
      [runId],
    );
    versions.set(table, row!.digest);
  }
  return versions;
}

async function moveVerifiedRuns(runs: readonly RunSummary[]): Promise<number> {
  if (runs.length === 0) return 0;
  const verified: { run: RunSummary; versions: Map<string, string> }[] = [];
  for (const run of runs) {
    const there = await target.begin(SNAPSHOT, async (tx) =>
      readRunContent(tx, await runRowId(tx, run)),
    );
    const here = await source.begin(SNAPSHOT, async (tx) => {
      const runId = await runRowId(tx, run);
      if (runId === null) throw new Error(`${runKey(run)} vanished from this database`);
      const content = await readRunContent(tx, runId);
      return {
        differing: await differingTables(tx, runId, content, there),
        versions: await readRunVersions(tx, runId, false),
      };
    });
    if (here.differing.length > 0) {
      console.error(`  ✗ ${runKey(run)} differs in public: ${here.differing.join(', ')}`);
    } else {
      verified.push({ run, versions: here.versions });
    }
  }
  if (verified.length < runs.length) {
    console.error(
      '  nothing deleted from this database. A rerun copies rows public lacks, ' +
        'but never replaces rows it holds.',
    );
    return runs.length - verified.length;
  }
  const owner = createAdminSql({ noSsl: hasNoSslFlag(), max: 1, onnotice: () => {} });
  let changed = 0;
  try {
    await owner.begin(async (tx) => {
      const ids: number[] = [];
      for (const { run, versions } of verified) {
        const runId = (await runRowId(tx, run))!;
        const now = await readRunVersions(tx, runId, true);
        const tables = [...now].filter(([table, digest]) => versions.get(table) !== digest);
        if (tables.length > 0) {
          changed += 1;
          const names = tables.map(([table]) => table).join(', ');
          console.error(
            `  ✗ ${runKey(run)} changed in this database while it was promoted: ${names}`,
          );
        }
        ids.push(Number(runId));
      }
      if (changed > 0) return;
      await purgeRuns(tx as unknown as Sql, ids);
      await tx`
        insert into promoted_runs ${tx([...runs], 'github_run_id', 'run_attempt')}
        on conflict do nothing
      `;
    });
  } finally {
    await owner.end();
  }
  if (changed > 0) {
    console.error('  nothing deleted from this database');
    return changed;
  }
  console.log(
    `  verified in public and deleted from this database: ${runs.map(runKey).join(', ')}`,
  );
  return 0;
}

async function main(): Promise<void> {
  console.log('=== sync-public-db ===');
  console.log(`  dry run = ${dryRun}`);
  await resolveColumns();

  const [sourceRuns, targetRuns] = await Promise.all([
    readRunSummaries(source, true),
    readRunSummaries(target, false),
  ]);
  let plans = planRunSync(sourceRuns, targetRuns);
  let selectedRuns: RunSummary[] | null = null;
  if (runSelectors) {
    const selection = selectRuns(sourceRuns, plans, runSelectors);
    let unknown = selection.unknown;
    if (toPublic) {
      const readRunIds = (table: string) =>
        source<RunId[]>`select github_run_id::text, run_attempt from ${source(table)}`;
      const pending = selectRuns(await readRunIds('pending_run_ingests'), [], runSelectors);
      if (pending.runs.length > 0) {
        throw new Error(
          `Still being ingested, so not promoted: ${pending.runs.map(runKey).join(', ')}`,
        );
      }
      // Runs this command already moved, recorded with their delete. Rerunning them is done.
      const promoted = selectRuns(await readRunIds('promoted_runs'), [], unknown);
      if (promoted.runs.length > 0) {
        console.log(`  already promoted: ${promoted.runs.map(runKey).join(', ')}`);
      }
      unknown = promoted.unknown;
    }
    if (unknown.length > 0) {
      const ids = unknown.map((s) => s.githubRunId + (s.runAttempt ? `#${s.runAttempt}` : ''));
      throw new Error(`Not in the source database: ${ids.join(', ')}`);
    }
    for (const key of selection.inSync) console.log(`  ${key} already in sync`);
    plans = selection.plans;
    selectedRuns = selection.runs;
  }
  plans = plans.slice(0, limit ?? undefined);
  const scope = selectedRuns && (await readRunScope(selectedRuns));
  const missingRuns = plans.filter((plan) => plan.missing).length;
  console.log(`  source runs = ${sourceRuns.length}, target runs = ${targetRuns.length}`);
  console.log(
    `  runs to sync = ${plans.length} (${missingRuns} missing, ${plans.length - missingRuns} partial)`,
  );
  for (const table of RUN_SUMMARY_COUNTS) {
    const sourceTotal = plans.reduce((sum, plan) => sum + plan.summary[table], 0);
    console.log(`    ${table.padEnd(22)} ≤ ${sourceTotal} source rows`);
  }

  const drift = findDriftedRuns(sourceRuns, targetRuns);
  console.log(`  drifted runs (target has rows public removed) = ${drift.length}`);
  for (const run of drift) console.log(`    ${run.key} ${run.tables.join(', ')}`);

  const missingAvailability = await missingByValue('availability', columns.availability);
  console.log(`  availability rows missing = ${missingAvailability.length}`);

  if (dryRun) {
    const { missing } = await syncConfigs(scope);
    const datasets = await syncDatasets(scope);
    console.log(`  configs missing = ${missing}`);
    console.log(
      `  datasets missing = ${datasets.datasets}, conversations missing = ${datasets.conversations}`,
    );
    for (const plan of plans) console.log(`    ${describePlan(plan)}`);
    if (toPublic) {
      console.log(`  then deleted from this database: ${selectedRuns!.map(runKey).join(', ')}`);
    }
    return;
  }

  const confirmation = toPublic
    ? `${plans.length} run(s) will be copied into the public database, then deleted from this one.`
    : `${plans.length} run(s) will be copied into the target database.`;
  if (!(await confirmProceed(confirmation))) {
    return;
  }

  const { ids: configIds, missing } = await syncConfigs(scope);
  console.log(`  configs inserted = ${missing}`);

  let ok = 0;
  let failed = 0;
  const t0 = Date.now();
  const failedRuns = new Set<string>();
  for (const plan of plans) {
    const start = Date.now();
    try {
      await syncRun(plan, configIds);
      ok++;
      const elapsed = Math.round((Date.now() - start) / 1000);
      console.log(`  ✓ ${describePlan(plan)} (${elapsed}s, ${ok + failed}/${plans.length})`);
    } catch (error) {
      failed++;
      failedRuns.add(runKey(plan.summary));
      const message = error instanceof Error ? error.message : String(error);
      // postgres.js attaches the failing statement; its head names the table.
      const query =
        error instanceof Error && 'query' in error && typeof error.query === 'string'
          ? error.query.replaceAll(/\s+/g, ' ').slice(0, 80)
          : null;
      console.error(`  ✗ ${describePlan(plan)}: ${message}${query ? ` [${query}]` : ''}`);
    }
  }
  if (toPublic) {
    const publicSql = createAdminSql({
      envVar: 'PUBLIC_DATABASE_WRITE_URL',
      max: 1,
      onnotice: () => {},
    });
    try {
      for (const run of selectedRuns!.filter((selected) => !failedRuns.has(runKey(selected)))) {
        let targetRunId: number;
        try {
          targetRunId = await target.begin((tx) => copyGpuTelemetry(tx, run, configIds));
        } catch (error) {
          failed++;
          const message = error instanceof Error ? error.message : String(error);
          console.error(`  ✗ ${runKey(run)} GPU telemetry: ${message}`);
          continue;
        }
        try {
          await materializePowerSeriesForRun(publicSql, targetRunId);
        } catch (error) {
          console.warn(
            `  ${runKey(run)} PowerX series: precompute failed; readers fall back to samples:`,
            error,
          );
        }
      }
    } finally {
      await publicSql.end();
    }
  }

  if (selectedRuns) {
    // Only the selected runs' rows, derived as ingest does; the global table could advertise unsynced dates.
    console.log(`  availability rows inserted = ${await insertAvailabilityForRuns(selectedRuns)}`);
  } else if (limit === null && failed === 0) {
    // Availability is global; with --limit or failed runs it could advertise dates the target lacks.
    await insertRows(target, 'availability', missingAvailability);
  } else {
    console.log('  availability skipped: rerun without --limit once every run syncs');
  }
  await syncDatasets(scope);
  if (toPublic && failed === 0) failed += await moveVerifiedRuns(selectedRuns!);

  const totalSec = Math.round((Date.now() - t0) / 1000);
  console.log(`\n=== sync complete: ${ok} ok, ${failed} failed in ${totalSec}s ===`);
  for (const [table, rows] of Object.entries(inserted)) {
    console.log(`  ${table.padEnd(22)} +${rows}`);
  }
  for (const [kind, n] of Object.entries(skippedValues)) {
    console.log(`  oversized ${kind} skipped = ${n}`);
  }
  console.log('  Invalidate API cache: bun run admin:cache:invalidate');
  if (failed > 0) process.exitCode = 1;
}

runBackfillMain('sync-public-db', target, () => main().finally(() => source.end()));
