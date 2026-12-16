import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createGzip, gzipSync } from 'node:zlib';

import type postgres from 'postgres';

import { PROFILE_INLINE_BYTES, writeTraceProfileChunks } from '../lib/trace-profile-storage';
import {
  SEQUENCE_LENGTH_SKETCHES_VERSION,
  sequenceLengthSketchColumns,
} from '../queries/agentic-shared.js';
import {
  REQUEST_CHART_DATA_VERSION,
  requestChartDataFromTimelineGz,
} from '../queries/request-chart-data.js';

import { updateAtomKvCachePoolTokens } from './atom-kv-capacity.js';
import { CHART_SERIES_SUMMARY_VERSION, encodeChartSeriesSummary } from './chart-series-summary.js';
import type { PromptTokenTotals } from './compute-chart-series.js';
import { REQUEST_TIMELINE_VERSION } from './compute-request-timeline.js';
import { computeTraceDerivedPayloads } from './compute-trace-derived.js';
import { fullResponseMetricsFromGzip } from './full-response-interactivity.js';
import { encodeRequestChartColumns } from './request-chart-columns.js';
import { gzipRequestTimeline } from './request-timeline-codec.js';
import type { ServerMetricsContext } from './server-metrics-adapters';

type Sql = ReturnType<typeof postgres>;

export type TraceReplayInput = Buffer | string | null;

export interface PreparedTraceReplayInput {
  data: Buffer | null;
  sourceSize: number | null;
}

export const TRACE_REPLAY_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;

type TraceReplayUploadField =
  | 'profile_export_jsonl_gz'
  | 'server_metrics_csv'
  | 'server_metrics_json_gz'
  | 'aggregate_stats'
  | 'chart_series'
  | 'chart_series_summary_gz'
  | 'request_timeline_gz'
  | 'request_chart_data_gz';

export interface TraceReplayIngestOptions {
  metricsContext?: ServerMetricsContext;
  progressLabel?: string;
}

export interface PreparedTraceReplay {
  profileGz: Buffer | null;
  profileSize: number | null;
  serverMetricsCsv: Buffer | null;
  serverMetricsCsvSize: number | null;
  serverMetricsJsonGz: Buffer | null;
  serverMetricsJsonSize: number | null;
  aggregateStatsJson: Buffer | null;
  sequenceLengthSketches: Buffer | null;
  chartSeriesJson: Buffer | null;
  chartSeriesSummaryGz: Buffer | null;
  requestTimelineGz: Buffer | null;
  requestChartDataGz: Buffer | null;
  chartWindows: number;
  timelineRequests: number;
  compressionMs: number;
  computeMs: number;
  /** Rates from the trace's prompt-token counters, or null when it has none. */
  cacheHitRates: { gpu: number; cpu: number | null } | null;
  /** ATOM P/D: the producer's rates sum both roles, so ingest never keeps them. */
  producerCacheHitRatesSumRoles?: true;
  /** ATOM P/D: prefill prompt tokens, as the producer's total also counts decode's re-reported prompts. */
  prefillPromptTokens?: number;
  fullResponseMetrics: Record<string, number>;
  atomKvCacheBlocks?: number | null;
  /** Unreadable inputs whose derived payloads were left empty (see TraceDerivedPayloads). */
  warnings: string[];
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'none';
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  const mib = kib / 1024;
  if (mib < 1024) return `${mib.toFixed(1)} MiB`;
  return `${(mib / 1024).toFixed(1)} GiB`;
}

function elapsed(startMs: number): string {
  return `${((Date.now() - startMs) / 1000).toFixed(1)}s`;
}

function jsonBuffer(value: unknown | null): Buffer | null {
  if (value === null) return null;
  return Buffer.from(JSON.stringify(value), 'utf8');
}

export function cacheHitRatesFromPromptTokenTotals(
  totals: PromptTokenTotals | null,
): PreparedTraceReplay['cacheHitRates'] {
  if (!totals || !(totals.prompt > 0)) return null;
  // Totals over unidentified disaggregated endpoints count prompts twice; keep the run's own rate.
  if (totals.rolesUnidentified) return null;
  const sumPrompts = totals.prompt;
  const sumOf = (name: string): number => totals.bySource[name] ?? 0;
  const cpuHits = sumOf('cache hit (CPU offload)') + sumOf('external_kv_transfer');
  const hbmFromBreakdown = sumOf('cache hit (HBM)') + sumOf('cache hit') + sumOf('local_cache_hit');
  const gpuHits = hbmFromBreakdown > 0 ? hbmFromBreakdown : totals.prefixCacheHits;
  // Counters disagreeing (hits > prompts) leave the run's own reported rate in place.
  if (gpuHits + cpuHits > sumPrompts * (1 + 1e-9)) return null;

  return {
    gpu: gpuHits / sumPrompts,
    cpu: cpuHits > 0 || totals.hostCacheConfigured ? cpuHits / sumPrompts : null,
  };
}

