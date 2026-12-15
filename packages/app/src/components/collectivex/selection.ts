import {
  collectiveXSeriesForRun,
  collectiveXWorkloadData,
  collectiveXWorkloadKey,
  collectiveXWorkloads,
  normalizeCollectiveXSku,
  seriesMatchesSelection,
  visibleEpSeries,
  type CollectiveXSeriesSelection,
} from './data';
import type { CollectiveXDataset, CollectiveXOperation, CollectiveXSeries } from './types';

interface EpFilters extends Partial<CollectiveXSeriesSelection> {
  sku?: string;
  backend?: string;
}

const DEEPSEEK = 'deepseek-v4-pro';

function matches(item: CollectiveXSeries, filters: EpFilters) {
  return (
    seriesMatchesSelection(item, filters) &&
    (!filters.sku ||
      filters.sku === 'all' ||
      filters.sku === normalizeCollectiveXSku(item.system.sku)) &&
    (!filters.backend || filters.backend === 'all' || filters.backend === item.backend)
  );
}

function unique<T>(values: T[]) {
  return [...new Set(values)];
}

/** Resolve the cascade once for both the chart and the read-only view. A pending case is
 * selectable by model, but cannot satisfy a shared link to a measured series. */
export function resolveEpControls(
  datasets: readonly CollectiveXDataset[],
  filters: EpFilters,
  source: 'api' | 'dashboard',
  legacyLink = false,
  activeSeries?: readonly string[],
) {
  const workloads = collectiveXWorkloads(datasets);
  const { workload: requested = null, ...selectors } = filters;
  // Assign IDs across the whole run so filtering a pool or workload cannot change them.
  const all = datasets.flatMap((d, i) => collectiveXSeriesForRun(d.series, d.run.run_id, i));
  const compatible = all.filter((item) => matches(item, selectors));
  const compatibleModels = unique(compatible.map(collectiveXWorkloadKey));
  const legacyModel = workloads.includes(DEEPSEEK)
    ? DEEPSEEK
    : workloads.length === 1
      ? workloads[0]
      : null;
  const constrained = Object.values(selectors).some(
    (value) => value !== undefined && value !== 'all',
  );
  // Resolve old IDs only against explicit constraints. An inferred default must
  // not make an ambiguous ID appear to identify just one pool.
  const active = activeSeries
    ? visibleEpSeries(
        requested === null
          ? compatible
          : compatible.filter((item) => collectiveXWorkloadKey(item) === requested),
        activeSeries,
      )
    : [];
  const activeModels = requested === null ? unique(active.map(collectiveXWorkloadKey)) : [];
  const fromIds = activeModels.length === 1 ? activeModels[0] : null;
  // Filtered links predate Kimi. A bare visit still uses the first workload.
  const legacy =
    (legacyLink || constrained) && compatibleModels.includes(DEEPSEEK) ? DEEPSEEK : null;
  const inferred = constrained && compatibleModels.length === 1 ? compatibleModels[0] : null;
  const unavailableWorkload =
    requested !== null && !workloads.includes(requested) ? requested : null;
  const workload =
    unavailableWorkload === null
      ? (requested ?? fromIds ?? legacy ?? inferred ?? workloads[0] ?? null)
      : null;
  const epDatasets = datasets.map((dataset) => ({
    runId: dataset.run.run_id,
    ...collectiveXWorkloadData(dataset, workload),
  }));
  const combined = all.filter((item) => collectiveXWorkloadKey(item) === workload);

  // When only a later filter was shared (e.g. FP8 on EP16), choose compatible
  // earlier defaults. Keep all choices available in the dropdowns.
  const preferred = fromIds
    ? active
    : constrained
      ? compatible.filter((item) => collectiveXWorkloadKey(item) === workload)
      : [];
  // An explicit API filter is a constraint, even when it yields no measurements.
  const pick = <T>(value: T | undefined, options: T[], defaults: T[], fallback: T): T => {
    if (value !== undefined && (source === 'api' || options.includes(value))) return value;
    const choices = defaults.length > 0 ? defaults : options;
    return choices.includes(fallback) ? fallback : (choices[0] ?? fallback);
  };
  const epSizes = unique(combined.map((item) => item.system.ep_size)).toSorted((a, b) => a - b);
  const epSize = pick(
    filters.epSize,
    epSizes,
    preferred.map((s) => s.system.ep_size).toSorted((a, b) => a - b),
    8,
  );
  const bySize = combined.filter((item) => item.system.ep_size === epSize);
  const phases = unique(bySize.map((item) => item.phase)).toSorted();
  const preferredSize = preferred.filter((s) => s.system.ep_size === epSize);
  const phase = pick(
    filters.phase,
    phases,
    preferredSize.map((s) => s.phase),
    'decode',
  );
  const byPhase = bySize.filter((item) => item.phase === phase);
  const availableModes = unique(byPhase.map((item) => item.mode)).toSorted((a, b) =>
    b.localeCompare(a),
  );
  const modes =
    filters.modes && (source === 'api' || filters.modes.every((m) => availableModes.includes(m)))
      ? [...filters.modes]
      : availableModes;
  const byMode = byPhase.filter((item) => modes.includes(item.mode));
  const precisions = unique(byMode.map((item) => item.precision)).toSorted();
  const precision = pick(
    filters.precision,
    precisions,
    preferredSize
      .filter((s) => s.phase === phase && modes.includes(s.mode))
      .map((s) => s.precision),
    'fp8',
  );
  const byPrecision = byMode.filter((item) => item.precision === precision);
  const skuOptions = [
    'all',
    ...unique(byPrecision.map((s) => normalizeCollectiveXSku(s.system.sku))),
  ];
  const sku = pick(filters.sku, skuOptions, [], 'all');
  const bySku = byPrecision.filter(
    (item) => sku === 'all' || normalizeCollectiveXSku(item.system.sku) === sku,
  );
  const backendOptions = ['all', ...unique(bySku.map((s) => s.backend))];
  const backend = pick(filters.backend, backendOptions, [], 'all');
  const selected = bySku.filter((item) => backend === 'all' || item.backend === backend);
  const visible = activeSeries ? new Set(active) : null;
  return {
    workloads,
    workload,
    legacyModel,
    unavailableWorkload,
    epDatasets,
    combined,
    epSizes,
    epSize,
    phases,
    phase,
    availableModes,
    modes,
    precisions,
    precision,
    skuOptions,
    sku,
    backendOptions,
    backend,
    selected,
    visibleSeries: visible ? selected.filter((item) => visible.has(item)) : selected,
    hasPairPeriod: selected.some((item) =>
      item.points.some((point) => point.components.pair_period !== null),
    ),
  };
}

