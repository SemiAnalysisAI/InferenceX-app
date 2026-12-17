import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

import {
  DEEPSEEK_WORKLOAD,
  collectiveXSeriesForRuns,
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
  COLLECTIVEX_KNOWN_LIBRARIES,
  COLLECTIVEX_KNOWN_SKUS,
  COLLECTIVEX_KNOWN_WORKLOADS,
  collectiveXKnownSupport,
} from './known-support';
import {
  parseCollectiveXVersion,
  type CollectiveXCoverage,
  type CollectiveXDataset,
  type CollectiveXMode,
  type CollectiveXOperation,
  type CollectiveXSeries,
} from './types';

interface EpFilters extends Partial<CollectiveXSeriesSelection> {
  sku?: string;
  backend?: string;
  activeSeries?: readonly string[];
}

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

function matches(item: CollectiveXSeries | CollectiveXCoverage, filters: EpFilters) {
  return (
    seriesMatchesSelection(item, filters) &&
    (filters.sku === undefined ||
      filters.sku === 'all' ||
      filters.sku === normalizeCollectiveXSku('system' in item ? item.system.sku : item.sku)) &&
    (filters.backend === undefined || filters.backend === 'all' || filters.backend === item.backend)
  );
}

function unique<T>(values: T[]) {
  return [...new Set(values)];
}

/** API requests and pinned dashboard links infer omitted controls from all
 * explicit filters. Only old page links may discard incompatible filters. */
