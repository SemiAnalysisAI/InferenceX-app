import path from 'node:path';

import type postgres from 'postgres';
import { responseKeys } from '../agentx-evidence';
import { CACHE_RATE_KEYS } from './agentx-ingest';
import { AGENTX_KV_METRIC_KEYS } from './agentx-server-metrics';
import {
  isLogFileName,
  readCappedServerLogFile,
  type ServerLogFile,
  type ServerLogFilePath,
} from './server-log-artifacts';
import type { BenchmarkType, PowerAudit, WorkerPower } from './benchmark-mapper';
import { updateAtomKvCachePoolTokensFromStoredTraces } from './atom-kv-capacity';
import { redactText } from './log-redaction';
import { kvCachePoolTokensFromServerLog } from './server-log-metrics';
import { serverLogBlocksEnabled, writeTextAsBlocks } from './server-log-block-writer';
import {
  capServerLogText,
  maxServerLogFileBytes,
  type CappedServerLogText,
} from './server-log-limits';

type Sql = ReturnType<typeof postgres>;

const CACHE_KEYS = [
  ...CACHE_RATE_KEYS,
  'server_cache_hit_rate_source',
  'server_cache_incomplete',
  'server_cache_tiers_verified',
  'server_cache_worker_excess_requests',
];
const POOL_KEYS = ['server_kv_ingest_version', ...AGENTX_KV_METRIC_KEYS];

// Keep a scrape together, including intentional absences, so replay cannot
// reintroduce producer totals or mix cache tiers from different windows.
const SCRAPE_KEYS = [
  'server_phase_cancellations',
  'server_phase_response_errors',
  'server_phase_request_errors',
  'server_phase_fingerprint',
  'server_metrics_ingest_version',
  'server_counter_pair_verified',
  'server_mixed_window',
  'server_trace_identity_mismatch',
  ...CACHE_KEYS,
  'server_token_coverage_mismatch',
  'server_warmup_requests_excluded',
  'server_request_histogram_verified',
  'total_prompt_tokens',
  'total_generation_tokens',
  'gpu_kv_cache_usage_pct',
];

export interface BenchmarkPersistenceInput {
  configId: number;
  benchmarkType: BenchmarkType;
  isl: number | null;
  osl: number | null;
  conc: number;
  offloadMode: string;
  image: string | null;
  recipeFingerprint: string | null;
  metrics: Record<string, number>;
  agentxScrapeKeys?: string[];
  workers?: WorkerPower[];
  powerInvalidReasons?: string[];
  activeTokenWeightSource?: string;
  powerAudit?: PowerAudit;
}

type BenchmarkPointIdentity = Pick<
  BenchmarkPersistenceInput,
  'configId' | 'benchmarkType' | 'isl' | 'osl' | 'conc' | 'offloadMode' | 'recipeFingerprint'
>;

export function benchmarkPointIngestKey(row: BenchmarkPointIdentity): string {
  return JSON.stringify([
    row.configId,
    row.benchmarkType,
    row.isl,
    row.osl,
    row.conc,
    row.offloadMode,
    row.recipeFingerprint,
  ]);
}

