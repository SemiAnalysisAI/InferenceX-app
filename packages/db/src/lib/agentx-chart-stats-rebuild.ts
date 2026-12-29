import type { TransactionSql } from 'postgres';

import { invalidPopulation } from '../agentx-evidence';
import type { DbClient } from '../connection';
import { clientCoverage } from '../etl/agentx-coverage';
import {
  CHART_SERIES_SUMMARY_VERSION,
  encodeChartSeriesSummary,
} from '../etl/chart-series-summary';
import {
  AGGREGATE_SERVER_METRIC_KEYS,
  computeProfileAggregateStatsFromCompressedChunks,
  withServerMetricAggregateStats,
} from '../etl/compute-aggregate-stats';
import {
  CHART_SERIES_VERSION,
  computeChartDataFromMetricPhases,
  type ChartData,
  type RawMetric,
} from '../etl/compute-chart-series';
import { collectMetricPhases } from '../etl/gzip-json-stream';
import {
  SEQUENCE_LENGTH_SKETCHES_VERSION,
  STATS_VERSION,
  sequenceLengthSketchColumns,
} from '../queries/agentic-shared';
import { readServerMetricsGz } from './server-metrics-storage';
import { readTraceProfileChunks } from './trace-profile-storage';

interface RebuildContext {
  id: number;
  framework: string;
  disagg: boolean;
  metrics: Record<string, number>;
  endpointRoles?: Record<string, string>;
  evidenceChanged: boolean;
}

interface Prior {
  chart: number | null;
  stats: number | null;
  summary: number | null;
  sketch: number | null;
  sidecars: boolean;
  size: number | null;
  profile: boolean;
  kv: boolean;
  host: boolean;
  queue: boolean;
  prefill: boolean;
  decode: boolean;
  hits: boolean;
  rate: boolean;
  kv_stats: boolean;
  prefix_stats: boolean;
  latency: boolean;
}

type RebuildResult =
  | { skip: string }
  | {
      json: string;
      summary: Buffer;
      engines: ChartData['series']['kvCacheUsageByEngine'];
      patch: Record<string, unknown>;
      clear: string[];
      sketches: Buffer;
      sketchVersion: number;
    };

// Same limits as the chart review job. Never transfer oversized archives
// or build an unservable summary just to advance a version marker.
const MAX_SERVER_BYTES = 512 * 1024 * 1024;
const MAX_SUMMARY_BYTES = 32 * 1024 * 1024;

// An absent export is not a rejection. Require conflicting aliases, rejected
// pairs, or direct worker observations that failed service coverage checks.
function rejectedCache(data: ChartData, split: boolean) {
  return Boolean(
    data.rejectedAliases?.length ||
    data.rejectedCacheWindows ||
    data.promptTokenTotals.mirrorCacheHeld ||
    (split &&
      data.promptTokenTotals.cacheEvidenceMissing &&
      data.series.metricSources.some(
        (w) => w.prefixCacheHitsTps.length > 0 || w.prefixCacheHitRate.length > 0,
      )),
  );
}

/** SELECT only. The replay CLI owns the snapshot and guarded atomic update
 * of benchmark evidence, both payloads and their two compact sidecars. */