export function resolveEpControls(
  datasets: readonly CollectiveXDataset[],
  filters: EpFilters,
  policy: 'api' | 'pinned' | 'legacy' = 'api',
  explainFallback = policy === 'legacy',
) {
  const workloads = collectiveXWorkloads(datasets);
  const { workload: requested = null, activeSeries, ...selectors } = filters;
  const legacy = policy === 'legacy';
  const dropped = new Set<EpControl>();
  const legacyModel = workloads.includes(DEEPSEEK_WORKLOAD) ? DEEPSEEK_WORKLOAD : null;
  const unavailableWorkload =
    requested !== null && !workloads.includes(requested) ? requested : null;
  const workload =
    unavailableWorkload === null
      ? (requested ?? (legacy ? legacyModel : null) ?? workloads[0] ?? null)
      : null;
  const legacyWorkloadNotice =
    explainFallback && !legacyModel && workload
      ? {
          en: `DeepSeek V4 Pro is unavailable in this run. Showing ${collectiveXWorkloadLabel(workload)} instead.`,
          zh: `本次运行中没有 DeepSeek V4 Pro 的数据，已改为显示 ${collectiveXWorkloadLabel(workload, 'zh')}。`,
        }
      : null;
  const epDatasets = datasets.map((dataset) => ({
    runId: dataset.run.run_id,
    ...collectiveXWorkloadData(dataset, workload),
  }));
  // Allocate IDs before filtering so a repeated case ID keeps its pool qualifier.
  const allSeries = collectiveXSeriesForRuns(datasets);
  const combined = allSeries.filter((item) => collectiveXWorkloadKey(item) === workload);
  const pending =
    combined.length === 0 && policy === 'pinned'
      ? datasets
          .flatMap((d) => d.coverage)
          .find(
            (row) =>
              row.outcome === 'pending' &&
              collectiveXWorkloadKey(row) === workload &&
              matches(row, selectors),
          )
      : undefined;
  const preferred = legacy ? [] : combined.filter((s) => matches(s, selectors));
  const pick = <T>(
    key: EpControl,
    value: T | undefined,
    options: T[],
    defaults: T[],
    fallback: T,
  ): T => {
    if (value !== undefined) {
      if (!legacy || options.includes(value)) return value;
      dropped.add(key);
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
    pending?.topology.ep_size ?? 8,
  );
  const bySize = combined.filter((item) => item.system.ep_size === epSize);
  // Preserve the API's source order for phases and modes. The UI sorts the controls.
  const phases = unique(bySize.map((item) => item.phase));
  if (policy !== 'api') phases.sort();
  const preferredSize = preferred.filter((s) => s.system.ep_size === epSize);
  const phase = pick(
    'cx_phase',
    filters.phase,
    phases,
    preferredSize.map((s) => s.phase),
    pending?.phase ?? 'decode',
  );
  const byPhase = bySize.filter((item) => item.phase === phase);
  const availableModes = unique(byPhase.map((item) => item.mode));
  if (policy !== 'api') availableModes.sort((a, b) => b.localeCompare(a));
  if (legacy && filters.modes?.some((mode) => !availableModes.includes(mode))) {
    dropped.add('cx_mode');
  }
  const explicitModes = dropped.has('cx_mode') ? undefined : filters.modes;
  const modes = explicitModes ? [...explicitModes] : availableModes;
  const byMode = byPhase.filter((item) => modes.includes(item.mode));
  const precisions = unique(byMode.map((item) => item.precision)).toSorted();
  const precision = pick(
    'cx_precision',
    filters.precision,
    precisions,
    preferredSize
      .filter((s) => s.phase === phase && modes.includes(s.mode))
      .map((s) => s.precision),
    pending?.precision ?? 'fp8',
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
  return {
    workloads,
    workload,
    legacyModel,
    dropped,
    modeChoice: explicitModes?.join(',') ?? 'all',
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
    // Visibility never drives defaults, and no inferred value (even the model)
    // may disambiguate a short ID.
    visibleSeries: activeSeries
      ? visibleEpSeries(
          selected,
          activeSeries,
          (requested === null ? allSeries : combined).filter((row) => matches(row, selectors)),
        )
      : selected,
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

function dashboardFilters(params: URLSearchParams): EpFilters {
  const ep = params.get('cx_ep');
  return {
    workload: params.get('cx_workload'),
    epSize: ep === null ? undefined : Number(ep),
    phase: dashboardChoice(params, 'cx_phase'),
    modes: parseEpModes(params.get('cx_mode')) ?? undefined,
    precision: dashboardChoice(params, 'cx_precision'),
    sku: params.get('cx_sku') ?? undefined,
    backend: params.get('cx_backend') ?? undefined,
  };
}

// An upload can leave the previous run in cache. Index the working cells once
// so links can identify a model before its first cases reach the dashboard.
const knownEpValues = COLLECTIVEX_KNOWN_WORKLOADS.map((workload) => {
  const support = collectiveXKnownSupport(workload)!;
  const epSizes = new Set<number>();
  const modes = new Set<CollectiveXMode>();
  const skus = new Set<string>();
  const backends = new Set<string>();
  for (const mode of CX_CHOICES.cx_mode) {
    for (const sku of COLLECTIVEX_KNOWN_SKUS) {
      for (const backend of COLLECTIVEX_KNOWN_LIBRARIES) {
        const { ep8, ep16 } = support[mode][sku][backend];
        if (ep8.status !== 'works' && ep16.status !== 'works') continue;
        if (ep8.status === 'works') epSizes.add(8);
        if (ep16.status === 'works') epSizes.add(16);
        modes.add(mode);
        skus.add(sku);
        backends.add(backend);
      }
    }
  }
  return { workload, epSizes, modes, skus, backends };
});

// Check values independently. An impossible combination of old choices (e.g.
// EP16 and H200) still needs legacy recovery, as does a completely stale value.
function unpinnedEpLink(datasets: readonly CollectiveXDataset[], filters: EpFilters) {
  const cases = datasets.flatMap(({ series, coverage }) => [...series, ...coverage]);
  // A swap-only run has no EP controls. Clearing a stale explicit model
  // must not immediately infer the same model from the remaining filters.
  if (cases.length === 0) return { legacy: false, workload: null };
  const inferred = new Set<string>();
  let legacy = true;
  function check<T>(
    value: T | undefined,
    read: (row: CollectiveXSeries | CollectiveXCoverage) => T,
    known?: (model: (typeof knownEpValues)[number]) => ReadonlySet<T>,
  ) {
    if (value === undefined) return;
    const observed = cases.filter((row) => read(row) === value);
    if (observed.some((row) => row.workload === DEEPSEEK_WORKLOAD)) return;
    // Run-only evidence keeps strict filters on the default model. Only a
    // unique curated model consistent with the run can imply a specific model.
    if (observed.length > 0) legacy = false;
    if (!known) return;
    const owners = knownEpValues.filter((model) => known(model).has(value));
    if (owners.length !== 1) return;
    const { workload } = owners[0];
    if (workload !== DEEPSEEK_WORKLOAD && observed.every((row) => row.workload === workload)) {
      inferred.add(workload);
    }
  }
  check(
    filters.epSize,
    (row) => ('system' in row ? row.system : row.topology).ep_size,
    (m) => m.epSizes,
  );
  check(filters.phase, (row) => row.phase);
  for (const mode of filters.modes ?? []) {
    check(
      mode,
      (row) => row.mode,
      (m) => m.modes,
    );
  }
  check(filters.precision, (row) => row.precision);
  check(
    filters.sku,
    (row) => normalizeCollectiveXSku('system' in row ? row.system.sku : row.sku),
    (m) => m.skus,
  );
  check(
    filters.backend,
    (row) => row.backend,
    (m) => m.backends,
  );
  return {
    legacy: legacy && inferred.size === 0,
    workload: inferred.size === 1 ? [...inferred][0] : null,
  };
}

const dashboardKeys = new Set<string>(getDashboardRoute('collectivex').shareLiveParams);
export function hasDashboardControls(params: URLSearchParams) {
  return [...params.keys()].some((key) => dashboardKeys.has(key));
}

export function legendIds(raw: string): string[] | null {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) &&
      value[0] === '/colx' &&
      typeof value[1] === 'string' &&
      Array.isArray(value[2]) &&
      value[2].every((id) => typeof id === 'string' && id.length > 0) &&
      (value.length === 3 || (value.length === 4 && value[3] === 'only'))
      ? value[2]
      : null;
  } catch {
    return null;
  }
}

export function dashboardEpControls(
  datasets: readonly CollectiveXDataset[],
  params: URLSearchParams,
) {
  const filters = dashboardFilters(params);
  const invalidFilters: string[] = [];
  for (const key of new Set(params.keys())) {
    if (!dashboardKeys.has(key)) continue;
    const values = params.getAll(key);
    const value = values[0];
    if (values.length > 1 || !value.trim()) invalidFilters.push(key);
    // A legend envelope that does not parse hides nothing; it never blocks the chart.
    else if (key.endsWith('_hidden')) continue;
    else if (key === 'cx_mode') {
      if (parseEpModes(value) === null) invalidFilters.push(key);
    } else if (key === 'cx_ep') {
      if (!Number.isSafeInteger(Number(value)) || Number(value) < 1) invalidFilters.push(key);
    } else if (key === 'cx_version') {
      if (!parseCollectiveXVersion(value)) invalidFilters.push(key);
    } else if (
      Object.hasOwn(CX_CHOICES, key) &&
      !dashboardChoice(params, key as keyof typeof CX_CHOICES)
    ) {
      invalidFilters.push(key);
    }
  }
  const link =
    filters.workload === null && hasDashboardControls(params)
      ? unpinnedEpLink(datasets, filters)
      : null;
  if (link) filters.workload = link.workload;
  const controls = resolveEpControls(
    datasets,
    filters,
    link?.legacy ? 'legacy' : 'pinned',
    link?.workload === null,
  );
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
    cx_mode: controls.modeChoice,
    cx_precision: controls.precision,
    cx_sku: controls.sku,
    cx_backend: controls.backend,
  };
}

/**
 * EP edit invariants, in EP_CONTROLS order:
 * - Reselecting the current choice preserves the whole state and URL.
 * - Freeze the resolved prefix and the edit. Only incompatible downstream
 *   values may change. Keep explicit choices in order before inferred defaults.
 * - Pin every compatible explicit choice, even a default. Omit an inferred
 *   value only after reopening the URL reproduces the entire selection.
 */
export function changeEpControl(
  datasets: readonly CollectiveXDataset[],
  current: URLSearchParams,
  key: EpControl,
  value: string,
) {
  const params = new URLSearchParams(current);
  const controls = dashboardEpControls(datasets, current);
  const previous = epValues(controls);
  if (previous[key] === value) {
    params.delete('cx_workload', 'unknown');
    return params;
  }
  if (key === 'cx_workload') {
    params.delete('cx_hidden');
    params.delete('cx_range_hidden');
  }
  params.set(key, value);

  // Keep the explicit URL separate from temporary constraints on this edit.
  const fixed = new URLSearchParams();
  const index = EP_CONTROLS.indexOf(key);
  for (const upstream of EP_CONTROLS.slice(0, index)) {
    if (controls.combined.length === 0 && upstream !== 'cx_workload' && !current.has(upstream))
      continue;
    const resolved = previous[upstream];
    if (resolved !== null) fixed.set(upstream, resolved);
  }
  fixed.set(key, value);
  // Prefer measured cases. A pending-only prefix has no measured witness, so
  // check downstream choices against the cases actually requested for it.
  const prefix = dashboardFilters(fixed);
  const measured = datasets
    .flatMap((dataset) => dataset.series)
    .filter((row) => matches(row, prefix));
  const candidates =
    measured.length > 0
      ? measured
      : datasets
          .flatMap((dataset) => dataset.coverage)
          .filter((row) => row.outcome === 'pending' && matches(row, prefix));
  const downstream = EP_CONTROLS.slice(index + 1);
  for (const explicit of [true, false]) {
    if (!explicit && controls.combined.length === 0) break;
    for (const other of downstream) {
      if (current.has(other) !== explicit) continue;
      const choice = previous[other];
      if (choice === null) continue;
      fixed.set(other, choice);
      // Check for a witness row before filling any omitted default. Otherwise
      // choosing FP8 too soon could rule out a compatible BF16-only backend.
      const filters = dashboardFilters(fixed);
      if (!candidates.some((row) => matches(row, filters))) {
        fixed.delete(other);
        params.delete(other);
      }
    }
  }
  if (measured.length === 0) {
    // Fill missing defaults from one compatible request without adding measured options.
    const filters = dashboardFilters(fixed);
    const pending = candidates.find((row) => matches(row, filters));
    if (pending && 'topology' in pending) {
      fixed.set('cx_ep', String(pending.topology.ep_size));
      fixed.set('cx_phase', pending.phase);
      fixed.set('cx_precision', pending.precision);
    }
  }
  return pinEpControls(datasets, params, dashboardEpControls(datasets, fixed));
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
  normalizeEpAxes(params, controls.hasPairPeriod);
  if (controls.combined.length === 0) {
    for (const key of controls.dropped) params.delete(key);
    if (controls.workload === 'unknown') params.delete('cx_workload');
    else params.set('cx_workload', controls.workload);
    return params;
  }
  const target = epValues(controls);
  if (!EP_CONTROLS.some((key) => current.has(key))) {
    if (controls.workload !== 'unknown') params.set('cx_workload', controls.workload);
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
    if (current.has(param) && !controls.dropped.has(param)) continue;
    params.delete(param);
    const restored = epValues(dashboardEpControls(datasets, params));
    if (EP_CONTROLS.some((k) => restored[k] !== target[k])) params.set(param, target[param]);
  }
  // Minimize against the local model before omitting its non-shareable key.
  params.delete('cx_workload', 'unknown');
  return params;
}

export function normalizeEpAxes(params: URLSearchParams, hasPairPeriod: boolean) {
  const requested = dashboardChoice(params, 'cx_operation');
  if (requested === 'pair_period' && !hasPairPeriod) params.delete('cx_operation');
  if (dashboardChoice(params, 'cx_axis') !== 'tokens-per-second') return;
  if (epOperation(requested ?? 'pair_period', hasPairPeriod) !== 'roundtrip')
    params.delete('cx_axis');
  else if (!params.has('cx_operation')) params.set('cx_operation', 'roundtrip');
}
