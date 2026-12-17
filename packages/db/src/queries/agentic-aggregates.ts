/**
 * Per-id aggregate stats for the "Aggregates across configs" view on the
 * agentic detail page. Each id contributes one summary number per metric per
 * percentile so the frontend can plot how each metric varies across the
 * SKU's parallelism + concurrency configs.
 *
 * Sources:
 *  - `profile_export.jsonl` → ISL / OSL per request (filtered to profiling phase)
 *  - `server_metrics_json` → time-series of KV cache utilization +
 *     prefix-cache hit rate per scrape interval
 *
 * Returns mean/p50/p75/p90/p99 per metric. Nulls when the blob is missing
 * or has no usable samples — frontend treats those as "no data".
 */

import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

import { chain } from 'stream-chain';

import { parser } from 'stream-json';
import { pick } from 'stream-json/filters/pick.js';
import { streamObject } from 'stream-json/streamers/stream-object.js';

import { gunzipJsonWithinLimit } from '../etl/gzip-json-stream';
import { clientCoverage } from '../etl/agentx-coverage';
import { aggregateMirrorCheck, scopeChartSources } from '../etl/chart-source-scope';
import { CHART_METRIC_KEYS } from '../etl/compute-chart-series';
import type { ServerMetricsContext } from '../etl/server-metrics-adapters';
import { agentxEvidence, invalidPopulation, isLegacyAgentxRead } from '../agentx-evidence';
import type { DbClient } from '../connection.js';
import { readServerMetricsGz } from '../lib/server-metrics-storage';
import { computeStoredProfileDistributions } from './derived-agentic-metrics';
import {
  LEGACY_STATS_VERSION,
  readableStatsVersion,
  percentilesOf,
  sequenceLengthSketches,
  STATS_VERSION,
  writeBackTraceReplayJsonb,
  type MetricPercentiles,
  type SequenceLengthSketches,
} from './agentic-shared';

// STATS_VERSION, the profile extractor `extractIslOsl`, and the percentile
// math + envelope reader all live in agentic-shared.ts (the cycle-free leaf).
// Re-exported here because etl/compute-aggregate-stats and the API layer
// import them from this module.
export {
  extractIslOsl,
  percentilesOf,
  sequenceLengthSketches,
  STATS_VERSION,
  type MetricPercentiles,
  type SequenceLengthSketches,
} from './agentic-shared';

export interface AgenticAggregate {
  id: number;
  serverChartWindow?: {
    startNs: number;
    endNs: number;
    missingEndSeconds?: number;
    kvCacheUtil?: true;
    prefixCacheHitRate?: true;
  };
  isl: MetricPercentiles | null;
  osl: MetricPercentiles | null;
  kvCacheUtil: MetricPercentiles | null;
  prefixCacheHitRate: MetricPercentiles | null;
}

export type AgenticAggregateMap = Record<number, AgenticAggregate>;

/**
 * `profile_export_jsonl_gz` is small (~1-3 MB) so we can batch many per
 * round-trip. `server_metrics_json_gz` can reach hundreds of MB, so it is read
 * one trace at a time in bounded slices.
 */
const PROFILE_CHUNK_SIZE = 8;

interface TimeSlice {
  start_ns?: number;
  end_ns?: number;
  avg?: number;
  rate?: number;
  count?: number;
  sum?: number;
}
interface Series {
  endpoint_url?: string;
  labels?: Record<string, string>;
  timeslices?: TimeSlice[];
}
interface MetricMeta {
  series?: Series[];
}
interface MetricsJson {
  metrics?: Record<string, MetricMeta>;
}

/**
 * Aggregate a per-timeslice field across all series of a metric, indexed by
 * the timeslice's `start_ns`. vllm reports one series per engine on
 * multi-engine DP/PP deployments, so we sum (or average) across engines to
 * get the cluster-wide value at each timeslice.
 *
 * `field` selects which numeric field on a timeslice to read (`avg` for
 * gauges, `rate` for counter deltas). `combine` controls cross-engine math:
 * 'sum' for running/waiting/throughput counters where the cluster total is
 * the sum; 'avg' for KV cache utilization, which is bounded [0, 1] per
 * engine and should be averaged across engines for the cluster view.
 */