export function prefillPromptTokensFromTotals(totals: PromptTokenTotals | null): number | null {
  return totals?.prefillOnly && totals.prompt > 0 ? totals.prompt : null;
}

/** Overwrite `total_prompt_tokens` on rows whose producer total counts both P/D roles. */
export async function writePrefillPromptTokens(
  sql: postgres.Sql | postgres.TransactionSql,
  benchmarkIds: readonly (number | string)[],
  tokens: number | null,
): Promise<void> {
  if (tokens === null || benchmarkIds.length === 0) return;
  await sql`
    update benchmark_results
    set metrics = jsonb_set(metrics, '{total_prompt_tokens}', to_jsonb(${tokens}::numeric))
    where id = any(${[...benchmarkIds]}::bigint[])
  `;
}

/**
 * The producer's ATOM adapter sums every endpoint, and ATOM P/D endpoints carry no role, so its
 * rate counts decode's re-reported prompts and received KV. The trace counters read prefill only.
 */
function producerSumsAtomRoles({ framework, disagg }: ServerMetricsContext): boolean {
  return disagg === true && (framework?.includes('atom') ?? false);
}

export async function gzipTraceReplayInput(
  input: TraceReplayInput,
): Promise<PreparedTraceReplayInput> {
  if (input === null) return { data: null, sourceSize: null };
  if (Buffer.isBuffer(input)) {
    return { data: gzipSync(input), sourceSize: input.length };
  }

  const { size } = await stat(input);
  const chunks: Buffer[] = [];
  const stream = createReadStream(input, { highWaterMark: 1024 * 1024 }).pipe(
    createGzip({ chunkSize: 1024 * 1024 }),
  );
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return { data: Buffer.concat(chunks), sourceSize: size };
}

async function readTraceReplayInput(input: TraceReplayInput): Promise<PreparedTraceReplayInput> {
  if (input === null) return { data: null, sourceSize: null };
  if (Buffer.isBuffer(input)) return { data: input, sourceSize: input.length };
  const data = await readFile(input);
  return { data, sourceSize: data.length };
}

export async function uploadTraceReplayPayloadChunks(
  sql: postgres.TransactionSql,
  field: TraceReplayUploadField,
  payload: Buffer | null,
): Promise<number> {
  if (!payload) return 0;

  let part = 0;
  for (let offset = 0; offset < payload.length; offset += TRACE_REPLAY_UPLOAD_CHUNK_BYTES) {
    const chunk = payload.subarray(offset, offset + TRACE_REPLAY_UPLOAD_CHUNK_BYTES);
    await sql`
      insert into pg_temp.trace_replay_upload_parts (field, part, data)
      values (${field}, ${part}, ${chunk})
    `;
    part += 1;
  }
  return part;
}

export async function findUnlinkedTraceReplayIds(
  sql: Sql,
  benchmarkResultIds: number[],
): Promise<number[]> {
  if (benchmarkResultIds.length === 0) return [];
  const rows = await sql<{ id: number }[]>`
    select id from benchmark_results
    where id = any(${benchmarkResultIds}::bigint[])
      and trace_replay_id is null
  `;
  return rows.map((row) => row.id);
}

