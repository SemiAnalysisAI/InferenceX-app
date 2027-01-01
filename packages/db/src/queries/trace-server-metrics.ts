/**
 * Time-series view of one agentic benchmark point: chart-ready arrays for
 * KV utilization, prefix-cache hit rate, queue depth, prefill + decode TPS,
 * and per-source prompt-token counts.
 *
 * Backed by `agentic_trace_replay.chart_series_summary_gz`, the route's
 * series fields precomputed from `chart_series` at ingest (see
 * `etl/chart-series-summary.ts`). Rows without a current summary derive it
 * from `chart_series` in SQL and JS as before, and rows whose
 * `CHART_SERIES_VERSION` is stale re-compute it from `server_metrics_json_gz`
 * (the backfill scripts drain both).
 */

import {
  CHART_SERIES_SUMMARY_VERSION,
  LEGACY_CHART_SERIES_SUMMARY_VERSION,
  decodeChartSeriesSummary,
  filterPrefixSamples,
  isDiagnosticTotal,
  projectMetricSource,
  projectTraceServerMetrics,
  summarizeChartSeries,
  type ChartSeriesSummary,
  type KvMetricSource,
  type MetricSourceDescriptor,
  type PrefixOmissions,
  type TraceScope,
} from '../etl/chart-series-summary';
import {
  CHART_SERIES_VERSION,
  computeChartData,
  type ChartSeries,
  type MetricSourceSeries,
  type QueueDepthPoint,
  type TimeSeriesPoint,
} from '../etl/compute-chart-series';

import {
  agentxEvidence,
  invalidPopulation,
  isLegacyAgentxRead,
  responseUsage,
  type AgentxCounterStatus,
  publicKvPool,
} from '../agentx-evidence';
import type { DbClient } from '../connection.js';
import { readServerMetricsGz } from '../lib/server-metrics-storage';
import { writeBackChartSeries } from './agentic-shared';

export type { MetricSourceDescriptor } from '../etl/chart-series-summary';
export type {
  MetricSourceSeries,
  QueueDepthPoint,
  TimeSeriesPoint,
} from '../etl/compute-chart-series';

// The endpoint payload combines chart_series with separately queried point
// metadata. Keep a composite response version so metadata-shape changes roll
// the blob-cache namespace without forcing an expensive chart_series backfill.
const POINT_META_VERSION = 22;
export const TRACE_SERVER_METRICS_VERSION = CHART_SERIES_VERSION * 100 + POINT_META_VERSION;

const INLINE_SUMMARY_BYTES = 32 * 1024 * 1024;
// Known production shapes only. Reading a snapshot does not upgrade evidence.
const READABLE_CHART_VERSIONS = [CHART_SERIES_VERSION, 28, 27, 25, 24, 23, 20];
const readableChart = (version: number | null) =>
  version !== null && READABLE_CHART_VERSIONS.includes(version);

// v20 predates log redaction. Resolve aliases using the stored labels internally,
// then expose only an ordinal selector into the original chart, never a raw ID.
function anonymousWorker(role: MetricSourceSeries['source']['role'], id: string) {
  return {
    role,
    id,
    adapter: 'workers',
    endpointUrl: null,
    workerId: null,
    engine: null,
    nativeRole: null,
    dpRank: null,
  };
}
function anonymousEngines(lines: ChartSeries['kvCacheUsageByEngine']) {
  return (lines ?? []).map(({ points }, i) => ({ engineLabel: `Engine ${i + 1}`, points }));
}