export async function bulkIngestBenchmarkRows(
  sql: Sql,
  rows: BenchmarkPersistenceInput[],
  workflowRunId: number,
  date: string,
  { hasAgentxProfile = false }: { hasAgentxProfile?: boolean } = {},
): Promise<{ newCount: number; dupCount: number; insertedIds: number[] }> {
  if (rows.length === 0) return { newCount: 0, dupCount: 0, insertedIds: [] };

  const seen = new Map<string, BenchmarkPersistenceInput>();
  for (const r of rows) {
    seen.set(benchmarkPointIngestKey(r), r);
  }
  const deduped = [...seen.values()];

  const configIds = deduped.map((r) => r.configId);
  const benchmarkTypes = deduped.map((r) => r.benchmarkType);
  const offloadModes = deduped.map((r) => r.offloadMode);
  const isls = deduped.map((r) => r.isl);
  const osls = deduped.map((r) => r.osl);
  const concs = deduped.map((r) => r.conc);
  const images = deduped.map((r) => r.image);
  const recipeFingerprints = deduped.map((r) => r.recipeFingerprint);
  const metricsJsons = deduped.map((r) => JSON.stringify(r.metrics));
  const workersJsons = deduped.map((r) =>
    r.workers === undefined ? null : JSON.stringify(r.workers),
  );
  const powerInvalidReasonsJsons = deduped.map((r) =>
    r.powerInvalidReasons === undefined ? null : JSON.stringify(r.powerInvalidReasons),
  );
  const powerAuditJsons = deduped.map((r) =>
    r.powerAudit === undefined ? null : JSON.stringify(r.powerAudit),
  );
  const activeTokenWeightSources = deduped.map((r) => r.activeTokenWeightSource ?? null);

  // Keep per-point provenance out of stored metrics. A mapped row may
  // contain both fresh CSV measurements and legacy producer fallbacks.
  const scrapes = deduped
    .filter(
      (r) =>
        r.benchmarkType === 'agentic_traces' &&
        (r.metrics.server_metrics_ingest_version || r.metrics.server_kv_ingest_version),
    )
    .map((r) => ({
      config_id: r.configId,
      isl: r.isl,
      osl: r.osl,
      conc: r.conc,
      offload_mode: r.offloadMode,
      recipe_fingerprint: r.recipeFingerprint,
      supplied: r.agentxScrapeKeys ?? Object.keys(r.metrics),
    }));

  const result = await sql<{ inserted: boolean; id: number }[]>`
    insert into benchmark_results (
      workflow_run_id, config_id, benchmark_type, offload_mode, date,
      isl, osl, conc, image, recipe_fingerprint, metrics, workers,
      power_invalid_reasons, power_audit, active_token_weight_source
    )
    select
      ${workflowRunId},
      unnest(${configIds}::int[]),
      unnest(${benchmarkTypes}::text[]),
      unnest(${offloadModes}::text[]),
      ${date}::date,
      unnest(${isls}::int[]),
      unnest(${osls}::int[]),
      unnest(${concs}::int[]),
      unnest(${images}::text[]),
      unnest(${recipeFingerprints}::text[]),
      unnest(${metricsJsons}::text[])::jsonb,
      unnest(${workersJsons}::text[])::jsonb,
      unnest(${powerInvalidReasonsJsons}::text[])::jsonb,
      unnest(${powerAuditJsons}::text[])::jsonb,
      unnest(${activeTokenWeightSources}::text[])
    on conflict (
      workflow_run_id, config_id, benchmark_type, isl, osl, conc, offload_mode,
      recipe_fingerprint
    )
    do update set
      metrics = case
        -- Trace linking never replaces an existing id. A retry with a
        -- different population still owns its new benchmark measurements,
        -- but cannot publish evidence against the old trace. Allow one
        -- token of aggregate rounding and five decimal places on means.
        when excluded.benchmark_type = 'agentic_traces'
          and benchmark_results.trace_replay_id is not null
          and (
            benchmark_results.metrics @> '{"server_trace_identity_mismatch":1}'::jsonb
            or benchmark_results.metrics->'total_requests_completed' <> excluded.metrics->'total_requests_completed'
            or exists (
              select 1 from unnest(array['mean_input_tokens', 'mean_output_tokens_actual']) as axis(key)
              where abs((benchmark_results.metrics->>axis.key)::numeric - (excluded.metrics->>axis.key)::numeric)
                > greatest(0.00001, 1.0 / nullif((excluded.metrics->>'total_requests_completed')::numeric, 0))
            )
          )
        then (excluded.metrics - ${[...SCRAPE_KEYS, ...responseKeys]}::text[])
          || '{"server_trace_identity_mismatch":1}'::jsonb
        -- Runs before November 2026 lack these; their linked trace filled them in.
        else jsonb_strip_nulls(jsonb_build_object(
          'p75_e2e_norm_intvty', benchmark_results.metrics->'p75_e2e_norm_intvty',
          'p90_e2e_norm_intvty', benchmark_results.metrics->'p90_e2e_norm_intvty'
        )) || (
          with saved as (
            select
              jsonb_object_agg(key, value) filter (where key = any(${SCRAPE_KEYS}::text[])) as scrape,
              coalesce(jsonb_object_agg(key, value) filter (
                where key = any(${CACHE_KEYS}::text[]) and key <> all(coalesce(s.supplied, '{}'))
              ), '{}') as cache,
              coalesce(jsonb_object_agg(key, value) filter (
                where key = any(${POOL_KEYS}::text[]) and key <> all(coalesce(s.supplied, '{}'))
              ), '{}') as pools
            from jsonb_each(benchmark_results.metrics)
            left join jsonb_to_recordset(${JSON.stringify(scrapes)}::text::jsonb)
              as s(config_id int, isl int, osl int, conc int, offload_mode text, recipe_fingerprint text, supplied text[])
              on excluded.benchmark_type = 'agentic_traces' and s.config_id = excluded.config_id
              and s.isl is not distinct from excluded.isl and s.osl is not distinct from excluded.osl
              and s.conc = excluded.conc and s.offload_mode = excluded.offload_mode
              and s.recipe_fingerprint is not distinct from excluded.recipe_fingerprint
          ), merged as (
            select case
              -- A count witness can disprove this pair, but not a different window.
              when excluded.metrics @> '{"server_mixed_window":1}'::jsonb
                and excluded.metrics->'total_prompt_tokens' = scrape->'total_prompt_tokens'
                and excluded.metrics->'total_generation_tokens' = scrape->'total_generation_tokens'
              then excluded.metrics
              -- Keep an existing pair and its rates together across weaker replays.
              when scrape ? 'server_metrics_ingest_version' and (
                not (excluded.metrics ? 'server_metrics_ingest_version')
                or (
                  scrape->>'total_prompt_tokens' is not null
                  and scrape->>'total_generation_tokens' is not null
                  and (
                    excluded.metrics ? 'server_token_coverage_mismatch'
                    or (
                      scrape @> '{"server_mixed_window":1}'::jsonb
                      and excluded.metrics->'total_prompt_tokens' = scrape->'total_prompt_tokens'
                      and excluded.metrics->'total_generation_tokens' = scrape->'total_generation_tokens'
                      and not (excluded.metrics @> '{"server_counter_pair_verified":1}'::jsonb)
                      and not (excluded.metrics ? 'server_warmup_requests_excluded' or excluded.metrics ? 'server_request_histogram_verified')
                    )
                    or (
                      scrape @> '{"server_counter_pair_verified":1}'::jsonb
                      and not (excluded.metrics @> '{"server_counter_pair_verified":1}'::jsonb)
                    )
                    or excluded.metrics->>'total_prompt_tokens' is null
                    or excluded.metrics->>'total_generation_tokens' is null
                  )
                )
              ) then
                (excluded.metrics - ${SCRAPE_KEYS}::text[]) || scrape
              when excluded.metrics ? 'server_metrics_ingest_version' and (
                excluded.metrics ? 'server_cache_incomplete'
                -- A reverified pair supersedes the old mixed window's cache hold too.
                or (scrape @> '{"server_mixed_window":1}'::jsonb
                  and excluded.metrics @> '{"server_counter_pair_verified":1}'::jsonb)
                or scrape->'total_prompt_tokens' <> excluded.metrics->'total_prompt_tokens'
                or scrape->'total_generation_tokens' <> excluded.metrics->'total_generation_tokens'
              ) then excluded.metrics
              -- A trace will not be linked again. Keep only unmeasured tiers
              -- from this same window, never a previous verification flag.
              when excluded.metrics ? 'server_cache_hit_rate_source'
                then excluded.metrics || (cache - 'server_cache_incomplete'
                  - 'server_cache_hit_rate_source' - 'server_cache_tiers_verified'
                  - 'server_cache_worker_excess_requests')
              when cache ? 'server_cache_hit_rate_source' or cache ? 'server_cache_incomplete'
                then (excluded.metrics - ${CACHE_KEYS}::text[]) || cache
              else excluded.metrics
            end as fresh, pools from saved
          )
          select case
            -- Combining a new GPU rate with a retained host rate can exceed one prompt.
            when fresh ? 'server_cache_hit_rate_source' and fresh ? 'server_metrics_ingest_version'
              and coalesce((fresh->>'server_gpu_cache_hit_rate')::numeric, 0) + greatest(
                (fresh->>'server_external_cache_hit_rate')::numeric,
                (fresh->>'server_cpu_cache_hit_rate')::numeric, 0
              ) > 1 + 1e-9 then (fresh - ${CACHE_KEYS}::text[]) || '{"server_cache_incomplete":1}'
            else fresh
          end
          -- Preserve a rejected TRT headline across aggregate retries. A
          -- saved decode pool is still valid when a CSV supplies only prefill.
          - case when pools ? 'server_kv_ingest_version' and not fresh ? 'server_kv_ingest_version'
            then ${POOL_KEYS}::text[] else '{}'::text[] end
          || pools || case when fresh ? 'server_kv_ingest_version' then
            jsonb_strip_nulls(jsonb_build_object('kv_cache_pool_tokens', pools->'kv_cache_pool_decode_tokens'))
            else '{}'::jsonb end
          from merged
        ) || case
        -- An aggregate replay does not change trace_replay_id. Only retain
        -- a complete response observation from that still-linked profile.
        when excluded.benchmark_type = 'agentic_traces'
          and benchmark_results.trace_replay_id is not null
          and not ${hasAgentxProfile}::boolean
          and not (excluded.metrics ? 'server_metrics_ingest_version')
          and not (excluded.metrics ?| ${[...responseKeys]}::text[])
          and benchmark_results.metrics ?& ${[...responseKeys]}::text[]
          and benchmark_results.metrics->'server_response_requests' = excluded.metrics->'total_requests_completed'
        then (
          select jsonb_object_agg(key, value)
          from jsonb_each(benchmark_results.metrics)
          where key = any(${[...responseKeys]}::text[])
        )
        else '{}'::jsonb
      end end,
      image = excluded.image,
      workers = excluded.workers,
      -- Like workers, the fresh artifact is authoritative for provenance: a
      -- re-ingest from an artifact without the fields deliberately nulls them.
      power_invalid_reasons = excluded.power_invalid_reasons,
      active_token_weight_source = excluded.active_token_weight_source,
      -- Except AgentX provenance, which no result row carries: it is derived
      -- from the telemetry bundle and attached to the per-job sibling before
      -- insert, so an aggregate copy or a re-ingest without it must not clear it.
      -- A row that does carry one (a future producer) still wins.
      power_audit = case
        when excluded.benchmark_type = 'agentic_traces'
          then coalesce(excluded.power_audit, benchmark_results.power_audit)
        else excluded.power_audit
      end
    returning (xmax = 0) as inserted, id
  `;

  const newCount = result.filter((r) => r.inserted).length;
  return {
    newCount,
    dupCount: deduped.length - newCount,
    insertedIds: result.map((r) => r.id),
  };
}

