import { GPU_KEYS } from '@semianalysisai/inferencex-constants';
import type { ChangelogLinkRow } from '@semianalysisai/inferencex-db/collectivex/changelog';

import type { Locale } from '@/lib/i18n/i18n';

import type {
  CollectiveXChartPoint,
  CollectiveXComponent,
  CollectiveXCoverage,
  CollectiveXDataset,
  CollectiveXEpWorkload,
  CollectiveXMode,
  CollectiveXOperation,
  CollectiveXPercentile,
  CollectiveXPhase,
  CollectiveXPoint,
  CollectiveXPrecision,
  CollectiveXRunSeries,
  CollectiveXSeries,
  CollectiveXYAxis,
} from './types';

export interface CollectiveXSeriesSelection {
  workload: string | null;
  epSize: number;
  phase: CollectiveXPhase;
  modes: readonly CollectiveXMode[];
  precision: CollectiveXPrecision;
}

export const KIMI_WORKLOAD = 'kimi-k3.1-pro';
export const DEEPSEEK_WORKLOAD = 'deepseek-v4-pro';

export function collectiveXWorkloadKey(item: CollectiveXEpWorkload): string {
  return item.workload ?? 'unknown';
}

/** Keep requested-only cases selectable, including pending cases in a partial upload. */
export function collectiveXWorkloads(datasets: readonly CollectiveXDataset[]): string[] {
  const keys = new Set<string>();
  for (const dataset of datasets) {
    for (const item of dataset.series) keys.add(collectiveXWorkloadKey(item));
    for (const item of dataset.coverage) keys.add(collectiveXWorkloadKey(item));
  }
  return [...keys].toSorted((a, b) => {
    if (a === KIMI_WORKLOAD || b === 'unknown') return -1;
    if (b === KIMI_WORKLOAD || a === 'unknown') return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

export function collectiveXWorkloadData(dataset: CollectiveXDataset, workload: string | null) {
  const matches = (item: CollectiveXEpWorkload) => collectiveXWorkloadKey(item) === workload;
  return {
    series: dataset.series.filter(matches),
    coverage: dataset.coverage.filter(matches),
  };
}

/** The version-wide reader has already looked up historical identities in each linked run. */
export function collectiveXChangelogForWorkload(
  entries: ChangelogLinkRow[],
  workload: string | null,
) {
  if (workload === null) return entries;
  return entries.flatMap((entry) => {
    const changes = entry.changes.filter(
      (change) => !change.workload || change.workload === workload,
    );
    return changes.length > 0 ? [{ ...entry, changes }] : [];
  });
}

export function collectiveXWorkloadLabel(key: string, locale: Locale = 'en'): string {
  if (key === KIMI_WORKLOAD) return 'Kimi K3.1 Pro';
  if (key === DEEPSEEK_WORKLOAD) return 'DeepSeek V4 Pro';
  if (key === 'unknown') return locale === 'zh' ? '模型未记录' : 'Unspecified model';
  return key;
}

function routingLabel(routing: string | null, locale: Locale, detailed = false) {
  const zh = locale === 'zh';
  if (routing === 'speedbench-coding') {
    if (!detailed) return zh ? 'SPEED-Bench 编程题路由' : 'SPEED-Bench coding';
    return zh
      ? '回放 SPEED-Bench 80 道编程题的实际专家路由'
      : 'SPEED-Bench coding routing (replayed from 80 prompts)';
  }
  if (routing === 'uniform') return zh ? '均匀随机路由' : 'Uniform random routing';
  return routing ?? (zh ? '路由未记录' : 'Routing unrecorded');
}

function shapeLabels({ experts, topk, hidden }: CollectiveXEpWorkload, locale: Locale) {
  return {
    experts: locale === 'zh' ? `专家数 ${experts ?? '—'}` : `${experts ?? '—'} experts`,
    topk: topk === null ? 'top-k —' : `top-${topk}`,
    width: locale === 'zh' ? `token 维度 ${hidden ?? '—'}` : `Token width ${hidden ?? '—'}`,
  };
}

export function collectiveXWorkloadDescription(
  item: CollectiveXEpWorkload,
  locale: Locale = 'en',
): string {
  const shape = shapeLabels(item, locale);
  return [
    item.experts && shape.experts,
    item.topk && shape.topk,
    item.hidden && shape.width,
    item.routing && routingLabel(item.routing, locale, true),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function collectiveXSelectionDescription(
  items: CollectiveXEpWorkload[],
  locale: Locale,
): string {
  const first = items[0];
  if (!first || items.some((item) => workloadColorKey(item) !== workloadColorKey(first))) return '';
  return collectiveXWorkloadDescription(first, locale);
}

export function keysWithVariants<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  identityOf: (item: T) => string,
) {
  const first = new Map<string, string>();
  const variants = new Set<string>();
  for (const item of items) {
    const key = keyOf(item);
    const identity = identityOf(item);
    if (!first.has(key)) first.set(key, identity);
    else if (first.get(key) !== identity) variants.add(key);
  }
  return variants;
}

/** A name alone is sufficient only when it identifies one recorded routing and shape. */
export function workloadsWithVariants(items: readonly CollectiveXEpWorkload[]) {
  return keysWithVariants(items, collectiveXWorkloadKey, workloadColorKey);
}

function workloadLegendParts(
  item: CollectiveXEpWorkload,
  locale: Locale,
  variants?: ReadonlySet<string>,
) {
  const key = collectiveXWorkloadKey(item);
  const model = collectiveXWorkloadLabel(key, locale);
  if (item.workload && !variants?.has(key)) return { model };
  return { model, routing: routingLabel(item.routing, locale), ...shapeLabels(item, locale) };
}

function workloadColorKey(item: CollectiveXEpWorkload): string {
  return [collectiveXWorkloadKey(item), item.routing, item.hidden, item.topk, item.experts].join(
    '_',
  );
}

const BASE_RUN_DASHARRAYS = ['none', '9 4', '3 3', '10 3 2 3', '2 3', '12 3 2 3'] as const;

export const EP_LABELS = {
  en: {
    phase: { decode: 'Decode', prefill: 'Prefill' },
    mode: { normal: 'Normal', 'low-latency': 'Low-latency' },
    operation: {
      dispatch: 'Dispatch',
      stage: 'Stage',
      combine: 'Combine',
      roundtrip: 'Round trip (fresh entry)',
      pair_period: 'Pair period (chained)',
    },
    metric: {
      latency: 'Latency',
      'tokens-per-second': 'Token rate',
      'activation-rate': 'Activation-data rate (aggregate)',
      'payload-rate': 'Payload bandwidth / chip',
    },
    atLatency: (percentile: string) => `at ${percentile} latency`,
  },
  zh: {
    phase: { decode: '解码', prefill: '预填充' },
    mode: { normal: '常规', 'low-latency': '低延迟' },
    operation: {
      dispatch: '分发',
      stage: '中间处理',
      combine: '合并',
      roundtrip: '往返（单次）',
      pair_period: '成对周期（连续）',
    },
    metric: {
      latency: '延迟',
      'tokens-per-second': 'token 速率',
      'activation-rate': '激活数据速率（总计）',
      'payload-rate': '每芯片有效载荷带宽',
    },
    atLatency: (percentile: string) => `${percentile} 延迟分位点`,
  },
};

export function normalizeCollectiveXSku(sku: string): string {
  const normalized = sku.trim().toLowerCase();
  const base = normalized.split(':').at(-1)?.split('-')[0] ?? normalized;
  return GPU_KEYS.has(base) ? base : normalized;
}

export function collectiveXSkuLabel(sku: string): string {
  return normalizeCollectiveXSku(sku).toUpperCase();
}

/** Display names for backends whose project styles the name differently from the backend id. */
const COLLECTIVEX_BACKEND_LABELS: Record<string, string> = {
  'deepep-v2': 'DeepEP V2',
  'nccl-ep': 'NCCL EP',
  'flashinfer-ep': 'FlashInfer EP',
  'uccl-ep': 'UCCL-EP',
  'deepep-v26': 'DeepEP V2.6',
  mori: 'MoRI',
  nixl: 'NIXL',
  mooncake: 'Mooncake',
};

export function collectiveXBackendLabel(backend: string): string {
  return Object.hasOwn(COLLECTIVEX_BACKEND_LABELS, backend)
    ? COLLECTIVEX_BACKEND_LABELS[backend]
    : backend;
}

export function collectiveXSystemLabel(sku: string, locale: Locale, pool?: string) {
  const label = collectiveXSkuLabel(sku);
  if (!pool) return label;
  return locale === 'zh' ? `${label}（${pool}）` : `${label} (${pool})`;
}

/** Compute collisions before legend visibility filtering, so hiding a pool never renames the others. */
export function collectiveXPoolLabels(pools: string[], locale: Locale) {
  const collisions = keysWithVariants(pools, collectiveXSkuLabel, (pool) => pool);
  return (pool: string) =>
    collectiveXSystemLabel(
      pool,
      locale,
      collisions.has(collectiveXSkuLabel(pool)) ? pool : undefined,
    );
}

export function collectiveXRunDasharray(runIndex: number): string {
  const normalized = Math.max(0, Math.trunc(runIndex));
  if (normalized < BASE_RUN_DASHARRAYS.length) return BASE_RUN_DASHARRAYS[normalized];
  const encoded = normalized - BASE_RUN_DASHARRAYS.length;
  const dash = 4 + (encoded % 7);
  const gap = 3 + (Math.floor(encoded / 7) % 7);
  const accent = 1 + Math.floor(encoded / 49);
  return `${dash} 3 ${accent} ${gap}`;
}

const TRANSPORT_LABELS = new Map([
  ['nvlink', 'NVLink'],
  ['xgmi', 'xGMI'],
  ['rdma', 'RDMA'],
  ['efa', 'EFA'],
  ['infiniband', 'InfiniBand'],
  ['mnnvl', 'MNNVL'],
]);

export function collectiveXTopologyLabel(
  system: Pick<
    CollectiveXSeries['system'],
    | 'nodes'
    | 'gpus_per_node'
    | 'scale_up_domain'
    | 'scale_up_transport'
    | 'scale_out_transport'
    | 'topology_class'
  >,
  locale: Locale = 'en',
): string {
  const transports = [system.scale_up_transport, system.scale_out_transport]
    .filter((value): value is string => Boolean(value))
    .map((value) => TRANSPORT_LABELS.get(value.toLowerCase()) ?? value)
    .join('+');
  const domain =
    locale === 'zh' ? `域内芯片数 ${system.scale_up_domain}` : `domain ${system.scale_up_domain}`;
  return `${system.nodes}×${system.gpus_per_node} · ${domain} · ${transports} · ${system.topology_class}`;
}

/** A dagger on series no engine can select today; the chart carries the footnote. */
export function collectiveXCandidateMark(series: Pick<CollectiveXSeries, 'maturity'>): string {
  return series.maturity === 'candidate' ? ' †' : '';
}

/** A series can need a pool label even when its case ID is unique. */
function displayPool(series: CollectiveXSeries | CollectiveXRunSeries): string | undefined {
  return 'display_pool' in series ? series.display_pool : undefined;
}

export function collectiveXSeriesDimensions(
  series: CollectiveXSeries | CollectiveXRunSeries | CollectiveXCoverage,
  locale: Locale,
  variants?: ReadonlySet<string>,
) {
  const t = EP_LABELS[locale];
  const measured = 'system' in series;
  return {
    system: measured
      ? collectiveXSystemLabel(series.system.sku, locale, displayPool(series))
      : collectiveXSkuLabel(series.sku),
    backend:
      collectiveXBackendLabel(series.backend) + (measured ? collectiveXCandidateMark(series) : ''),
    ep: `EP${measured ? series.system.ep_size : series.topology.ep_size}`,
    mode: t.mode[series.mode],
    phase: t.phase[series.phase],
    precision: series.precision.toUpperCase(),
    ...workloadLegendParts(series, locale, variants),
  };
}

export function collectiveXSeriesLabel(
  series: CollectiveXSeries | CollectiveXRunSeries,
  locale: Locale = 'en',
  variants?: ReadonlySet<string>,
): string {
  return Object.values(collectiveXSeriesDimensions(series, locale, variants)).join(' · ');
}

/** Enrich the view only. Coverage also includes cases that have no measured series. */
export function collectiveXCoverageLabels(
  datasets: readonly { runId: string; coverage: CollectiveXCoverage[] }[],
  series: readonly CollectiveXRunSeries[],
  variants: ReadonlySet<string>,
  locale: Locale = 'en',
) {
  const system = collectiveXPoolLabels(
    datasets.flatMap((d) => d.coverage.map((c) => c.sku)),
    locale,
  );
  const measured = new Map(series.map((s) => [`${s.run_id}@${poolCaseKey(s)}`, s]));
  return datasets.map(({ runId, coverage }) => ({
    runId,
    coverage: coverage.map((row) => {
      const item = measured.get(`${runId}@${poolCaseKey(row)}`);
      const fields = collectiveXSeriesDimensions(item ?? row, locale, variants);
      if (!item?.display_pool) fields.system = system(row.sku);
      return { ...row, displayLabel: Object.values(fields).join(' · ') };
    }),
  }));
}

export function collectiveXColorKey(series: CollectiveXSeries | CollectiveXRunSeries): string {
  const sku = displayPool(series) ?? normalizeCollectiveXSku(series.system.sku);
  return `${series.system.vendor}_${sku}_${series.backend}_ep${series.system.ep_size}_${series.mode}_${series.phase}_${series.precision}_${workloadColorKey(series)}`;
}

const seriesPool = (item: CollectiveXSeries) => item.system.sku;

// Case IDs are scoped to a run, but colors and labels span the full selection.
export function collectiveXSeriesForRuns(datasets: readonly CollectiveXDataset[]) {
  const sharedColors = keysWithVariants(
    datasets.flatMap((dataset) => dataset.series),
    collectiveXColorKey,
    seriesPool,
  );
  return datasets.flatMap((dataset, index) =>
    collectiveXSeriesForRun(dataset.series, dataset.run.run_id, index, sharedColors),
  );
}

export function collectiveXSeriesForRun(
  series: readonly CollectiveXSeries[],
  runId: string,
  runIndex = 0,
  sharedColors = keysWithVariants(series, collectiveXColorKey, seriesPool),
): CollectiveXRunSeries[] {
  // Generated case IDs already contain the pool. Normalized chart keys do
  // not, so two pools measuring the same configuration need distinct keys.
  const collisions = keysWithVariants(series, (item) => item.series_id, seriesPool);
  return series.map((item) => ({
    ...item,
    ...(collisions.has(item.series_id) || sharedColors.has(collectiveXColorKey(item))
      ? { display_pool: item.system.sku }
      : {}),
    // Qualify the numeric run prefix, not the opaque case ID. Even a case ID
    // containing a colon cannot collide with a pool-qualified ID.
    series_id: collisions.has(item.series_id)
      ? `${runId}@${encodeURIComponent(item.system.sku)}:${item.series_id}`
      : `${runId}:${item.series_id}`,
    run_id: runId,
    run_index: runIndex,
  }));
}

/** Pool-qualified even when this run uses the shorter form. Case IDs are opaque. */
export function poolCaseKey(item: CollectiveXRunSeries | CollectiveXCoverage) {
  const [pool, id] =
    'system' in item
      ? [item.system.sku, item.series_id.slice(item.series_id.indexOf(':') + 1)]
      : [item.sku, item.case_id];
  return `${encodeURIComponent(pool)}:${id}`;
}

function addSuccessor(aliases: Map<string, string[]>, legacy: string, id: string) {
  const successors = aliases.get(legacy);
  if (!successors) aliases.set(legacy, [id]);
  else if (!successors.includes(id)) successors.push(id);
}

/** Old legend IDs cover every pool that previously shared the same case ID. */
export function legacySeriesAliases(series: readonly CollectiveXRunSeries[]) {
  const aliases = new Map<string, string[]>();
  for (const item of series) {
    const { run_id, series_id } = item;
    if (!series_id.startsWith(`${run_id}@`)) continue;
    const legacy = run_id + series_id.slice(series_id.indexOf(':'));
    addSuccessor(aliases, legacy, series_id);
  }
  return aliases;
}

export function visibleEpSeries(
  series: CollectiveXRunSeries[],
  ids: readonly string[],
  aliasScope: readonly CollectiveXRunSeries[] = series,
) {
  const aliases = legacySeriesAliases(aliasScope);
  // Unlike a legend group, an API ID must identify exactly one series.
  const visible = new Set<string>();
  for (const id of ids) {
    const successors = aliases.get(id);
    if (!successors) visible.add(id);
    else if (successors.length === 1) visible.add(successors[0]);
  }
  return series.filter((item) => visible.has(item.series_id));
}

export function seriesMatchesSelection(
  series: CollectiveXSeries | CollectiveXCoverage,
  selection: Partial<CollectiveXSeriesSelection>,
): boolean {
  return (
    (selection.workload === undefined || collectiveXWorkloadKey(series) === selection.workload) &&
    (selection.epSize === undefined ||
      ('system' in series ? series.system : series.topology).ep_size === selection.epSize) &&
    (!selection.phase || series.phase === selection.phase) &&
    (!selection.modes || selection.modes.includes(series.mode)) &&
    (!selection.precision || series.precision === selection.precision)
  );
}

export function metricValue(
  point: CollectiveXPoint,
  operation: CollectiveXOperation,
  percentile: CollectiveXPercentile,
  yAxis: CollectiveXYAxis,
): number | null {
  const component: CollectiveXComponent | null = point.components[operation];
  if (component === null) return null;
  if (yAxis === 'latency') return component.latency_us[percentile];
  if (yAxis === 'tokens-per-second') {
    return operation === 'roundtrip'
      ? point.roundtrip_token_rate_at_latency_percentile[percentile]
      : null;
  }
  if (yAxis === 'payload-rate') {
    return component.payload_data_rate_gbps_at_latency_percentile?.[percentile] ?? null;
  }
  return component.activation_data_rate_gbps_at_latency_percentile?.[percentile] ?? null;
}

/**
 * Same thresholds as `collectivex/bandwidth.py` in the benchmark repository. Below them the
 * slope does not describe the ladder: two noisy rungs once produced a bandwidth above the
 * link's peak, and a latency-bound ladder fits well while its slope stays unidentifiable.
 */
export const COLLECTIVEX_FIT_MIN_R2 = 0.9;
export const COLLECTIVEX_FIT_MIN_BANDWIDTH_SHARE = 0.25;

interface CollectiveXFit {
  alphaUs: number;
  betaGbps: number;
  pointCount: number;
  r2: number;
  /** Transfer term over the largest measured latency, at the largest payload. */
  bandwidthShare: number;
  /** False when `betaGbps` must not be read as a bandwidth. */
  betaReliable: boolean;
}

function ols(xs: number[], ys: number[]): [number, number, number] {
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - meanX) ** 2;
    sxy += (xs[i] - meanX) * (ys[i] - meanY);
  }
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    ssTot += (ys[i] - meanY) ** 2;
    ssRes += (ys[i] - (intercept + slope * xs[i])) ** 2;
  }
  // No variance to explain means the fit cannot be credited with anything.
  return [intercept, slope, ssTot > 0 ? 1 - ssRes / ssTot : 0];
}

export function fitAlphaBeta(
  series: CollectiveXSeries,
  operation: CollectiveXOperation,
  percentile: CollectiveXPercentile = 'p50',
): CollectiveXFit | null {
  const ep = Math.max(1, series.system.ep_size);
  const bytesPerGpu: number[] = [];
  const latencies: number[] = [];
  for (const point of series.points) {
    const component = point.components[operation];
    if (!component || component.payload_bytes === null || !Number.isFinite(component.payload_bytes))
      continue;
    const latency = component.latency_us[percentile];
    if (latency === null || !Number.isFinite(latency) || latency <= 0) continue;
    bytesPerGpu.push(component.payload_bytes / ep);
    latencies.push(latency);
  }
  if (bytesPerGpu.length < 3) return null;
  const min = Math.min(...bytesPerGpu);
  const max = Math.max(...bytesPerGpu);
  if (max - min <= 1e-9 * max) return null;
  const [alphaUs, slopeUsPerByte, r2] = ols(bytesPerGpu, latencies);
  if (slopeUsPerByte <= 0) return null;
  const bandwidthShare = (slopeUsPerByte * max) / Math.max(...latencies);
  return {
    alphaUs,
    betaGbps: 1e-3 / slopeUsPerByte,
    pointCount: bytesPerGpu.length,
    r2,
    bandwidthShare,
    betaReliable:
      r2 >= COLLECTIVEX_FIT_MIN_R2 && bandwidthShare >= COLLECTIVEX_FIT_MIN_BANDWIDTH_SHARE,
  };
}

export function formatLatency(value: number) {
  if (value >= 10000) return value.toFixed(1);
  const rounded = Number(value.toPrecision(5));
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
}

const COLLECTIVEX_LATENCY_PERCENTILES = ['p50', 'p90', 'p95', 'p99'] as const;

/**
 * Sweep artifacts emit null for percentiles a shard sampled too few times to
 * estimate, so each value is formatted independently.
 */
export function formatCollectiveXLatencyPercentiles(
  component: CollectiveXComponent | null,
  unavailable: string,
): string {
  if (component === null) return unavailable;
  const latency: Partial<Record<CollectiveXPercentile, number | null>> = component.latency_us;
  const values = COLLECTIVEX_LATENCY_PERCENTILES.map((percentile) => {
    const value = latency[percentile];
    return typeof value === 'number' && Number.isFinite(value) ? formatLatency(value) : '—';
  });
  return `${values.join(' / ')} µs`;
}

export function chartPoints(
  series: CollectiveXSeries[],
  operation: CollectiveXOperation,
  percentile: CollectiveXPercentile,
  yAxis: CollectiveXYAxis,
  locale: Locale = 'en',
  variants: ReadonlySet<string> = workloadsWithVariants(series),
): CollectiveXChartPoint[] {
  return series.flatMap((item) =>
    item.points.flatMap((point) => {
      const x = point.tokens_per_rank;
      const y = metricValue(point, operation, percentile, yAxis);
      if (!Number.isFinite(x) || x <= 0 || y === null || y <= 0 || !Number.isFinite(y)) return [];
      return [
        {
          seriesId: item.series_id,
          seriesLabel: collectiveXSeriesLabel(item, locale, variants),
          colorKey: collectiveXColorKey(item),
          x,
          y,
          point,
        },
      ];
    }),
  );
}

/** One library-and-mode value inside a SKU range at one token count. */
export interface CollectiveXRangeMember {
  seriesId: string;
  backend: string;
  label: string;
  y: number;
  point: CollectiveXPoint;
}

/** A SKU range at one token count: the lowest, median and highest value across its series. */
export interface CollectiveXRangePoint {
  x: number;
  lo: number;
  mid: number;
  hi: number;
  /** Distinct libraries among the members (a library can contribute one series per mode). */
  libraries: number;
  /** Every contributing series, best first for the y-axis (lowest latency, highest rate). */
  members: CollectiveXRangeMember[];
}

/** Every library and selected mode of one SKU, EP size and run, combined into one band. */
export interface CollectiveXRangeBand {
  id: string;
  label: string;
  colorKey: string;
  runIndex: number;
  points: CollectiveXRangePoint[];
}

function rangePrefix(series: CollectiveXSeries) {
  return `${series.system.vendor}_${normalizeCollectiveXSku(series.system.sku)}_ep${series.system.ep_size}`;
}

/** One legacy SKU band can cover several shapes, each with multiple libraries. */
export function legacyRangeAliases(series: readonly CollectiveXRunSeries[]) {
  const aliases = new Map<string, string[]>();
  for (const item of series) {
    const oldId = `${item.run_id}:${rangePrefix(item)}_range`;
    const id = `${item.run_id}:${collectiveXRangeColorKey(item)}`;
    addSuccessor(aliases, oldId, id);
  }
  return aliases;
}

export function collectiveXRangeColorKey(series: CollectiveXSeries | CollectiveXRunSeries): string {
  return `${rangePrefix(series)}_${workloadColorKey(series)}_range`;
}

function rangeMemberLabel(series: CollectiveXSeries, locale: Locale): string {
  const pool = displayPool(series);
  return [
    pool && collectiveXSystemLabel(series.system.sku, locale, pool),
    collectiveXBackendLabel(series.backend) + collectiveXCandidateMark(series),
    EP_LABELS[locale].mode[series.mode],
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Combine the given series into one band per (run, workload, SKU, EP size): at each token count with any
 * value, the band spans the lowest to the highest value across every library and mode, and its
 * line is their median. A token count only one series measured is a point band (lo = mid = hi).
 */
export function collectiveXRangeBands(
  series: readonly CollectiveXRunSeries[],
  operation: CollectiveXOperation,
  percentile: CollectiveXPercentile,
  yAxis: CollectiveXYAxis,
  locale: Locale = 'en',
  variants: ReadonlySet<string> = workloadsWithVariants(series),
): CollectiveXRangeBand[] {
  const higherIsBetter = yAxis !== 'latency';
  const bands = new Map<
    string,
    { band: Omit<CollectiveXRangeBand, 'points'>; byX: Map<number, CollectiveXRangeMember[]> }
  >();
  for (const item of series) {
    const id = `${item.run_id}:${collectiveXRangeColorKey(item)}`;
    let entry = bands.get(id);
    if (!entry) {
      entry = {
        band: {
          id,
          label: `${collectiveXSkuLabel(item.system.sku)} · EP${item.system.ep_size} · ${Object.values(workloadLegendParts(item, locale, variants)).join(' · ')}`,
          colorKey: collectiveXRangeColorKey(item),
          runIndex: item.run_index,
        },
        byX: new Map(),
      };
      bands.set(id, entry);
    }
    for (const point of item.points) {
      const x = point.tokens_per_rank;
      const y = metricValue(point, operation, percentile, yAxis);
      if (!Number.isFinite(x) || x <= 0 || y === null || y <= 0 || !Number.isFinite(y)) continue;
      const members = entry.byX.get(x) ?? [];
      members.push({
        seriesId: item.series_id,
        backend: item.backend,
        label: rangeMemberLabel(item, locale),
        y,
        point,
      });
      entry.byX.set(x, members);
    }
  }
  return [...bands.values()]
    .map(({ band, byX }) => ({
      ...band,
      points: [...byX]
        .map(([x, members]) => {
          const ys = members.map((member) => member.y).toSorted((a, b) => a - b);
          const middle = Math.floor(ys.length / 2);
          const mid = ys.length % 2 === 1 ? ys[middle] : (ys[middle - 1] + ys[middle]) / 2;
          return {
            x,
            lo: ys[0],
            mid,
            hi: ys.at(-1)!,
            libraries: new Set(members.map((member) => member.backend)).size,
            members: members.toSorted((a, b) => (higherIsBetter ? b.y - a.y : a.y - b.y)),
          };
        })
        .toSorted((a, b) => a.x - b.x),
    }))
    .filter((band) => band.points.length > 0)
    .toSorted((a, b) => a.label.localeCompare(b.label));
}
