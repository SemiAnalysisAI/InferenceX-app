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
import {
  parseCollectiveXVersion,
  type CollectiveXDataset,
  type CollectiveXMode,
  type CollectiveXOperation,
  type CollectiveXSeries,
} from './types';

interface EpFilters extends Partial<CollectiveXSeriesSelection> {
  sku?: string;
  backend?: string;
}

const DEEPSEEK = 'deepseek-v4-pro';
const EP_PARAMS = {
  cx_workload: 'workload',
  cx_ep: 'epSize',
  cx_phase: 'phase',
  cx_mode: 'modes',
  cx_precision: 'precision',
  cx_sku: 'sku',
  cx_backend: 'backend',
} as const;
export type EpControl = keyof typeof EP_PARAMS;
const EP_CONTROLS = Object.keys(EP_PARAMS) as EpControl[];

// Keep the dashboard choices and API enums together. The first chart choice is
// the default. EP filter defaults depend on the measurements and resolve below.
export const CX_CHOICES = {
  cx_phase: ['decode', 'prefill'],
  cx_mode: ['normal', 'low-latency'],
  cx_precision: ['fp8', 'bf16'],
  cx_suite: ['ep', 'swap'],
  cx_operation: ['pair_period', 'dispatch', 'stage', 'combine', 'roundtrip'],
  cx_percentile: ['p50', 'p90', 'p95', 'p99'],
  cx_axis: ['latency', 'tokens-per-second', 'activation-rate', 'payload-rate'],
  cx_view: ['range', 'series', 'best'],
  cx_swap_metric: ['bandwidth', 'latency'],
  cx_swap_direction: ['h2d', 'd2h', 'd2d'],
  cx_swap_layout: ['contiguous', 'random'],
  cx_swap_percentile: ['p50', 'p90', 'p95', 'p99'],
  cx_swap_view: ['best', 'range', 'series'],
} as const;

export function dashboardChoice<K extends keyof typeof CX_CHOICES>(
  params: URLSearchParams,
  key: K,
): (typeof CX_CHOICES)[K][number] | undefined {
  const value = params.get(key)?.toLowerCase();
  return CX_CHOICES[key].find((option) => option === value);
}