interface DeferredServerLogFile {
  fileName: string;
  /** Text capped to `maxBytes`; path-backed files never load more than that. */
  readCapped: (maxBytes: number) => CappedServerLogText;
}

function primaryDeferredServerLogFile(
  files: readonly DeferredServerLogFile[],
): DeferredServerLogFile | null {
  return (
    files.find((file) => path.posix.basename(file.fileName).toLowerCase() === 'server.log') ??
    files.find((file) => isLogFileName(file.fileName)) ??
    null
  );
}

async function insertDeferredServerLogFiles(
  sql: Sql,
  benchmarkResultIds: number[],
  files: readonly DeferredServerLogFile[],
): Promise<void> {
  if (benchmarkResultIds.length === 0 || files.length === 0) return;

  const deduped = [...new Map(files.map((file) => [file.fileName, file])).values()];
  const primary = primaryDeferredServerLogFile(deduped);
  if (!primary) return;
  const additional = deduped.filter((file) => file.fileName !== primary.fileName);
  const maxBytes = maxServerLogFileBytes();
  const readStored = (file: DeferredServerLogFile): string => {
    const capped = file.readCapped(maxBytes);
    if (capped.truncated) {
      console.warn(
        `    [WARN] server_logs ${file.fileName}: truncated ${capped.originalBytes} bytes to ` +
          `${capped.storedBytes} (limit ${maxBytes}); full file stays in the artifact`,
      );
    }
    return redactText(capped.text);
  };
  const primaryText = readStored(primary);
  const serverLog =
    primary.fileName.toLowerCase().endsWith('/server.log') ||
    primary.fileName.toLowerCase() === 'server.log'
      ? primaryText
      : null;
  const kvCachePoolTokens = serverLog ? kvCachePoolTokensFromServerLog(serverLog) : null;

  const newlyLinked = await sql.begin(async (tx) => {
    const rows = await tx<{ id: number; server_log_id: number | null }[]>`
      select id, server_log_id from benchmark_results
      where id = any(${benchmarkResultIds}::bigint[])
      for update
    `;
    const unlinked = rows.filter((row) => row.server_log_id === null);
    const bundleIds = new Set(
      rows.flatMap((row) => (row.server_log_id === null ? [] : [Number(row.server_log_id)])),
    );

    if (unlinked.length > 0) {
      const [{ id: logId }] = await tx<{ id: number }[]>`
        insert into server_logs (server_log, file_name, files_complete)
        values (${primaryText}, ${primary.fileName}, true)
        returning id
      `;
      bundleIds.add(Number(logId));
      await tx`
        update benchmark_results
        set server_log_id = ${logId}
        where id = any(${unlinked.map((row) => row.id)}::bigint[])
      `;
      if (serverLogBlocksEnabled())
        await writeTextAsBlocks(tx, logId, primary.fileName, primaryText);
    }

    for (const logId of bundleIds) {
      await tx`
        update server_logs
        set file_name = case
              when file_name = 'server.log' then ${primary.fileName}
              else file_name
            end,
            files_complete = true
        where id = ${logId}
      `;
      const stored = await tx<{ file_name: string }[]>`
        select file_name from server_log_files where server_log_id = ${logId}
      `;
      const storedNames = new Set(stored.map((row) => row.file_name));
      for (const file of additional) {
        if (storedNames.has(file.fileName)) continue;
        const logText = readStored(file);
        const inserted = await tx`
          insert into server_log_files (server_log_id, file_name, log_text)
          values (${logId}, ${file.fileName}, ${logText})
          on conflict (server_log_id, file_name) do nothing
          returning 1
        `;
        if (inserted.length > 0 && serverLogBlocksEnabled())
          await writeTextAsBlocks(tx, logId, file.fileName, logText);
      }
    }

    if (kvCachePoolTokens !== null) {
      await tx`
        update benchmark_results
        set metrics = jsonb_set(
          metrics,
          '{kv_cache_pool_tokens}',
          to_jsonb(${kvCachePoolTokens}::bigint)
        )
        where id = any(${rows.map((row) => row.id)}::bigint[])
      `;
    }
    return unlinked.map((row) => row.id);
  });
  // Outside the link transaction, so an unreadable trace never undoes the link.
  await updateAtomKvCachePoolTokensFromStoredTraces(sql, newlyLinked);
}

