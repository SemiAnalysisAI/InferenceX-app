import { agrees } from './agentx-counters';
import { endpointDiagnostics, scopeChartSources } from './chart-source-scope';
import { trtTokenTiers } from './chart-trt-tiers';
import { collectMetricPhases } from './gzip-json-stream';
import { redactText } from './log-redaction';
import {
  selectServerMetricsAdapter,
  type MetricSource,
  type ServerMetricsContext,
} from './server-metrics-adapters';

// Charts stored under a version missing from READABLE_CHART_VERSIONS rebuild from raw metrics, up to minutes each.
export const CHART_SERIES_VERSION = 29;

export interface TimeSeriesPoint {
  t: number;
  value: number;
}

export interface QueueDepthPoint {
  t: number;
  running: number;
  waiting: number;
  total: number;
}

export interface ChartSeries {
  version: number;
  /** Internal only: a new scoped result must not be replaced by legacy worker sums. */
  serviceSource?: 'frontend' | 'workers';
  /** TokenSpeed DP endpoints can outnumber the configured P/D replicas. */
  tokenSpeedCoverageVerified?: true;
  /** Both client axes and the frontend's own paired cache/input windows are validated. */
  frontendCacheVerified?: true;
  startNs: number;
  endNs: number;
  durationS: number;
  timeslicesCount: number;
  kvCacheUsage: TimeSeriesPoint[];
  prefixCacheHitRate: TimeSeriesPoint[];
  queueDepth: QueueDepthPoint[];
  promptTokensBySource: Record<string, TimeSeriesPoint[]>;
  prefillTps: TimeSeriesPoint[];
  decodeTps: TimeSeriesPoint[];
  prefixCacheHitsTps: TimeSeriesPoint[];
  hostKvCacheUsage: TimeSeriesPoint[];
  kvCacheUsageByEngine: { engineLabel: string; points: TimeSeriesPoint[] }[];
  metricSources: MetricSourceSeries[];
}

export interface MetricSourceSeries {
  source: MetricSource;
  kvCacheUsage: TimeSeriesPoint[];
  prefixCacheHitRate: TimeSeriesPoint[];
  queueDepth: QueueDepthPoint[];
  promptTokensBySource: Record<string, TimeSeriesPoint[]>;
  promptTps: TimeSeriesPoint[];
  generationTps: TimeSeriesPoint[];
  prefixCacheHitsTps: TimeSeriesPoint[];
  hostKvCacheUsage: TimeSeriesPoint[];
  kvCacheUsageByEngine: { engineLabel: string; points: TimeSeriesPoint[] }[];
}

/** A selector needs a plottable measurement, not just a role or histogram marker. */
export function hasChartMeasurements(series: MetricSourceSeries): boolean {
  return [
    series.kvCacheUsage,
    series.prefixCacheHitRate,
    series.queueDepth,
    series.promptTps,
    series.generationTps,
    series.prefixCacheHitsTps,
    series.hostKvCacheUsage,
    ...Object.values(series.promptTokensBySource ?? {}),
    ...(series.kvCacheUsageByEngine ?? []).map((engine) => engine.points),
  ].some((points) => points?.length > 0);
}

interface RawSlice {
  start_ns?: number;
  end_ns?: number;
  is_complete?: boolean;
  avg?: number;
  rate?: number;
  total?: number;
  sum?: number;
}

/** `total` and `sum` are per-slice counts; the rest are levels or tok/s rates. */
type RawSliceField = 'avg' | 'rate' | 'sumRate' | 'total' | 'sum';

export interface RawSeries {
  endpoint_url?: string;
  labels?: Record<string, string>;
  stats?: { count?: number; sum?: number; total?: number };
  timeslices?: RawSlice[];
  /** Set on warmup-phase series merged into the chart; kept out of token totals. */
  warmup?: true;
}

export interface RawMetric {
  series?: RawSeries[];
}

export type MetricsMap = Record<string, RawMetric>;

/** TokenSpeed exports its counters with or without Prometheus' `_total` suffix. */
const tokenspeedCounter = (stem: string): string[] => [
  `tokenspeed:${stem}`,
  `tokenspeed:${stem}_total`,
];
const TOKENSPEED_PROMPT_COUNTERS = tokenspeedCounter('prompt_tokens');
const TOKENSPEED_GENERATION_COUNTERS = tokenspeedCounter('generation_tokens');
/** Prompt tokens of admitted requests; prefix hits are counted at admission against these. */
const TOKENSPEED_ADMITTED_COUNTERS = tokenspeedCounter('prefix_prompt_tokens');
const TOKENSPEED_DEVICE_HIT_COUNTERS = tokenspeedCounter('prefix_device_hit_tokens');
/** Absent until a Host cache serves a hit. */
const TOKENSPEED_HOST_HIT_COUNTERS = tokenspeedCounter('prefix_host_hit_tokens');
/** Admission histogram weighted by prompt tokens, so its sum is Host hit tokens. */
const TOKENSPEED_HOST_HIT_HISTOGRAM = 'tokenspeed:prefix_host_hit_ratio';
/** Host pool size by state; its total is zero when no Host cache is configured. */
const TOKENSPEED_HOST_CACHE_BLOCKS = 'tokenspeed:host_cache_blocks';
/** Exported by the decode side of a prefill/decode-disaggregated deployment only. */
const TOKENSPEED_DECODE_ADMISSION_COUNTERS = tokenspeedCounter('decode_prefix_prompt_tokens');
const TOKENSPEED_PREFILL_COUNTERS = [
  ...TOKENSPEED_PROMPT_COUNTERS,
  ...TOKENSPEED_ADMITTED_COUNTERS,
  ...TOKENSPEED_DEVICE_HIT_COUNTERS,
  ...TOKENSPEED_HOST_HIT_COUNTERS,
  TOKENSPEED_HOST_HIT_HISTOGRAM,
];

/** Chart band for an off-GPU vLLM cache tier (vllm-project/vllm#56318). */
const vllmTierLabel = (source: string): string =>
  source === 'host'
    ? 'cache hit (CPU offload)'
    : source === 'disk'
      ? 'cache hit (storage)'
      : 'external_kv_transfer';

export const CHART_METRIC_KEYS = new Set([
  'vllm:kv_cache_usage_perc',
  'vllm:gpu_cache_usage_perc',
  'vllm:prefix_cache_hits',
  'vllm:prefix_cache_queries',
  'vllm:num_requests_running',
  'vllm:num_requests_waiting',
  'vllm:prompt_tokens',
  'vllm:generation_tokens',
  'vllm:prompt_tokens_by_source',
  // Per-tier hits (vllm-project/vllm#56318), exported with or without `_total`.
  'vllm:prompt_tokens_cached_by_source',
  'vllm:prompt_tokens_cached_by_source_total',
  'vllm:request_decode_time_seconds',
  'tilert:prompt_tokens',
  'tilert:generation_tokens',
  'tokenspeed:kv_cache_usage_perc',
  'tokenspeed:num_requests_running',
  'tokenspeed:num_requests_waiting',
  ...TOKENSPEED_PREFILL_COUNTERS,
  ...TOKENSPEED_GENERATION_COUNTERS,
  ...TOKENSPEED_DECODE_ADMISSION_COUNTERS,
  TOKENSPEED_HOST_CACHE_BLOCKS,
  'sglang:token_usage',
  'sglang:cached_tokens',
  'sglang:prompt_tokens',
  'sglang:generation_tokens',
  'sglang:num_running_reqs',
  'sglang:num_queue_reqs',
  'sglang:realtime_tokens',
  'sglang:hicache_host_used_tokens',
  'sglang:hicache_host_total_tokens',
  'atom:kv_cache_usage_ratio',
  'atom:host_kv_cache_usage_ratio',
  'atom:prefix_cache_cached_tokens',
  'atom:prefix_cache_full_tokens',
  'atom:prefix_cache_offload_tokens',
  'atom:prefix_cache_hit_ratio',
  'atom:prefill_batch_tokens',
  'atom:requests_running',
  'atom:requests_waiting',
  'atom:prompt_tokens',
  'atom:generation_tokens',
  'dynamo_component_gpu_cache_usage_percent',
  'dynamo_frontend_input_sequence_tokens',
  'dynamo_frontend_input_tokens',
  'dynamo_frontend_output_tokens',
  'dynamo_frontend_cached_tokens',
  'trtllm_kv_cache_utilization',
  'trtllm_kv_cache_host_utilization',
  'trtllm_kv_cache_hit_rate',
  'trtllm_prompt_cached_tokens',
  'trtllm_prompt_cached_tokens_total',
  'trtllm_prompt_cache_hit_tokens',
  'trtllm_prompt_tokens',
  'trtllm_prompt_tokens_total',
  'trtllm_prefill_batch_tokens',
  'trtllm_generation_tokens',
  'trtllm_generation_tokens_total',
  'trtllm_num_requests_running',
  'trtllm_num_requests_waiting',
  'trtllm_request_type',
  'trtllm_request_type_total',
  'trtllm_openengine_rpc_outcomes',
  'trtllm_openengine_requests',
]);

// Raw Prometheus names and AIPerf's exported family names are aliases.
const tokenCounter =
  /^(?:(?:vllm|tilert|sglang|atom|tokenspeed):|trtllm_)(?:prompt|generation)_tokens$/u;