// Undefined selects all available modes. Null marks a malformed list.
export function parseEpModes(raw: string | null): CollectiveXMode[] | undefined | null {
  if (raw === null || raw.trim().toLowerCase() === 'all') return undefined;
  const modes = new Set<CollectiveXMode>();
  for (const value of raw.toLowerCase().split(',')) {
    const key = value.trim();
    if (!key) continue;
    const mode = CX_CHOICES.cx_mode.find((option) => option === key);
    if (!mode) return null;
    modes.add(mode);
  }
  return modes.size > 0 ? [...modes].toSorted() : null;
}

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
  const retained = { ...selectors };
  const discardedFilters: typeof selectors = {};
  const discard = <K extends keyof typeof selectors>(key: K) => {
    discardedFilters[key] = selectors[key];
    delete retained[key];
  };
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

  let preferred = fromIds
    ? active
    : compatible.filter((item) => collectiveXWorkloadKey(item) === workload);
  // On a model switch, fill omitted controls from the measurements that can
  // keep the user's choices, in priority order. For example, BF16 may require
  // EP16 even if the old backend no longer exists. Legacy links still resolve
  // EP size first, without looking ahead.
  if (editing === 'cx_workload') {
    preferred = combined;
    for (const key of EP_CONTROLS) {
      const name = EP_PARAMS[key];
      if (name === 'workload' || selectors[name] === undefined) continue;
      const matching = preferred.filter((item) => matches(item, { [name]: selectors[name] }));
      if (matching.length > 0) preferred = matching;
    }
  }
  const pick = <T>(
    key: Exclude<EpControl, 'cx_workload'>,
    value: T | undefined,
    options: T[],
    defaults: T[],
    fallback: T,
  ): T => {
    if (value !== undefined) {
      if (!cascade(key) || options.includes(value)) return value;
      discard(EP_PARAMS[key]);
    }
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
  if (cascade('cx_mode') && filters.modes?.some((mode) => !availableModes.includes(mode))) {
    discard('modes');
  }
  const modes = retained.modes ? [...retained.modes] : availableModes;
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
    discardedFilters,
    retained,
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
  const modes = parseEpModes(params.get('cx_mode'));
  const invalidFilters: string[] = [];
  for (const key of new Set(params.keys())) {
    const value = params.get(key);
    if (!key.startsWith('cx_')) continue;
    if (params.getAll(key).length > 1) invalidFilters.push(key);
    else if (key === 'cx_mode') {
      if (modes === null) invalidFilters.push(key);
    } else if (key === 'cx_sku' || key === 'cx_backend') {
      if (!value?.trim()) invalidFilters.push(key);
    } else if (key === 'cx_ep') {
      if (ep && (!Number.isSafeInteger(Number(ep)) || Number(ep) < 1)) invalidFilters.push(key);
    } else if (key === 'cx_version') {
      if (value && !parseCollectiveXVersion(value)) invalidFilters.push(key);
    } else if (
      value &&
      Object.hasOwn(CX_CHOICES, key) &&
      !dashboardChoice(params, key as keyof typeof CX_CHOICES)
    ) {
      invalidFilters.push(key);
    }
  }
  const filters: EpFilters = {
    workload,
    epSize: ep ? Number(ep) : undefined,
    phase: dashboardChoice(params, 'cx_phase'),
    modes: modes ?? undefined,
    precision: dashboardChoice(params, 'cx_precision'),
    sku: params.get('cx_sku') ?? undefined,
    backend: params.get('cx_backend') ?? undefined,
  };
  const controls = resolveEpControls(datasets, filters, {
    legacyLink: [...params.keys()].some((key) => key.startsWith('cx_')),
    editing,
  });
  // Keep a malformed link intact until the user removes the invalid parameters.
  if (invalidFilters.length > 0) {
    return { ...controls, invalidFilters, selected: [], visibleSeries: [], hasPairPeriod: false };
  }
  return { ...controls, invalidFilters };
}

// In cascade order. An edit may invalidate the controls below it, never the ones above it.
function epValues(controls: ReturnType<typeof dashboardEpControls>) {
  return {
    cx_workload: controls.workload,
    cx_ep: String(controls.epSize),
    cx_phase: controls.phase,
    cx_mode: controls.retained.modes?.join(',') ?? 'all',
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
  if (key === 'cx_workload') {
    params.delete('cx_hidden');
    params.delete('cx_range_hidden');
  }
  params.set(key, value);
  // These upstream defaults constrain this edit only. Keep them separate
  // from the explicit filters that must survive future model switches.
  const fixed = new URLSearchParams(params);
  const previous = epValues(dashboardEpControls(datasets, current));
  for (const upstream of EP_CONTROLS.slice(0, EP_CONTROLS.indexOf(key))) {
    const resolved = previous[upstream];
    if (resolved !== null) fixed.set(upstream, resolved);
  }
  const controls = dashboardEpControls(datasets, fixed, key);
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
  if (!controls.workload || controls.invalidFilters.length > 0) return params;
  const target = epValues(controls);
  if (!EP_CONTROLS.some((key) => current.has(key))) {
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
    // Only inferred defaults are candidates for minimization. A compatible
    // choice may stop being the default on the next model or run.
    if (current.get(param) && !Object.hasOwn(controls.discardedFilters, EP_PARAMS[param])) continue;
    params.delete(param);
    const restored = epValues(dashboardEpControls(datasets, params));
    if (EP_CONTROLS.some((k) => restored[k] !== target[k])) params.set(param, target[param]);
  }
  if (dashboardChoice(params, 'cx_operation') === 'pair_period' && !controls.hasPairPeriod) {
    params.delete('cx_operation');
  }
  const operation =
    dashboardChoice(params, 'cx_operation') ??
    (controls.hasPairPeriod ? 'pair_period' : 'roundtrip');
  if (dashboardChoice(params, 'cx_axis') === 'tokens-per-second' && operation !== 'roundtrip')
    params.delete('cx_axis');
  return params;
}
