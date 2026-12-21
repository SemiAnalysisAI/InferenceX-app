import { gunzipSync, gzipSync } from 'node:zlib';

import type { AgentxCounterStatus } from '../agentx-evidence';
import {
  CHART_SERIES_VERSION,
  averageAcrossEngines,
  hasChartMeasurements,
  type ChartSeries,
  type MetricSourceSeries,
  type TimeSeriesPoint,
} from './compute-chart-series';

const SUMMARY_FORMAT = 2;
export const LEGACY_CHART_SERIES_SUMMARY_VERSION = CHART_SERIES_VERSION * 100 + 1;
export const CHART_SERIES_SUMMARY_VERSION = CHART_SERIES_VERSION * 100 + SUMMARY_FORMAT;

export interface MetricSourceDescriptor {
  source: MetricSourceSeries['source'];
}

export type ChartSeriesSummary = Omit<ChartSeries, 'version' | 'metricSources'> & {
  metricSources: MetricSourceDescriptor[];
};

type Worker = MetricSourceSeries;
type Source = Worker['source'];
interface Context {
  framework: string;
  disagg: boolean;
  server_counter_status?: AgentxCounterStatus;
  server_cache_available?: boolean;
  /** Reader-only compatibility; absent evidence alone never enables this. */
  legacy?: boolean;
  prefill_num_workers?: number;
  decode_num_workers?: number;
  clientPromptTokens?: number | null;
  clientGenerationTokens?: number | null;
  total_prompt_tokens?: number | null;
  total_generation_tokens?: number | null;
  duration_seconds?: number | null;
  server_gpu_cache_hit_rate?: number | null;
  server_external_cache_hit_rate?: number | null;
  server_cache_hit_rate_source?: string | null;
  server_cache_incomplete?: number | null;
  server_cache_tiers_verified?: number | null;
}
export type TraceScope = 'service' | 'frontend' | 'aggregate' | 'pooled';
type ServiceRates = Pick<
  ChartSeriesSummary,
  'prefillTps' | 'decodeTps' | 'prefixCacheHitRate' | 'prefixCacheHitsTps' | 'promptTokensBySource'
>;

// Stored alongside (not in place of) the raw summary: the framework and
// deployment mode are known only when joining the point to its config.
type StoredSummary = ChartSeriesSummary & {
  serviceRates?: ServiceRates | null;
  // Optional proof for charts with extra gauge-only descriptors. Older
  // compact summaries cannot recover this from descriptor names alone.
  rateWorkers?: { prefill: number; decode: number } | null;
};

const diagnosticRoles = new Map<string, Source['role']>([
  ['role:prefill', 'prefill'],
  ['role:decode', 'decode'],
  ['physical', 'combined'],
]);

export function isDiagnosticTotal(id: string): boolean {
  return diagnosticRoles.has(id);
}

function diagnosticSource(id: string): Source {
  return {
    id,
    role: diagnosticRoles.get(id)!,
    adapter: 'workers',
    workerId: null,
    endpointUrl: null,
    nativeRole: null,
    dpRank: null,
    engine: null,
  };
}

const endpointKey = ({ role, endpointUrl }: Source) => JSON.stringify([role, endpointUrl]);

/** A named worker supersedes its URL alias, not another worker on the same host. */
function measuredWorkers(entries: readonly Worker[]): Worker[] {
  const workers = entries.filter(hasChartMeasurements).map((worker) => ({
    ...cacheArrays(worker),
    promptTps: worker.promptTps ?? [],
    generationTps: worker.generationTps ?? [],
    queueDepth: worker.queueDepth ?? [],
    kvCacheUsage: worker.kvCacheUsage ?? [],
    hostKvCacheUsage: worker.hostKvCacheUsage ?? [],
  }));
  const named = new Set(
    workers
      .filter(
        ({ source }) =>
          source.workerId && source.endpointUrl && !source.endpointUrl.includes('***REDACTED***'),
      )
      .map(({ source }) => endpointKey(source)),
  );
  const seen = new Set<string>();
  return workers.filter(({ source }) => {
    if (!source.workerId && source.endpointUrl && named.has(endpointKey(source))) return false;
    if (seen.has(source.id)) return false;
    seen.add(source.id);
    return true;
  });
}