export interface PointMeta extends Partial<PrefixOmissions> {
  id: number;
  hardware: string;
  framework: string;
  model: string;
  precision: string;
  spec_method: string;
  disagg: boolean;
  is_multinode: boolean;
  prefill_tp: number;
  prefill_ep: number;
  prefill_dp_attention: boolean;
  prefill_num_workers: number;
  decode_tp: number;
  decode_ep: number;
  decode_dp_attention: boolean;
  decode_num_workers: number;
  num_prefill_gpu: number;
  num_decode_gpu: number;
  recipe_fingerprint: string | null;
  conc: number;
  offload_mode: string | null;
  kv_offloading: string | null;
  kv_offload_backend: string | null;
  kv_offload_backend_version: string | null;
  kv_p2p_transfer: string | null;
  router_name: string | null;
  router_version: string | null;
  isl: number | null;
  osl: number | null;
  benchmark_type: string;
  date: string;
  /** GitHub Actions run URL for jumping to the source. */
  run_url: string | null;
  /** Cumulative end-of-run cache-hit number the dashboard already shows. */
  server_gpu_cache_hit_rate: number | null;
  /** Cumulative end-of-run CPU offload cache-hit. */
  server_cpu_cache_hit_rate: number | null;
  /** All external reuse, not necessarily served from CPU memory. */
  server_external_cache_hit_rate: number | null;
  server_metrics_ingest_version: number | null;
  server_cache_incomplete: number | null;
  server_cache_hit_rate_source: string | null;
  server_cache_tiers_verified: number | null;
  /** Absent together for legacy points that have not been reviewed. */
  server_counter_status?: AgentxCounterStatus;
  server_cache_available?: boolean;
  /** The linked replay belongs to another run. No trace samples are returned. */
  server_trace_identity_mismatch?: 1;
  /** Nonpositive client data or completed requests without either token mean. */
  server_profile_invalid?: 1;
  /** A stored aggregate throughput grid failed the profiling coverage check. */
  server_partial_capture?: 1;
  /** Completed response usage is independent of the sampled server counters. */
  server_response_prompt_tokens?: number;
  server_response_generation_tokens?: number;
  server_response_requests?: number;
}

export interface TraceServerMetrics {
  /** Token/cache scope. Queue depth and occupancy still describe the deployment. */
  scope: TraceScope;
  /** Point context — hardware, model, conc, etc. for the page header. */
  meta: PointMeta;
  /** ns wall-clock of the first window's start; for debugging only. */
  startNs: number;
  /** ns wall-clock of the last window's end. */
  endNs: number;
  /** Total benchmark window in seconds. */
  durationS: number;
  /** Number of 1Hz windows captured. */
  timeslicesCount: number;
  /** vllm:kv_cache_usage_perc avg per scrape, values in 0..1. */
  kvCacheUsage: TimeSeriesPoint[];
  /** Hits / prompt for worker service totals, except ATOM's admission ratio. */
  prefixCacheHitRate: TimeSeriesPoint[];
  /** Request queue depth: running, waiting, total per scrape. */
  queueDepth: QueueDepthPoint[];
  /**
   * Per-source prompt-token counts over time (counter rate per scrape).
   * Keyed by the value of the `source` label (typically `local_cache_hit`,
   * `external_cache_hit`, `miss`, etc.). Plot as stacked area.
   */
  promptTokensBySource: Record<string, TimeSeriesPoint[]>;
  /** Prefill throughput: vllm:prompt_tokens rate (tokens/sec) per scrape. */
  prefillTps: TimeSeriesPoint[];
  /** Decode throughput: vllm:generation_tokens rate (tokens/sec) per scrape. */
  decodeTps: TimeSeriesPoint[];
  /** Tokens served from prefix cache per scrape (vllm:prefix_cache_hits rate). */
  prefixCacheHitsTps: TimeSeriesPoint[];
  /** Host (CPU offload) KV cache utilization, 0..1. SGLang hicache only. */
  hostKvCacheUsage: TimeSeriesPoint[];
  /**
   * Per-DP-rank KV cache utilization. Empty for single-engine deployments —
   * the cluster-average `kvCacheUsage` line covers that case alone.
   */
  kvCacheUsageByEngine: { engineLabel: string; points: TimeSeriesPoint[] }[];
  /**
   * Deployment KV-pool capacity in tokens, derived at ingestion for vLLM/ATOM.
   * Nominal capacity: ATOM checkpoints can share this pool with token KV.
   */
  kvCachePoolTokens: number | null;
  /** Orchestrator-normalized metrics grouped by endpoint/worker. */
  metricSources: MetricSourceDescriptor[];
}