const aliases = new Map<string, string[]>();
for (const name of CHART_METRIC_KEYS) {
  if (
    !tokenCounter.test(name) &&
    !/^(?:atom:|dynamo_frontend_|trtllm_prompt_cache_hit_tokens$)/u.test(name)
  )
    continue;
  const alternatives = [`${name}_total`];
  if (name.startsWith('atom:')) {
    const mesh = name.replace('atom:', 'atom_');
    alternatives.push(mesh, `${mesh}_total`);
  }
  aliases.set(name, alternatives);
}
for (const keys of aliases.values()) for (const key of keys) CHART_METRIC_KEYS.add(key);

// A matching profiling total alone cannot select between different chart
// windows. A copy must also reproduce the measured deltas and rates.
function sameTokenSeries(a: RawSeries, b: RawSeries): boolean {
  if (a.stats?.total !== b.stats?.total) return false;
  const left = a.timeslices ?? [];
  const right = b.timeslices ?? [];
  return (
    left.length === right.length &&
    left.every((slice, i) => {
      const other = right[i]!;
      return (
        slice.start_ns === other.start_ns &&
        slice.end_ns === other.end_ns &&
        (slice.is_complete === false) === (other.is_complete === false) &&
        slice.rate === other.rate &&
        intervalCount(slice) === intervalCount(other)
      );
    })
  );
}

// Match spellings before role selection and shard averaging. Never discard
// a second worker just because the first one exported an unsuffixed name.
function tokenAliasRows(raw: MetricsMap, names: string[]): RawSeries[] | null {
  const present = names.filter((name) => raw[name]?.series?.length);
  if (present.length === 0) return [];
  if (present.length === 1) return raw[present[0]!]!.series!;
  const merged = new Map<string, RawSeries[]>();
  for (const name of present) {
    const groups = new Map<string, RawSeries[]>();
    for (const row of raw[name]!.series!) {
      const key = JSON.stringify([
        row.endpoint_url ?? '',
        Object.entries(row.labels ?? {}).toSorted(),
      ]);
      const rows = groups.get(key) ?? [];
      rows.push(row);
      groups.set(key, rows);
    }
    for (const [key, rows] of groups) {
      const prior = merged.get(key);
      if (!prior) {
        merged.set(key, rows);
        continue;
      }
      const endpoint = rows[0]!.endpoint_url;
      if (!endpoint || endpoint.includes('***') || rows.length !== prior.length) return null;
      const remaining = [...prior];
      for (const row of rows) {
        const match = remaining.findIndex((other) => sameTokenSeries(row, other));
        if (match === -1) return null;
        remaining.splice(match, 1);
      }
    }
  }
  return [...merged.values()].flat();
}

// TileRT decodes behind a vLLM prefill and names its metrics after vLLM's.
function tilertAsVllmDecode(raw: MetricsMap): MetricsMap {
  const metrics = { ...raw };
  for (const [name, metric] of Object.entries(raw)) {
    if (!name.startsWith('tilert:')) continue;
    delete metrics[name];
    // TileRT reports no waiting count, and a running count alone unpairs the queue depth.
    if (name === 'tilert:num_requests_running') continue;
    const vllm = name.replace('tilert:', 'vllm:');
    const decode = (metric.series ?? []).map((s) => ({
      ...s,
      labels: { ...s.labels, engine_type: 'decode' },
    }));
    metrics[vllm] = { series: [...(raw[vllm]?.series ?? []), ...decode] };
  }
  return metrics;
}

function normalizePhase(input: MetricsMap, conflicts?: Set<string>): MetricsMap {
  const raw = tilertAsVllmDecode(input);
  const metrics = { ...raw };
  for (const [name, alternatives] of aliases) {
    if (tokenCounter.test(name)) {
      if (!alternatives.some((alias) => raw[alias])) continue;
      const series = tokenAliasRows(raw, [name, ...alternatives]);
      for (const alias of alternatives) delete metrics[alias];
      if (series === null) {
        conflicts?.add(name);
        delete metrics[name];
      } else if (series.length > 0) metrics[name] = { series };
      continue;
    }
    for (const alias of alternatives) {
      if (!metrics[name]?.series?.length && raw[alias]) metrics[name] = raw[alias]!;
      delete metrics[alias];
    }
  }
  // Frontend admission and cache observations can be histograms. A token
  // count is their sum, not their observation count or average length.
  for (const name of ['dynamo_frontend_input_sequence_tokens', 'dynamo_frontend_cached_tokens']) {
    const rows = metrics[name]?.series;
    if (!rows) continue;
    metrics[name] = {
      series: rows.map((s) => ({
        ...s,
        timeslices: s.timeslices?.map((slice) => {
          if (
            slice.sum === undefined ||
            slice.start_ns === undefined ||
            slice.end_ns === undefined ||
            slice.end_ns <= slice.start_ns
          )
            return slice;
          return {
            ...slice,
            total: slice.sum,
            rate: (slice.sum * 1e9) / (slice.end_ns - slice.start_ns),
          };
        }),
      })),
    };
  }
  return metrics;
}

function mergePhaseMetrics(profiling: MetricsMap, warmup: MetricsMap): MetricsMap {
  if (Object.keys(warmup).length === 0) return profiling;
  const out: MetricsMap = {};
  for (const name of new Set([...Object.keys(profiling), ...Object.keys(warmup)])) {
    out[name] = {
      series: [
        ...(profiling[name]?.series ?? []),
        ...(warmup[name]?.series ?? []).map((s) => ({ ...s, warmup: true as const })),
      ],
    };
  }
  return out;
}

/**
 * Exact prompt-token counts with the chart's series selection. Summing grid
 * rates instead counts a short phase-boundary slice's tok/s as a full tick.
 */
export interface PromptTokenTotals {
  prompt: number;
  prefixCacheHits: number;
  bySource: Record<string, number>;
  /** Disaggregated TRT-LLM run whose endpoints carry no role. */
  rolesUnidentified?: true;
  /** No usable tier-specific scalar. Missing or partial evidence is not a zero hit rate. */
  cacheEvidenceMissing?: true;
  /** Endpoint copies could not be reconciled with independent profiling totals. */
  mirrorsUnresolved?: true;
  /** Copies agree on service volume but disagree on reuse. */
  mirrorCacheHeld?: true;
  /** The chart and stats still have measured combined reuse, without a tier attribution. */
  combinedCacheVerified?: true;
  /** Per-tier TRT counters passed the paired reference and window checks. */
  trtTiersVerified?: true;
  /** TokenSpeed Host cache that is configured, so zero CPU offload hits is a measured zero. */
  hostCacheConfigured?: true;
}

export interface ChartData {
  series: ChartSeries;
  promptTokenTotals: PromptTokenTotals;
  /** Rebuild-only diagnostics. Never persist them as measurements. */
  rejectedAliases?: ('prefill' | 'decode')[];
  rejectedCacheWindows?: true;
  /** The worker counters pool unassigned prefill and decode endpoints. */
  pooled?: true;
}

export async function computeChartData(
  blob: Buffer | null,
  context: ServerMetricsContext = {},
): Promise<ChartData | null> {
  if (!blob) return null;
  let phases: { metrics: MetricsMap; warmupMetrics: MetricsMap };
  try {
    phases = await collectMetricPhases<RawMetric>(blob, CHART_METRIC_KEYS);
  } catch {
    return null;
  }
  return computeChartDataFromMetricPhases(phases.metrics, phases.warmupMetrics, context);
}

export async function computeChartSeries(
  blob: Buffer | null,
  context: ServerMetricsContext = {},
): Promise<ChartSeries | null> {
  const data = await computeChartData(blob, context);
  return data?.series ?? null;
}

export function computeChartDataFromMetricPhases(
  profiling: MetricsMap,
  warmup: MetricsMap,
  context: ServerMetricsContext = {},
): ChartData {
  // Warmup series stay in the chart but not in the run's token totals, which must
  // match the profiling window the run reports its rates over.
  const conflicts = new Set<string>();
  const data = buildChartData(
    mergePhaseMetrics(normalizePhase(profiling, conflicts), normalizePhase(warmup)),
    context,
  );
  if (conflicts.size > 0) {
    const { series, promptTokenTotals } = data;
    data.rejectedAliases = [...conflicts].map((name) =>
      name.endsWith('prompt_tokens') ? 'prefill' : 'decode',
    );
    // A warmup copy or a batch histogram cannot restore a disputed axis.
    // Independently verified frontend counters remain a separate source.
    if (series.serviceSource !== 'frontend') {
      for (const name of conflicts) {
        if (name.endsWith('prompt_tokens')) {
          series.prefillTps = [];
          promptTokenTotals.prompt = 0;
        } else series.decodeTps = [];
      }
    }
    if (!series.frontendCacheVerified) {
      series.prefixCacheHitRate = [];
      series.prefixCacheHitsTps = [];
      series.promptTokensBySource = {};
      promptTokenTotals.cacheEvidenceMissing = true;
      promptTokenTotals.bySource = {};
      promptTokenTotals.prefixCacheHits = 0;
      delete promptTokenTotals.combinedCacheVerified;
      delete promptTokenTotals.trtTiersVerified;
    }
  }
  return data;
}

const INTRA_ENGINE_SHARD_LABELS = new Set(['tp_rank', 'pp_rank', 'ep_rank', 'moe_ep_rank']);

function seriesIdentityKey(s: RawSeries): string {
  const labels = s.labels ?? {};
  const names = Object.keys(labels)
    .filter((name) => !INTRA_ENGINE_SHARD_LABELS.has(name))
    .toSorted();
  if (names.length === 0) return `@${s.endpoint_url ?? ''}`;
  return names.map((name) => `${name}\u0001${labels[name]}`).join('\u0002');
}