export async function prepareTraceReplay(
  profileExportJsonl: TraceReplayInput,
  serverMetricsCsv: TraceReplayInput,
  serverMetricsJson: TraceReplayInput = null,
  metricsContext: ServerMetricsContext = {},
): Promise<PreparedTraceReplay> {
  const compressionStart = Date.now();
  const [profile, csv, metricsJson] = await Promise.all([
    gzipTraceReplayInput(profileExportJsonl),
    readTraceReplayInput(serverMetricsCsv),
    gzipTraceReplayInput(serverMetricsJson),
  ]);
  const compressionMs = Date.now() - compressionStart;

  const computeStart = Date.now();
  const {
    aggregateStats,
    chartSeries,
    promptTokenTotals,
    requestTimeline,
    atomKvCacheBlocks,
    warnings,
  } = await computeTraceDerivedPayloads(profile.data, metricsJson.data, metricsContext);
  const requestTimelineGz = requestTimeline ? await gzipRequestTimeline(requestTimeline) : null;
  const requestChartDataGz = requestTimelineGz
    ? encodeRequestChartColumns(await requestChartDataFromTimelineGz(requestTimelineGz))
    : null;
  const chartSeriesJson = jsonBuffer(chartSeries);
  const prefillPromptTokens = prefillPromptTokensFromTotals(promptTokenTotals);
  const chartSeriesSummaryGz = chartSeriesJson
    ? encodeChartSeriesSummary(chartSeriesJson.toString('utf8'))
    : null;
  const computeMs = Date.now() - computeStart;
  const fullResponseMetrics = fullResponseMetricsFromGzip(profile.data);

  return {
    profileGz: profile.data,
    profileSize: profile.sourceSize,
    serverMetricsCsv: csv.data,
    serverMetricsCsvSize: csv.sourceSize,
    serverMetricsJsonGz: metricsJson.data,
    serverMetricsJsonSize: metricsJson.sourceSize,
    aggregateStatsJson: jsonBuffer(aggregateStats),
    sequenceLengthSketches: sequenceLengthSketchColumns(aggregateStats).sketches,
    chartSeriesJson,
    chartSeriesSummaryGz,
    requestTimelineGz,
    requestChartDataGz,
    chartWindows: chartSeries?.timeslicesCount ?? 0,
    timelineRequests: requestTimeline?.requests.length ?? 0,
    compressionMs,
    computeMs,
    cacheHitRates: cacheHitRatesFromPromptTokenTotals(promptTokenTotals),
    ...(producerSumsAtomRoles(metricsContext) && { producerCacheHitRatesSumRoles: true as const }),
    ...(prefillPromptTokens !== null && { prefillPromptTokens }),
    fullResponseMetrics,
    atomKvCacheBlocks,
    warnings,
  };
}

/**
 * Store each row's cache-hit rates with their source: `producer` when the row's own pair is valid
 * and `producerSumsRoles` is unset, else `trace_counters` with `rates`. An unlabelled row that is
 * not `newlyLinked` gets `rates` without a label.
 */
export async function writeCacheHitMetrics(
  sql: postgres.Sql | postgres.TransactionSql,
  benchmarkIds: readonly (number | string)[],
  rates: PreparedTraceReplay['cacheHitRates'],
  { newlyLinked, producerSumsRoles = false }: { newlyLinked: boolean; producerSumsRoles?: boolean },
): Promise<void> {
  await sql`
    with stored as (
      select
        id,
        metrics->>'server_cache_hit_rate_source' as source,
        case when jsonb_typeof(metrics->'server_gpu_cache_hit_rate') = 'number'
          then (metrics->>'server_gpu_cache_hit_rate')::numeric
        end as gpu,
        case coalesce(jsonb_typeof(metrics->'server_cpu_cache_hit_rate'), 'null')
          when 'null' then 0
          when 'number' then (metrics->>'server_cpu_cache_hit_rate')::numeric
        end as cpu
      from benchmark_results
      where id = any(${[...benchmarkIds]}::bigint[])
    ),
    decided as (
      select id, case
        when coalesce(
          not ${producerSumsRoles}::boolean
            and (${newlyLinked}::boolean or source = 'producer')
            and gpu between 0 and 1
            and cpu between 0 and 1
            and gpu + cpu <= 1 + 1e-9,
          false
        ) then 'producer'
        when ${rates !== null}::boolean and (${newlyLinked}::boolean or source is not null)
          then 'trace_counters'
      end as source
      from stored
    )
    update benchmark_results br
    set metrics = case decided.source
      when 'producer' then br.metrics || '{"server_cache_hit_rate_source":"producer"}'
      when 'trace_counters' then (br.metrics - 'server_cpu_cache_hit_rate') || jsonb_strip_nulls(
        jsonb_build_object(
          'server_gpu_cache_hit_rate', ${rates?.gpu ?? null}::numeric,
          'server_cpu_cache_hit_rate', ${rates?.cpu ?? null}::numeric,
          'server_cache_hit_rate_source', 'trace_counters'
        )
      )
      else jsonb_set(
        case when ${rates?.cpu ?? null}::numeric is not null
          then jsonb_set(
            br.metrics,
            '{server_cpu_cache_hit_rate}',
            to_jsonb(${rates?.cpu ?? null}::numeric)
          )
          else br.metrics
        end,
        '{server_gpu_cache_hit_rate}',
        to_jsonb(${rates?.gpu ?? null}::numeric)
      )
    end
    from decided
    where br.id = decided.id and (decided.source is not null or ${rates !== null}::boolean)
  `;
}

