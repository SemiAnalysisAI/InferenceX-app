import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

import { gunzipJsonWithinLimit, streamCollectKeys } from './gzip-json-stream';
import { aggregateMirrorCheck } from './chart-source-scope';
import {
  CHART_METRIC_KEYS,
  computeChartDataFromMetricPhases,
  type ChartData,
  type MetricsMap,
  type RawMetric,
} from './compute-chart-series';
import type { ServerMetricsContext } from './server-metrics-adapters';
import {
  STATS_VERSION,
  extractServerMetricSamples,
  percentilesOf,
  sequenceLengthSketches,
  type MetricPercentiles,
  type SequenceLengthSketches,
} from '../queries/agentic-aggregates';
import { errorMessage } from '../lib/error-message';

export { STATS_VERSION };

export interface AggregateStats {
  version: number;
  serverPrefixScope?: 'service' | 'frontend';
  trtCachePairVerified?: true;
  isl: MetricPercentiles | null;
  osl: MetricPercentiles | null;
  kvCacheUtil: MetricPercentiles | null;
  prefixCacheHitRate: MetricPercentiles | null;
  e2elPerOsl: MetricPercentiles | null;
  sequenceLengths: SequenceLengthSketches;
}

interface ProfileMetricEnvelope {
  value?: number;
}

interface ProfileRecord {
  metadata?: {
    benchmark_phase?: string;
    was_cancelled?: boolean;
  };
  metrics?: {
    input_sequence_length?: ProfileMetricEnvelope | number;
    output_sequence_length?: ProfileMetricEnvelope | number;
    request_latency?: ProfileMetricEnvelope | number;
    time_to_first_token?: ProfileMetricEnvelope | number;
  };
}

function profileMetricValue(value: ProfileMetricEnvelope | number | undefined): number | undefined {
  const number = typeof value === 'number' ? value : value?.value;
  return typeof number === 'number' && Number.isFinite(number) ? number : undefined;
}

async function extractProfileSamples(
  compressedChunks: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
): Promise<{
  isl: number[];
  osl: number[];
  e2elPerOsl: number[];
}> {
  const source = Readable.from(compressedChunks);
  const input = createGunzip();
  source.on('error', (error) => input.destroy(error));
  source.pipe(input);
  const lines = createInterface({ input, crlfDelay: Infinity });
  const isl: number[] = [];
  const osl: number[] = [];
  const e2elPerOsl: number[] = [];

  for await (const line of lines) {
    if (!line) continue;
    let record: ProfileRecord;
    try {
      record = JSON.parse(line) as ProfileRecord;
    } catch {
      continue;
    }
    if (record.metadata?.benchmark_phase && record.metadata.benchmark_phase !== 'profiling') {
      continue;
    }
    if (record.metadata?.was_cancelled === true) continue;

    const metrics = record.metrics ?? {};
    const inputLength = profileMetricValue(metrics.input_sequence_length);
    const outputLength = profileMetricValue(metrics.output_sequence_length);
    if (inputLength !== undefined) isl.push(inputLength);
    if (outputLength !== undefined) osl.push(outputLength);

    const requestLatencyMs = profileMetricValue(metrics.request_latency);
    const ttftMs = profileMetricValue(metrics.time_to_first_token);
    if (
      requestLatencyMs !== undefined &&
      ttftMs !== undefined &&
      inputLength !== undefined &&
      outputLength !== undefined &&
      requestLatencyMs > 0 &&
      ttftMs > 0 &&
      inputLength > 0 &&
      outputLength > 0
    ) {
      e2elPerOsl.push(requestLatencyMs / 1000 / outputLength);
    }
  }

  return { isl, osl, e2elPerOsl };
}

/**
 * A corrupt profile leaves the stats empty and appends a warning instead of throwing, so one
 * unreadable blob cannot fail a whole ingest. Callers report the warnings. No bytes at all means
 * there is no profile, which is not a warning.
 */