/**
 * Format 1 summaries contain identities but not their measurements. Fetch the
 * chart's worker-level time series only for that case or an explicit role
 * diagnostic. Never fetch raw scrapes or the much larger per-rank overlays.
 * Fail closed on an oversized projection rather than returning a partial sum.
 */
async function readWorkerSeries(
  sql: DbClient,
  replayId: number,
  diagnostic = false,
): Promise<MetricSourceSeries[]> {
  const rows = (await sql`
    select case when sum(pg_column_size(worker)) over () <= ${INLINE_SUMMARY_BYTES}
      then worker end as worker
    from (
      -- The service projection needs to know whether a gauge exists (to
      -- retain gauge-only workers), not its entire history.
      select case when ${diagnostic} then metric_source - 'kvCacheUsageByEngine'
        else metric_source - array['kvCacheUsageByEngine', 'kvCacheUsage', 'hostKvCacheUsage', 'queueDepth', 'prefixCacheHitRate'] ||
          jsonb_build_object(
            'kvCacheUsage', jsonb_path_query_array(metric_source, '$.kvCacheUsage[0]'),
            'hostKvCacheUsage', jsonb_path_query_array(metric_source, '$.hostKvCacheUsage[0]'),
            'queueDepth', jsonb_path_query_array(metric_source, '$.queueDepth[0]'),
            -- Keep the availability marker and all later invalid instants.
            -- Other valid ratios are not needed for the token-weighted sum.
            'prefixCacheHitRate',
              jsonb_path_query_array(metric_source, '$.prefixCacheHitRate[0] ? (@.type() == "object")') ||
              jsonb_path_query_array(metric_source,
                '$.prefixCacheHitRate[1 to last] ? (@.type() == "object" && (
                  !(exists(@.value)) || @.value.type() != "number" || @.value < 0 || @.value > 1
                ))')
          ) end as worker
      from agentic_trace_replay atr,
        lateral jsonb_array_elements(atr.chart_series->'metricSources') as metric_source
      where atr.id = ${replayId}
        and (atr.chart_series->>'version')::int = any(${READABLE_CHART_VERSIONS}::int[])
    ) workers
  `) as unknown as { worker: MetricSourceSeries | null }[];
  return rows.flatMap(({ worker }) => (worker ? [worker] : []));
}

export interface RawMetaRow extends Omit<
  PointMeta,
  'server_counter_status' | 'server_cache_available'
> {
  server_evidence: Record<string, unknown>;
  total_prompt_tokens: number | null;
  client_prompt_tokens: number | null;
  client_generation_tokens: number | null;
  trace_replay_id: number | null;
  has_blob: boolean;
  summary_gz: string | null;
  summary_version: number | null;
  chart_series: Omit<ChartSeries, 'metricSources'> | null;
  metric_sources: KvMetricSource[];
  /** Derived from startup logs, plus allocated block counts for ATOM. */
  kv_cache_pool_tokens: string | null;
}

