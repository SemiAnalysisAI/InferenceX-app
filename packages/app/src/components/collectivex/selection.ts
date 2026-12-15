import {
  collectiveXSeriesForRun,
  collectiveXWorkloadData,
  collectiveXWorkloadKey,
  collectiveXWorkloadLabel,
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
const EP_CONTROLS = [
  'cx_workload',
  'cx_ep',
  'cx_phase',
  'cx_mode',
  'cx_precision',
  'cx_sku',
  'cx_backend',
] as const;
export type EpControl = (typeof EP_CONTROLS)[number];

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

/** Shared by the chart and the read-only view. Only legacy links and interactive
 * edits discard incompatible downstream filters. A pinned link is a query. */
export function resolveEpControls(
  datasets: readonly CollectiveXDataset[],
  filters: EpFilters,
  {
    legacyLink = false,
    activeSeries,
    editing,
  }: { legacyLink?: boolean; activeSeries?: readonly string[]; editing?: EpControl } = {},
) {
  const workloads = collectiveXWorkloads(datasets);
  const { workload: requested = null, ...selectors } = filters;
  const legacy = requested === null && legacyLink;
  // A user edit fixes the controls through the one being changed.
  const cascade = (key: EpControl) =>
    legacy || (editing !== undefined && EP_CONTROLS.indexOf(key) > EP_CONTROLS.indexOf(editing));
  const hasDeepSeek = workloads.includes(DEEPSEEK);
  // Assign IDs across the whole run. Resolve ambiguous old IDs only against
  // explicit constraints, before defaults could narrow them to one pool.
  const all = datasets.flatMap((d, i) => collectiveXSeriesForRun(d.series, d.run.run_id, i));
  const compatible =
    legacy || editing
      ? []
      : all.filter(
          (item) =>
            (requested === null || collectiveXWorkloadKey(item) === requested) &&
            matches(item, selectors),
        );
  const active = activeSeries && !legacy ? visibleEpSeries(compatible, activeSeries) : [];
  const activeModels = unique(active.map(collectiveXWorkloadKey));
  const fromIds = activeModels.length === 1 ? activeModels[0] : null;
  const unavailableWorkload =
    requested !== null && !workloads.includes(requested) ? requested : null;
  const legacyModel = hasDeepSeek ? DEEPSEEK : null;
  const inferred = legacy ? legacyModel : fromIds;
  const workload =
    unavailableWorkload === null ? (requested ?? inferred ?? workloads[0] ?? null) : null;
  const legacyWorkloadNotice =
    legacy && !hasDeepSeek && workload
      ? {
          en: `DeepSeek V4 Pro is unavailable in this run. Showing ${collectiveXWorkloadLabel(workload)} instead.`,
          zh: `本次运行中没有 DeepSeek V4 Pro 的数据，已改为显示 ${collectiveXWorkloadLabel(workload, 'zh')}。`,
        }
      : null;
  const epDatasets = datasets.map((dataset) => ({
    runId: dataset.run.run_id,
    ...collectiveXWorkloadData(dataset, workload),
  }));
  const combined = all.filter((item) => collectiveXWorkloadKey(item) === workload);

  // The original dashboard chose EP8 before consulting phase, precision or SKU.
  // Only a constrained read can use later filters or IDs to infer earlier defaults.
  const preferred = fromIds
    ? active
    : compatible.filter((item) => collectiveXWorkloadKey(item) === workload);
  const pick = <T>(
    key: EpControl,
    value: T | undefined,
    options: T[],
    defaults: T[],
    fallback: T,
  ): T => {
    if (value !== undefined && (!cascade(key) || options.includes(value))) return value;
    const choices = defaults.length > 0 ? defaults : options;
    return choices.includes(fallback) ? fallback : (choices[0] ?? fallback);
  };
  const epSizes = unique(combined.map((item) => item.system.ep_size)).toSorted((a, b) => a - b);
  const epSize = pick(
    'cx_ep',
    filters.epSize,
    epSizes,
    preferred.map((s) => s.system.ep_size).toSorted((a, b) => a - b),
    8,
  );
  const bySize = combined.filter((item) => item.system.ep_size === epSize);
  const phases = unique(bySize.map((item) => item.phase)).toSorted();
  const preferredSize = preferred.filter((s) => s.system.ep_size === epSize);
  const phase = pick(
    'cx_phase',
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
    filters.modes && (!cascade('cx_mode') || filters.modes.every((m) => availableModes.includes(m)))
      ? [...filters.modes]
      : availableModes;
  const byMode = byPhase.filter((item) => modes.includes(item.mode));
  const precisions = unique(byMode.map((item) => item.precision)).toSorted();
  const precision = pick(
    'cx_precision',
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
  const sku = pick('cx_sku', filters.sku, skuOptions, [], 'all');
  const bySku = byPrecision.filter(
    (item) => sku === 'all' || normalizeCollectiveXSku(item.system.sku) === sku,
  );
  const backendOptions = ['all', ...unique(bySku.map((s) => s.backend))];
  const backend = pick('cx_backend', filters.backend, backendOptions, [], 'all');
  const selected = bySku.filter((item) => backend === 'all' || item.backend === backend);
  // A discarded legacy filter must not hide an otherwise visible ID. Scope
  // aliases by the filters that survived, never by inferred defaults.
  let visibleSeries = selected;
  if (activeSeries) {
    let visible = active;
    if (legacy) {
      const retained: EpFilters = {
        epSize: filters.epSize === epSize ? epSize : undefined,
        phase: filters.phase === phase ? phase : undefined,
        modes: filters.modes?.every((mode) => availableModes.includes(mode)) ? modes : undefined,
        precision: filters.precision === precision ? precision : undefined,
        sku,
        backend,
      };
      visible = visibleEpSeries(
        combined.filter((item) => matches(item, retained)),
        activeSeries,
      );
    }
    const allowed = new Set(visible);
    visibleSeries = selected.filter((item) => allowed.has(item));
  }
  return {
    workloads,
    workload,
    legacyModel,
    legacyWorkloadNotice,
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
    visibleSeries,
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
  editing?: EpControl,
) {
  const workload = params.get('cx_workload');
  const ep = params.get('cx_ep');
  const mode = params.get('cx_mode');
  const phase = params.get('cx_phase');
  const precision = params.get('cx_precision');
  const filters: EpFilters = {
    workload,
    epSize: ep && Number.isFinite(Number(ep)) ? Number(ep) : undefined,
    phase: phase === 'decode' || phase === 'prefill' ? phase : undefined,
    modes: mode === 'normal' || mode === 'low-latency' ? [mode] : undefined,
    precision: precision === 'bf16' || precision === 'fp8' ? precision : undefined,
    sku: params.get('cx_sku') ?? undefined,
    backend: params.get('cx_backend') ?? undefined,
  };
  const controls = resolveEpControls(datasets, filters, {
    legacyLink: [...params.keys()].some((key) => key.startsWith('cx_')),
    editing,
  });
  // The API rejects malformed filters. A shared page must not turn a typo into
  // a successful query by treating it as an omitted control.
  if (
    workload !== null &&
    !editing &&
    ((ep && filters.epSize === undefined) ||
      (phase && !filters.phase) ||
      (mode && mode !== 'all' && !filters.modes) ||
      (precision && !filters.precision))
  ) {
    return { ...controls, selected: [], visibleSeries: [], hasPairPeriod: false };
  }
  return controls;
}

// In cascade order. An edit may invalidate the controls below it, never the ones above it.
function epValues(controls: ReturnType<typeof dashboardEpControls>) {
  return {
    cx_workload: controls.workload,
    cx_ep: String(controls.epSize),
    cx_phase: controls.phase,
    cx_mode:
      controls.modes.length === 1 &&
      (controls.availableModes.length !== 1 || controls.availableModes[0] !== controls.modes[0])
        ? controls.modes[0]
        : 'all',
    cx_precision: controls.precision,
    cx_sku: controls.sku,
    cx_backend: controls.backend,
  };
}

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
  for (const upstream of EP_CONTROLS.slice(0, EP_CONTROLS.indexOf(key))) {
    const resolved = previous[upstream];
    if (resolved !== null) params.set(upstream, resolved);
  }
  if (key === 'cx_workload') {
    params.delete('cx_hidden');
    params.delete('cx_range_hidden');
  }
  params.set(key, value);
  const controls = dashboardEpControls(datasets, params, key);
  return pinEpControls(datasets, params, controls);
}

/** Pin the resolved model and filters together. Pinning only the model would
 * turn stale legacy parameters into constraints on the next render. */
export function pinEpControls(
  datasets: readonly CollectiveXDataset[],
  current: URLSearchParams,
  controls: ReturnType<typeof dashboardEpControls>,
) {
  const params = new URLSearchParams(current);
  const target = epValues(controls);
  if (controls.workload && !EP_CONTROLS.some((key) => current.has(key))) {
    params.set('cx_workload', controls.workload);
    return params;
  }

  // Write the complete resolved selection first. Removing even an apparent default
  // can let a later filter pull an earlier control onto a different measurement.
  for (const param of EP_CONTROLS) {
    const resolved = target[param];
    if (resolved === null) params.delete(param);
    else params.set(param, resolved);
  }
  for (const param of EP_CONTROLS.toReversed()) {
    if (param === 'cx_workload') continue;
    params.delete(param);
    const restored = epValues(dashboardEpControls(datasets, params));
    if (EP_CONTROLS.some((k) => restored[k] !== target[k])) params.set(param, target[param]);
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