export async function computeProfileAggregateStatsFromCompressedChunks(
  compressedChunks: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
  warnings: string[] = [],
): Promise<AggregateStats> {
  let islPct: MetricPercentiles | null = null;
  let oslPct: MetricPercentiles | null = null;
  let e2elPerOsl: MetricPercentiles | null = null;
  let sequenceLengths: SequenceLengthSketches = { isl: null, osl: null };

  let emptySource = true;
  let sourceEnded = false;
  async function* tracked() {
    for await (const chunk of compressedChunks) {
      if (chunk.length > 0) emptySource = false;
      yield chunk;
    }
    sourceEnded = true;
  }

  try {
    const { isl, osl, e2elPerOsl: ratios } = await extractProfileSamples(tracked());
    islPct = percentilesOf(isl);
    oslPct = percentilesOf(osl);
    sequenceLengths = sequenceLengthSketches(isl, osl);
    e2elPerOsl = percentilesOf(ratios);
  } catch (error) {
    if (!(emptySource && sourceEnded)) {
      warnings.push(
        `profile export unreadable (${errorMessage(error)}), so ISL, OSL and E2EL/OSL stats are empty`,
      );
    }
  }

  return {
    version: STATS_VERSION,
    isl: islPct,
    osl: oslPct,
    kvCacheUtil: null,
    prefixCacheHitRate: null,
    e2elPerOsl,
    sequenceLengths,
  };
}

interface ProfileUpgradeCarryover {
  serverPrefixScope?: 'service' | 'frontend';
  trtCachePairVerified?: true;
  isl: MetricPercentiles | null;
  osl: MetricPercentiles | null;
  kvCacheUtil: MetricPercentiles | null;
  prefixCacheHitRate: MetricPercentiles | null;
}

export function mergeProfileStatsUpgrade(
  existing: ProfileUpgradeCarryover,
  profile: AggregateStats,
): AggregateStats {
  return {
    ...profile,
    ...(existing.serverPrefixScope && { serverPrefixScope: existing.serverPrefixScope }),
    ...(existing.trtCachePairVerified && { trtCachePairVerified: true }),
    isl: profile.isl ?? existing.isl,
    osl: profile.osl ?? existing.osl,
    kvCacheUtil: existing.kvCacheUtil,
    prefixCacheHitRate: existing.prefixCacheHitRate,
  };
}

export const AGGREGATE_SERVER_METRIC_KEYS = new Set([
  // Include role markers and coverage counters even on the streaming path.
  ...CHART_METRIC_KEYS,
  'vllm:gpu_prefix_cache_hits',
  'vllm:gpu_prefix_cache_queries',
]);