export async function prepareChartStatsRebuild(
  tx: TransactionSql,
  traceId: number,
  point: RebuildContext,
): Promise<RebuildResult> {
  const { metrics, framework, disagg } = point;
  if (
    invalidPopulation(metrics) ||
    metrics.server_trace_identity_mismatch === 1 ||
    metrics.server_profile_invalid === 1
  )
    return { skip: 'invalid_point' };

  // Strip worker diagnostics once. Directly probing every path on the
  // original TOASTed chart repeatedly decompresses the whole worker payload.
  const [old] = await tx<Prior[]>`
    with prior as materialized (
      select chart_series - 'metricSources' as chart_series,
        aggregate_stats, chart_series_summary_version, sequence_length_sketches_version,
        (octet_length(chart_series_summary_gz)>0 and octet_length(sequence_length_sketches)>0) as sidecars,
        octet_length(server_metrics_json_gz) as size,
        (profile_export_chunk_count > 0 or octet_length(profile_export_jsonl_gz)>0) as profile
      from agentic_trace_replay where id=${traceId}
    )
    select (chart_series->>'version')::int chart, (aggregate_stats->>'version')::int stats,
      chart_series_summary_version as summary, sequence_length_sketches_version as sketch,
      sidecars, size, profile,
      chart_series->'kvCacheUsage'->0 is not null as kv,
      chart_series->'hostKvCacheUsage'->0 is not null as host,
      chart_series->'queueDepth'->0 is not null as queue,
      chart_series->'prefillTps'->0 is not null as prefill,
      chart_series->'decodeTps'->0 is not null as decode,
      chart_series->'prefixCacheHitsTps'->0 is not null as hits,
      chart_series->'prefixCacheHitRate'->0 is not null as rate,
      aggregate_stats->>'kvCacheUtil' is not null as kv_stats,
      (aggregate_stats->>'prefixCacheHitRate' is not null or
       aggregate_stats->>'chartPrefixCacheHitRate' is not null) as prefix_stats,
      aggregate_stats->>'e2elPerOsl' is not null as latency
    from prior
  `;
  if (!old) return { skip: 'missing_raw' };
  if (
    (old.chart ?? 0) > CHART_SERIES_VERSION ||
    (old.stats ?? 0) > STATS_VERSION ||
    (old.summary ?? 0) > CHART_SERIES_SUMMARY_VERSION ||
    (old.sketch ?? 0) > SEQUENCE_LENGTH_SKETCHES_VERSION
  )
    return { skip: 'newer' };
  if (
    !point.evidenceChanged &&
    old.sidecars &&
    old.chart === CHART_SERIES_VERSION &&
    old.stats === STATS_VERSION &&
    old.summary === CHART_SERIES_SUMMARY_VERSION &&
    old.sketch === SEQUENCE_LENGTH_SKETCHES_VERSION
  )
    return { skip: 'unchanged' };
  if (old.size === null || old.size === 0 || !old.profile) return { skip: 'missing_raw' };
  if (old.size > MAX_SERVER_BYTES) return { skip: 'oversized_raw' };

  const warnings: string[] = [];
  const profile = await computeProfileAggregateStatsFromCompressedChunks(
    readTraceProfileChunks(tx, traceId),
    warnings,
  );
  if (warnings.length > 0) throw new Error('Profile export unreadable');
  const completed = metrics.total_requests_completed;
  if (completed > 0 && [profile.isl, profile.osl].some((axis) => axis && axis.n !== completed))
    return { skip: 'identity_mismatch' };
  const { sketches, version: sketchVersion } = sequenceLengthSketchColumns(profile);
  if (!profile.isl || !profile.osl || !sketches || !sketchVersion)
    return { skip: 'invalid_profile' };
  if (old.latency && !profile.e2elPerOsl) return { skip: 'would_drop_e2el_per_osl' };

  const blob = await readServerMetricsGz(tx as unknown as DbClient, traceId);
  if (!blob || blob.length !== old.size) return { skip: 'missing_raw' };
  const phases = await collectMetricPhases<RawMetric>(blob, AGGREGATE_SERVER_METRIC_KEYS);
  const coverage = clientCoverage(metrics, metrics);
  const context = {
    framework,
    disagg,
    ...coverage,
    endpointRoles: point.endpointRoles ?? coverage.endpointRoles,
    requireAggregateRoles: true,
  };
  const data = computeChartDataFromMetricPhases(phases.metrics, phases.warmupMetrics, context);
  const { series } = data;
  if (!series.timeslicesCount || !(series.endNs > series.startNs)) return { skip: 'no_samples' };
  // The chart includes warmup. Profiling percentiles must not.
  const profiling =
    Object.keys(phases.warmupMetrics).length > 0
      ? computeChartDataFromMetricPhases(phases.metrics, {}, context)
      : data;
  if (profiling.series.timeslicesCount === 0) return { skip: 'no_samples' };
  if (
    [data, profiling].some(({ promptTokenTotals: t }) => t.mirrorsUnresolved || t.rolesUnidentified)
  )
    return { skip: 'unresolved_roles' };
  const stats = withServerMetricAggregateStats(
    profile,
    phases.metrics,
    warnings,
    context,
    profiling,
  );
  if (warnings.length > 0) throw new Error('Server statistics unreadable');
  if (old.kv && series.kvCacheUsage.length === 0) return { skip: 'would_drop_kv' };
  if (old.host && series.hostKvCacheUsage.length === 0) return { skip: 'would_drop_host_kv' };
  if (old.queue && series.queueDepth.length === 0) return { skip: 'would_drop_queue' };
  if (old.kv_stats && !stats.kvCacheUtil) return { skip: 'would_drop_kv_stats' };
  const workers = series.metricSources;
  if (
    old.prefill &&
    series.prefillTps.length === 0 &&
    !data.rejectedAliases?.includes('prefill') &&
    !(disagg && coverage.clientPromptTokens && workers.some((w) => w.promptTps.length > 0))
  )
    return { skip: 'would_drop_prefill' };
  if (
    old.decode &&
    series.decodeTps.length === 0 &&
    !data.rejectedAliases?.includes('decode') &&
    !(disagg && coverage.clientGenerationTokens && workers.some((w) => w.generationTps.length > 0))
  )
    return { skip: 'would_drop_decode' };
  if (!rejectedCache(data, disagg)) {
    if (old.hits && series.prefixCacheHitsTps.length === 0) return { skip: 'would_drop_hits' };
    if (old.rate && series.prefixCacheHitRate.length === 0) return { skip: 'would_drop_rate' };
  }
  if (old.prefix_stats && !stats.prefixCacheHitRate && !rejectedCache(profiling, disagg))
    return { skip: 'would_drop_prefix_stats' };

  const json = JSON.stringify(series);
  const summary = encodeChartSeriesSummary(json);
  if (summary.length > MAX_SUMMARY_BYTES) return { skip: 'oversized_summary' };
  // Optional proofs and chart-only recovery markers belong to the old
  // samples. Remove them before merging fresh raw stats, never carry them.
  return {
    json,
    summary,
    engines: series.kvCacheUsageByEngine,
    sketches,
    sketchVersion,
    patch: { ...stats },
    clear: [
      'serverChartWindow',
      'chartPrefixCacheHitRate',
      'serverPrefixScope',
      'trtCachePairVerified',
    ],
  };
}
