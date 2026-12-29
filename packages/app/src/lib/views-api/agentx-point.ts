import {
  chartAvailability,
  traceBlockReason,
} from '@/components/inference/agentic-point/counter-availability';
import {
  metricScope,
  metricScopeNote,
  usesPromptDenominator,
} from '@/components/inference/agentic-point/metric-scope';
import {
  phaseBoundarySec,
  sliceServerSeriesByPhase,
  type ServerSeriesLike,
  type StagePhase,
} from '@/components/inference/agentic-point/phase-slice';
import {
  completedResponseUsage,
  offloadDisplay,
  pointCacheRates,
} from '@/components/inference/agentic-point/point-cache-rates';
import {
  evenlySpaced,
  requestChartData,
  requestRunFromWire,
  type RequestChartData,
  type RequestRunWire,
} from '@/components/inference/agentic-point/request-charts';
import {
  hasCombinedCache,
  intervalHitRates,
  kvCacheLines,
  metricSourceSeries,
  queueDepthLine,
} from '@/components/inference/agentic-point/server-chart-data';
import {
  buildThroughputChartSeries,
  cumulativeSourceShares,
} from '@/components/inference/agentic-point/time-series-math';
import {
  cursorStatsAt,
  sortedRequestTimes,
} from '@/components/inference/agentic-point/timeline-cursor-stats';
import {
  decodeTimelineLanes,
  type TimelineLanesWire,
} from '@/components/inference/agentic-point/timeline-lanes';
import { requestIdleStats } from '@/components/inference/agentic-point/timeline-rows';
import { versionedComponentLabel } from '@/components/inference/utils/runtime-metadata-labels';
import type {
  MetricSourceSeries,
  TimeSeriesPoint,
  TraceServerMetrics,
} from '@/hooks/api/use-trace-server-metrics';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';

import { ViewsApiParamError } from './errors';

export const AGENTX_PHASES = ['profiling', 'warmup'] as const satisfies readonly StagePhase[];
export const AGENTX_POINT_SAMPLES = { min: 100, default: 1000, max: 5000 } as const;
/** One disaggregated point can report over a hundred engines. */
export const AGENTX_ENGINE_SAMPLES = 1000;

const LAYOUT_WITHHELD =
  'The deployment behind this preview result is not published, so its server metrics are withheld.';

const deploymentWithheld = (metrics: TraceServerMetrics | null) =>
  Boolean(metrics && withholdsLayout(metrics.meta.model));

/** The metrics source a request names, by the key this view lists or by its stored ID. */
export function resolveMetricSource(metrics: TraceServerMetrics | null, requested: string) {
  if (requested === 'all') return null;
  const sources = deploymentWithheld(metrics) ? [] : metricScope(metrics, 'en').sources;
  const match = sources.find(({ key, source }) => key === requested || source.id === requested);
  if (!match) {
    throw new ViewsApiParamError('source', 'This point has no such metrics source', [
      'all',
      ...sources.map(({ key }) => key),
    ]);
  }
  return match;
}

/** Kept points are unchanged: sampling runs after the smoothing, never before it. */
function sampled<T>(points: readonly T[], maxSamples: number): T[] {
  // A sampled line carries its last point, and the completion line also its zero.
  return points.length <= maxSamples + 2
    ? [...points]
    : evenlySpaced(points.length, maxSamples).map((i) => points[i]!);
}

export function requestCharts(
  wire: RequestRunWire | RequestChartData | null,
  maxSamples: number,
): RequestChartData | null {
  if (!wire) return null;
  if ('columns' in wire) return requestChartData(requestRunFromWire(wire), maxSamples);
  // Stored as at most 1,000 samples per line.
  return maxSamples >= AGENTX_POINT_SAMPLES.default
    ? wire
    : (sampleLines(wire, maxSamples) as RequestChartData);
}

const isLine = (value: unknown[]): value is TimeSeriesPoint[] =>
  value.length > 0 && typeof value[0] === 'object' && value[0] !== null && 't' in value[0];

function sampleLines(value: unknown, maxSamples: number): unknown {
  if (Array.isArray(value)) return isLine(value) ? sampled(value, maxSamples) : value;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, sampleLines(child, maxSamples)]),
  );
}

export function resolvePhase(requests: RequestChartData | null, phase: StagePhase): StagePhase {
  if (phase === 'warmup' && !requests?.hasWarmup) {
    throw new ViewsApiParamError('phase', 'This point has no warmup requests', ['profiling']);
  }
  return phase;
}