// Round sub-nanosecond floating-point noise back to the scrape clock.
const instant = (t: number) => Math.round(t * 1e9) / 1e9;

export interface PrefixOmissions {
  server_prefix_samples_total: number;
  server_prefix_samples_omitted: number;
  server_prefix_samples_reason?: 'no_valid_samples';
}

type CacheSeries = Pick<
  ServiceRates,
  'prefixCacheHitRate' | 'prefixCacheHitsTps' | 'promptTokensBySource'
>;

// Legacy JSON can have ratios but neither their numerator nor tier arrays.
// Missing series are empty, never zero-valued or rejected observations.
function cacheArrays<T extends CacheSeries>(series: T): T {
  if (series.prefixCacheHitRate && series.prefixCacheHitsTps && series.promptTokensBySource)
    return series;
  return {
    ...series,
    prefixCacheHitRate: series.prefixCacheHitRate ?? [],
    prefixCacheHitsTps: series.prefixCacheHitsTps ?? [],
    promptTokensBySource: series.promptTokensBySource ?? {},
  };
}

// These series can be sparse and need not have matching indices. If a
// ratio is impossible, do not display its numerator or a tier breakdown
// at that instant. Leave raw data, throughput and independent gauges alone.
export function filterPrefixSamples<T extends CacheSeries>(
  stored: T,
): { series: T; omissions?: PrefixOmissions } {
  const series = cacheArrays(stored);
  const rates = series.prefixCacheHitRate;
  if (rates.length === 0) return { series };
  const invalid = new Set<number>();
  for (const { t, value } of rates) {
    if (!Number.isFinite(value) || value < 0 || value > 1) invalid.add(instant(t));
  }
  if (invalid.size === 0) return { series };
  const keep = ({ t }: TimeSeriesPoint) => !invalid.has(instant(t));
  const valid = rates.filter(keep);
  const tiers = Object.entries(series.promptTokensBySource).map(
    ([name, points]) => [name, points.filter(keep)] as const,
  );
  return {
    series: {
      ...series,
      prefixCacheHitRate: valid,
      prefixCacheHitsTps: series.prefixCacheHitsTps.filter(keep),
      promptTokensBySource: Object.fromEntries(tiers.filter(([, points]) => points.length > 0)),
    },
    omissions: {
      server_prefix_samples_total: rates.length,
      server_prefix_samples_omitted: rates.length - valid.length,
      ...(valid.length === 0 ? { server_prefix_samples_reason: 'no_valid_samples' as const } : {}),
    },
  };
}

// Published rates are already on the replay's shared time grid. In particular
// promptTokensBySource omits zero samples: carrying a hit forward through a
// gap fabricates hits. Never sum by array position or pad unobserved ticks.
function sumRates(components: readonly TimeSeriesPoint[][]): TimeSeriesPoint[] {
  const sums = new Map<number, number>();
  for (const points of components) {
    for (const { t, value } of points) {
      const key = instant(t);
      sums.set(key, (sums.get(key) ?? 0) + value);
    }
  }
  return [...sums.entries()].toSorted(([a], [b]) => a - b).map(([t, value]) => ({ t, value }));
}

function cacheRates(
  promptTps: TimeSeriesPoint[],
  hits: TimeSeriesPoint[],
  excluded = new Set<number>(),
) {
  const prompts = new Map(promptTps.map((p) => [p.t, p.value]));
  const prefixCacheHitsTps: TimeSeriesPoint[] = [];
  const prefixCacheHitRate: TimeSeriesPoint[] = [];
  for (const { t, value } of hits) {
    const count = prompts.get(t);
    if (!count || count <= 0 || excluded.has(instant(t))) continue;
    if (!Number.isFinite(value) || value < 0 || value > count) {
      excluded.add(instant(t));
      continue;
    }
    prefixCacheHitsTps.push({ t, value });
    prefixCacheHitRate.push({ t, value: value / count });
  }
  return { prefixCacheHitsTps, prefixCacheHitRate };
}