export async function persistPreparedTraceReplay(
  sql: Sql,
  benchmarkResultIds: number[],
  prepared: PreparedTraceReplay,
  options: Pick<TraceReplayIngestOptions, 'progressLabel'> = {},
): Promise<number> {
  const { progressLabel } = options;
  const log = (message: string): void => {
    if (progressLabel) console.log(`    trace_replay ${progressLabel}: ${message}`);
  };
  if (benchmarkResultIds.length === 0) return 0;

  const {
    profileGz,
    profileSize,
    serverMetricsCsv,
    serverMetricsCsvSize,
    serverMetricsJsonGz,
    serverMetricsJsonSize,
    aggregateStatsJson,
    sequenceLengthSketches,
    chartSeriesJson,
    chartSeriesSummaryGz,
    requestTimelineGz,
    requestChartDataGz,
    timelineRequests,
    cacheHitRates,
    producerCacheHitRatesSumRoles,
    prefillPromptTokens,
    fullResponseMetrics,
  } = prepared;

  let linkedCount = 0;
  const chunkedProfile = profileGz !== null && profileGz.length > PROFILE_INLINE_BYTES;
  const insertStart = Date.now();
  log(`uploading trace_replay payloads in ${formatBytes(TRACE_REPLAY_UPLOAD_CHUNK_BYTES)} chunks`);
  await sql.begin(async (tx) => {
    const unlinked = await tx<{ id: number }[]>`
      select id from benchmark_results
      where id = any(${benchmarkResultIds}::bigint[])
        and trace_replay_id is null
      for update
    `;
    if (unlinked.length === 0) {
      log('skipping blob insert; rows were linked by another ingest');
      return;
    }

    await tx`
      create temporary table trace_replay_upload_parts (
        field text not null,
        part integer not null,
        data bytea not null,
        primary key (field, part)
      ) on commit drop
    `;

    const payloads: [TraceReplayUploadField, Buffer | null][] = [
      ['profile_export_jsonl_gz', chunkedProfile ? null : profileGz],
      ['server_metrics_csv', serverMetricsCsv],
      ['server_metrics_json_gz', serverMetricsJsonGz],
      ['aggregate_stats', aggregateStatsJson],
      ['chart_series', chartSeriesJson],
      ['chart_series_summary_gz', chartSeriesSummaryGz],
      ['request_timeline_gz', requestTimelineGz],
      ['request_chart_data_gz', requestChartDataGz],
    ];
    for (const [field, payload] of payloads) {
      const uploadStart = Date.now();
      const parts = await uploadTraceReplayPayloadChunks(tx, field, payload);
      log(
        `uploaded ${field}=${formatBytes(payload?.length)} in ${parts} part(s) ` +
          `(${elapsed(uploadStart)})`,
      );
    }

    log('assembling trace_replay blob row');
    const [{ id: traceReplayId }] = await tx<{ id: number }[]>`
      insert into agentic_trace_replay (
        profile_export_jsonl_gz,
        profile_export_uncompressed_size,
        server_metrics_csv,
        server_metrics_csv_size,
        server_metrics_json_gz,
        server_metrics_json_uncompressed_size,
        aggregate_stats,
        chart_series,
        chart_series_summary_gz,
        chart_series_summary_version,
        request_timeline_gz,
        request_timeline_version,
        request_count,
        request_chart_data_gz,
        request_chart_data_version,
        sequence_length_sketches,
        sequence_length_sketches_version
      )
      values (
        (
          select string_agg(data, ''::bytea order by part)
          from pg_temp.trace_replay_upload_parts
          where field = 'profile_export_jsonl_gz'
        ),
        ${profileSize},
        (
          select string_agg(data, ''::bytea order by part)
          from pg_temp.trace_replay_upload_parts
          where field = 'server_metrics_csv'
        ),
        ${serverMetricsCsvSize},
        (
          select string_agg(data, ''::bytea order by part)
          from pg_temp.trace_replay_upload_parts
          where field = 'server_metrics_json_gz'
        ),
        ${serverMetricsJsonSize},
        (
          select convert_from(string_agg(data, ''::bytea order by part), 'UTF8')::jsonb
          from pg_temp.trace_replay_upload_parts
          where field = 'aggregate_stats'
        ),
        (
          select convert_from(string_agg(data, ''::bytea order by part), 'UTF8')::jsonb
          from pg_temp.trace_replay_upload_parts
          where field = 'chart_series'
        ),
        (
          select string_agg(data, ''::bytea order by part)
          from pg_temp.trace_replay_upload_parts
          where field = 'chart_series_summary_gz'
        ),
        ${chartSeriesSummaryGz ? CHART_SERIES_SUMMARY_VERSION : null},
        (
          select string_agg(data, ''::bytea order by part)
          from pg_temp.trace_replay_upload_parts
          where field = 'request_timeline_gz'
        ),
        ${requestTimelineGz ? REQUEST_TIMELINE_VERSION : null},
        ${requestTimelineGz ? timelineRequests : null},
        (
          select string_agg(data, ''::bytea order by part)
          from pg_temp.trace_replay_upload_parts
          where field = 'request_chart_data_gz'
        ),
        ${requestChartDataGz ? REQUEST_CHART_DATA_VERSION : null},
        ${sequenceLengthSketches},
        ${sequenceLengthSketches ? SEQUENCE_LENGTH_SKETCHES_VERSION : null}
      )
      returning id
    `;
    log(`assembled trace_replay_id=${traceReplayId}`);

    if (chunkedProfile && profileGz) {
      await writeTraceProfileChunks(tx, traceReplayId, profileGz);
      log(`stored profile=${formatBytes(profileGz.length)} in permanent chunks`);
    }

    const updateStart = Date.now();
    log(`linking trace_replay_id=${traceReplayId} to ${unlinked.length} benchmark row(s)`);
    await tx`
      update benchmark_results
      set trace_replay_id = ${traceReplayId}
      where id = any(${unlinked.map((row) => row.id)}::bigint[])
    `;
    log(`linked benchmark rows (${elapsed(updateStart)})`);

    await writeCacheHitMetrics(
      tx,
      unlinked.map((row) => row.id),
      cacheHitRates,
      { newlyLinked: true, producerSumsRoles: producerCacheHitRatesSumRoles === true },
    );
    log('stored cache-hit metrics and their source');
    await writePrefillPromptTokens(
      tx,
      unlinked.map((row) => row.id),
      prefillPromptTokens ?? null,
    );
    if (Object.keys(fullResponseMetrics).length > 0) {
      await tx`
        update benchmark_results
        set metrics = metrics || ${tx.json(fullResponseMetrics)}
        where id = any(${unlinked.map((row) => row.id)}::bigint[])
          and not (metrics ? 'median_full_response_itl')
      `;
      log('filled full-response ITL and interactivity from the AIPerf profile');
    }
    linkedCount = unlinked.length;
    await updateAtomKvCachePoolTokens(
      tx,
      unlinked.map((row) => row.id),
      prepared.atomKvCacheBlocks ?? null,
    );
  });
  if (linkedCount > 0) log(`inserted trace_replay payload (${elapsed(insertStart)})`);
  return linkedCount;
}

