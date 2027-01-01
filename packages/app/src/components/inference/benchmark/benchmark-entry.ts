import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { Precision, Scenario } from '@/lib/catalog/data-mappings';
import {
  inferenceModelForPathname,
  isInferenceDashboardPath,
} from '@/lib/routing/inference-model-slug';
import { isUnofficialRunParam } from '@/lib/routing/unofficial-run-param';
import type { InferencePricing } from '../types';
import type { BenchmarkSelection, Pair } from './benchmark-data';

const ACCELERATORS = 'i_accelerators';
export const BENCHMARK_SPEED_PARAM = 'i_speed';
const METRIC = 'i_metric';
const MEMORY = 'i_mem';
const PRECISION = 'i_prec';
const SCENARIO = 'i_seq';
const FULL = 'i_full';
const OWNED = 'y_tokensPerDollarH';
const HANDOFF = [ACCELERATORS, BENCHMARK_SPEED_PARAM, METRIC, MEMORY, PRECISION, SCENARIO, FULL];
// These switches affect the rendering, never the eligible results or the axes.
// They are meaningful only in Full controls and must not open a compact ranking.
const DISPLAY_FLAGS = [
  'i_label',
  'i_hc',
  'i_legend',
  'i_advlabel',
  'i_conclabel',
  'i_offloadlabel',
  'i_frameworklabel',
  'i_gradlabel',
  'i_linelabel',
  'i_frontier',
];

function validDisplayFlag(params: URLSearchParams, key: string) {
  if (!DISPLAY_FLAGS.includes(key)) return false;
  const value = params.get(key);
  return value === '0' || value === '1' || (key === 'i_frontier' && value === '2');
}

function hasPinnedWorkload(params: URLSearchParams) {
  return params.get(PRECISION) === Precision.FP4 && params.get(SCENARIO) === Scenario.AgenticTraces;
}

function validPair({ subject, baseline }: Pair) {
  // Require canonical accelerator keys, excluding framework-specific series.
  return (
    subject !== baseline &&
    Object.hasOwn(HW_REGISTRY, subject) &&
    Object.hasOwn(HW_REGISTRY, baseline)
  );
}

function validSpeed(speed: number | null): speed is number {
  return speed !== null && Number.isSafeInteger(speed) && speed > 0;
}

/** The four choices available in the pricing sheet. By-use applies to owned capacity only. */
export function supportsComparisonPricing(metric: string, memoryBasis: string) {
  if (metric === OWNED) return memoryBasis === 'provisioned' || memoryBasis === 'by-use';
  return (
    memoryBasis === 'provisioned' && (metric === 'y_tokensPerDollarR' || metric === 'y_tpPerGpu')
  );
}

function setComparison(
  params: URLSearchParams,
  pair: Pair | null,
  speed: number,
  pricing?: InferencePricing,
) {
  if (pair) params.set(ACCELERATORS, `${pair.subject},${pair.baseline}`);
  else params.delete(ACCELERATORS);
  params.set(BENCHMARK_SPEED_PARAM, String(speed));
  if (pricing && supportsComparisonPricing(pricing.metric, pricing.memoryBasis)) {
    if (pricing.metric === OWNED) params.delete(METRIC);
    else params.set(METRIC, pricing.metric);
    if (pricing.memoryBasis === 'provisioned') params.delete(MEMORY);
    else params.set(MEMORY, pricing.memoryBasis);
  }
}

/** Pin the workload for either landing action or an explicit pair on the ranking. */
export function comparisonParams(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  { source, pair, target }: BenchmarkSelection,
  dashboard?: InferencePricing & { model: string },
) {
  const model = inferenceModelForPathname(location.pathname);
  if (
    source !== 'official' ||
    (pair !== null && !validPair(pair)) ||
    !validSpeed(target) ||
    !model ||
    (dashboard &&
      (dashboard.model !== model ||
        !supportsComparisonPricing(dashboard.metric, dashboard.memoryBasis))) ||
    !benchmarkEntry(location, false)
  )
    return null;
  const params = new URLSearchParams(location.search);
  setComparison(params, pair, target, dashboard);
  params.set(PRECISION, Precision.FP4);
  params.set(SCENARIO, Scenario.AgenticTraces);
  return params;
}

function benchmarkHref(href: string, pair: Pair | null, speed: number): string {
  if (href.includes('#')) return href;
  const pathname = href.split('?', 1)[0];
  const params = comparisonParams(
    { pathname, search: href.slice(pathname.length), hash: '' },
    { source: 'official', pair, target: speed },
  );
  return params ? `${pathname}?${params}` : href;
}

export function comparisonHref(href: string, pair: Pair, speed: number): string {
  return benchmarkHref(href, pair, speed);
}

export function rankingHref(href: string, speed: number): string {
  return benchmarkHref(href, null, speed);
}