function promptRates(workers: readonly Worker[]) {
  const promptTps = sumRates(workers.map((w) => w.promptTps));
  const bySource = new Map<string, TimeSeriesPoint[][]>();
  for (const worker of workers) {
    for (const [name, points] of Object.entries(worker.promptTokensBySource)) {
      if (!bySource.has(name)) bySource.set(name, []);
      bySource.get(name)!.push(points);
    }
  }
  // Worker charts do not store query counts. Use a token-weighted hits /
  // prompt share, not the mean of ratios, and only where coverage matches.
  const unmatched = new Set<number>();
  const invalid = new Set<number>();
  for (const worker of workers) {
    for (const { t, value } of worker.prefixCacheHitRate) {
      if (!Number.isFinite(value) || value < 0 || value > 1) invalid.add(instant(t));
    }
    const hits = new Set(worker.prefixCacheHitsTps.map((p) => instant(p.t)));
    const prompts = new Set(worker.promptTps.map((p) => instant(p.t)));
    for (const { t, value } of worker.promptTps) {
      if (value > 0 && !hits.has(instant(t))) unmatched.add(instant(t));
    }
    for (const t of hits) if (!prompts.has(t)) unmatched.add(t);
  }
  const hits = sumRates(workers.map((w) => w.prefixCacheHitsTps));
  return {
    promptTps,
    ...cacheRates(
      promptTps,
      hits.filter((p) => !unmatched.has(p.t)),
      invalid,
    ),
    promptTokensBySource: Object.fromEntries(
      [...bySource].map(([key, rates]) => [
        key,
        sumRates(rates).filter(({ t }) => !invalid.has(t)),
      ]),
    ),
  };
}

// A deployment can export gauges on other endpoints. Do not drop these
// from diagnostics, count them as service workers, or import their tiers.
// Any nonempty counter, including just a tier or the opposite leg, still
// requires an assigned role-specific throughput series.
function hasRates(worker: Worker): boolean {
  return (
    worker.promptTps.length > 0 ||
    worker.generationTps.length > 0 ||
    worker.prefixCacheHitsTps.length > 0 ||
    worker.prefixCacheHitRate.length > 0 ||
    Object.values(worker.promptTokensBySource).some((points) => points.length > 0)
  );
}

function distinctRateWorkers(workers: Worker[]): boolean {
  const ids = new Set<string>();
  const endpoints = new Set<string>();
  for (const { source } of workers) {
    const { workerId, endpointUrl } = source;
    if (!workerId || !endpointUrl || workerId.includes('***') || endpointUrl.includes('***'))
      return false;
    if (ids.has(workerId) || endpoints.has(endpointUrl)) return false;
    ids.add(workerId);
    endpoints.add(endpointUrl);
  }
  return true;
}

function withWorkerRates(summary: ChartSeriesSummary, entries: readonly Worker[]): StoredSummary {
  const workers = measuredWorkers(entries);
  const roles = workers.filter((w) => w.source.role === 'prefill' || w.source.role === 'decode');
  const rates = roles.filter(hasRates);
  const prefill = rates.filter((w) => w.source.role === 'prefill');
  const decode = rates.filter((w) => w.source.role === 'decode');
  const metricSources = workers.map(({ source }) => ({ source }));
  const hasP = prefill.some((w) => w.promptTps.some((p) => p.value > 0));
  const hasD = decode.some((w) => w.generationTps.some((p) => p.value > 0));
  if (hasP) metricSources.push({ source: diagnosticSource('role:prefill') });
  if (hasD) metricSources.push({ source: diagnosticSource('role:decode') });
  if (hasP && hasD) metricSources.push({ source: diagnosticSource('physical') });
  let serviceRates: ServiceRates | null = null;
  const paired =
    hasP &&
    hasD &&
    prefill.every((w) => w.promptTps.length) &&
    decode.every((w) => w.generationTps.length);
  if (paired && !summary.serviceSource) {
    const { promptTps, ...cache } = promptRates(prefill);
    serviceRates = {
      ...cache,
      prefillTps: promptTps,
      decodeTps: sumRates(decode.map((w) => w.generationTps)),
    };
  }
  if (rates.length === roles.length) return { ...summary, metricSources, serviceRates };
  const rateWorkers =
    paired && distinctRateWorkers(prefill) && distinctRateWorkers(decode)
      ? { prefill: prefill.length, decode: decode.length }
      : null;
  return { ...summary, metricSources, serviceRates, rateWorkers };
}

