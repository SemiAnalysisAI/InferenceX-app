import { DISPLAY_MODEL_TO_DB } from '@semianalysisai/inferencex-constants';

import { pointParallelismLabel } from '@/components/inference/utils/parallelism-label';
import type { BenchmarkRow } from '@/lib/api/api';
import { rowToAggDataEntry } from '@/lib/benchmarks/benchmark-transform';
import { speculativeDecodingName } from '@/lib/benchmarks/speculative-decoding';
import { type Model, Scenario } from '@/lib/catalog/data-mappings';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import { hiddenLayoutLabel, hidesParallelism } from '@/lib/catalog/serving-image';
import { combinedCacheHit, isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { cacheUnavailable } from '@/lib/benchmarks/server-evidence';
import type { AvailableModelScenario } from '@/providers/unofficial-run-provider';

import { modelsWithAgenticData } from './profit-estimator';
import type { GPUDataPoint } from './types';
import type { GroupMeta, OverlayGroupMeta } from './useThroughputData';

export type CacheTier = 'hbm' | 'host' | 'unreused';

export const CACHE_TIER_COLORS: Record<CacheTier, string> = {
  hbm: '#3f9fe0',
  host: '#f2b13a',
  unreused: '#5f6672',
};

export interface CacheShare {
  hbm: number;
  host: number;
  unreused: number;
  combined: boolean;
  hostSource: 'cpu' | 'external' | null;
  theoretical: number | null;
  reportedTotal: number;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Only AgentX runs record cache tiers. A model carried over from another page stays listed. */
export function cacheReuseModels(
  models: readonly Model[],
  selected: Model,
  officialRows: Parameters<typeof modelsWithAgenticData>[1],
  overlays: readonly Pick<AvailableModelScenario, 'model' | 'sequence'>[],
): Model[] {
  const listed = new Set([
    selected,
    ...modelsWithAgenticData(models, officialRows, (model) => DISPLAY_MODEL_TO_DB[model] ?? []),
    ...overlays
      .filter(({ sequence }) => sequence === Scenario.AgenticTraces)
      .map(({ model }) => model),
  ]);
  return models.filter((model) => listed.has(model));
}

export function cacheShareOf(point: GPUDataPoint): CacheShare | null {
  const row = point.sourceRow;
  if (!row) return null;
  const m = row.metrics;
  if (cacheUnavailable(m)) return null;
  const gpu = m.server_gpu_cache_hit_rate;
  const external = m.server_external_cache_hit_rate;
  const cpu = m.server_cpu_cache_hit_rate;
  if (!finite(gpu) && !finite(external) && !finite(cpu)) return null;

  const combined = combinedCacheHit({
    framework: row.framework,
    server_cache_tiers_verified: m.server_cache_tiers_verified,
    kv_offloading: typeof m.kv_offloading === 'string' ? m.kv_offloading : null,
    offload_mode: row.offload_mode,
  });
  // Profiling external hits include host hits. Keep legacy CPU-first rows unchanged.
  const profiled = m.server_metrics_ingest_version === 1 || m.server_cache_tiers_verified === 1;
  const hostSource: CacheShare['hostSource'] = combined
    ? null
    : finite(cpu) && (!profiled || !finite(external) || cpu === external)
      ? 'cpu'
      : finite(external)
        ? 'external'
        : null;
  const hostRaw = hostSource === 'cpu' ? cpu! : hostSource === 'external' ? external! : 0;
  const hbm = clamp01(finite(gpu) ? gpu : 0);
  const host = Math.max(0, Math.min(1 - hbm, hostRaw));

  return {
    hbm,
    host,
    unreused: Math.max(0, 1 - hbm - host),
    combined,
    hostSource,
    theoretical: finite(m.theoretical_cache_hit_rate)
      ? clamp01(m.theoretical_cache_hit_rate)
      : null,
    reportedTotal: (finite(gpu) ? gpu : 0) + hostRaw,
  };
}

export interface CacheReuseSeries {
  key: string;
  label: string;
  runIndex?: number;
}

export interface CacheReuseBar {
  key: string;
  concurrency: number;
  seriesKey: string;
  runIndex?: number;
  point: GPUDataPoint;
  share: CacheShare;
}

export interface CacheReuseResult {
  series: CacheReuseSeries[];
  concurrencies: number[];
  bars: CacheReuseBar[];
  unmeasured: { seriesKey: string; concurrency: number; point: GPUDataPoint }[];
  anyCombined: boolean;
  recipes: CacheReuseRecipe[];
  recipe: string | null;
}

export interface CacheReuseInput {
  official: readonly GPUDataPoint[];
  overlay?: Record<string, GPUDataPoint[]>;
  overlayMeta?: Record<string, OverlayGroupMeta>;
  overlayLabels?: Record<number, string>;
  config: GroupMeta;
  recipe?: string;
}

export interface CacheReuseRecipe {
  key: string;
  label: string;
  rows: number;
  tiered: number;
}

/** Names one result in links from its detail page. */
export function cacheReuseRecipeKey(
  row: Pick<
    BenchmarkRow,
    | 'disagg'
    | 'is_multinode'
    | 'prefill_tp'
    | 'prefill_ep'
    | 'prefill_dp_attention'
    | 'prefill_num_workers'
    | 'decode_tp'
    | 'decode_ep'
    | 'decode_dp_attention'
    | 'decode_num_workers'
    | 'num_prefill_gpu'
    | 'num_decode_gpu'
    | 'recipe_fingerprint'
    | 'spec_method'
  > & { offload_mode: string | null },
): string {
  return [
    row.disagg ? 'disagg' : 'agg',
    row.is_multinode ? 'mn' : 'sn',
    `p${row.prefill_num_workers}x${row.prefill_tp}/${row.prefill_ep}/${row.prefill_dp_attention ? 'dpa' : '-'}`,
    `d${row.decode_num_workers}x${row.decode_tp}/${row.decode_ep}/${row.decode_dp_attention ? 'dpa' : '-'}`,
    `g${row.num_prefill_gpu}+${row.num_decode_gpu}`,
    `spec-${row.spec_method || 'none'}`,
    `offload-${row.offload_mode || 'off'}`,
    row.recipe_fingerprint ? `fp-${row.recipe_fingerprint}` : '',
  ].join('|');
}

/** Leaves out the fingerprint, which also covers engine settings tuned per concurrency. */
export function recipeLabelOf(point: GPUDataPoint): string {
  const row = point.sourceRow;
  if (!row) return `TP${point.tp}`;
  const entry = rowToAggDataEntry(row);
  const chips = row.disagg ? row.num_prefill_gpu + row.num_decode_gpu : row.num_prefill_gpu;
  const workers = !row.disagg && row.decode_num_workers > 1 ? `${row.decode_num_workers}×` : '';
  const spec = speculativeDecodingName(
    { method: row.spec_method, algorithm: entry.spec_algorithm },
    entry.model,
  );
  return [
    hidesParallelism(row, chips)
      ? hiddenLayoutLabel(chips)
      : `${workers}${pointParallelismLabel(entry)}`,
    ...(spec ? [spec] : []),
    isKvOffloadEnabled(entry) ? 'KV offload' : 'no offload',
  ].join(' · ');
}

const isLinked = (point: GPUDataPoint, requested: string | undefined): boolean =>
  point.sourceRow !== undefined && cacheReuseRecipeKey(point.sourceRow) === requested;

/** One sweep per recipe, with one result per concurrency: the linked one, else the fastest. */
function recipeSweeps(
  points: readonly GPUDataPoint[],
  requested?: string,
): Map<string, GPUDataPoint[]> {
  const rank = (point: GPUDataPoint) => (isLinked(point, requested) ? Infinity : point.throughput);
  const sweeps = new Map<string, Map<number, GPUDataPoint>>();
  for (const point of points) {
    const label = recipeLabelOf(point);
    const sweep = sweeps.get(label) ?? new Map<number, GPUDataPoint>();
    sweeps.set(label, sweep);
    const held = sweep.get(point.concurrency);
    if (!held || rank(point) > rank(held)) sweep.set(point.concurrency, point);
  }
  return new Map(
    [...sweeps].map(([label, sweep]) => [
      label,
      [...sweep.values()].toSorted((a, b) => a.concurrency - b.concurrency),
    ]),
  );
}

export function cacheReuseRecipes(points: readonly GPUDataPoint[]): CacheReuseRecipe[] {
  return [...recipeSweeps(points)]
    .map(([label, sweep]) => ({
      key: label,
      label,
      rows: sweep.length,
      tiered: tieredRowCount(sweep),
    }))
    .toSorted((a, b) => b.tiered - a.tiered || b.rows - a.rows || a.label.localeCompare(b.label));
}

export function buildCacheReuse(input: CacheReuseInput): CacheReuseResult {
  const perSeries = new Map<string, readonly GPUDataPoint[]>();

  const runIndexes = new Set<number>();
  for (const [groupKey, meta] of Object.entries(input.overlayMeta ?? {})) {
    if (meta.hwKey !== input.config.hwKey) continue;
    if (input.config.precision !== undefined && meta.precision !== input.config.precision) continue;
    const points = input.overlay?.[groupKey];
    if (!points || points.length === 0) continue;
    runIndexes.add(meta.runIndex);
    const key = `run:${meta.runIndex}`;
    perSeries.set(key, [...(perSeries.get(key) ?? []), ...points]);
  }
  const recipePoints = input.official.length > 0 ? input.official : [...perSeries.values()].flat();
  const recipes = cacheReuseRecipes(recipePoints);
  const linked = recipePoints.find((p) => isLinked(p, input.recipe));
  const requested = linked ? recipeLabelOf(linked) : input.recipe;
  const recipe = (recipes.find((r) => r.key === requested) ?? recipes[0])?.key ?? null;
  const sweepOf = (points: readonly GPUDataPoint[]) => {
    const sweeps = recipeSweeps(points, input.recipe);
    return sweeps.get(recipe ?? '') ?? sweeps.get(cacheReuseRecipes(points)[0]?.key ?? '') ?? [];
  };
  const official = sweepOf(input.official);
  const series: CacheReuseSeries[] =
    official.length > 0 ? [{ key: 'official', label: 'official' }] : [];
  perSeries.set('official', official);
  for (const runIndex of runIndexes) {
    const key = `run:${runIndex}`;
    perSeries.set(key, sweepOf(perSeries.get(key) ?? []));
  }
  for (const runIndex of [...runIndexes].toSorted((a, b) => a - b)) {
    series.push({
      key: `run:${runIndex}`,
      label: `✕ ${input.overlayLabels?.[runIndex] ?? `run ${runIndex + 1}`}`,
      runIndex,
    });
  }

  const bars: CacheReuseBar[] = [];
  const unmeasured: CacheReuseResult['unmeasured'] = [];
  const concurrencies = new Set<number>();
  for (const entry of series) {
    for (const point of perSeries.get(entry.key) ?? []) {
      concurrencies.add(point.concurrency);
      const share = cacheShareOf(point);
      if (!share) {
        unmeasured.push({ seriesKey: entry.key, concurrency: point.concurrency, point });
        continue;
      }
      bars.push({
        key: `${point.concurrency}|${entry.key}`,
        concurrency: point.concurrency,
        seriesKey: entry.key,
        ...(entry.runIndex === undefined ? {} : { runIndex: entry.runIndex }),
        point,
        share,
      });
    }
  }

  return {
    series,
    concurrencies: [...concurrencies].toSorted((a, b) => a - b),
    bars,
    unmeasured,
    anyCombined: bars.some((b) => b.share.combined),
    recipes,
    recipe,
  };
}

export function tieredRowCount(points: readonly GPUDataPoint[]): number {
  return points.filter((p) => cacheShareOf(p) !== null).length;
}

export function defaultCacheReuseGroup(
  groups: Record<string, GPUDataPoint[]>,
  meta: Record<string, GroupMeta>,
): string | null {
  let best: { key: string; tiered: number; sglang: boolean } | null = null;
  for (const [key, points] of Object.entries(groups)) {
    const tiered = tieredRowCount(points);
    if (tiered === 0) continue;
    const sglang = frameworkFamily(meta[key]?.hwKey ?? key) === 'sglang';
    if (
      best === null ||
      tiered > best.tiered ||
      (tiered === best.tiered && sglang && !best.sglang) ||
      (tiered === best.tiered && sglang === best.sglang && key.localeCompare(best.key) < 0)
    ) {
      best = { key, tiered, sglang };
    }
  }
  return best?.key ?? null;
}

export const formatShare = (share: number): string => `${(share * 100).toFixed(1)}%`;