function aggregateSeriesByStart(
  metricSeries: readonly Series[] | undefined,
  field: 'avg' | 'rate',
  combine: 'sum' | 'avg',
): Map<number, number> {
  const sums = new Map<number, number>();
  const counts = new Map<number, number>();
  for (const s of metricSeries ?? []) {
    for (const ts of s.timeslices ?? []) {
      if (typeof ts.start_ns !== 'number') continue;
      const v = ts[field];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      sums.set(ts.start_ns, (sums.get(ts.start_ns) ?? 0) + v);
      counts.set(ts.start_ns, (counts.get(ts.start_ns) ?? 0) + 1);
    }
  }
  if (combine === 'sum') return sums;
  const out = new Map<number, number>();
  for (const [t, s] of sums) out.set(t, s / (counts.get(t) ?? 1));
  return out;
}

/** TokenSpeed counters, exported with or without Prometheus' `_total` suffix. */
const TOKENSPEED_DEVICE_HIT_COUNTERS = [
  'tokenspeed:prefix_device_hit_tokens',
  'tokenspeed:prefix_device_hit_tokens_total',
];
/** Prefix hits are counted at admission, against the prompt tokens of admitted requests. */
const TOKENSPEED_ADMITTED_COUNTERS = [
  'tokenspeed:prefix_prompt_tokens',
  'tokenspeed:prefix_prompt_tokens_total',
];
/** Exported by the decode side of a prefill/decode-disaggregated deployment only. */
const TOKENSPEED_DECODE_ADMISSION_COUNTERS = [
  'tokenspeed:decode_prefix_prompt_tokens',
  'tokenspeed:decode_prefix_prompt_tokens_total',
];
export const TOKENSPEED_AGGREGATE_METRIC_KEYS = [
  'tokenspeed:kv_cache_usage_perc',
  ...TOKENSPEED_DEVICE_HIT_COUNTERS,
  ...TOKENSPEED_ADMITTED_COUNTERS,
  ...TOKENSPEED_DECODE_ADMISSION_COUNTERS,
];

/**
 * Parse the server_metrics_json → time-series arrays for KV cache util and
 * prefix cache hit rate (per-interval, computed from the prometheus
 * counters the same way trace-server-metrics does it).
 *
 * Aggregates across all engine series so multi-engine DP/PP deployments are
 * counted correctly (previously we only read engine 0).
 */
/** First metric whose series array is non-empty; supports vllm/sglang fallback. */
function pickFirstNonEmpty(
  metrics: Record<string, MetricMeta>,
  ...names: string[]
): Series[] | undefined {
  for (const name of names) {
    const s = metrics[name]?.series;
    if (s && s.length > 0) return s;
  }
  return undefined;
}

export function extractServerMetricSamples(json: string): {
  kvCacheUtil: number[];
  prefixCacheHitRate: number[];
  needsScope?: true;
} {
  const parsed = JSON.parse(json) as MetricsJson;
  return samplesFromMetrics(parsed.metrics ?? {});
}