function buildMeta(row: RawMetaRow): PointMeta {
  const metrics = row.server_evidence ?? {};
  const identityMismatch = metrics.server_trace_identity_mismatch === 1;
  const profileInvalid = !identityMismatch && invalidPopulation(metrics);
  const { status, cacheAvailable } = agentxEvidence(metrics);
  const legacy = isLegacyAgentxRead(metrics);
  const cache = legacy || cacheAvailable;
  return {
    id: Number(row.id),
    hardware: row.hardware,
    framework: row.framework,
    model: row.model,
    precision: row.precision,
    spec_method: row.spec_method,
    disagg: row.disagg,
    is_multinode: row.is_multinode,
    prefill_tp: row.prefill_tp,
    prefill_ep: row.prefill_ep,
    prefill_dp_attention: row.prefill_dp_attention,
    prefill_num_workers: row.prefill_num_workers,
    decode_tp: row.decode_tp,
    decode_ep: row.decode_ep,
    decode_dp_attention: row.decode_dp_attention,
    decode_num_workers: row.decode_num_workers,
    num_prefill_gpu: row.num_prefill_gpu,
    num_decode_gpu: row.num_decode_gpu,
    recipe_fingerprint: row.recipe_fingerprint,
    conc: row.conc,
    offload_mode: row.offload_mode,
    kv_offloading: row.kv_offloading,
    kv_offload_backend: row.kv_offload_backend,
    kv_offload_backend_version: row.kv_offload_backend_version,
    kv_p2p_transfer: row.kv_p2p_transfer,
    router_name: row.router_name,
    router_version: row.router_version,
    isl: row.isl,
    osl: row.osl,
    benchmark_type: row.benchmark_type,
    date: row.date,
    run_url: row.run_url,
    ...(!legacy && { server_counter_status: status, server_cache_available: cacheAvailable }),
    ...(identityMismatch ? { server_trace_identity_mismatch: 1 as const } : {}),
    ...(profileInvalid ? { server_profile_invalid: 1 as const } : {}),
    ...responseUsage(metrics),
    server_gpu_cache_hit_rate:
      cache && row.server_gpu_cache_hit_rate !== null
        ? Number(row.server_gpu_cache_hit_rate)
        : null,
    server_cpu_cache_hit_rate:
      cache && row.server_cpu_cache_hit_rate !== null
        ? Number(row.server_cpu_cache_hit_rate)
        : null,
    server_external_cache_hit_rate:
      !cache ||
      row.server_external_cache_hit_rate === null ||
      row.server_external_cache_hit_rate === undefined
        ? null
        : Number(row.server_external_cache_hit_rate),
    server_metrics_ingest_version: row.server_metrics_ingest_version ?? null,
    server_cache_incomplete: row.server_cache_incomplete ?? null,
    server_cache_hit_rate_source: cache ? (row.server_cache_hit_rate_source ?? null) : null,
    server_cache_tiers_verified: cache && row.server_cache_tiers_verified === 1 ? 1 : null,
  };
}

/** Both read paths lack the original ingest-only endpoint role hints. */
async function rebuildStaleSeries(
  sql: DbClient,
  replayId: number,
  row: Pick<
    RawMetaRow,
    'framework' | 'disagg' | 'client_prompt_tokens' | 'client_generation_tokens'
  >,
  writeBack = true,
): Promise<ChartSeries | null> {
  const data = await computeChartData(await readServerMetricsGz(sql, replayId), {
    framework: row.framework,
    disagg: row.disagg,
    clientPromptTokens: row.client_prompt_tokens ?? undefined,
    clientGenerationTokens: row.client_generation_tokens ?? undefined,
    requireAggregateRoles: true,
  });
  if (!data) return null;
  // Unresolved copies still have physical diagnostics, but replacing the
  // stored chart would defeat the backfill's decision to leave it intact.
  if (writeBack && !data.promptTokenTotals.mirrorsUnresolved)
    writeBackChartSeries(sql, replayId, data.series);
  return data.series;
}