/** Carry the guide into Full controls only if the serialized view still describes this workload. */
export function fullControlsShareUrl(
  href: string,
  selection: BenchmarkSelection,
  pricing: InferencePricing & { model: string },
) {
  const url = new URL(href);
  const params = url.searchParams;
  if (
    params.getAll(PRECISION).some((value) => value !== Precision.FP4) ||
    params.getAll(SCENARIO).some((value) => value !== Scenario.AgenticTraces)
  )
    return href;
  const pinned = comparisonParams(
    { pathname: url.pathname, search: '', hash: '' },
    selection,
    pricing,
  );
  if (!pinned) return href;
  for (const key of HANDOFF) params.delete(key);
  for (const [key, value] of pinned) params.set(key, value);
  params.set(FULL, '1');
  // Unknown controls, a run ID, a chart fragment or an overlay must keep their own link.
  return benchmarkEntry(url, false)?.comparison ? url.href : href;
}

export function summarySearch(search: string) {
  const params = new URLSearchParams(search);
  params.delete(FULL);
  for (const key of DISPLAY_FLAGS) params.delete(key);
  return params;
}

/** Only a ranking or comparison with explicit workload pins can reopen in Full controls. */
export function fullControlsSearch(search: string | URLSearchParams) {
  const params = new URLSearchParams(search);
  if (!hasPinnedWorkload(params) || !params.has(BENCHMARK_SPEED_PARAM)) return null;
  params.set(FULL, '1');
  return params;
}

/** Restore a pinned guide after a tab round trip. The address owns the comparison and
 * the live chart owns display switches. Never attach a guide to an incompatible view. */
export function comparisonTabSearch(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  model: string,
  live: URLSearchParams,
) {
  if (benchmarkEntry(location, false)?.comparison?.model !== model) return live;
  const pinned = new URLSearchParams(location.search);
  if (!hasPinnedWorkload(pinned)) return live;
  const params = new URLSearchParams(live);
  params.delete('g_model');
  for (const key of HANDOFF) {
    const value = pinned.get(key);
    if (value !== null && !params.has(key)) params.set(key, value);
  }
  if (!params.has(FULL)) for (const key of DISPLAY_FLAGS) params.delete(key);
  const restored = benchmarkEntry(
    { pathname: location.pathname, search: params.toString(), hash: '' },
    false,
  );
  return restored?.comparison ? params : live;
}

/** Keep a landing link accurate after an edit, without turning ordinary visits into share links. */
export function comparisonSearch(
  search: string,
  selection: BenchmarkSelection | null,
  pricing?: InferencePricing,
) {
  const params = new URLSearchParams(search);
  const pinned = hasPinnedWorkload(params);
  if (!params.has(BENCHMARK_SPEED_PARAM) || (!params.has(ACCELERATORS) && !pinned)) return params;
  if (
    selection?.source === 'official' &&
    (selection.pair ? validPair(selection.pair) : pinned) &&
    validSpeed(selection.target)
  ) {
    setComparison(params, selection.pair, selection.target, pricing);
  } else {
    for (const key of HANDOFF) params.delete(key);
  }
  return params;
}

/** An all-accelerator link needs both workload pins. Older pair links can omit them. */
export function benchmarkEntry(
  location: Pick<Location, 'pathname' | 'search' | 'hash'> | undefined,
  phoneViewport: boolean,
) {
  if (!location || !isInferenceDashboardPath(location.pathname) || location.hash) return null;
  const params = new URLSearchParams(location.search);
  const handoff = params.has(ACCELERATORS) || params.has(BENCHMARK_SPEED_PARAM);
  const full = params.has(FULL);
  for (const key of params.keys()) {
    if (key.startsWith('utm_')) continue;
    if (
      handoff &&
      params.getAll(key).length === 1 &&
      (HANDOFF.includes(key) || (full && validDisplayFlag(params, key)))
    )
      continue;
    if (!phoneViewport || handoff || !isUnofficialRunParam(key)) return null;
  }
  if (!handoff) return { comparison: null };

  if (full && (params.get(FULL) !== '1' || !hasPinnedWorkload(params))) return null;
  const model = inferenceModelForPathname(location.pathname);
  const accelerators = params.get(ACCELERATORS);
  const speed = params.get(BENCHMARK_SPEED_PARAM);
  if (!model || !speed || !/^[1-9]\d*$/u.test(speed)) return null;
  const target = Number(speed);
  if (!validSpeed(target)) return null;
  let pair: Pair | null = null;
  if (accelerators !== null) {
    const [subject, baseline, extra] = accelerators.split(',');
    pair = { subject, baseline };
    if (extra !== undefined || !validPair(pair)) return null;
  } else if (!hasPinnedWorkload(params)) return null;
  if (params.has(PRECISION) && params.get(PRECISION) !== Precision.FP4) return null;
  if (params.has(SCENARIO) && params.get(SCENARIO) !== Scenario.AgenticTraces) return null;
  if (!supportsComparisonPricing(params.get(METRIC) ?? OWNED, params.get(MEMORY) ?? 'provisioned'))
    return null;
  return {
    comparison: {
      model,
      ...(full && { full }),
      selection: { source: 'official', pair, target },
      pinnedPrecision: params.has(PRECISION),
    },
  };
}