function serverSamples(
  metrics: MetricsMap,
  context: ServerMetricsContext,
  profilingChart?: ChartData,
  onProfilingChart?: (chart: ChartData) => void,
) {
  // Preserve the historical interpretation of legacy exports without a
  // service context or a tier label, including the old GPU counter aliases.
  const tiered = metrics['sglang:cached_tokens']?.series?.some((s) => s.labels?.cache_source);
  // A missing client axis is a negative control for copied ports, not a
  // reason to fall back to summing the unscoped endpoint samples.
  const copiedPortsPossible = !context.disagg && aggregateMirrorCheck(metrics);
  // clientCoverage returns {} when no endpoint metadata survived the export.
  const scoped =
    context.disagg ||
    (context.clientPromptTokens ?? 0) > 0 ||
    Object.values(context.endpointRoles ?? {}).some((role) => role && role !== 'unknown');
  const supported = Object.keys(metrics).some((name) =>
    /^(?:vllm:|sglang:|tokenspeed:|atom:|trtllm_|dynamo_component_gpu_cache_usage_percent|dynamo_frontend_cached_tokens)/u.test(
      name,
    ),
  );
  const legacyGpu =
    !metrics['vllm:prefix_cache_hits']?.series?.length &&
    metrics['vllm:gpu_prefix_cache_hits']?.series?.length;
  if (
    !supported ||
    (!copiedPortsPossible && ((!tiered && !scoped) || (legacyGpu && !context.disagg)))
  ) {
    return extractServerMetricSamples(JSON.stringify({ metrics }));
  }
  // Percentiles describe intervals, not workers. Use the chart's sum of
  // aligned hits / sum of eligible tokens at each tick, before warmup is added.
  const chart = profilingChart ?? computeChartDataFromMetricPhases(metrics, {}, context);
  onProfilingChart?.(chart);
  const { series, promptTokenTotals } = chart;
  const scope =
    context.disagg &&
    series.prefillTps.some((p) => p.value > 0) &&
    series.decodeTps.some((p) => p.value > 0)
      ? series.serviceSource
      : undefined;
  return {
    serverPrefixScope: scope === 'workers' ? ('service' as const) : scope,
    trtCachePairVerified:
      promptTokenTotals.combinedCacheVerified || promptTokenTotals.trtTiersVerified,
    kvCacheUtil: series.kvCacheUsage.map((p) => p.value),
    prefixCacheHitRate:
      // A validated combined pair can measure reuse even when no tier can
      // claim the hits. Pooled diagnostics alone cannot establish that pair.
      promptTokenTotals.mirrorsUnresolved ||
      ((context.disagg || copiedPortsPossible) &&
        promptTokenTotals.cacheEvidenceMissing &&
        !promptTokenTotals.combinedCacheVerified)
        ? []
        : series.prefixCacheHitRate.map((p) => p.value),
  };
}

export function withServerMetricAggregateStats(
  profileStats: AggregateStats,
  metrics: MetricsMap,
  warnings: string[] = [],
  context: ServerMetricsContext = {},
  profilingChart?: ChartData,
  onProfilingChart?: (chart: ChartData) => void,
): AggregateStats {
  try {
    const server = serverSamples(metrics, context, profilingChart, onProfilingChart);
    return {
      ...profileStats,
      ...('serverPrefixScope' in server &&
        server.serverPrefixScope &&
        server.prefixCacheHitRate.length > 0 && { serverPrefixScope: server.serverPrefixScope }),
      ...('trtCachePairVerified' in server &&
        server.trtCachePairVerified === true &&
        server.prefixCacheHitRate.length > 0 && { trtCachePairVerified: true }),
      kvCacheUtil: percentilesOf(server.kvCacheUtil),
      prefixCacheHitRate: percentilesOf(server.prefixCacheHitRate),
    };
  } catch (error) {
    warnings.push(serverStatsWarning(error));
    return profileStats;
  }
}

function serverStatsWarning(error: unknown): string {
  return (
    `server metrics unreadable (${errorMessage(error)}), ` +
    'so KV cache utilization and prefix cache hit rate stats are empty'
  );
}

/** Appends to `warnings` like computeProfileAggregateStatsFromCompressedChunks. */
export async function computeAggregateStats(
  args: {
    profileBlob: Buffer | null;
    serverBlob: Buffer | null;
    metricsContext?: ServerMetricsContext;
    /** Inspect withheld worker evidence without persisting it in the stats bundle. */
    onProfilingChart?: (chart: ChartData) => void;
  },
  warnings: string[] = [],
): Promise<AggregateStats> {
  const profile = await computeProfileAggregateStatsFromCompressedChunks(
    args.profileBlob ? [args.profileBlob] : [],
    warnings,
  );

  if (args.serverBlob) {
    try {
      const json = gunzipJsonWithinLimit(args.serverBlob);
      const metrics =
        json === null
          ? await streamCollectKeys<RawMetric>(
              args.serverBlob,
              'metrics',
              AGGREGATE_SERVER_METRIC_KEYS,
            )
          : ((JSON.parse(json) as { metrics?: MetricsMap }).metrics ?? {});
      return withServerMetricAggregateStats(
        profile,
        metrics,
        warnings,
        args.metricsContext,
        undefined,
        args.onProfilingChart,
      );
    } catch (error) {
      warnings.push(serverStatsWarning(error));
    }
  }
  return profile;
}