function samplesFromMetrics(
  raw: Record<string, MetricMeta>,
  context?: ServerMetricsContext,
): ReturnType<typeof extractServerMetricSamples> {
  // KV cache util — per-engine gauge in [0, 1]. Average across engines so the
  // value stays a percentage; summing would give meaningless 0..N.
  const kvSeriesAll = pickFirstNonEmpty(
    raw,
    'vllm:kv_cache_usage_perc',
    'vllm:gpu_cache_usage_perc',
    'sglang:token_usage',
    'atom:kv_cache_usage_ratio',
    'trtllm_kv_cache_utilization',
    'tokenspeed:kv_cache_usage_perc',
  );
  const kvCacheUtil = [...aggregateSeriesByStart(kvSeriesAll, 'avg', 'avg').values()];
  // A legacy read cannot resolve copied ports. Keep the gauges but let
  // the profiling-aware backfill repair the missing prefix measurement.
  if (aggregateMirrorCheck(raw)) return { kvCacheUtil, prefixCacheHitRate: [], needsScope: true };
  // Stale aggregate reads can lack the ingest-only router hints.
  // Use the same endpoint selection as chart repair, even for engines
  // whose copies do not share a worker ID or expose both token axes.
  const scoped = context ? scopeChartSources(raw, context) : undefined;
  if (scoped?.mirrorCheck === 'unresolved' || scoped?.cacheHeld)
    return { kvCacheUtil, prefixCacheHitRate: [], needsScope: true };
  const metrics = scoped?.metrics ?? raw;

  // Prefix cache hit rate per interval = Σhits.rate / Σqueries.rate across
  // all engines. Sum first, then divide. SGLang names: cached_tokens / prompt_tokens.
  const hitsAll = pickFirstNonEmpty(
    metrics,
    'vllm:prefix_cache_hits',
    'vllm:gpu_prefix_cache_hits',
    'sglang:cached_tokens',
    'atom:prefix_cache_cached_tokens',
    'trtllm_prompt_cached_tokens',
    'trtllm_prompt_cached_tokens_total',
    ...TOKENSPEED_DEVICE_HIT_COUNTERS,
  );
  const queriesAll = pickFirstNonEmpty(
    metrics,
    'vllm:prefix_cache_queries',
    'vllm:gpu_prefix_cache_queries',
    'vllm:prompt_tokens',
    'sglang:prompt_tokens',
    'atom:prefix_cache_full_tokens',
    'trtllm_prompt_tokens',
    'trtllm_prompt_tokens_total',
    ...TOKENSPEED_ADMITTED_COUNTERS,
  );
  // A disaggregated TokenSpeed decode engine reports the transferred prompt again.
  const tokenspeedDecode = new Set(
    pickFirstNonEmpty(metrics, ...TOKENSPEED_DECODE_ADMISSION_COUNTERS)?.map((s) => s.endpoint_url),
  );
  const servesPrefill = (s: Series): boolean =>
    s.endpoint_url === undefined || !tokenspeedDecode.has(s.endpoint_url);
  const hitsByT = aggregateSeriesByStart(hitsAll?.filter(servesPrefill), 'rate', 'sum');
  const qByT = aggregateSeriesByStart(queriesAll?.filter(servesPrefill), 'rate', 'sum');
  const prefixCacheHitRate: number[] = [];
  for (const [t, h] of hitsByT) {
    const q = qByT.get(t);
    if (q !== undefined && q > 0) prefixCacheHitRate.push(h / q);
  }
  if (prefixCacheHitRate.length === 0) {
    const directRate = aggregateSeriesByStart(
      pickFirstNonEmpty(metrics, 'trtllm_kv_cache_hit_rate', 'atom:prefix_cache_hit_ratio'),
      'avg',
      'avg',
    );
    prefixCacheHitRate.push(...directRate.values());
  }

  return { kvCacheUtil, prefixCacheHitRate };
}

/** Metrics our aggregates pipeline cares about. Anything else in the blob is skipped. */
const TARGET_METRIC_KEYS = new Set([
  // Role markers must survive the streaming path too.
  ...CHART_METRIC_KEYS,
  'vllm:gpu_prefix_cache_hits',
  'vllm:gpu_prefix_cache_queries',
]);

/**
 * Stream-parse the gzipped server_metrics_json and collect ONLY the metrics
 * we need. Avoids the Node 512 MB string cap that JSON.parse hits on
 * server_metrics blobs from high-conc TP+EP runs (which can decompress to
 * >500 MB because vllm dumps `cache_config_info` every scrape interval).
 *
 * Pipeline: Buffer → gunzip → JSON parser → Pick('metrics') →
 * StreamObject (one metric per chunk) → keep only the keys we care about.
 *
 * Returns the same `{ kvCacheUtil, prefixCacheHitRate }` shape as the
 * synchronous fast path so callers can use either interchangeably.
 */
