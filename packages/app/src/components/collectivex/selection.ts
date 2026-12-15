import {
  collectiveXSeriesForRun,
  collectiveXWorkloadData,
  collectiveXWorkloadKey,
  collectiveXWorkloads,
  normalizeCollectiveXSku,
  seriesMatchesSelection,
  type CollectiveXSeriesSelection,
} from './data';
import type { CollectiveXDataset, CollectiveXSeries } from './types';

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
  legacyLegend = false,
) {
  const workloads = collectiveXWorkloads(datasets);
  const { workload: requested, ...selectors } = filters;
  const compatible = datasets.flatMap((d) => d.series.filter((item) => matches(item, selectors)));
  const compatibleModels = unique(compatible.map(collectiveXWorkloadKey));
  const legacyModel = workloads.includes(DEEPSEEK)
    ? DEEPSEEK
    : workloads.length === 1
      ? workloads[0]
      : null;
  const constrained = Object.values(selectors).some(
    (value) => value !== undefined && value !== 'all',
  );
  const inferred = constrained && compatibleModels.length === 1 ? compatibleModels[0] : null;
  const workload =
    typeof requested === 'string' && workloads.includes(requested)
      ? requested
      : (inferred ?? (legacyLegend ? legacyModel : null) ?? workloads[0] ?? null);
  const epDatasets = datasets.map((dataset) => ({
    runId: dataset.run.run_id,
    ...collectiveXWorkloadData(dataset, workload),
  }));
  const combined = epDatasets.flatMap((d, i) => collectiveXSeriesForRun(d.series, d.runId, i));

  // When only a later filter was shared (e.g. FP8 on EP16), choose compatible
  // earlier defaults. Keep all choices available in the dropdowns.
  const preferred = constrained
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
  return {
    workloads,
    workload,
    legacyModel,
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
    hasPairPeriod: combined.some((item) =>
      item.points.some((point) => point.components.pair_period !== null),
    ),
  };
}

function hasLegacyLegend(params: URLSearchParams) {
  return ['cx_hidden', 'cx_range_hidden'].some((key) => {
    const raw = params.get(key);
    if (!raw) return false;
    try {
      const saved = JSON.parse(raw);
      return (
        Array.isArray(saved) &&
        saved[0] === '/colx' &&
        Array.isArray(saved[2]) &&
        typeof saved[1] === 'string' &&
        /^(?:decode|prefill):[^:]+:[^:]+$/u.test(saved[1])
      );
    } catch {
      return false;
    }
  });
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
    hasLegacyLegend(params),
  );
}

export type EpControl =
  | 'cx_workload'
  | 'cx_ep'
  | 'cx_phase'
  | 'cx_mode'
  | 'cx_precision'
  | 'cx_sku'
  | 'cx_backend';

/** Keep the resolved model when editing a legacy link, even if its only distinguishing
 * filter is being removed. Resolve the explicit change before omitting defaults. */
export function changeEpControl(
  datasets: readonly CollectiveXDataset[],
  current: URLSearchParams,
  key: EpControl,
  value: string,
) {
  const params = new URLSearchParams(current);
  if (key === 'cx_workload') {
    params.delete('cx_hidden');
    params.delete('cx_range_hidden');
  } else {
    const { workload } = dashboardEpControls(datasets, current);
    if (workload) params.set('cx_workload', workload);
  }
  params.set(key, value);
  const controls = dashboardEpControls(datasets, params);
  const choices: Record<EpControl, readonly string[]> = {
    cx_workload: controls.workloads,
    cx_ep: controls.epSizes.map(String),
    cx_phase: controls.phases,
    cx_mode: ['all', ...controls.availableModes],
    cx_precision: controls.precisions,
    cx_sku: controls.skuOptions,
    cx_backend: controls.backendOptions,
  };
  for (const [param, values] of Object.entries(choices)) {
    const saved = params.get(param);
    if (saved !== null && !values.includes(saved)) params.delete(param);
  }
  if (params.get('cx_operation') === 'pair_period' && !controls.hasPairPeriod) {
    params.delete('cx_operation');
  }
  const operation =
    params.get('cx_operation') ?? (controls.hasPairPeriod ? 'pair_period' : 'roundtrip');
  if (params.get('cx_axis') === 'tokens-per-second' && operation !== 'roundtrip')
    params.delete('cx_axis');
  if (params.get('cx_workload') === controls.workloads[0]) params.delete('cx_workload');
  const defaults: Partial<Record<EpControl, string>> = {
    cx_ep: '8',
    cx_phase: 'decode',
    cx_mode: 'all',
    cx_precision: 'fp8',
    cx_sku: 'all',
    cx_backend: 'all',
  };
  if (value === defaults[key]) params.delete(key);
  return params;
}