export async function insertServerLogFiles(
  sql: Sql,
  benchmarkResultIds: number[],
  files: readonly ServerLogFile[],
): Promise<void> {
  await insertDeferredServerLogFiles(
    sql,
    benchmarkResultIds,
    files.map((file) => ({
      fileName: file.fileName,
      readCapped: (maxBytes) => capServerLogText(file.logText, maxBytes),
    })),
  );
}

export async function insertServerLogFilePaths(
  sql: Sql,
  benchmarkResultIds: number[],
  files: readonly ServerLogFilePath[],
): Promise<void> {
  await insertDeferredServerLogFiles(
    sql,
    benchmarkResultIds,
    files.map((file) => ({
      fileName: file.fileName,
      readCapped: (maxBytes) => readCappedServerLogFile(file.path, maxBytes),
    })),
  );
}

export async function insertServerLog(
  sql: Sql,
  benchmarkResultIds: number[],
  serverLog: string,
): Promise<void> {
  await insertServerLogFiles(sql, benchmarkResultIds, [
    { fileName: 'server.log', logText: serverLog },
  ]);
}

export async function bulkIngestRunStats(
  sql: Sql,
  rows: { hardware: string; nSuccess: number; total: number }[],
  workflowRunId: number,
  date: string,
): Promise<{ newCount: number; dupCount: number }> {
  if (rows.length === 0) return { newCount: 0, dupCount: 0 };

  const seen = new Map<string, { hardware: string; nSuccess: number; total: number }>();
  for (const r of rows) seen.set(r.hardware, r);
  const deduped = [...seen.values()];

  const result = await sql<{ inserted: boolean }[]>`
    insert into run_stats (workflow_run_id, date, hardware, n_success, total)
    select
      ${workflowRunId},
      ${date}::date,
      unnest(${deduped.map((r) => r.hardware)}::text[]),
      unnest(${deduped.map((r) => r.nSuccess)}::int[]),
      unnest(${deduped.map((r) => r.total)}::int[])
    on conflict (workflow_run_id, hardware)
    do update set n_success = excluded.n_success, total = excluded.total
    returning (xmax = 0) as inserted
  `;

  const newCount = result.filter((r) => r.inserted).length;
  return { newCount, dupCount: deduped.length - newCount };
}