async function streamExtractServerMetricSamples(
  buffer: Buffer,
  context?: ServerMetricsContext,
): Promise<ReturnType<typeof extractServerMetricSamples>> {
  const collected: Record<string, MetricMeta> = {};
  // stream-json's TypeScript types don't compose cleanly with node:stream's
  // pipeline() generic, and several `.pipe()`/event APIs are typed loosely —
  // cast to any for this local pipe chain. It works at runtime.
  // stream-json composes transforms via stream-chain. `pick`/`streamObject`
  // each return a Transform when called; `chain([...])` wires them.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const pipeline = chain([
    Readable.from(buffer),
    createGunzip(),
    parser(),
    pick({ filter: 'metrics' }),
    streamObject(),
  ]);
  await new Promise<void>((resolve, reject) => {
    (pipeline as any).on('data', (chunk: unknown) => {
      const { key, value } = chunk as { key: string; value: MetricMeta };
      if (TARGET_METRIC_KEYS.has(key)) collected[key] = value;
    });
    (pipeline as any).on('end', resolve);
    (pipeline as any).on('error', reject);
  });
  /* eslint-enable @typescript-eslint/no-explicit-any */
  return samplesFromMetrics(collected, context);
}

export function getAgenticAggregates(
  sql: DbClient,
  benchmarkResultIds: number[],
): Promise<AgenticAggregateMap> {
  return readAgenticAggregates(sql, benchmarkResultIds, true);
}

/** Metadata-only parity check. Never parse blobs or self-heal stale rows. */
export function getCachedAgenticAggregates(
  sql: DbClient,
  benchmarkResultIds: number[],
): Promise<AgenticAggregateMap> {
  return readAgenticAggregates(sql, benchmarkResultIds, false);
}

// Fast path: read the pre-computed `aggregate_stats` JSONB written by the
// ingest pipeline (and back-filled by `backfill-aggregate-stats.ts`). One
// round-trip pulls everything we need for every requested id with no blob
// decompression, so the slow blob-parsing fallback only runs for ids
// whose stats are missing or were produced by an older `STATS_VERSION`.
export async function readAggregateStatsRows(
  sql: DbClient,
  benchmarkResultIds: number[],
): Promise<AggregateStatsRow[]> {
  return (await sql`
    select
      br.id as benchmark_result_id,
      atr.id as trace_replay_id,
      c.framework, c.disagg, br.metrics,
      atr.aggregate_stats->'trtCachePairVerified' as trt_cache_pair_verified,
      atr.aggregate_stats->'serverChartWindow' as server_chart_window,
      atr.aggregate_stats->'serverPrefixScope' as server_prefix_scope,
      atr.aggregate_stats->'chartPrefixCacheHitRate' as chart_prefix_cache_hit_rate,
      atr.aggregate_stats->'version' as version,
      atr.aggregate_stats->'isl' as isl,
      atr.aggregate_stats->'osl' as osl,
      atr.aggregate_stats->'kvCacheUtil' as kv_cache_util,
      atr.aggregate_stats->'prefixCacheHitRate' as prefix_cache_hit_rate
    from benchmark_results br
    join agentic_trace_replay atr on atr.id = br.trace_replay_id
    left join configs c on c.id = br.config_id
    where br.id = any(${benchmarkResultIds}::bigint[])
  `) as unknown as AggregateStatsRow[];
}

/** The `aggregate_stats` key behind each stats column selected above. */
export const AGGREGATE_STATS_COLUMNS = {
  trtCachePairVerified: 'trt_cache_pair_verified',
  serverChartWindow: 'server_chart_window',
  serverPrefixScope: 'server_prefix_scope',
  chartPrefixCacheHitRate: 'chart_prefix_cache_hit_rate',
  version: 'version',
  isl: 'isl',
  osl: 'osl',
  kvCacheUtil: 'kv_cache_util',
  prefixCacheHitRate: 'prefix_cache_hit_rate',
} as const satisfies Record<string, keyof AggregateStatsRow>;