/** Idle time of one phase, and what was running `at` seconds after it started. */
export function timelineStats(wire: TimelineLanesWire, phase: StagePhase, at: number | null) {
  const timeline = decodeTimelineLanes(wire);
  const shown = timeline.phases[phase];
  const times = sortedRequestTimes(timeline, shown);
  const firstNs = times.credits[0];
  const lastNs = times.ends[shown.count - 1];
  const { idleNs, spanNs } = requestIdleStats(times);
  const endS = lastNs === undefined ? null : lastNs / 1e9;
  if (at !== null && (endS === null || at > endS)) {
    throw new ViewsApiParamError(
      'at',
      endS === null
        ? 'This phase has no requests'
        : `at is after the last request of this phase ended (${endS} s)`,
    );
  }
  return {
    requests: shown.count,
    spanS: firstNs === undefined || lastNs === undefined ? null : (lastNs - firstNs) / 1e9,
    endS,
    idleS: spanNs > 0 ? idleNs / 1e9 : null,
    idleShare: spanNs > 0 ? idleNs / spanNs : null,
    at: at === null ? null : { t: at, ...cursorStatsAt(times, at * 1e9) },
  };
}

const rate = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) || value < 0 || value > 1
    ? null
    : value;

function cacheRates(metrics: TraceServerMetrics) {
  const scope = metricScope(metrics, 'en');
  const {
    incomplete,
    profile,
    sampled: fromSamples,
    combined,
    showCpu,
    recorded,
    shares,
  } = pointCacheRates(
    metrics.meta,
    scope.prefillComplete ? metrics.promptTokensBySource : undefined,
  );
  const none = { combined: false, chip: null, external: null, cpu: null };
  if (incomplete) return { basis: null, ...none };
  if (profile) {
    return {
      basis: 'profiling-counters',
      combined,
      chip: rate(profile.local),
      external: rate(profile.external),
      cpu: rate(profile.cpu),
    };
  }
  const cpuShown = showCpu && !combined;
  return fromSamples
    ? {
        basis: 'prefill-samples',
        combined,
        chip: rate(shares.chip),
        external: rate(shares.external),
        cpu: cpuShown ? rate(shares.cpu) : null,
      }
    : {
        basis: 'run-summary',
        combined,
        chip: rate(recorded?.chip),
        external: null,
        cpu: cpuShown ? rate(recorded?.cpu) : null,
      };
}

function pointSummary(metrics: TraceServerMetrics) {
  const { meta } = metrics;
  const withheld = deploymentWithheld(metrics);
  return {
    model: meta.model,
    hardware: meta.hardware,
    framework: meta.framework,
    precision: meta.precision,
    specMethod: meta.spec_method,
    benchmarkType: meta.benchmark_type,
    concurrency: meta.conc,
    isl: meta.isl,
    osl: meta.osl,
    date: meta.date,
    runUrl: meta.hardware.startsWith('tpu') ? null : meta.run_url,
    tokenCoverageVerified: meta.server_counter_status === 'verified' && !traceBlockReason(meta),
    responseUsage: completedResponseUsage(meta),
    deployment: withheld
      ? null
      : {
          disagg: meta.disagg,
          multiNode: meta.is_multinode,
          offloadType: offloadDisplay(meta, {
            none: 'None',
            enabledLegacy: 'Enabled (legacy data)',
            disabledLegacy: 'Disabled (legacy data)',
          }),
          offloadEngine: versionedComponentLabel(
            meta.kv_offload_backend,
            meta.kv_offload_backend_version,
          ),
          transferEngine: versionedComponentLabel(meta.kv_p2p_transfer, null),
          router: versionedComponentLabel(meta.router_name, meta.router_version),
        },
    // The tiers that answered name the offload setup.
    cacheHitRates: withheld ? null : cacheRates(metrics),
  };
}