/** Mirrors the evidence columns the metadata query derives from `br.metrics`. */
export function withTraceEvidence(row: RawMetaRow, metrics: Record<string, unknown>): RawMetaRow {
  const num = (key: string) => {
    const value = metrics[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  };
  const product = (mean: string) => {
    const a = num(mean);
    const n = num('total_requests_completed');
    return a === null || n === null ? null : a * n;
  };
  const source = metrics.server_cache_hit_rate_source;
  const pool = num('kv_cache_pool_tokens');
  return {
    ...row,
    server_evidence: metrics,
    server_gpu_cache_hit_rate: num('server_gpu_cache_hit_rate'),
    server_cpu_cache_hit_rate: num('server_cpu_cache_hit_rate'),
    server_external_cache_hit_rate: num('server_external_cache_hit_rate'),
    server_metrics_ingest_version: num('server_metrics_ingest_version'),
    server_cache_incomplete: num('server_cache_incomplete'),
    server_cache_hit_rate_source:
      source === undefined || source === null || source === '' ? null : String(source),
    server_cache_tiers_verified: num('server_cache_tiers_verified'),
    total_prompt_tokens: num('total_prompt_tokens'),
    client_prompt_tokens: product('mean_input_tokens'),
    client_generation_tokens: product('mean_output_tokens_actual'),
    kv_cache_pool_tokens: pool === null ? null : String(pool),
  };
}

export async function readTraceMetaRow(
  sql: DbClient,
  benchmarkResultId: number,
): Promise<RawMetaRow | undefined> {
  const rows = (await sql`
    select
      br.trace_replay_id,
      br.metrics as server_evidence,
      (atr.server_metrics_json_gz is not null) as has_blob,
      case when summary.is_current then encode(atr.chart_series_summary_gz, 'base64') end as summary_gz,
      atr.chart_series_summary_version as summary_version,
      case
        -- Rows written before the write-back cast fix can hold the series as a jsonb string, which
        -- the key-delete operator rejects. Treat them as stale so the blob recompute rewrites them.
        when summary.is_current or jsonb_typeof(atr.chart_series) is distinct from 'object' then null
        else atr.chart_series - 'metricSources'
      end as chart_series,
      case when summary.is_current then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object(
          'source', metric_source->'source',
          'kvCacheUsage', coalesce(metric_source->'kvCacheUsage', '[]'::jsonb),
          'kvCacheUsageByEngine', coalesce(
            metric_source->'kvCacheUsageByEngine',
            '[]'::jsonb
          )
        ))
        from jsonb_array_elements(
          coalesce(atr.chart_series->'metricSources', '[]'::jsonb)
        ) as metric_source
      ), '[]'::jsonb) end as metric_sources,
      br.id, c.hardware, c.framework, c.model, c.precision, c.spec_method,
      c.disagg, c.is_multinode,
      c.prefill_tp, c.prefill_ep, c.prefill_dp_attention, c.prefill_num_workers,
      c.decode_tp, c.decode_ep, c.decode_dp_attention, c.decode_num_workers,
      c.num_prefill_gpu, c.num_decode_gpu,
      br.recipe_fingerprint,
      br.conc, br.offload_mode, br.isl, br.osl, br.benchmark_type,
      br.date::text,
      case when wr.html_url is not null then wr.html_url || '/attempts/' || wr.run_attempt else null end as run_url,
      nullif(br.metrics ->> 'kv_offloading', '') as kv_offloading,
      nullif(br.metrics ->> 'kv_offload_backend', '') as kv_offload_backend,
      nullif(br.metrics ->> 'kv_offload_backend_version', '') as kv_offload_backend_version,
      nullif(br.metrics ->> 'kv_p2p_transfer', '') as kv_p2p_transfer,
      nullif(br.metrics ->> 'router_name', '') as router_name,
      nullif(br.metrics ->> 'router_version', '') as router_version,
      (br.metrics ->> 'server_gpu_cache_hit_rate')::numeric as server_gpu_cache_hit_rate,
      (br.metrics ->> 'server_cpu_cache_hit_rate')::numeric as server_cpu_cache_hit_rate,
      (br.metrics ->> 'server_external_cache_hit_rate')::numeric as server_external_cache_hit_rate,
      (br.metrics ->> 'server_metrics_ingest_version')::int as server_metrics_ingest_version,
      (br.metrics ->> 'server_cache_incomplete')::int as server_cache_incomplete,
      nullif(br.metrics ->> 'server_cache_hit_rate_source', '') as server_cache_hit_rate_source,
      (br.metrics ->> 'server_cache_tiers_verified')::int as server_cache_tiers_verified,
      (br.metrics ->> 'total_prompt_tokens')::float8 as total_prompt_tokens,
      (br.metrics ->> 'mean_input_tokens')::float8 *
        (br.metrics ->> 'total_requests_completed')::float8 as client_prompt_tokens,
      (br.metrics ->> 'mean_output_tokens_actual')::float8 *
        (br.metrics ->> 'total_requests_completed')::float8 as client_generation_tokens,
      (br.metrics ->> 'kv_cache_pool_tokens')::numeric as kv_cache_pool_tokens
    from benchmark_results br
    join configs c on c.id = br.config_id
    join workflow_runs wr on wr.id = br.workflow_run_id
    left join agentic_trace_replay atr on atr.id = br.trace_replay_id
      and br.metrics->'server_trace_identity_mismatch' is distinct from '1'::jsonb
      and (jsonb_typeof(br.metrics->'total_requests_completed') is distinct from 'number' or (
        br.metrics->'total_requests_completed' > '0'::jsonb and
        (br.metrics->>'mean_input_tokens' is not null or br.metrics->>'mean_output_tokens_actual' is not null)
      ))
      and (jsonb_typeof(br.metrics->'mean_input_tokens') is distinct from 'number' or br.metrics->'mean_input_tokens' > '0'::jsonb)
      and (jsonb_typeof(br.metrics->'mean_output_tokens_actual') is distinct from 'number' or br.metrics->'mean_output_tokens_actual' > '0'::jsonb)
    cross join lateral (
      select coalesce(
        atr.chart_series_summary_version in (
          ${CHART_SERIES_SUMMARY_VERSION}, ${LEGACY_CHART_SERIES_SUMMARY_VERSION},
          2001, 2301, 2401, 2402, 2502
        )
          and octet_length(atr.chart_series_summary_gz) <= ${INLINE_SUMMARY_BYTES},
        false
      ) as is_current
    ) summary
    where br.id = ${benchmarkResultId}
  `) as unknown as RawMetaRow[];
  return rows[0];
}

// Completed response records belong to the linked replay, not to the
// optional server export. Never manufacture a chart from those totals
// or decode a blocked replay, even for a diagnostic.
function withheld(row: RawMetaRow, meta: PointMeta) {
  const responseOnly =
    !row.has_blob && row.trace_replay_id !== null && meta.server_response_requests !== undefined;
  return (
    meta.server_trace_identity_mismatch === 1 || meta.server_profile_invalid === 1 || responseOnly
  );
}

export function traceChartNeeded(row: RawMetaRow): boolean {
  return !withheld(row, buildMeta(row)) && row.has_blob && row.trace_replay_id !== null;
}

export interface TraceChart {
  summary: ChartSeriesSummary;
  workers: MetricSourceSeries[];
  /** v20 charts predate log redaction and expose ordinal worker selectors only. */
  anonymous: boolean;
}

export async function readTraceChart(
  sql: DbClient,
  row: RawMetaRow,
  writeBack = true,
): Promise<TraceChart | null> {
  const replayId = row.trace_replay_id!;
  const summary = row.summary_gz
    ? decodeChartSeriesSummary(Buffer.from(row.summary_gz, 'base64'))
    : row.chart_series && readableChart(Number(row.chart_series.version))
      ? summarizeChartSeries(row.chart_series, row.metric_sources)
      : null;
  if (summary) {
    const needsWorkers =
      row.disagg && !('serviceRates' in summary) && summary.metricSources.length > 0;
    return {
      summary,
      workers: needsWorkers ? await readWorkerSeries(sql, replayId) : [],
      anonymous: row.summary_gz ? row.summary_version === 2001 : row.chart_series?.version === 20,
    };
  }

  // Slow path only: fetch the large raw blob after establishing that the
  // pre-computed series is missing or stale. Disaggregated blobs can be tens
  // of MB compressed, so selecting this in the metadata query defeats the
  // fast path even when chart_series is current.
  const series = await rebuildStaleSeries(sql, replayId, row, writeBack);
  if (!series) return null;
  return {
    summary: summarizeChartSeries(series, series.metricSources),
    workers: series.metricSources,
    anonymous: false,
  };
}

export async function getTraceServerMetrics(
  sql: DbClient,
  benchmarkResultId: number,
): Promise<TraceServerMetrics | null> {
  const row = await readTraceMetaRow(sql, benchmarkResultId);
  if (!row) return null;
  return serveTraceServerMetrics(
    row,
    traceChartNeeded(row) ? await readTraceChart(sql, row) : null,
  );
}

/** The route's projection of one stored point and its chart. */
export function serveTraceServerMetrics(
  row: RawMetaRow,
  traceChart: TraceChart | null,
): TraceServerMetrics | null {
  const meta = buildMeta(row);
  if (withheld(row, meta)) {
    return {
      meta,
      scope: meta.disagg ? 'pooled' : 'aggregate',
      startNs: 0,
      endNs: 0,
      durationS: 0,
      timeslicesCount: 0,
      kvCachePoolTokens: null,
      kvCacheUsage: [],
      hostKvCacheUsage: [],
      kvCacheUsageByEngine: [],
      queueDepth: [],
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitsTps: [],
      prefixCacheHitRate: [],
      promptTokensBySource: {},
      metricSources: [],
    };
  }
  if (!row.has_blob || row.trace_replay_id === null || !traceChart) return null;
  const { total_generation_tokens, duration_seconds } = row.server_evidence ?? {};
  const legacy = meta.server_counter_status === undefined;
  const coverage = {
    ...meta,
    legacy,
    // An old headline may include both legs. Check the scoped chart against
    // independent client counts when available, never against that doubled sum.
    total_prompt_tokens: legacy
      ? (row.client_prompt_tokens ?? row.total_prompt_tokens)
      : row.total_prompt_tokens,
    total_generation_tokens:
      legacy && typeof row.client_generation_tokens === 'number'
        ? row.client_generation_tokens
        : typeof total_generation_tokens === 'number'
          ? total_generation_tokens
          : null,
    duration_seconds: typeof duration_seconds === 'number' ? duration_seconds : null,
    clientPromptTokens: row.client_prompt_tokens,
    clientGenerationTokens: row.client_generation_tokens,
  };
  const kvCachePoolTokens = publicKvPool(meta.framework, meta.disagg, {
    kv_cache_pool_tokens: Number(row.kv_cache_pool_tokens),
    kv_cache_pool_decode_tokens: row.server_evidence?.kv_cache_pool_decode_tokens,
  });
  const response = (
    stored: ChartSeriesSummary,
    workers: MetricSourceSeries[],
  ): TraceServerMetrics => {
    const { prefixOmissions, ...chart } = projectTraceServerMetrics(stored, workers, coverage);
    const partial =
      chart.scope === 'aggregate' &&
      meta.server_counter_status === 'verified' &&
      (stored.prefillTps.length > 0 || stored.decodeTps.length > 0) &&
      chart.prefillTps.length === 0 &&
      chart.decodeTps.length === 0;
    return {
      meta: { ...meta, ...prefixOmissions, ...(partial ? { server_partial_capture: 1 } : {}) },
      kvCachePoolTokens,
      ...chart,
    };
  };

  const view = response(traceChart.summary, traceChart.workers);
  if (traceChart.anonymous) {
    view.kvCacheUsageByEngine = anonymousEngines(view.kvCacheUsageByEngine);
    const positions = new Map(
      traceChart.summary.metricSources.map(({ source }, i) => [source.id, i + 1]),
    );
    view.metricSources = view.metricSources.flatMap(({ source }) => {
      const position = positions.get(source.id);
      const id = isDiagnosticTotal(source.id) ? source.id : position ? `worker:${position}` : null;
      return id ? [{ source: anonymousWorker(source.role, id) }] : [];
    });
  }
  return view;
}

interface RawMetricSourceRow {
  server_evidence: Record<string, unknown>;
  client_prompt_tokens: number | null;
  client_generation_tokens: number | null;
  trace_replay_id: number | null;
  has_blob: boolean;
  chart_series_version: number | null;
  framework: string;
  disagg: boolean;
  metric_source: MetricSourceSeries | null;
}

/** Fetch one source's full series only after the user selects it. */
export async function getTraceServerMetricSource(
  sql: DbClient,
  benchmarkResultId: number,
  sourceId: string,
): Promise<MetricSourceSeries | null> {
  const diagnostic = isDiagnosticTotal(sourceId);
  const rows = (await sql`
    select
      br.trace_replay_id,
      br.metrics as server_evidence,
      (atr.server_metrics_json_gz is not null) as has_blob,
      (atr.chart_series->>'version')::int as chart_series_version,
      c.framework,
      c.disagg,
      (br.metrics ->> 'mean_input_tokens')::float8 *
        (br.metrics ->> 'total_requests_completed')::float8 as client_prompt_tokens,
      (br.metrics ->> 'mean_output_tokens_actual')::float8 *
        (br.metrics ->> 'total_requests_completed')::float8 as client_generation_tokens,
      case when not ${diagnostic} then (
        select metric_source
        from jsonb_array_elements(atr.chart_series->'metricSources') with ordinality as entries(metric_source, position)
        where case when atr.chart_series->>'version' = '20' then 'worker:' || position
          else metric_source->'source'->>'id' end = ${sourceId}
        limit 1
      ) end as metric_source
    from benchmark_results br
    join configs c on c.id = br.config_id
    left join agentic_trace_replay atr on atr.id = br.trace_replay_id
      and br.metrics->'server_trace_identity_mismatch' is distinct from '1'::jsonb
      and (jsonb_typeof(br.metrics->'total_requests_completed') is distinct from 'number' or (
        br.metrics->'total_requests_completed' > '0'::jsonb and
        (br.metrics->>'mean_input_tokens' is not null or br.metrics->>'mean_output_tokens_actual' is not null)
      ))
      and (jsonb_typeof(br.metrics->'mean_input_tokens') is distinct from 'number' or br.metrics->'mean_input_tokens' > '0'::jsonb)
      and (jsonb_typeof(br.metrics->'mean_output_tokens_actual') is distinct from 'number' or br.metrics->'mean_output_tokens_actual' > '0'::jsonb)
    where br.id = ${benchmarkResultId}
  `) as unknown as RawMetricSourceRow[];
  const row = rows[0];
  if (
    !row ||
    row.server_evidence?.server_trace_identity_mismatch === 1 ||
    invalidPopulation(row.server_evidence ?? {}) ||
    !row.has_blob ||
    row.trace_replay_id === null
  )
    return null;

  const metrics = row.server_evidence ?? {};
  const cacheAvailable = isLegacyAgentxRead(metrics) || agentxEvidence(metrics).cacheAvailable;
  // A source selector requests physical work, including transfers. It
  // cannot independently validate a rejected cache measurement.
  const physical = (source: MetricSourceSeries | null) => {
    if (!source) return null;
    if (cacheAvailable) return filterPrefixSamples(source).series;
    if (!source.prefixCacheHitRate && !source.prefixCacheHitsTps && !source.promptTokensBySource)
      return source;
    return { ...source, prefixCacheHitRate: [], prefixCacheHitsTps: [], promptTokensBySource: {} };
  };
  if (readableChart(row.chart_series_version)) {
    if (row.chart_series_version === 20 && row.metric_source && !diagnostic) {
      return physical({
        ...row.metric_source,
        source: anonymousWorker(row.metric_source.source.role, sourceId),
        kvCacheUsageByEngine: anonymousEngines(row.metric_source.kvCacheUsageByEngine),
      });
    }
    if (!diagnostic) return physical(row.metric_source);
    return physical(
      projectMetricSource(await readWorkerSeries(sql, row.trace_replay_id, true), sourceId),
    );
  }

  const series = await rebuildStaleSeries(sql, row.trace_replay_id, row);
  if (!series) return null;
  return physical(projectMetricSource(series.metricSources, sourceId));
}