// Warmup and profiling use the same bin width but different grid origins.
// The join may be shorter than a bin, whose delta was already prorated.
// Ignore just one short gap when the next spacing dominates. Otherwise
// keep the shortest spacing so missing samples don't widen every bin.
function gridStep(points: readonly TimeSeriesPoint[]): number {
  const counts = new Map<number, number>();
  for (let i = 1; i < points.length; i++) {
    const gap = instant(points[i]!.t - points[i - 1]!.t);
    if (!Number.isFinite(gap) || gap <= 0) return Number.NaN;
    counts.set(gap, (counts.get(gap) ?? 0) + 1);
  }
  const [shortest, next] = [...counts.keys()].toSorted((a, b) => a - b);
  if (shortest === undefined) return Number.NaN;
  if (
    next !== undefined &&
    counts.get(shortest) === 1 &&
    counts.get(next)! > (points.length - 1) / 2
  )
    return next;
  return shortest;
}

// The chart grid includes warmup, while the independently checked counters
// cover profiling only. Bound the work without guessing a phase boundary,
// stretching rates across missing samples, or scaling the observed data.
function supportedAxis(
  points: TimeSeriesPoint[],
  tick: number,
  expected: number | null | undefined,
  duration: number,
  profile?: number | null,
): boolean {
  if (!expected || expected <= 0 || !Number.isFinite(expected)) return false;
  if (!Number.isFinite(tick) || tick <= 0) return false;
  let sum = 0;
  let peak = 0;
  for (const p of points) {
    if (p.value < 0 || !Number.isFinite(p.value)) return false;
    sum += p.value;
    peak = Math.max(peak, p.value);
  }
  if (peak * tick > expected) return false;
  if (sum * tick < expected * 0.95) return false;
  const limit = expected * 1.05;
  if (sum * tick <= limit) return true;
  if (!profile || profile <= 0 || !Number.isFinite(duration)) return false;

  // Allow the whole excess duration to fall at either edge, in any
  // proportion. Every possible profile must contain at least this many
  // adjacent samples. A single rolling sum checks all placements.
  const extra = Math.ceil(Math.max(0, duration - profile) / tick);
  const width = points.length - extra;
  if (width <= 0) return false;
  let window = 0;
  for (const [i, p] of points.entries()) {
    window += p.value;
    if (i >= width) window -= points[i - width]!.value;
    if (i + 1 >= width && window * tick <= limit) return true;
  }
  return false;
}

/**
 * The selector uses descriptor order within each role, but chart engines
 * are sorted by rank and discriminator (sometimes the opposite order).
 * Match the exact worker suffix or endpoint authority written by
 * resolveLogicalEngines. Never infer a worker from the line's position.
 */