export interface AggregateFallback {
  allowPrefix: boolean;
  context?: ServerMetricsContext;
}

/** The stored-stats read of one row. A stale bundle needs the blob fallback. */
export function projectStoredAggregate(row: AggregateStatsRow): {
  aggregate: AgenticAggregate;
  fallback?: AggregateFallback;
} {
  const agg = blankAggregate(Number(row.benchmark_result_id));
  // A bad link or empty run invalidates the entire trace. Never schedule
  // a fallback against a replay that cannot represent the benchmark.
  if (row.metrics?.server_trace_identity_mismatch === 1 || invalidPopulation(row.metrics ?? {}))
    return { aggregate: agg };
  const evidence = agentxEvidence(row.metrics ?? {});
  const cacheAvailable = evidence.status === 'verified' && evidence.cacheAvailable;
  const trtPd = row.disagg && /trt/i.test(row.framework ?? '');
  if (readableStatsVersion(Number(row.version))) {
    const legacy = isLegacyAgentxRead(row.metrics ?? {});
    agg.isl = row.isl ?? null;
    agg.osl = row.osl ?? null;
    agg.kvCacheUtil = row.kv_cache_util ?? null;
    // Earlier TRT P/D bundles dropped impossible hit windows, biasing
    // the surviving rates. A fresh chart or CSV cannot verify this bundle.
    const scoped =
      !row.disagg ||
      row.server_prefix_scope === 'service' ||
      row.server_prefix_scope === 'frontend';
    const window = row.server_chart_window;
    const validWindow =
      window &&
      Number.isFinite(window.startNs) &&
      Number.isFinite(window.endNs) &&
      window.startNs > 0 &&
      window.endNs > window.startNs;
    // Unmarked v10 rows retain their historical read until replay. A
    // rebuild alone does not add evidence markers, but v11 split rates
    // must identify the contributing service even on unmarked points.
    if (
      (legacy && Number(row.version) === LEGACY_STATS_VERSION) ||
      ((legacy || cacheAvailable) && scoped && (!trtPd || row.trt_cache_pair_verified === true))
    ) {
      agg.prefixCacheHitRate =
        row.disagg && row.chart_prefix_cache_hit_rate
          ? validWindow && window.prefixCacheHitRate === true
            ? row.chart_prefix_cache_hit_rate
            : null
          : (row.prefix_cache_hit_rate ?? null);
    }
    if (validWindow) {
      const kv = agg.kvCacheUtil && window.kvCacheUtil === true;
      const prefix = agg.prefixCacheHitRate && window.prefixCacheHitRate === true;
      if (kv || prefix)
        agg.serverChartWindow = {
          startNs: window.startNs,
          endNs: window.endNs,
          ...(typeof window.missingEndSeconds === 'number' &&
            Number.isFinite(window.missingEndSeconds) &&
            window.missingEndSeconds > 0 && { missingEndSeconds: window.missingEndSeconds }),
          ...(kv && { kvCacheUtil: true }),
          ...(prefix && { prefixCacheHitRate: true }),
        };
    }
    return { aggregate: agg };
  }
  // No stats or a stale version. The caller's blob-parse fallback still
  // surfaces data. Backfill should drain these.
  return {
    aggregate: agg,
    fallback: {
      allowPrefix: cacheAvailable && !row.disagg,
      context: row.disagg
        ? undefined
        : {
            framework: row.framework,
            requireAggregateRoles: true,
            ...clientCoverage(row.metrics ?? {}, (row.metrics ?? {}) as Record<string, number>),
          },
    },
  };
}

export interface FallbackServerStats {
  /** Absent when the blob could not be parsed or scoped. */
  stats?: Pick<AgenticAggregate, 'kvCacheUtil' | 'prefixCacheHitRate'>;
  leaveStale: boolean;
}