/**
 * Keeps a run attempt out of the published benchmark state until `publishRunIngest`, when no
 * benchmark row of it exists yet. A re-ingest of an attempt that already has rows stays published.
 */
export async function holdRunIngest(
  sql: Sql,
  githubRunId: number,
  runAttempt: number,
): Promise<void> {
  await sql`
    insert into pending_run_ingests (github_run_id, run_attempt)
    select ${githubRunId}, ${runAttempt}
    where not exists (
      select 1 from workflow_runs wr
      join benchmark_results br on br.workflow_run_id = wr.id
      where wr.github_run_id = ${githubRunId} and wr.run_attempt = ${runAttempt}
    )
    on conflict do nothing
  `;
}

export async function publishRunIngest(
  sql: Sql,
  githubRunId: number,
  runAttempt: number,
): Promise<void> {
  await sql`
    delete from pending_run_ingests
    where github_run_id = ${githubRunId} and run_attempt = ${runAttempt}
  `;
}

export async function bulkUpsertAvailability(
  sql: Sql,
  rows: {
    model: string;
    isl: number | null;
    osl: number | null;
    precision: string;
    hardware: string;
    framework: string;
    specMethod: string;
    disagg: boolean;
    benchmarkType: string;
  }[],
  date: string,
): Promise<void> {
  if (rows.length === 0) return;

  const seen = new Set<string>();
  const unique: typeof rows = [];
  for (const r of rows) {
    const key = `${r.model}|${r.isl ?? ''}|${r.osl ?? ''}|${r.precision}|${r.hardware}|${r.framework}|${r.specMethod}|${r.disagg}|${r.benchmarkType}|${date}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(r);
    }
  }

  await sql`
    insert into availability (model, isl, osl, precision, hardware, framework, spec_method, disagg, benchmark_type, date)
    select
      unnest(${unique.map((r) => r.model)}::text[]),
      unnest(${unique.map((r) => r.isl)}::int[]),
      unnest(${unique.map((r) => r.osl)}::int[]),
      unnest(${unique.map((r) => r.precision)}::text[]),
      unnest(${unique.map((r) => r.hardware)}::text[]),
      unnest(${unique.map((r) => r.framework)}::text[]),
      unnest(${unique.map((r) => r.specMethod)}::text[]),
      unnest(${unique.map((r) => r.disagg)}::bool[]),
      unnest(${unique.map((r) => r.benchmarkType)}::text[]),
      ${date}::date
    on conflict do nothing
  `;
}