function serverCharts(
  metrics: TraceServerMetrics,
  base: ServerSeriesLike,
  sourceId: string | null,
  phase: StagePhase,
  boundarySec: number | null,
  maxSamples: number,
) {
  const scope = metricScope(metrics, 'en');
  const { meta } = metrics;
  const availability = chartAvailability(metrics, 'en', sourceId !== null);
  const { series, durationS } = sliceServerSeriesByPhase(
    base,
    phase,
    boundarySec,
    metrics.durationS,
  );
  const line = (points: TimeSeriesPoint[]) => sampled(points, maxSamples);
  const kv = kvCacheLines(series, 'en');
  const promptDenominator = usesPromptDenominator(scope, sourceId);
  const prefixMeta = sourceId !== null || availability.cache ? undefined : meta;
  const hitRateUnavailable =
    prefixMeta?.server_prefix_samples_reason === 'no_valid_samples'
      ? 'Hit rate unavailable. No valid prefix cache samples remain.'
      : (availability.cache ??
        (series.prefixCacheHitRate.length === 0 ? availability.intervals : undefined));
  const shares = cumulativeSourceShares(series.promptTokensBySource);
  const sharesUnavailable =
    availability.cache ??
    (Object.values(series.promptTokensBySource).some((points) => points.length)
      ? undefined
      : availability.intervals);
  // The chart ends at the phase's end, so later samples are not part of it.
  const shareTimes = sampled(
    (shares?.tValues ?? [])
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => t >= 0 && t <= Math.max(durationS, 1)),
    maxSamples,
  );
  const [input, decode, total] = availability.throughput
    ? []
    : buildThroughputChartSeries(
        series.prefillTps,
        series.decodeTps,
        new Set(['input', 'decode']),
      ).map(({ data }) => line(data));
  return {
    durationS,
    kvCacheUtilization: {
      chip: { raw: line(kv.chip.raw), average: line(kv.chip.average) },
      cpuOffloadPool: { raw: line(kv.host.raw), average: line(kv.host.average) },
      engines: kv.engines.map(({ name, average }) => ({
        name,
        average: sampled(average, Math.min(maxSamples, AGENTX_ENGINE_SAMPLES)),
      })),
    },
    queueDepth: {
      running: line(queueDepthLine(series.queueDepth, 'running')),
      waiting: line(queueDepthLine(series.queueDepth, 'waiting')),
      total: line(queueDepthLine(series.queueDepth, 'total')),
    },
    prefixCacheHitRate: {
      unavailable: hitRateUnavailable ?? null,
      denominator: promptDenominator ? 'prompt-tokens' : 'reported-rate',
      samplesTotal: prefixMeta?.server_prefix_samples_total ?? null,
      samplesOmitted: prefixMeta?.server_prefix_samples_omitted ?? null,
      average: hitRateUnavailable ? null : line(intervalHitRates(series, promptDenominator)),
    },
    throughput: {
      unavailable: availability.throughput ?? null,
      input: input ?? null,
      decode: decode ?? null,
      totalRunningAverage: total ?? null,
    },
    promptSourceShares: {
      unavailable: sharesUnavailable ?? null,
      combinedCache: hasCombinedCache(metrics, scope.family, base.promptTokensBySource),
      t: sharesUnavailable ? null : shareTimes.map(({ t }) => t),
      shares: sharesUnavailable
        ? null
        : Object.fromEntries(
            Object.entries(shares?.shares ?? {}).map(([name, values]) => [
              name,
              shareTimes.map(({ i }) => values[i] ?? null),
            ]),
          ),
    },
  };
}

/** What the server cards and the scope note of the point page show. */
export function serverView(
  metrics: TraceServerMetrics | null,
  selected: { key: string; source: { id: string }; label: string } | null,
  selectedSeries: MetricSourceSeries | null,
  requests: RequestChartData | null,
  phase: StagePhase,
  maxSamples: number,
) {
  const withheld = deploymentWithheld(metrics);
  const scope = metricScope(metrics, 'en');
  const boundarySec = phaseBoundarySec(metrics, requests?.boundaryNs);
  const blocked = Boolean(traceBlockReason(metrics?.meta));
  const base = selectedSeries ? metricSourceSeries(selectedSeries) : metrics;
  const charts =
    metrics && base && !withheld && !blocked && !scope.responseOnly
      ? serverCharts(metrics, base, selected?.source.id ?? null, phase, boundarySec, maxSamples)
      : null;
  return {
    summary: metrics ? pointSummary(metrics) : null,
    metricSources: withheld
      ? []
      : scope.sources.map(({ key, label, source }) => ({ key, label, role: source.role })),
    scope:
      !metrics || withheld
        ? null
        : {
            kind: scope.scope,
            label: selected?.label ?? scope.label,
            coverage: scope.scope === 'aggregate' ? null : scope.coverage,
            countNote: scope.scope === 'aggregate' ? null : scope.countNote,
            partial: scope.partial,
            ratesUnavailable: scope.reason,
            note: metricScopeNote(scope, selected !== null, 'en'),
          },
    server: charts,
    serverUnavailable: charts
      ? null
      : withheld
        ? LAYOUT_WITHHELD
        : (chartAvailability(scope.responseOnly ? null : metrics, 'en').throughput ??
          'Server metrics unavailable.'),
    kvCachePoolTokens: withheld ? null : (metrics?.kvCachePoolTokens ?? null),
    profilingStartS: boundarySec,
  };
}