/** Server-derived fallback stats for one stale bundle. Null without a blob. */
export async function fallbackServerStats(
  sql: DbClient,
  traceReplayId: number,
  { allowPrefix, context }: AggregateFallback,
): Promise<FallbackServerStats | null> {
  const blob = await readServerMetricsGz(sql, traceReplayId);
  if (!blob) return null;
  let parsed: ReturnType<typeof extractServerMetricSamples>;
  try {
    const json = gunzipJsonWithinLimit(blob);
    parsed =
      json === null
        ? await streamExtractServerMetricSamples(blob, context)
        : samplesFromMetrics((JSON.parse(json) as MetricsJson).metrics ?? {}, context);
  } catch {
    // A parse or scope failure cannot justify stamping a profile-only bundle.
    return { leaveStale: true };
  }
  return {
    stats: {
      kvCacheUtil: percentilesOf(parsed.kvCacheUtil),
      // The legacy fallback has neither role scope nor paired-window proof.
      prefixCacheHitRate: allowPrefix ? percentilesOf(parsed.prefixCacheHitRate) : null,
    },
    // Evidence is per benchmark. A policy-masked null must not erase
    // observations for another benchmark linked to the same trace.
    leaveStale: Boolean(
      parsed.needsScope || (!allowPrefix && parsed.prefixCacheHitRate.length > 0),
    ),
  };
}

async function readAgenticAggregates(
  sql: DbClient,
  benchmarkResultIds: number[],
  allowFallback: boolean,
): Promise<AgenticAggregateMap> {
  if (benchmarkResultIds.length === 0) return {};

  const result: AgenticAggregateMap = {};
  const statsRows = await readAggregateStatsRows(sql, benchmarkResultIds);

  const idsNeedingProfile: number[] = [];
  const idsNeedingServer: ({ id: number; traceReplayId: number } & AggregateFallback)[] = [];
  const leaveStale = new Set<number>();
  for (const row of statsRows) {
    const id = Number(row.benchmark_result_id);
    const { aggregate, fallback } = projectStoredAggregate(row);
    if (fallback && allowFallback) {
      idsNeedingProfile.push(id);
      // Only full ingest/backfill can verify P/D service scope.
      // Version-stamping a fallback null would block that repair.
      if (row.disagg) leaveStale.add(Number(row.trace_replay_id));
      idsNeedingServer.push({ id, traceReplayId: Number(row.trace_replay_id), ...fallback });
    }
    result[id] = aggregate;
  }
  // Also fall back for ids that didn't return a row at all (no trace_replay
  // link) — keep the caller contract: every id we know about lands in the map.
  for (const id of benchmarkResultIds) {
    if (!(id in result)) result[id] = blankAggregate(id);
  }

  if (idsNeedingProfile.length === 0 && idsNeedingServer.length === 0) {
    return result;
  }

  // Accumulate a complete, version-stamped `aggregate_stats` bundle per id as
  // the two passes recompute it, so we can self-heal the shared JSONB column
  // afterward (see the write-back loop below). Only ids whose profile blob
  // parsed cleanly get an entry — a null/malformed blob must never overwrite
  // good stored data.
  const pendingById = new Map<number, { traceReplayId: number; stats: FullAggregateStats }>();

  // ── Fallback Pass 1: profile metadata batches, then bounded profile reads. ──
  for (let i = 0; i < idsNeedingProfile.length; i += PROFILE_CHUNK_SIZE) {
    const chunk = idsNeedingProfile.slice(i, i + PROFILE_CHUNK_SIZE);
    const rows = (await sql`
      select
        br.id as benchmark_result_id,
        atr.id as trace_replay_id,
        (atr.profile_export_jsonl_gz is not null or atr.profile_export_chunk_count > 0) as has_profile
      from benchmark_results br
      join agentic_trace_replay atr on atr.id = br.trace_replay_id
      where br.id = any(${chunk}::bigint[])
    `) as {
      benchmark_result_id: number;
      trace_replay_id: number;
      has_profile: boolean;
    }[];
    for (const row of rows) {
      const id = Number(row.benchmark_result_id);
      result[id] ??= blankAggregate(id);
      if (row.has_profile) {
        try {
          const { isl, osl, e2el_per_osl } = await computeStoredProfileDistributions(
            sql,
            Number(row.trace_replay_id),
          );
          const islPct = percentilesOf(isl);
          const oslPct = percentilesOf(osl);
          result[id].isl = islPct;
          result[id].osl = oslPct;
          // Recompute every profile-derived field from this same JSONL so the
          // self-healed bundle is complete at the new version. Server-derived
          // fields are filled in Pass 2 (or stay null without a server blob).
          pendingById.set(id, {
            traceReplayId: Number(row.trace_replay_id),
            stats: {
              version: STATS_VERSION,
              isl: islPct,
              osl: oslPct,
              kvCacheUtil: null,
              prefixCacheHitRate: null,
              e2elPerOsl: e2el_per_osl,
              sequenceLengths: sequenceLengthSketches(isl, osl),
            },
          });
        } catch {
          // ignore malformed blob
        }
      }
    }
  }
  // ── Fallback Pass 2: server_metrics blobs (huge; one at a time). ───────
  // Serial to avoid OOM on the decompressed JSON of a high-conc TP+EP row
  // (>500 MB raw). The aggregator is fronted by a blob cache, so the slow
  // path runs at most once per sibling set.
  for (const { id, traceReplayId, ...fallback } of idsNeedingServer) {
    result[id] ??= blankAggregate(id);
    const server = await fallbackServerStats(sql, traceReplayId, fallback);
    if (!server) continue;
    if (server.leaveStale) leaveStale.add(traceReplayId);
    if (!server.stats) continue;
    Object.assign(result[id], server.stats);
    const pending = pendingById.get(id);
    if (pending) Object.assign(pending.stats, server.stats);
  }

  // Self-heal the shared `aggregate_stats` column: persist the freshly
  // recomputed, version-stamped bundle so the next request (this route AND the
  // derived-agentic-metrics route, which read the same column) takes the fast
  // path instead of re-decompressing these blobs. Only ids whose profile blob
  // parsed cleanly are in `pendingById`, so a null/malformed recompute never
  // clobbers good data. Fire-and-forget, best-effort (no-ops on a read-only
  // replica) — never delays or fails the response.
  for (const { traceReplayId, stats } of pendingById.values()) {
    if (leaveStale.has(traceReplayId)) continue;
    writeBackTraceReplayJsonb(sql, 'aggregate_stats', traceReplayId, stats);
  }

  return result;
}