function intervalCount(slice: RawSlice) {
  if (slice.total !== undefined) return slice.total;
  const seconds = ((slice.end_ns ?? 0) - (slice.start_ns ?? 0)) / 1e9;
  return seconds > 0 && slice.rate !== undefined ? slice.rate * seconds : undefined;
}

// Intra-engine shards are copies, not independent workers. Collapse them
// before both the per-window validity check and the counter calculation.
// Never use the grid to align unrelated numerator and denominator windows.
function logicalShardRows(rows: readonly RawSeries[]): readonly RawSeries[] {
  const shard = (row: RawSeries) =>
    Object.keys(row.labels ?? {}).some((key) => INTRA_ENGINE_SHARD_LABELS.has(key));
  if (rows.length < 2 || !rows.some(shard)) return rows;
  const groups = new Map<string, RawSeries[]>();
  const output: RawSeries[] = [];
  for (const row of rows) {
    if (!shard(row)) {
      output.push(row);
      continue;
    }
    const key = JSON.stringify([row.warmup, row.endpoint_url, seriesIdentityKey(row)]);
    const copies = groups.get(key) ?? [];
    copies.push(row);
    groups.set(key, copies);
  }
  for (const copies of groups.values()) {
    const first = copies[0]!;
    const shardIds = new Set(
      copies.map((row) =>
        JSON.stringify([...INTRA_ENGINE_SHARD_LABELS].map((key) => row.labels?.[key])),
      ),
    );
    if (shardIds.size < 2) {
      output.push(...copies);
      continue;
    }
    const slices = copies
      .flatMap((row) => row.timeslices ?? [])
      .filter((ts) => Number.isFinite(ts.start_ns))
      .sort((a, b) => a.start_ns! - b.start_ns!);
    const timeslices: RawSlice[] = [];
    for (let i = 0; i < slices.length;) {
      const base = slices[i]!;
      let end = i + 1;
      while (end < slices.length && sameShardWindow(base, slices[end]!)) end++;
      const sample = { ...base };
      if (end > i + 1) {
        for (const field of ['avg', 'rate', 'total', 'sum'] as const) {
          let sum = 0;
          let count = 0;
          for (let k = i; k < end; k++) {
            const slice = slices[k]!;
            const value = field === 'total' ? intervalCount(slice) : slice[field];
            if (value === undefined) continue;
            sum += value;
            count++;
          }
          if (count) sample[field] = sum / count;
        }
      }
      timeslices.push(sample);
      i = end;
    }
    output.push({ ...first, timeslices });
  }
  return output;
}

function sameShardWindow(a: RawSlice, b: RawSlice): boolean {
  if (a.start_ns === b.start_ns) return a.end_ns === b.end_ns;
  if (a.end_ns === undefined || b.end_ns === undefined) return false;
  // Allow scrape jitter only between copies of this same counter. Require
  // both edges within 1% of the shorter observation, including partial bins.
  const tolerance = Math.min(a.end_ns - a.start_ns!, b.end_ns - b.start_ns!) * 0.01;
  return b.start_ns! - a.start_ns! <= tolerance && Math.abs(b.end_ns - a.end_ns) <= tolerance;
}

const ENGINE_ROLE_BY_NATIVE_LABEL: Record<string, string> = {
  prefill: 'prefill',
  decode: 'decode',
  backend: 'decode',
};

function labelOrNull(labels: Record<string, string>, ...names: string[]): string | null {
  for (const name of names) {
    const value = labels[name]?.trim();
    if (value) return value;
  }
  return null;
}

function engineRankLabel(labels: Record<string, string>): string | null {
  return labelOrNull(labels, 'engine', 'engine_idx', 'dp_rank');
}

function engineRoleLabel(labels: Record<string, string>): string | null {
  for (const name of ['engine_type', 'dynamo_component']) {
    const native = labelOrNull(labels, name);
    const role = native ? ENGINE_ROLE_BY_NATIVE_LABEL[native] : undefined;
    if (role) return role;
  }
  return null;
}

function engineRankSortKey(rank: string | null): number {
  return rank !== null && /^\d+$/u.test(rank) ? Number(rank) : Number.POSITIVE_INFINITY;
}

const ROLE_SORT_ORDER: Record<string, number> = { prefill: 0, decode: 1 };
function engineRoleSortKey(role: string | null): number {
  return role === null ? 2 : (ROLE_SORT_ORDER[role] ?? 2);
}

function endpointHostPort(endpointUrl: string): string | null {
  const hostPort = /^\w+:\/\/(?<hostPort>[^/]+)/u.exec(endpointUrl)?.groups?.['hostPort'];
  return hostPort ?? (endpointUrl || null);
}

function engineDiscriminator(
  labels: Record<string, string>,
  endpointUrl: string,
  preferEndpoint = false,
): string | null {
  const worker = preferEndpoint ? null : labelOrNull(labels, 'worker_id');
  if (worker) return worker.length > 4 ? worker.slice(-4) : worker;
  const hostPort = endpointHostPort(endpointUrl);
  return hostPort === null ? null : redactText(hostPort);
}

const MIRROR_MEAN_TOLERANCE = 0.02;

const MIRROR_RATE_RELATIVE_TOLERANCE = 0.05;

function looksMirrored(means: readonly number[], field: RawSliceField): boolean {
  const spread = Math.max(...means) - Math.min(...means);
  if (field === 'avg') return spread <= MIRROR_MEAN_TOLERANCE;
  const scale = Math.max(...means.map((m) => Math.abs(m)));
  if (scale === 0) return true;
  return spread <= MIRROR_RATE_RELATIVE_TOLERANCE * scale;
}

interface LogicalEngine {
  engineLabel: string;
  points: TimeSeriesPoint[];
}

type ScrapeMap = Map<number, { sum: number; count: number }>;

interface EngineGroup {
  labels: Record<string, string>;
  byEndpoint: Map<string, ScrapeMap>;
}

interface ResolvedEngine {
  rank: string | null;
  role: string | null;
  discriminator: string | null;
  workerKey: string | null;
  order: number;
  points: TimeSeriesPoint[];
}

function scrapesToPoints(scrapes: ScrapeMap, tOf: (ns: number) => number): TimeSeriesPoint[] {
  return [...scrapes.entries()]
    .toSorted((a, b) => a[0] - b[0])
    .map(([startNs, { sum, count }]) => ({ t: tOf(startNs), value: sum / count }));
}

function meanOf(scrapes: ScrapeMap): number {
  let total = 0;
  for (const { sum, count } of scrapes.values()) total += sum / count;
  return scrapes.size === 0 ? 0 : total / scrapes.size;
}

function spanOf(scrapes: ScrapeMap): number {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const ns of scrapes.keys()) {
    if (ns < lo) lo = ns;
    if (ns > hi) hi = ns;
  }
  return hi >= lo ? hi - lo : 0;
}

// AIPerf can end a phase with a sub-millisecond scrape. Its instantaneous
// rate is not sustained for a full grid tick. Bin only the observed delta;
// keep the actual duration for total-count and coverage calculations.
function binnedCounter(
  ts: RawSlice,
  field: 'rate' | 'sumRate',
  durationS: number,
  tickS: number | null,
) {
  const rate =
    field === 'rate'
      ? ts.rate
      : ts.sum !== undefined && durationS > 0
        ? ts.sum / durationS
        : undefined;
  const bin = tickS ?? (ts.is_complete === false ? 1 : null);
  if (!bin || durationS >= bin || (ts.is_complete !== false && durationS <= 0)) return rate;
  if (!(durationS > 0)) return;
  const delta =
    field === 'sumRate'
      ? ts.sum
      : (ts.total ?? (rate === undefined ? undefined : rate * durationS));
  return delta === undefined ? undefined : delta / bin;
}