function labelWorkerOverlay(summary: ChartSeriesSummary): ChartSeriesSummary {
  const lines = summary.kvCacheUsageByEngine;
  const workers = summary.metricSources
    .map(({ source }) => source)
    .filter(({ role, id }) => (role === 'prefill' || role === 'decode') && !isDiagnosticTotal(id));
  if (lines.length === 0 || lines.length !== workers.length) return summary;

  const byWorker = new Map<string, (typeof lines)[number]>();
  for (const line of lines) {
    // Rank lines use "prefill 0 (abcd)" or "0 (host:port)". Per-worker
    // summaries of multiple ranks can instead have "prefill abcd".
    const label =
      /^(?:(?<role>prefill|decode) )?\d+ \((?<key>[^()]+)\)$/u.exec(line.engineLabel) ??
      /^(?<role>prefill|decode) (?!\d+$)(?<key>[^\s()]+)$/u.exec(line.engineLabel);
    const { role, key } = label?.groups ?? {};
    if (!key || key.includes('***')) return summary;
    const matches = workers.filter((worker) => {
      if (role && worker.role !== role) return false;
      const authority = worker.endpointUrl?.replace(/^\w+:\/\//u, '').split('/')[0];
      return worker.workerId?.slice(-4) === key || authority === key;
    });
    if (matches.length !== 1 || byWorker.has(matches[0]!.id)) return summary;
    byWorker.set(matches[0]!.id, line);
  }

  let prefill = 0;
  let decode = 0;
  const kvCacheUsageByEngine = workers.map(({ id, role }) => ({
    engineLabel: role === 'prefill' ? `P${++prefill}` : `D${++decode}`,
    points: byWorker.get(id)!.points,
  }));
  return { ...summary, kvCacheUsageByEngine };
}

// A frontend can admit prompts and count cache hits on different requests
// in the same window. Discarding only windows with hits > prompts biases
// the remaining pairs toward misses. Check both sides against the full run.
function supportedCache(series: ChartSeriesSummary, meta: Context, tick: number): boolean {
  const total = meta.total_prompt_tokens ?? meta.clientPromptTokens;
  if (!total || !Number.isFinite(total) || total <= 0) return false;
  // Use the validated prompt clock, never the spacing between sparse hits.
  const prompts = series.prefillTps;
  for (const points of [series.prefixCacheHitsTps, ...Object.values(series.promptTokensBySource)]) {
    if (points.some(({ value }) => !(value >= 0 && value * tick <= total))) return false;
  }
  const hits = series.promptTokensBySource['cache hit'];
  if (!hits || !/trt/i.test(meta.framework)) return true;
  const misses = series.promptTokensBySource['compute (miss)'];
  if (hits.length === 0 || !misses || hits.length !== misses.length) return false;

  let input = 0;
  let matched = 0;
  let complete = true;
  for (const p of prompts) {
    input += p.value;
    if (p.value === 0) continue;
    const h = hits[matched];
    if (!h || h.t !== p.t || Math.abs(h.value + misses[matched]!.value - p.value) > p.value * 1e-9)
      complete = false;
    else matched++;
  }
  let hit = 0;
  let miss = 0;
  for (const [i, h] of hits.entries()) {
    const m = misses[i]!;
    if (h.t !== m.t || !(h.value >= 0 && m.value >= 0)) return false;
    hit += h.value;
    miss += m.value;
  }
  complete &&= matched === hits.length;
  const rate = meta.server_gpu_cache_hit_rate;
  if (
    rate === null ||
    rate === undefined ||
    meta.server_cache_hit_rate_source !== 'trace_counters' ||
    meta.server_cache_incomplete
  )
    return false;

  // TRT's unclassified counter already includes reuse. Only verified
  // disjoint tiers add external hits (including CPU) to the local count.
  const combined =
    rate +
    (meta.server_cache_tiers_verified === 1 ? (meta.server_external_cache_hit_rate ?? 0) : 0);
  if (!(combined >= 0 && combined <= 1)) return false;
  // These summaries include warmup without a phase boundary. Give fully
  // paired charts the entire excess as possible warmup. For partial pairs,
  // we cannot attribute an overrun to warmup, so withhold ambiguous rates.
  const excess = complete ? Math.max(0, input * tick - total) : 0;
  const allowance = excess + total * 0.01;
  return (
    hit * tick <= total * combined + allowance && miss * tick <= total * (1 - combined) + allowance
  );
}

export function projectTraceServerMetrics(
  summary: StoredSummary,
  workers: readonly Worker[],
  meta: Context,
): ChartSeriesSummary & { scope: TraceScope; prefixOmissions?: PrefixOmissions } {
  const view = projectScope(summary, workers, meta);
  const promptTick = gridStep(view.prefillTps);
  // Role evidence can disambiguate a chart, but cannot rehabilitate a
  // rejected or absent profiling capture. Leave independent gauges and
  // source descriptors in place for explicitly selected physical work.
  if (
    (!meta.legacy && meta.server_counter_status !== 'verified') ||
    view.scope === 'pooled' ||
    !supportedAxis(
      view.prefillTps,
      promptTick,
      meta.total_prompt_tokens ?? meta.clientPromptTokens,
      view.durationS,
      meta.duration_seconds,
    ) ||
    !supportedAxis(
      view.decodeTps,
      gridStep(view.decodeTps),
      meta.total_generation_tokens ?? meta.clientGenerationTokens,
      view.durationS,
      meta.duration_seconds,
    )
  ) {
    return {
      ...view,
      scope: meta.disagg ? 'pooled' : 'aggregate',
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
    };
  }
  if (!meta.legacy && !meta.server_cache_available)
    return { ...view, prefixCacheHitRate: [], prefixCacheHitsTps: [], promptTokensBySource: {} };
  const { series, omissions } = filterPrefixSamples(view);
  if (!supportedCache(series, meta, promptTick))
    return { ...series, prefixCacheHitRate: [], prefixCacheHitsTps: [], promptTokensBySource: {} };
  return omissions ? { ...series, prefixOmissions: omissions } : series;
}

/** Compact read projection. Unknown roles never justify dividing pooled TPS by two. */
function projectScope(
  summary: StoredSummary,
  workers: readonly Worker[],
  meta: Context,
): ChartSeriesSummary & { scope: TraceScope } {
  const {
    serviceSource,
    serviceRates,
    rateWorkers,
    tokenSpeedCoverageVerified,
    frontendCacheVerified,
    ...raw
  } =
    meta.disagg && summary.serviceRates === undefined ? withWorkerRates(summary, workers) : summary;
  if (!meta.disagg) return { ...raw, scope: 'aggregate' };
  const base = labelWorkerOverlay(cacheArrays(raw));
  // New charts can contain a validated frontend pair, or deliberately
  // withhold a worker axis that failed its client check. Never reconstruct
  // those missing values from the diagnostics they rejected.
  const sourceCount = (role: Source['role']) =>
    base.metricSources.filter(({ source }) => source.role === role && !isDiagnosticTotal(source.id))
      .length;
  const prefill = sourceCount('prefill');
  const decode = sourceCount('decode');
  const complete =
    rateWorkers === undefined
      ? (!meta.prefill_num_workers || prefill === meta.prefill_num_workers) &&
        (!meta.decode_num_workers || decode === meta.decode_num_workers)
      : rateWorkers !== null &&
        rateWorkers.prefill === meta.prefill_num_workers &&
        rateWorkers.decode === meta.decode_num_workers;
  const scopedPair =
    serviceSource === 'workers' &&
    base.prefillTps.some((p) => p.value > 0) &&
    base.decodeTps.some((p) => p.value > 0);
  // A TokenSpeed worker can expose multiple endpoints. Only ingest can
  // validate both role-specific counters against profiling client totals.
  // Keep the observed descriptors and configured counts separate, and
  // retain the admission-based cache denominator.
  if (meta.framework.toLowerCase() === 'tokenspeed') {
    const verified = tokenSpeedCoverageVerified && scopedPair && prefill > 0 && decode > 0;
    return { ...base, scope: verified ? 'service' : 'pooled' };
  }
  if (serviceSource === 'frontend') {
    // Matched frontend request counters do not depend on worker coverage.
    // This proof says nothing about the worker-reported residency tiers.
    const sources = base.promptTokensBySource;
    const verifiedCombined =
      frontendCacheVerified === true &&
      /trt/i.test(meta.framework) &&
      Object.keys(sources).length === 2 &&
      sources['cache hit']?.length &&
      sources['compute (miss)']?.length &&
      base.prefixCacheHitRate.length > 0 &&
      base.prefixCacheHitRate.every(({ value }) => value >= 0 && value <= 1);
    return complete || verifiedCombined
      ? { ...base, scope: 'frontend' }
      : {
          ...base,
          scope: 'frontend',
          prefixCacheHitRate: [],
          prefixCacheHitsTps: [],
          promptTokensBySource: {},
        };
  }
  const scopedAtom = serviceSource === 'workers' && /atom/i.test(meta.framework);
  if (!complete || (!scopedAtom && !/vllm|sglang|trt|tilert/i.test(meta.framework))) {
    return { ...base, scope: 'pooled' };
  }
  if (scopedPair) {
    // Only the scoped chart knows which generation legs include the first
    // token. ATOM also divides hits by admitted, not completed, prompts.
    if (scopedAtom) return { ...base, scope: 'service' };
    return { ...base, ...cacheRates(base.prefillTps, base.prefixCacheHitsTps), scope: 'service' };
  }
  if (!serviceRates) return { ...base, scope: 'pooled' };
  return { ...base, ...serviceRates, scope: 'service' };
}

/** Combine physical work only on demand. Routers may mirror both roles. */
export function projectMetricSource(entries: readonly Worker[], id: string): Worker | null {
  const role = diagnosticRoles.get(id);
  if (!role) return entries.find((w) => w.source.id === id && hasChartMeasurements(w)) ?? null;
  const workers = measuredWorkers(entries).filter(({ source }) =>
    role === 'combined'
      ? source.role === 'prefill' || source.role === 'decode'
      : source.role === role,
  );
  if (workers.length === 0) return null;
  const queue = new Map<number, Worker['queueDepth'][number]>();
  for (const worker of workers) {
    for (const { t: sampleTime, running, waiting, total } of worker.queueDepth) {
      const t = instant(sampleTime);
      const point = queue.get(t) ?? { t, running: 0, waiting: 0, total: 0 };
      point.running += running;
      point.waiting += waiting;
      point.total += total;
      queue.set(t, point);
    }
  }
  // Workers scrape at different offsets. Use the chart's bounded step
  // interpolation for gauges only, without capacity or duration weights.
  const gaugeMean = (field: 'kvCacheUsage' | 'hostKvCacheUsage') =>
    averageAcrossEngines(
      workers.map((w) => ({
        points: w[field].map(({ t, value }) => ({ t: instant(t), value })),
      })),
    );
  return {
    source: diagnosticSource(id),
    ...promptRates(workers),
    generationTps: sumRates(workers.map((w) => w.generationTps)),
    queueDepth: [...queue.values()].toSorted((a, b) => a.t - b.t),
    kvCacheUsage: gaugeMean('kvCacheUsage'),
    hostKvCacheUsage: gaugeMean('hostKvCacheUsage'),
    kvCacheUsageByEngine: [],
  };
}

export type KvMetricSource = Pick<
  MetricSourceSeries,
  'source' | 'kvCacheUsage' | 'kvCacheUsageByEngine'
>;

function meanOfEngines(engines: readonly { points: TimeSeriesPoint[] }[]): TimeSeriesPoint[] {
  const active = engines.filter((engine) => engine.points.length > 0);
  if (active.length === 0) return [];
  if (active.length === 1) return active[0]!.points;
  const byT = new Map<number, { sum: number; n: number }>();
  for (const engine of active) {
    for (const point of engine.points) {
      const at = byT.get(point.t);
      if (at) {
        at.sum += point.value;
        at.n++;
      } else {
        byT.set(point.t, { sum: point.value, n: 1 });
      }
    }
  }
  return [...byT.entries()]
    .toSorted((a, b) => a[0] - b[0])
    .map(([t, { sum, n }]) => ({ t, value: sum / n }));
}

function collapseKvByWorker(
  sources: readonly KvMetricSource[],
): { engineLabel: string; points: TimeSeriesPoint[] }[] | null {
  if (sources.length < 2) return null;
  const entries = sources
    .map((entry) => ({
      source: entry.source,
      engines:
        entry.kvCacheUsageByEngine?.length > 0
          ? entry.kvCacheUsageByEngine
          : entry.kvCacheUsage.length > 0
            ? [{ points: entry.kvCacheUsage }]
            : [],
    }))
    .filter((entry) => entry.engines.length > 0);
  if (entries.length < 2) return null;
  const totalEngines = entries.reduce((sum, entry) => sum + entry.engines.length, 0);
  if (totalEngines <= entries.length) return null;

  const workersPerRole = new Map<string, number>();
  for (const { source } of entries) {
    workersPerRole.set(source.role, (workersPerRole.get(source.role) ?? 0) + 1);
  }
  const used = new Set<string>();
  return entries.map(({ source, engines }, index) => {
    const worker = source.workerId;
    const short = worker && worker.length > 4 ? worker.slice(-4) : worker;
    const base =
      (workersPerRole.get(source.role) ?? 0) > 1 && short
        ? `${source.role} ${short}`
        : (source.role ?? short ?? `#${index}`);
    let label = base;
    for (let n = 2; used.has(label); n++) label = `${base} #${n}`;
    used.add(label);
    return { engineLabel: label, points: meanOfEngines(engines) };
  });
}

export function summarizeChartSeries(
  series: Omit<ChartSeries, 'metricSources'>,
  sources: readonly KvMetricSource[],
): ChartSeriesSummary {
  return {
    ...(series.serviceSource ? { serviceSource: series.serviceSource } : {}),
    ...(series.tokenSpeedCoverageVerified ? { tokenSpeedCoverageVerified: true } : {}),
    ...(series.frontendCacheVerified ? { frontendCacheVerified: true } : {}),
    startNs: series.startNs,
    endNs: series.endNs,
    durationS: series.durationS,
    timeslicesCount: series.timeslicesCount,
    kvCacheUsage: series.kvCacheUsage,
    prefixCacheHitRate: series.prefixCacheHitRate,
    queueDepth: series.queueDepth,
    promptTokensBySource: series.promptTokensBySource,
    prefillTps: series.prefillTps,
    decodeTps: series.decodeTps,
    prefixCacheHitsTps: series.prefixCacheHitsTps ?? [],
    hostKvCacheUsage: series.hostKvCacheUsage ?? [],
    kvCacheUsageByEngine: collapseKvByWorker(sources) ?? series.kvCacheUsageByEngine ?? [],
    metricSources: sources.map(({ source }) => ({ source })),
  };
}

function compareJsonbKeys(a: string, b: string): number {
  const bytesA = Buffer.byteLength(a);
  const bytesB = Buffer.byteLength(b);
  if (bytesA !== bytesB) return bytesA - bytesB;
  if (bytesA === a.length && bytesB === b.length) return a < b ? -1 : a > b ? 1 : 0;
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

function inJsonbKeyOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inJsonbKeyOrder);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => compareJsonbKeys(a, b))
      .map(([key, item]) => [key, inJsonbKeyOrder(item)]),
  );
}

export function encodeChartSeriesSummary(chartSeriesJson: string): Buffer {
  const series = inJsonbKeyOrder(JSON.parse(chartSeriesJson)) as ChartSeries;
  const sources: KvMetricSource[] = (series.metricSources ?? []).map((source) => ({
    source: source.source,
    kvCacheUsage: source.kvCacheUsage ?? [],
    kvCacheUsageByEngine: source.kvCacheUsageByEngine ?? [],
  }));
  const summary = summarizeChartSeries(series, sources);
  return gzipSync(JSON.stringify(withWorkerRates(summary, series.metricSources ?? [])));
}

export function decodeChartSeriesSummary(gz: Uint8Array): StoredSummary {
  return JSON.parse(gunzipSync(gz).toString('utf8')) as StoredSummary;
}