export interface AggregateStatsRow {
  benchmark_result_id: number;
  trace_replay_id: number;
  framework: string | null;
  disagg: boolean | null;
  metrics: Record<string, unknown> | null;
  trt_cache_pair_verified: unknown;
  server_chart_window?: AgenticAggregate['serverChartWindow'];
  server_prefix_scope: unknown;
  chart_prefix_cache_hit_rate?: MetricPercentiles | null;
  version: unknown;
  isl: MetricPercentiles | null;
  osl: MetricPercentiles | null;
  kv_cache_util: MetricPercentiles | null;
  prefix_cache_hit_rate: MetricPercentiles | null;
}

/**
 * The complete `aggregate_stats` bundle we write back on the fallback path.
 * Mirrors `AggregateStats` in etl/compute-aggregate-stats.ts (kept local to
 * avoid an import cycle with that module, which depends on this one).
 */
interface FullAggregateStats {
  version: number;
  isl: MetricPercentiles | null;
  osl: MetricPercentiles | null;
  kvCacheUtil: MetricPercentiles | null;
  prefixCacheHitRate: MetricPercentiles | null;
  e2elPerOsl: MetricPercentiles | null;
  sequenceLengths: SequenceLengthSketches;
}

function blankAggregate(id: number): AgenticAggregate {
  return { id, isl: null, osl: null, kvCacheUtil: null, prefixCacheHitRate: null };
}