export function epOperation(
  requested: CollectiveXOperation,
  hasPairPeriod: boolean,
): CollectiveXOperation {
  return requested === 'pair_period' && !hasPairPeriod ? 'roundtrip' : requested;
}

export function dashboardEpControls(
  datasets: readonly CollectiveXDataset[],
  params: URLSearchParams,
) {
  const mode = params.get('cx_mode');
  const phase = params.get('cx_phase');
  const precision = params.get('cx_precision');
  return resolveEpControls(
    datasets,
    {
      workload: params.get('cx_workload'),
      epSize: Number(params.get('cx_ep')) || undefined,
      phase: phase === 'decode' || phase === 'prefill' ? phase : undefined,
      modes: mode === 'normal' || mode === 'low-latency' ? [mode] : undefined,
      precision: precision === 'bf16' || precision === 'fp8' ? precision : undefined,
      sku: params.get('cx_sku') ?? undefined,
      backend: params.get('cx_backend') ?? undefined,
    },
    'dashboard',
    [...params.keys()].some((key) => key.startsWith('cx_')),
  );
}

// In cascade order. An edit may invalidate the controls below it, never the ones above it.
function epValues(controls: ReturnType<typeof dashboardEpControls>) {
  return {
    cx_workload: controls.workload,
    cx_ep: String(controls.epSize),
    cx_phase: controls.phase,
    cx_mode: controls.modes.length === controls.availableModes.length ? 'all' : controls.modes[0],
    cx_precision: controls.precision,
    cx_sku: controls.sku,
    cx_backend: controls.backend,
  };
}

export type EpControl = keyof ReturnType<typeof epValues>;

/** Keep the resolved model when editing a legacy link, even if its only distinguishing
 * filter is being removed. Resolve the explicit change before omitting defaults. */
export function changeEpControl(
  datasets: readonly CollectiveXDataset[],
  current: URLSearchParams,
  key: EpControl,
  value: string,
) {
  const params = new URLSearchParams(current);
  const previous = epValues(dashboardEpControls(datasets, current));
  const keys = Object.keys(previous) as EpControl[];
  for (const upstream of keys.slice(0, keys.indexOf(key))) {
    const resolved = previous[upstream];
    if (resolved !== null) params.set(upstream, resolved);
  }
  if (key === 'cx_workload') {
    params.delete('cx_hidden');
    params.delete('cx_range_hidden');
  }
  params.set(key, value);
  const controls = dashboardEpControls(datasets, params);
  const target = epValues(controls);
  // Write the complete resolved selection first. Removing even an apparent default
  // can let a later filter pull an earlier control onto a different measurement.
  for (const param of keys) {
    const resolved = target[param];
    if (resolved === null) params.delete(param);
    else params.set(param, resolved);
  }
  for (const param of keys.toReversed()) {
    if (param === 'cx_workload') continue;
    params.delete(param);
    const restored = epValues(dashboardEpControls(datasets, params));
    if (keys.some((k) => restored[k] !== target[k])) params.set(param, target[param]);
  }
  if (params.get('cx_operation') === 'pair_period' && !controls.hasPairPeriod) {
    params.delete('cx_operation');
  }
  const operation =
    params.get('cx_operation') ?? (controls.hasPairPeriod ? 'pair_period' : 'roundtrip');
  if (params.get('cx_axis') === 'tokens-per-second' && operation !== 'roundtrip')
    params.delete('cx_axis');
  return params;
}