function resolveComponents(
  series: readonly RawSeries[] | undefined,
  tOf: (ns: number) => number,
  field: RawSliceField = 'avg',
  tickS: number | null = null,
): ResolvedEngine[] {
  const groups = new Map<string, EngineGroup>();
  for (const s of logicalShardRows(series ?? [])) {
    const key = seriesIdentityKey(s);
    let group = groups.get(key);
    if (!group) {
      group = { labels: s.labels ?? {}, byEndpoint: new Map() };
      groups.set(key, group);
    }
    const endpoint = s.endpoint_url ?? '';
    let scrapes = group.byEndpoint.get(endpoint);
    if (!scrapes) {
      scrapes = new Map();
      group.byEndpoint.set(endpoint, scrapes);
    }
    for (const ts of s.timeslices ?? []) {
      if (typeof ts.start_ns !== 'number' || !Number.isFinite(ts.start_ns)) continue;
      const durationS =
        typeof ts.start_ns === 'number' && typeof ts.end_ns === 'number'
          ? (ts.end_ns - ts.start_ns) / 1e9
          : 0;
      const value =
        field === 'sumRate' || field === 'rate'
          ? binnedCounter(ts, field, durationS, tickS)
          : field === 'total'
            ? intervalCount(ts)
            : ts[field];
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      const at = scrapes.get(ts.start_ns);
      if (at) {
        at.sum += value;
        at.count++;
      } else {
        scrapes.set(ts.start_ns, { sum: value, count: 1 });
      }
    }
  }

  const resolved: ResolvedEngine[] = [];
  for (const group of groups.values()) {
    const endpoints = [...group.byEndpoint]
      .filter(([, scrapes]) => scrapes.size > 0)
      .toSorted((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    if (endpoints.length === 0) continue;

    const rank = engineRankLabel(group.labels);
    const role = engineRoleLabel(group.labels);
    const workerId = labelOrNull(group.labels, 'worker_id');
    const push = (endpointUrl: string, scrapes: ScrapeMap, preferEndpoint: boolean) => {
      resolved.push({
        rank,
        role,
        discriminator: engineDiscriminator(group.labels, endpointUrl, preferEndpoint),
        workerKey: workerId ?? (endpointUrl || null),
        order: resolved.length,
        points: scrapesToPoints(scrapes, tOf),
      });
    };

    if (endpoints.length === 1) {
      push(endpoints[0]![0], endpoints[0]![1], false);
      continue;
    }

    const means = endpoints.map(([, scrapes]) => meanOf(scrapes));
    const mirrored = looksMirrored(means, field);
    if (!mirrored) {
      for (const [endpointUrl, scrapes] of endpoints) push(endpointUrl, scrapes, true);
      continue;
    }
    const best = endpoints.reduce((a, b) => {
      const sa = spanOf(a[1]);
      const sb = spanOf(b[1]);
      if (sb !== sa) return sb > sa ? b : a;
      if (b[1].size !== a[1].size) return b[1].size > a[1].size ? b : a;
      return a;
    });
    push(best[0], best[1], false);
  }

  return resolved.toSorted(
    (a, b) =>
      engineRoleSortKey(a.role) - engineRoleSortKey(b.role) ||
      engineRankSortKey(a.rank) - engineRankSortKey(b.rank) ||
      (a.discriminator ?? '').localeCompare(b.discriminator ?? '') ||
      a.order - b.order,
  );
}

function resolveLogicalEngines(
  series: readonly RawSeries[] | undefined,
  tOf: (ns: number) => number,
): LogicalEngine[] {
  const ordered = resolveComponents(series, tOf, 'avg');

  const roles = new Set(ordered.map((e) => e.role).filter((r) => r !== null));
  const showRole = roles.size > 1;
  const withBase = ordered.map((engine, idx) => {
    const named =
      showRole && engine.role
        ? engine.rank === null
          ? engine.role
          : `${engine.role} ${engine.rank}`
        : engine.rank;
    return { ...engine, base: named ?? engine.discriminator ?? `#${idx}` };
  });

  const baseCounts = new Map<string, number>();
  for (const engine of withBase) {
    baseCounts.set(engine.base, (baseCounts.get(engine.base) ?? 0) + 1);
  }
  const used = new Set<string>();
  return withBase.map((engine) => {
    let label = engine.base;
    if ((baseCounts.get(engine.base) ?? 0) > 1 && engine.discriminator) {
      label = `${engine.base} (${engine.discriminator})`;
    }
    let candidate = label;
    for (let n = 2; used.has(candidate); n++) candidate = `${label} #${n}`;
    used.add(candidate);
    return { engineLabel: candidate, points: engine.points };
  });
}

export function averageAcrossEngines(
  engines: readonly { points: TimeSeriesPoint[] }[],
): TimeSeriesPoint[] {
  const active = engines.filter((engine) => engine.points.length > 0);
  if (active.length === 0) return [];
  if (active.length === 1) return active[0]!.points;

  const timeline = [...new Set(active.flatMap((e) => e.points.map((p) => p.t)))].toSorted(
    (a, b) => a - b,
  );
  const cursors: number[] = Array.from({ length: active.length }, () => -1);
  const lastT = active.map((engine) => engine.points.at(-1)!.t);
  const carryLimit = active.map((engine) => carryLimitSeconds(engine.points));
  const out: TimeSeriesPoint[] = [];
  for (const t of timeline) {
    let sum = 0;
    let n = 0;
    for (const [i, engine] of active.entries()) {
      const points = engine.points;
      let cursor = cursors[i]!;
      while (cursor + 1 < points.length && points[cursor + 1]!.t <= t) cursor++;
      cursors[i] = cursor;
      if (cursor < 0 || t > lastT[i]!) continue;
      if (t - points[cursor]!.t > carryLimit[i]!) continue;
      sum += points[cursor]!.value;
      n++;
    }
    if (n > 0) out.push({ t, value: sum / n });
  }
  return out;
}

function carryLimitSeconds(points: readonly TimeSeriesPoint[]): number {
  if (points.length < 2) return Number.POSITIVE_INFINITY;
  const gaps: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const gap = points[i]!.t - points[i - 1]!.t;
    if (gap > 0) gaps.push(gap);
  }
  if (gaps.length === 0) return Number.POSITIVE_INFINITY;
  gaps.sort((a, b) => a - b);
  return 5 * gaps[gaps.length >> 1]!;
}

const MAX_TICK_NS = 300 * 1e9;
const MAX_GRID_TICKS = 500_000;
const GRID_EPSILON = 1e-6;

function canonicalTickNs(metrics: MetricsMap): number | null {
  let best: readonly RawSlice[] | null = null;
  for (const metricMeta of Object.values(metrics)) {
    for (const s of metricMeta?.series ?? []) {
      const ts = s.timeslices ?? [];
      if (ts.length > (best?.length ?? 0)) best = ts;
    }
  }
  if (!best || best.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < best.length; i++) {
    const a = best[i - 1]!.start_ns;
    const b = best[i]!.start_ns;
    if (typeof a !== 'number' || typeof b !== 'number') continue;
    const gap = b - a;
    if (gap > 0 && gap <= MAX_TICK_NS) gaps.push(gap);
  }
  if (gaps.length === 0) return null;
  gaps.sort((a, b) => a - b);
  const median = gaps[gaps.length >> 1]!;
  return median > 0 ? median : null;
}

interface StepCursor {
  points: readonly TimeSeriesPoint[];
  carryLimit: number;
  cursor: number;
  requireInterior: boolean;
}

function stepValueAt(state: StepCursor, t: number, epsilon: number): number | null {
  const { points } = state;
  while (state.cursor + 1 < points.length && points[state.cursor + 1]!.t <= t + epsilon)
    state.cursor++;
  if (state.cursor < 0 || t > points.at(-1)!.t + epsilon) return null;
  if (t - points[state.cursor]!.t > state.carryLimit) return null;
  return points[state.cursor]!.value;
}

function sumOntoGrid(
  components: readonly ResolvedEngine[],
  tickS: number | null,
  origin: number,
  counter: boolean,
): TimeSeriesPoint[] {
  const active = components.filter(({ points }) => points.length > 0);
  if (active.length === 0) return [];
  const first = Math.min(...active.map(({ points }) => points[0]!.t));
  const last = Math.max(...active.map(({ points }) => points.at(-1)!.t));
  if (!Number.isFinite(first) || !Number.isFinite(last)) return [];

  let timeline: number[];
  if (tickS && tickS > 0) {
    const firstTick = Math.ceil((first - origin) / tickS - GRID_EPSILON);
    const lastTick = Math.floor((last - origin) / tickS + GRID_EPSILON);
    const ticks = lastTick - firstTick + 1;
    if (ticks < 1 || ticks > MAX_GRID_TICKS) return [];
    timeline = Array.from({ length: ticks }, (_, i) => origin + (firstTick + i) * tickS);
  } else {
    timeline = [...new Set(active.flatMap(({ points }) => points.map((p) => p.t)))].toSorted(
      (a, b) => a - b,
    );
  }

  const states: StepCursor[] = active.map(({ points, rank }) => ({
    points,
    requireInterior: counter && tickS !== null && rank !== null,
    // A sampled rate or queue observation is not evidence for the next
    // missing interval. Still allow sub-tick offsets between workers.
    carryLimit: tickS ? tickS * (1 - GRID_EPSILON) : 0,
    cursor: -1,
  }));
  const out: TimeSeriesPoint[] = [];
  for (const t of timeline) {
    let sum: number | null = null;
    for (const state of states) {
      const value = stepValueAt(state, t, (tickS ?? 0) * GRID_EPSILON);
      if (value === null) {
        // A named rank that resumes later was not measured at this tick.
        // Do not turn the other ranks into a complete counter sum. Each
        // component keeps its own edges, including staggered worker starts.
        if (state.requireInterior && state.cursor >= 0 && t < state.points.at(-1)!.t) {
          sum = null;
          break;
        }
        continue;
      }
      sum = (sum ?? 0) + value;
    }
    if (sum !== null) out.push({ t, value: sum });
  }
  return out;
}

type Clock = ((ns: number) => number) & { profileStart?: number };

function summedSeries(
  series: readonly RawSeries[] | undefined,
  tOf: Clock,
  field: RawSliceField,
  tickS: number | null,
): TimeSeriesPoint[] {
  const sample = (rows: readonly RawSeries[] | undefined, origin: number) =>
    sumOntoGrid(resolveComponents(rows, tOf, field, tickS), tickS, origin, field !== 'avg');
  const boundary = tOf.profileStart;
  if (boundary === undefined || field === 'avg') return sample(series, 0);
  // Never average two phase observations with a common timestamp, nor
  // carry the last warmup rate forward onto the first profiling tick.
  const warmup = sample(
    series?.filter((s) => s.warmup),
    0,
  ).filter((p) => p.t < boundary);
  return [
    ...warmup,
    ...sample(
      series?.filter((s) => !s.warmup),
      boundary,
    ),
  ];
}

function byT(points: readonly TimeSeriesPoint[]): Map<number, number> {
  return new Map(points.map((p) => [p.t, p.value]));
}

// A sampled rate isn't a token count. Keep raw profiling deltas (including
// fractional boundary windows) on the same sampled ticks as the rates.
function trtProfileDeltas(
  rows: readonly RawSeries[],
  tOf: (ns: number) => number,
  tickS: number | null,
) {
  const profile = rows.filter((row) => !row.warmup);
  const totals: RawSeries[] = [];
  for (const row of profile) {
    if (!row.timeslices?.length) return null;
    let previousEnd = -Infinity;
    let measured = 0;
    for (const { start_ns: start, end_ns: end, total, rate } of row.timeslices) {
      if (
        start === undefined ||
        end === undefined ||
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < previousEnd ||
        end <= start
      )
        return null;
      const count = total ?? (rate === undefined ? Number.NaN : rate * ((end - start) / 1e9));
      if (!Number.isFinite(count) || count < 0) return null;
      measured += count;
      previousEnd = end;
    }
    // FE histograms report sum; P counters report total. Use the same
    // component resolution as the chart rather than summing mirrored ranks.
    const reported = row.stats?.sum ?? row.stats?.total ?? measured;
    if (!Number.isFinite(reported) || reported < 0) return null;
    totals.push({ ...row, timeslices: [{ start_ns: 0, total: reported }] });
  }
  const [budget] = summedSeries(totals, () => 0, 'total', null);
  if (!budget) return null;
  return { budget: budget.value, deltas: byT(summedSeries(profile, tOf, 'total', tickS)) };
}

/** Check support before grid sampling. Two different worker windows can
 * otherwise land on the same tick, even with an impossible ratio on one rank. */
function pairedWindows(
  first: readonly RawSeries[] | undefined,
  second: readonly RawSeries[] | undefined,
  tOf: Clock,
  tickS: number | null,
  field: 'avg' | 'rate' | 'sum',
  ratio: boolean,
): Set<number> {
  const valid = new Set<number>();
  if (!first?.length || !second?.length) return valid;
  const groups = new Map<string, [RawSeries[], RawSeries[]]>();
  for (const side of [0, 1] as const) {
    for (const row of logicalShardRows(side === 0 ? first : second)) {
      const labels = row.labels ?? {};
      // The display rank is local to a worker. Keep independent DP ranks
      // even when an exporter also stamps every row with the same engine.
      const rank = engineRankLabel(labels);
      const index = labelOrNull(labels, 'engine_idx');
      const dp = labelOrNull(labels, 'dp_rank');
      const key = JSON.stringify([
        row.warmup,
        labels.metric_source ?? row.endpoint_url,
        labelOrNull(labels, 'worker_id'),
        rank,
        index === rank ? null : index,
        dp === rank ? null : dp,
      ]);
      const pair = groups.get(key) ?? [[], []];
      pair[side].push(row);
      groups.set(key, pair);
    }
  }
  const invalid = new Set<number>();
  for (const pair of groups.values()) {
    const windows = new Map<number, { end?: number; values: [number?, number?] }>();
    for (const side of [0, 1] as const) {
      for (const row of pair[side]) {
        for (const slice of row.timeslices ?? []) {
          const ns = slice.start_ns;
          if (ns === undefined || !Number.isFinite(ns)) continue;
          const window = windows.get(ns) ?? { end: slice.end_ns, values: [] };
          const value =
            field === 'avg'
              ? slice.avg
              : binnedCounter(
                  slice,
                  field === 'sum' && side === 0 ? 'sumRate' : 'rate',
                  ((slice.end_ns ?? ns) - ns) / 1e9,
                  tickS,
                );
          window.values[side] =
            value === undefined ||
            value < 0 ||
            !Number.isFinite(value) ||
            slice.end_ns !== window.end ||
            (slice.end_ns !== undefined && slice.end_ns <= ns)
              ? Number.NaN
              : (window.values[side] ?? 0) + value;
          windows.set(ns, window);
        }
      }
    }
    for (const [ns, window] of windows) {
      const [a, b] = window.values;
      const t = tOf(ns);
      const warmup = pair[0][0]?.warmup ?? pair[1][0]?.warmup;
      const boundary = field === 'avg' ? undefined : tOf.profileStart;
      const origin = warmup ? 0 : (boundary ?? 0);
      const tick = tickS ? origin + Math.ceil((t - origin) / tickS - GRID_EPSILON) * tickS : t;
      if (warmup && boundary !== undefined && tick >= boundary) continue;
      if (
        a === undefined ||
        b === undefined ||
        !Number.isFinite(a + b) ||
        (ratio && a > b) ||
        (field === 'rate' && !Number.isFinite(window.end))
      )
        invalid.add(tick);
      else valid.add(tick);
    }
  }
  for (const t of invalid) valid.delete(t);
  return valid;
}

/**
 * Every TokenSpeed endpoint is its own engine, so its counters are summed across endpoints
 * that share labels instead of being fused as mirrors. A disaggregated decode engine reports
 * the transferred prompt again, so prompt and prefix-hit counters skip the endpoints that
 * export the decode admission counter.
 */
function scopeTokenspeedCounters(metrics: MetricsMap, separateWorkers: boolean): MetricsMap {
  const decode = new Set<string>();
  for (const name of TOKENSPEED_DECODE_ADMISSION_COUNTERS) {
    for (const s of metrics[name]?.series ?? []) {
      if (s.endpoint_url) decode.add(s.endpoint_url);
    }
  }
  const scoped = { ...metrics };
  for (const name of Object.keys(metrics)) {
    if (!name.startsWith('tokenspeed:')) continue;
    const series = metrics[name]?.series;
    if (!series) continue;
    const servesPrefill = (s: RawSeries): boolean =>
      separateWorkers ||
      !TOKENSPEED_PREFILL_COUNTERS.includes(name) ||
      !s.endpoint_url ||
      !decode.has(s.endpoint_url);
    scoped[name] = {
      series: series.filter(servesPrefill).map((s) => ({
        ...s,
        labels: { ...s.labels, metric_endpoint: s.endpoint_url ?? '' },
      })),
    };
  }
  return scoped;
}

function buildChartData(
  rawMetrics: MetricsMap,
  context: ServerMetricsContext,
  includeMetricSources = true,
  originStartNs?: number,
  profileStartNs?: number,
): ChartData {
  const { metrics, workers, rolesUnidentified, pooled, mirrorCheck, cacheHeld } =
    includeMetricSources
      ? scopeChartSources(scopeTokenspeedCounters(rawMetrics, context.disagg === true), context)
      : { metrics: rawMetrics, workers: [], rolesUnidentified: false, pooled: false };
  const atomPd = context.disagg && Boolean(rawMetrics['atom:prefix_cache_offload_tokens']);
  let startNs = Number.POSITIVE_INFINITY;
  let firstProfile = Number.POSITIVE_INFINITY;
  let hasWarmup = false;
  let endNs = 0;
  let timeslicesCount = 0;
  // The shared clock must include diagnostic-only workers (e.g. unknown-role
  // scrapes with no surviving service counter), even if their first tick is earlier.
  for (const metricMeta of Object.values(rawMetrics)) {
    for (const s of metricMeta?.series ?? []) {
      const ts = s.timeslices ?? [];
      if (ts.length === 0) continue;
      timeslicesCount = Math.max(timeslicesCount, ts.length);
      const first = ts[0]!;
      const last = ts.at(-1)!;
      if (s.warmup) hasWarmup = true;
      else if (typeof first.start_ns === 'number' && first.start_ns < firstProfile)
        firstProfile = first.start_ns;
      if (typeof first.start_ns === 'number' && first.start_ns < startNs) startNs = first.start_ns;
      if (typeof last.end_ns === 'number' && last.end_ns > endNs) endNs = last.end_ns;
    }
  }
  if (!Number.isFinite(startNs)) startNs = 0;
  const tOf: Clock = (ns: number) => (ns - (originStartNs ?? startNs)) / 1e9;
  if (hasWarmup && Number.isFinite(firstProfile)) profileStartNs ??= firstProfile;
  if (profileStartNs !== undefined) tOf.profileStart = tOf(profileStartNs);
  const tickNs = canonicalTickNs(metrics);
  const tickS = tickNs === null ? null : tickNs / 1e9;

  const pickSeries = (...names: string[]): readonly RawSeries[] | undefined => {
    for (const name of names) {
      const s = metrics[name]?.series;
      if (s && s.length > 0) return s;
    }
    return undefined;
  };

  const nativeTrtKv = metrics['trtllm_kv_cache_utilization']?.series ?? [];
  const dynamoTrtKv =
    selectServerMetricsAdapter(context).id === 'trtllm'
      ? (metrics['dynamo_component_gpu_cache_usage_percent']?.series ?? [])
      : [];
  const rankedEndpoints = new Set(dynamoTrtKv.map((s) => s.endpoint_url));
  const trtKv = [
    ...dynamoTrtKv.map((s) => ({
      ...s,
      labels: { ...s.labels, metric_endpoint: s.endpoint_url ?? '' },
    })),
    ...nativeTrtKv.filter((s) => !rankedEndpoints.has(s.endpoint_url)),
  ];
  const kvSeries =
    pickSeries(
      'vllm:kv_cache_usage_perc',
      'vllm:gpu_cache_usage_perc',
      'sglang:token_usage',
      'atom:kv_cache_usage_ratio',
      'tokenspeed:kv_cache_usage_perc',
    ) ?? trtKv;
  const engines = resolveLogicalEngines(kvSeries, tOf)
    .map((engine) => ({
      ...engine,
      points: engine.points.filter(({ value }) => value >= 0 && value <= 1),
    }))
    .filter(({ points }) => points.length > 0);
  const kvCacheUsage: TimeSeriesPoint[] = averageAcrossEngines(engines);
  const kvCacheUsageByEngine = engines.length > 1 ? engines : [];

  const sglangCache = metrics['sglang:cached_tokens']?.series ?? [];
  const tieredCache = sglangCache.filter(
    (s) => s.labels?.cache_source && s.labels.cache_source !== 'total',
  );
  const localCache = tieredCache.filter((s) => s.labels?.cache_source === 'device');
  const localVllm = metrics['vllm:prompt_tokens_by_source']?.series?.filter(
    (s) => s.labels?.source === 'local_cache_hit',
  );
  const hitsSeries =
    context.disagg && localVllm?.length
      ? localVllm
      : (pickSeries(
          'vllm:prefix_cache_hits',
          'atom:prefix_cache_cached_tokens',
          'trtllm_prompt_cached_tokens',
          'trtllm_prompt_cached_tokens_total',
          ...TOKENSPEED_DEVICE_HIT_COUNTERS,
        ) ?? (sglangCache.length > 0 ? localCache : localVllm));
  const qsSeries = pickSeries(
    ...(context.disagg ? [] : ['vllm:prefix_cache_queries']),
    'vllm:prompt_tokens',
    'sglang:prompt_tokens',
    'atom:prefix_cache_full_tokens',
    'trtllm_prompt_tokens',
    'trtllm_prompt_tokens_total',
    ...TOKENSPEED_ADMITTED_COUNTERS,
  );
  const hitsOnGrid = summedSeries(hitsSeries, tOf, 'rate', tickS);
  const qsOnGrid = summedSeries(qsSeries, tOf, 'rate', tickS);
  const qsByT = byT(qsOnGrid);
  const pairedCache = pairedWindows(hitsSeries, qsSeries, tOf, tickS, 'rate', true);
  const prefixCacheHitRate: TimeSeriesPoint[] = [];
  for (const { t, value: h } of hitsOnGrid) {
    const q = qsByT.get(t);
    if (pairedCache.has(t) && q !== undefined && q > 0 && h >= 0 && h <= q)
      prefixCacheHitRate.push({ t, value: h / q });
  }
  if (hitsOnGrid.length === 0) {
    const gauges = resolveLogicalEngines(
      pickSeries('trtllm_kv_cache_hit_rate', 'atom:prefix_cache_hit_ratio'),
      tOf,
    );
    // Gauge-only ratios from different engines have no common denominator.
    if (gauges.length === 1) {
      prefixCacheHitRate.push(...gauges[0]!.points.filter(({ value }) => value >= 0 && value <= 1));
    }
  }

  const runSeries = pickSeries(
    'vllm:num_requests_running',
    'sglang:num_running_reqs',
    'atom:requests_running',
    'trtllm_num_requests_running',
    'tokenspeed:num_requests_running',
  );
  const waitSeries = pickSeries(
    'vllm:num_requests_waiting',
    'sglang:num_queue_reqs',
    'atom:requests_waiting',
    'trtllm_num_requests_waiting',
    'tokenspeed:num_requests_waiting',
  );
  const runOnGrid = summedSeries(runSeries, tOf, 'avg', tickS);
  const waitByT = byT(summedSeries(waitSeries, tOf, 'avg', tickS));
  const queueDepth: QueueDepthPoint[] = [];
  const pairedQueue = pairedWindows(runSeries, waitSeries, tOf, tickS, 'avg', false);
  for (const { t, value: running } of runOnGrid) {
    const waiting = waitByT.get(t);
    if (waiting === undefined || !pairedQueue.has(t)) continue;
    queueDepth.push({ t, running, waiting, total: running + waiting });
  }

  const counterRate = (...names: string[]): TimeSeriesPoint[] =>
    summedSeries(pickSeries(...names), tOf, 'rate', tickS);
  const countTotal = (
    series: readonly RawSeries[] | undefined,
    field: 'total' | 'sum' = 'total',
  ): number =>
    resolveComponents(
      series?.filter((s) => !s.warmup),
      tOf,
      field,
    ).reduce((sum, component) => sum + component.points.reduce((s, p) => s + p.value, 0), 0);
  const observed = (series: readonly RawSeries[] | undefined, field: 'total' | 'sum' = 'total') =>
    series?.some(
      (s) =>
        !s.warmup &&
        s.timeslices?.some(
          (slice) =>
            Number.isFinite(slice.start_ns) &&
            (Number.isFinite(slice[field]) ||
              (field === 'total' &&
                Number.isFinite(slice.rate) &&
                (slice.end_ns ?? 0) > slice.start_ns!)),
        ),
    ) ?? false;
  const promptCounters = [
    'vllm:prompt_tokens',
    'sglang:prompt_tokens',
    'atom:prompt_tokens',
    'trtllm_prompt_tokens',
    'trtllm_prompt_tokens_total',
    ...TOKENSPEED_PROMPT_COUNTERS,
  ];
  const promptCounterTps = counterRate(...promptCounters);
  const generationCounters = [
    'vllm:generation_tokens',
    'sglang:generation_tokens',
    'atom:generation_tokens',
    'trtllm_generation_tokens',
    'trtllm_generation_tokens_total',
    ...TOKENSPEED_GENERATION_COUNTERS,
  ];
  const decodeTps = counterRate(...generationCounters);
  const prefixCacheHitsTps = qsSeries?.length
    ? hitsOnGrid.filter(({ t }) => pairedCache.has(t))
    : hitsOnGrid;
  const trtMisses = metrics['trtllm_prefill_batch_tokens']?.series;
  const trtllmComputedPromptTps = summedSeries(trtMisses, tOf, 'sumRate', tickS);
  const trtMatched = pairedWindows(trtMisses, hitsSeries, tOf, tickS, 'sum', false);
  // A TRT batch histogram counts misses. Neither it nor a cache-hit
  // counter alone is an input-token denominator.
  const hitsByTime = byT(prefixCacheHitsTps);
  const prefillTps =
    promptCounterTps.length > 0
      ? promptCounterTps
      : trtllmComputedPromptTps.flatMap(({ t, value }) => {
          const hits = hitsByTime.get(t);
          return hits === undefined || !trtMatched.has(t) ? [] : [{ t, value: value + hits }];
        });
  if (prefixCacheHitRate.length === 0 && (!qsSeries || qsSeries.length === 0)) {
    const prefillByT = byT(prefillTps);
    for (const { t, value: cached } of prefixCacheHitsTps) {
      const prompt = prefillByT.get(t);
      if (prompt !== undefined && prompt > 0 && cached >= 0 && cached <= prompt) {
        prefixCacheHitRate.push({ t, value: cached / prompt });
      }
    }
  }

  const hostUsed = metrics['sglang:hicache_host_used_tokens']?.series;
  const hostTotal = metrics['sglang:hicache_host_total_tokens']?.series;
  const pairedHost = pairedWindows(hostUsed, hostTotal, tOf, tickS, 'avg', true);
  const hostTotalByT = byT(summedSeries(hostTotal, tOf, 'avg', tickS));
  const hostKvCacheUsage: TimeSeriesPoint[] = [];
  for (const { t, value: used } of summedSeries(hostUsed, tOf, 'avg', tickS)) {
    const total = hostTotalByT.get(t);
    if (pairedHost.has(t) && total !== undefined && total > 0 && used >= 0 && used <= total) {
      hostKvCacheUsage.push({ t, value: used / total });
    }
  }
  if (hostKvCacheUsage.length === 0) {
    // TokenSpeed exports free blocks, not used ones. A pool of 0 blocks means no Host cache.
    const hostBlocks = (state: string) =>
      metrics[TOKENSPEED_HOST_CACHE_BLOCKS]?.series?.filter((s) => s.labels?.['state'] === state);
    const freeBlocks = hostBlocks('free');
    const totalBlocks = hostBlocks('total');
    const pairedBlocks = pairedWindows(freeBlocks, totalBlocks, tOf, tickS, 'avg', true);
    const totalBlocksByT = byT(summedSeries(totalBlocks, tOf, 'avg', tickS));
    for (const { t, value: free } of summedSeries(freeBlocks, tOf, 'avg', tickS)) {
      const total = totalBlocksByT.get(t);
      if (pairedBlocks.has(t) && total !== undefined && total > 0 && free >= 0 && free <= total) {
        hostKvCacheUsage.push({ t, value: (total - free) / total });
      }
    }
  }
  if (hostKvCacheUsage.length === 0) {
    const directHostUsage =
      metrics['trtllm_kv_cache_host_utilization']?.series ??
      metrics['atom:host_kv_cache_usage_ratio']?.series;
    hostKvCacheUsage.push(
      ...averageAcrossEngines(
        resolveLogicalEngines(directHostUsage, tOf).map(({ points }) => ({
          points: points.filter(({ value }) => value >= 0 && value <= 1),
        })),
      ),
    );
  }

  // Split vLLM's external KV transfer by tier (vllm-project/vllm#56318) only when
  // the tiers reproduce it within 1% and no hit has an unknown tier, so a
  // CPU offload band is never a lower bound.
  const vllmOffloadTierSeries = (bySource: readonly RawSeries[]): [string, RawSeries][] | null => {
    const tiers = (
      metrics['vllm:prompt_tokens_cached_by_source'] ??
      metrics['vllm:prompt_tokens_cached_by_source_total']
    )?.series?.filter((row) => row.labels?.source && row.labels.source !== 'device');
    if (!tiers?.some((row) => row.labels!.source === 'host')) return null;
    const reported = countTotal(
      bySource.filter((row) => row.labels?.source === 'external_kv_transfer'),
    );
    const bySourceTier = Map.groupBy(tiers, (row) => row.labels!.source!);
    if (countTotal(bySourceTier.get('external_unspecified')) > 0) return null;
    const total = countTotal(tiers);
    if (!(reported > 0) || Math.abs(total - reported) > reported * 0.01) return null;
    // vLLM exports every tier from startup; leave idle tiers out of the legend.
    return tiers
      .filter((row) => row.labels!.source !== 'external_unspecified' && countTotal([row]) > 0)
      .map((row) => [vllmTierLabel(row.labels!.source!), row]);
  };
  const promptBySrc = new Map<string, RawSeries[]>();
  const addSeriesRates = (label: string, series: RawSeries): void => {
    const existing = promptBySrc.get(label);
    if (existing) existing.push(series);
    else promptBySrc.set(label, [series]);
  };
  const vllmBySource = metrics['vllm:prompt_tokens_by_source']?.series ?? [];
  const vllmTiers = vllmOffloadTierSeries(vllmBySource);
  for (const series of vllmBySource) {
    const labels = series.labels ?? {};
    const source = labels['source'] ?? labels['reason'] ?? labels['kind'] ?? 'unknown';
    if (vllmTiers && source === 'external_kv_transfer') continue;
    addSeriesRates(source, series);
  }
  for (const [label, series] of vllmTiers ?? []) addSeriesRates(label, series);
  if (promptBySrc.size === 0) {
    for (const series of metrics['sglang:realtime_tokens']?.series ?? []) {
      const labels = series.labels ?? {};
      const mode = labels['mode'] ?? 'unknown';
      if (mode !== 'prefill_compute') continue;
      addSeriesRates('compute (miss)', series);
    }
    for (const series of tieredCache.length > 0 ? tieredCache : sglangCache) {
      const labels = series.labels ?? {};
      const src = labels['cache_source'] ?? 'total';
      const label =
        src === 'device'
          ? 'cache hit (HBM)'
          : src === 'host'
            ? 'cache hit (CPU offload)'
            : src === 'total'
              ? 'cache hit'
              : `cache hit (${src})`;
      addSeriesRates(label, series);
    }
  }
  const promptTokensBySource: Record<string, TimeSeriesPoint[]> = {};
  for (const [source, seriesForSource] of promptBySrc) {
    const arr = summedSeries(seriesForSource, tOf, 'rate', tickS);
    if (arr.length > 0) promptTokensBySource[source] = arr;
  }
  const prefixCacheHitsTotal = countTotal(hitsSeries);
  // ATOM and TokenSpeed hit rates divide by admitted prompts, not completed requests.
  const admittedSeries = pickSeries(
    'atom:prefix_cache_full_tokens',
    ...TOKENSPEED_ADMITTED_COUNTERS,
  );
  const admittedTps = summedSeries(admittedSeries, tOf, 'rate', tickS);
  const promptSeries = pickSeries(...promptCounters);
  const trtTiers = metrics['trtllm_prompt_cache_hit_tokens']?.series;
  const hasTrtPair =
    observed(trtMisses, 'sum') &&
    observed(hitsSeries) &&
    trtllmComputedPromptTps.length > 0 &&
    prefillTps.length > 0;
  const promptTokenTotals: PromptTokenTotals = {
    prompt: admittedSeries
      ? countTotal(admittedSeries)
      : promptSeries
        ? countTotal(promptSeries)
        : hasTrtPair
          ? countTotal(trtMisses, 'sum') + prefixCacheHitsTotal
          : 0,
    prefixCacheHits: prefixCacheHitsTotal,
    bySource: {},
  };
  if (rolesUnidentified) promptTokenTotals.rolesUnidentified = true;
  for (const [source, counters] of promptBySrc) {
    if (observed(counters)) promptTokenTotals.bySource[source] = countTotal(counters);
  }
  if (promptBySrc.size === 0) {
    if (observed(hitsSeries)) promptTokenTotals.bySource['cache hit (HBM)'] = prefixCacheHitsTotal;
    const offloadSeries = atomPd
      ? pickSeries('atom:prefix_cache_offload_tokens')
      : pickSeries(...TOKENSPEED_HOST_HIT_COUNTERS);
    const hostHistogram = pickSeries(TOKENSPEED_HOST_HIT_HISTOGRAM);
    const offloadLabel = atomPd ? 'cache hit (LMCache)' : 'cache hit (CPU offload)';
    if (observed(offloadSeries)) {
      promptTokenTotals.bySource[offloadLabel] = countTotal(offloadSeries);
    } else if (
      observed(hostHistogram, 'sum') &&
      metrics[TOKENSPEED_HOST_CACHE_BLOCKS]?.series?.some(
        (s) =>
          !s.warmup &&
          s.labels?.['state'] === 'total' &&
          s.timeslices?.some((slice) => (slice.avg ?? 0) > 0),
      )
    ) {
      // The Host hit counter has not been created yet, so read the admission histogram.
      promptTokenTotals.bySource['cache hit (CPU offload)'] = countTotal(hostHistogram, 'sum');
      promptTokenTotals.hostCacheConfigured = true;
    }
    const offloadTps = promptTokenTotals.hostCacheConfigured
      ? summedSeries(hostHistogram, tOf, 'sumRate', tickS)
      : summedSeries(offloadSeries, tOf, 'rate', tickS);
    const offloadByT = byT(offloadTps);
    const computed =
      !promptSeries && trtllmComputedPromptTps.length > 0
        ? trtllmComputedPromptTps
        : (admittedSeries ? admittedTps : promptCounterTps).flatMap(({ t, value: prompt }) => {
            const hits = hitsByTime.get(t);
            const offload = offloadTps.length > 0 ? offloadByT.get(t) : 0;
            if (hits === undefined || offload === undefined || hits + offload > prompt) return [];
            return [{ t, value: prompt - hits - offload }];
          });
    if (prefixCacheHitsTps.length > 0) promptTokensBySource['cache hit (HBM)'] = prefixCacheHitsTps;
    if (offloadTps.length > 0) promptTokensBySource[offloadLabel] = offloadTps;
    if (computed.length > 0) promptTokensBySource['compute (miss)'] = computed;
  }
  if (pooled || (!observed(hitsSeries) && !observed(localVllm)))
    promptTokenTotals.cacheEvidenceMissing = true;

  // Mirror resolution uses exported totals. Verify the actual selected
  // profiling deltas too, before exposing a service sum or cache denominator.
  const coveredByClient = (rows: readonly RawSeries[] | undefined, client?: number) =>
    client !== undefined &&
    Number.isFinite(client) &&
    client > 0 &&
    agrees(countTotal(rows), client);
  const mirrorsUnresolved =
    mirrorCheck === 'unresolved' ||
    (mirrorCheck &&
      ((mirrorCheck === 'pair' && !coveredByClient(promptSeries, context.clientPromptTokens)) ||
        !coveredByClient(pickSeries(...generationCounters), context.clientGenerationTokens)));
  const diagnostics = mirrorsUnresolved ? endpointDiagnostics(rawMetrics, context) : workers;
  const metricSources: MetricSourceSeries[] = [];
  if (diagnostics.length > 0) {
    // Sources are grouped by their raw identity; only the served copy is sanitized like stored logs,
    // and two sources whose ids sanitize alike stay apart as `id#2`, `id#3`…
    const servedIds = new Set<string>();
    for (const { source, metrics: workerMetrics } of diagnostics) {
      const { series: sourceSeries, promptTokenTotals: workerTotals } = buildChartData(
        workerMetrics,
        context,
        false,
        originStartNs ?? startNs,
        profileStartNs,
      );
      // One missing worker numerator cannot be turned into a zero and
      // divided by the prompts of all workers. Keep the individual traces.
      if (
        source.role === 'prefill' &&
        workerTotals.prompt > 0 &&
        workerTotals.cacheEvidenceMissing
      ) {
        promptTokenTotals.cacheEvidenceMissing = true;
      }
      const baseId = redactText(source.id);
      let id = baseId;
      for (let n = 2; servedIds.has(id); n++) id = `${baseId}#${n}`;
      const diagnostic: MetricSourceSeries = {
        source: {
          ...source,
          id,
          workerId: source.workerId === null ? null : redactText(source.workerId),
          endpointUrl: source.endpointUrl === null ? null : redactText(source.endpointUrl),
        },
        kvCacheUsage: sourceSeries.kvCacheUsage,
        prefixCacheHitRate: sourceSeries.prefixCacheHitRate,
        queueDepth: sourceSeries.queueDepth,
        promptTokensBySource: sourceSeries.promptTokensBySource,
        promptTps: sourceSeries.prefillTps,
        generationTps: sourceSeries.decodeTps,
        prefixCacheHitsTps: sourceSeries.prefixCacheHitsTps,
        hostKvCacheUsage: sourceSeries.hostKvCacheUsage,
        kvCacheUsageByEngine: sourceSeries.kvCacheUsageByEngine,
      };
      if (!hasChartMeasurements(diagnostic)) continue;
      servedIds.add(id);
      metricSources.push(diagnostic);
    }
    const roleOrder: Record<MetricSource['role'], number> = {
      router: 0,
      prefill: 1,
      decode: 2,
      combined: 3,
      unknown: 4,
    };
    metricSources.sort(
      (a, b) =>
        roleOrder[a.source.role] - roleOrder[b.source.role] ||
        (a.source.endpointUrl ?? '').localeCompare(b.source.endpointUrl ?? '') ||
        a.source.id.localeCompare(b.source.id),
    );
  }
  const series: ChartSeries = {
    version: CHART_SERIES_VERSION,
    startNs,
    endNs,
    durationS: endNs > startNs ? (endNs - startNs) / 1e9 : 0,
    timeslicesCount,
    kvCacheUsage,
    prefixCacheHitRate,
    queueDepth,
    promptTokensBySource,
    prefillTps,
    decodeTps,
    prefixCacheHitsTps,
    hostKvCacheUsage,
    kvCacheUsageByEngine,
    metricSources,
  };
  if (mirrorsUnresolved) {
    series.prefillTps = [];
    series.decodeTps = [];
    series.prefixCacheHitRate = [];
    series.prefixCacheHitsTps = [];
    series.promptTokensBySource = {};
    return {
      series,
      promptTokenTotals: {
        prompt: 0,
        prefixCacheHits: 0,
        bySource: {},
        cacheEvidenceMissing: true,
        mirrorsUnresolved: true,
      },
    };
  }
  const frontIn =
    rawMetrics['dynamo_frontend_input_sequence_tokens']?.series ??
    rawMetrics['dynamo_frontend_input_tokens']?.series;
  if (includeMetricSources && context.disagg) {
    const { clientPromptTokens: input, clientGenerationTokens: output } = context;
    const inputCount = promptSeries ? countTotal(promptSeries) : promptTokenTotals.prompt;
    const outputCount = countTotal(pickSeries(...generationCounters));
    const tokenSpeed = Object.keys(rawMetrics).some((key) => key.startsWith('tokenspeed:'));
    if (
      !pooled &&
      metricSources.some(({ source }) => source.role === 'prefill') &&
      metricSources.some(({ source }) => source.role === 'decode')
    ) {
      if (!tokenSpeed) series.serviceSource = 'workers';
      else if (
        input &&
        output &&
        promptSeries &&
        admittedSeries &&
        series.prefillTps.length > 0 &&
        series.decodeTps.length > 0 &&
        agrees(inputCount, input) &&
        agrees(outputCount, output)
      ) {
        series.serviceSource = 'workers';
        series.tokenSpeedCoverageVerified = true;
      }
    }
    if (!pooled && input && !agrees(inputCount, input)) {
      // Keep the raw counters on the worker, but do not report partial
      // coverage as a service hit rate, even if the frontend has both totals.
      promptTokenTotals.cacheEvidenceMissing = true;
      series.prefillTps = [];
    }
    if (!pooled && output && !agrees(outputCount, output)) {
      series.decodeTps = [];
    }
    if (input && output) {
      const frontOut = rawMetrics['dynamo_frontend_output_tokens']?.series;
      // Compare profiling counts, never the warmup-inclusive chart grid.
      if (agrees(countTotal(frontIn), input) && agrees(countTotal(frontOut), output)) {
        const prompt = summedSeries(frontIn, tOf, 'rate', tickS);
        const generation = summedSeries(frontOut, tOf, 'rate', tickS);
        if (prompt.length > 0 && generation.length > 0) {
          series.serviceSource = 'frontend';
          delete series.tokenSpeedCoverageVerified;
          series.prefillTps = prompt;
          series.decodeTps = generation;
        }
      }
    }
    if (
      promptTokenTotals.cacheEvidenceMissing &&
      (!pooled || series.serviceSource === 'frontend')
    ) {
      series.prefixCacheHitsTps = [];
      series.prefixCacheHitRate = [];
      series.promptTokensBySource = {};
    }
  }
  const frontend =
    series.serviceSource === 'frontend' && selectServerMetricsAdapter(context).id === 'trtllm'
      ? rawMetrics['dynamo_frontend_cached_tokens']?.series
      : undefined;
  // Disagreeing prefill copies do not settle either throughput axis.
  // Keep the coverage decision above and only consider independent FE reuse.
  if (cacheHeld) {
    series.prefixCacheHitRate = [];
    series.prefixCacheHitsTps = [];
    series.promptTokensBySource = {};
    promptTokenTotals.prefixCacheHits = 0;
    promptTokenTotals.bySource = {};
    promptTokenTotals.cacheEvidenceMissing = true;
    promptTokenTotals.mirrorCacheHeld = true;
    if (!frontend?.length) return { series, promptTokenTotals };
  }
  if (trtTiers?.some((s) => !s.warmup) || frontend?.length) {
    const denominator = frontend ? frontIn : promptSeries;
    const covered =
      !pooled &&
      (!includeMetricSources ||
        !context.clientPromptTokens ||
        agrees(countTotal(denominator), context.clientPromptTokens));
    const split =
      !cacheHeld &&
      covered &&
      trtTiers?.some((s) => !s.warmup) &&
      (!frontend ||
        !prefixCacheHitsTotal ||
        Math.abs(prefixCacheHitsTotal - countTotal(trtTiers)) <= promptTokenTotals.prompt * 0.01) &&
      trtTokenTiers(trtTiers, denominator, frontend || hitsSeries, countTotal, (rows) =>
        summedSeries(rows, tOf, 'rate', tickS),
      );
    if (split) {
      return {
        series: { ...series, ...split.series },
        promptTokenTotals: { ...split.totals, trtTiersVerified: true },
      };
    }
    // A stale process-wide zero can coexist with active per-level counters.
    // Do not turn it into a measured 0%, or a batch histogram into all input.
    if (!promptSeries && series.serviceSource !== 'frontend') series.prefillTps = [];
    series.prefixCacheHitRate = [];
    series.prefixCacheHitsTps = [];
    series.promptTokensBySource = {};
    promptTokenTotals.cacheEvidenceMissing = true;
    promptTokenTotals.bySource = {};
    // A partial or asynchronous tier export does not discredit the frontend's
    // own paired histograms. Only these can bypass incomplete worker coverage.
    // A complete P prompt/cached pair is also useful, but never a GPU claim.
    const accounting = (prompts: readonly RawSeries[], cached: readonly RawSeries[]) => {
      const total = countTotal(prompts);
      const hits = countTotal(cached);
      if (!(total > 0 && hits >= 0 && hits <= total) || !observed(cached)) return null;
      if (hits === 0 && countTotal(trtTiers) > 0) return null;
      const inputCounts = trtProfileDeltas(prompts, tOf, tickS);
      const cachedCounts = trtProfileDeltas(cached, tOf, tickS);
      if (!inputCounts || !cachedCounts) return null;
      const hitBudget = Math.min(hits, cachedCounts.budget);
      const missBudget = Math.min(total - hits, inputCounts.budget - cachedCounts.budget);
      if (!Number.isFinite(hitBudget + missBudget) || missBudget < 0) return null;
      return { prompts, cached, inputCounts, cachedCounts, hitBudget, missBudget };
    };
    const service = frontend && frontIn ? accounting(frontIn, frontend) : null;
    const combined = (pair: ReturnType<typeof accounting>) => {
      if (!pair || (frontend && !service)) return false;
      const { prompts, cached, inputCounts, cachedCounts } = pair;
      const paired = pairedWindows(cached, prompts, tOf, tickS, 'rate', true);
      const profile =
        cached.some((s) => s.warmup) || prompts.some((s) => s.warmup)
          ? pairedWindows(
              cached.filter((s) => !s.warmup),
              prompts.filter((s) => !s.warmup),
              tOf,
              tickS,
              'rate',
              true,
            )
          : paired;
      const numerator = byT(summedSeries(cached, tOf, 'rate', tickS));
      const misses: TimeSeriesPoint[] = [];
      const pairedHits: TimeSeriesPoint[] = [];
      const rates: TimeSeriesPoint[] = [];
      let matchedHits = 0;
      let matchedMisses = 0;
      for (const { t, value } of summedSeries(prompts, tOf, 'rate', tickS)) {
        const hit = numerator.get(t);
        if (!paired.has(t) || hit === undefined || value <= 0 || hit < 0 || hit > value) continue;
        if (profile.has(t)) {
          const inputDelta = inputCounts.deltas.get(t);
          const hitDelta = cachedCounts.deltas.get(t);
          if (
            inputDelta === undefined ||
            hitDelta === undefined ||
            inputDelta <= 0 ||
            hitDelta > inputDelta
          )
            return false;
          matchedHits += hitDelta;
          matchedMisses += inputDelta - hitDelta;
        }
        pairedHits.push({ t, value: hit });
        rates.push({ t, value: hit / value });
        misses.push({ t, value: value - hit });
      }
      // Dropping impossible intervals (e.g. cached > input) can leave a
      // plausible-looking subset whose misses exceed the entire profile.
      // Check both exported totals and measured deltas; never rescale.
      // A worker fallback must fit inside the validated frontend too.
      const hitBudget = Math.min(pair.hitBudget, (service ?? pair).hitBudget);
      const missBudget = Math.min(pair.missBudget, (service ?? pair).missBudget);
      if (
        !(matchedHits + matchedMisses > 0) ||
        matchedHits > hitBudget + GRID_EPSILON ||
        matchedMisses > missBudget + GRID_EPSILON
      )
        return false;
      series.prefixCacheHitsTps = pairedHits;
      series.prefixCacheHitRate = rates;
      series.promptTokensBySource = { 'cache hit': pairedHits, 'compute (miss)': misses };
      promptTokenTotals.combinedCacheVerified = true;
      return true;
    };
    if (combined(service)) {
      series.frontendCacheVerified = true;
    } else if (
      !cacheHeld &&
      covered &&
      promptSeries &&
      hitsSeries &&
      (!includeMetricSources ||
        !context.clientPromptTokens ||
        agrees(promptTokenTotals.prompt, context.clientPromptTokens)) &&
      (!frontend ||
        Math.abs(countTotal(frontend) - prefixCacheHitsTotal) <= promptTokenTotals.prompt * 0.01)
    ) {
      combined(accounting(promptSeries, hitsSeries));
    }
  }
  return {
    series,
    promptTokenTotals,
    ...(pooled && { pooled: true }),
    ...(hitsOnGrid.length > 0 &&
      qsOnGrid.length > 0 &&
      series.prefixCacheHitRate.length === 0 && { rejectedCacheWindows: true }),
  };
}
