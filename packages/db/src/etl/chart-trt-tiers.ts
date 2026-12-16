import type { RawSeries, TimeSeriesPoint } from './compute-chart-series';

type Rows = readonly RawSeries[] | undefined;

/** The profiling-window sum is independent of how the chart samples its grid. */
export function trtTokenTiers(
  tiers: readonly RawSeries[],
  denominator: Rows,
  reference: Rows,
  count: (rows: Rows) => number,
  rates: (rows: Rows) => TimeSeriesPoint[],
) {
  const byTier = new Map<string, RawSeries[]>();
  for (const row of tiers) {
    if (row.warmup) continue;
    const tier = row.labels?.cache_tier;
    if (!tier || !/^[a-z0-9_]+$/u.test(tier)) return null;
    const levels = byTier.get(tier) ?? [];
    levels.push(row);
    byTier.set(tier, levels);
  }
  if (!byTier.has('gpu') || !denominator || !reference) return null;

  // The frontend counts admissions, the engine counts cache work. Require
  // identical measured intervals before relating the two. Grid interpolation
  // can otherwise make misaligned observations appear to have the same time.
  const profiling = (rows: Rows) => rows?.filter((s) => !s.warmup) ?? [];
  const prompts = profiling(denominator);
  const cached = profiling(reference);
  const windows = prompts[0]?.timeslices;
  if (!windows?.length || cached.length === 0) return null;
  const providers = new Set(prompts.map((row) => row.endpoint_url));
  const reported = new Set(cached.map((row) => row.endpoint_url));
  if (providers.size !== reported.size || [...providers].some((url) => !reported.has(url)))
    return null;
  const matched = (row: RawSeries) =>
    row.timeslices?.length === windows.length &&
    row.timeslices.every((slice, i) => {
      const window = windows[i]!;
      return (
        slice.start_ns !== undefined &&
        slice.end_ns !== undefined &&
        slice.end_ns > slice.start_ns &&
        slice.start_ns === window.start_ns &&
        slice.end_ns === window.end_ns &&
        slice.rate !== undefined &&
        Number.isFinite(slice.rate) &&
        slice.rate >= 0
      );
    });
  if (![...prompts, ...cached, ...profiling(tiers)].every(matched)) return null;
  const total = count(prompts);
  const check = count(cached);
  const sum = count(tiers);
  if (
    !(total > 0) ||
    check < 0 ||
    check > total ||
    sum > total ||
    Math.abs(check - sum) > total * 0.01
  )
    return null;

  const bySource: Record<string, number> = {};
  const sources: Record<string, TimeSeriesPoint[]> = {};
  const gpuLabel = byTier.size === 1 ? 'cache hit (gpu)' : 'cache hit (HBM)';
  for (const [tier, rows] of byTier) {
    const label =
      tier === 'gpu'
        ? gpuLabel
        : tier === 'host'
          ? 'cache hit (CPU offload)'
          : `cache hit (${tier})`;
    bySource[label] = count(rows);
    sources[label] = rates(rows);
  }
  const gpu = sources[gpuLabel]!;
  const allHits = new Map(rates(profiling(tiers)).map(({ t, value }) => [t, value]));
  const referenceHits = new Map(rates(cached).map(({ t, value }) => [t, value]));
  const misses: TimeSeriesPoint[] = [];
  const valid = new Map<number, number>();
  for (const { t, value } of rates(prompts)) {
    const hits = allHits.get(t);
    const observed = referenceHits.get(t);
    if (
      hits === undefined ||
      observed === undefined ||
      value <= 0 ||
      hits > value ||
      observed > value ||
      Math.abs(observed - hits) > value * 0.01
    )
      continue;
    valid.set(t, value);
    misses.push({ t, value: value - hits });
  }
  const numerator = gpu.filter(({ t }) => valid.has(t));
  if (numerator.length === 0) return null;
  for (const [key, points] of Object.entries(sources)) {
    sources[key] = points.filter(({ t }) => valid.has(t));
  }
  sources['compute (miss)'] = misses;
  return {
    totals: { prompt: total, prefixCacheHits: bySource[gpuLabel]!, bySource },
    series: {
      promptTokensBySource: sources,
      prefixCacheHitsTps: numerator,
      prefixCacheHitRate: numerator.map(({ t, value }) => ({ t, value: value / valid.get(t)! })),
    },
  };
}