export async function insertTraceReplay(
  sql: Sql,
  benchmarkResultIds: number[],
  profileExportJsonl: TraceReplayInput,
  serverMetricsCsv: TraceReplayInput,
  serverMetricsJson: TraceReplayInput = null,
  options: TraceReplayIngestOptions = {},
): Promise<void> {
  const { metricsContext = {}, progressLabel } = options;
  const log = (message: string): void => {
    if (progressLabel) console.log(`    trace_replay ${progressLabel}: ${message}`);
  };

  if (benchmarkResultIds.length === 0) return;
  if (!profileExportJsonl && !serverMetricsCsv && !serverMetricsJson) return;

  const linkStart = Date.now();
  log(`checking ${benchmarkResultIds.length} benchmark row(s) for existing links`);
  const unlinkedIds = await findUnlinkedTraceReplayIds(sql, benchmarkResultIds);
  log(`found ${unlinkedIds.length} unlinked row(s) (${elapsed(linkStart)})`);
  if (unlinkedIds.length === 0) {
    log('skipping blob insert; all benchmark rows already linked');
    return;
  }

  log('reading and compressing trace inputs');
  const prepared = await prepareTraceReplay(
    profileExportJsonl,
    serverMetricsCsv,
    serverMetricsJson,
    metricsContext,
  );
  log(
    `compressed profile=${formatBytes(prepared.profileSize)} -> ${formatBytes(prepared.profileGz?.length)}, ` +
      `server_csv=${formatBytes(prepared.serverMetricsCsvSize)}, ` +
      `server_json=${formatBytes(prepared.serverMetricsJsonSize)} -> ` +
      `${formatBytes(prepared.serverMetricsJsonGz?.length)} ` +
      `(${(prepared.compressionMs / 1000).toFixed(1)}s)`,
  );
  log(
    `computed derived JSON: chart_windows=${prepared.chartWindows}, ` +
      `timeline_requests=${prepared.timelineRequests} ` +
      `(${(prepared.computeMs / 1000).toFixed(1)}s)`,
  );
  await persistPreparedTraceReplay(sql, unlinkedIds, prepared, { progressLabel });
}
