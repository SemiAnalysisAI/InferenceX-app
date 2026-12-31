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
const SPEED = 'i_speed';
const METRIC = 'i_metric';
const MEMORY = 'i_mem';
const PRECISION = 'i_prec';
const SCENARIO = 'i_seq';
const OWNED = 'y_tokensPerDollarH';
const HANDOFF = [ACCELERATORS, SPEED, METRIC, MEMORY, PRECISION, SCENARIO];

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
  pair: Pair,
  speed: number,
  pricing?: InferencePricing,
) {
  params.set(ACCELERATORS, `${pair.subject},${pair.baseline}`);
  params.set(SPEED, String(speed));
  if (pricing && supportsComparisonPricing(pricing.metric, pricing.memoryBasis)) {
    if (pricing.metric === OWNED) params.delete(METRIC);
    else params.set(METRIC, pricing.metric);
    if (pricing.memoryBasis === 'provisioned') params.delete(MEMORY);
    else params.set(MEMORY, pricing.memoryBasis);
  }
}

/** Pin the workload for a landing example or a pair explicitly chosen on the ranking. */
export function comparisonParams(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  { source, pair, target }: BenchmarkSelection,
  dashboard?: InferencePricing & { model: string },
) {
  const model = inferenceModelForPathname(location.pathname);
  if (
    source !== 'official' ||
    !pair ||
    !validPair(pair) ||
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

export function comparisonHref(href: string, pair: Pair, speed: number): string {
  if (href.includes('#')) return href;
  const pathname = href.split('?', 1)[0];
  const params = comparisonParams(
    { pathname, search: href.slice(pathname.length), hash: '' },
    { source: 'official', pair, target: speed },
  );
  return params ? `${pathname}?${params}` : href;
}

/** Keep a landing link accurate after an edit, without turning ordinary visits into share links. */
export function comparisonSearch(
  search: string,
  selection: BenchmarkSelection | null,
  pricing?: InferencePricing,
) {
  const params = new URLSearchParams(search);
  if (!params.has(ACCELERATORS) || !params.has(SPEED)) return params;
  if (
    selection?.source === 'official' &&
    selection.pair &&
    validPair(selection.pair) &&
    validSpeed(selection.target)
  ) {
    setComparison(params, selection.pair, selection.target, pricing);
  } else {
    for (const key of HANDOFF) params.delete(key);
  }
  return params;
}

/** Only a complete comparison may opt into a pinned workload and pricing. */
export function benchmarkEntry(
  location: Pick<Location, 'pathname' | 'search' | 'hash'> | undefined,
  phoneViewport: boolean,
) {
  if (!location || !isInferenceDashboardPath(location.pathname) || location.hash) return null;
  const params = new URLSearchParams(location.search);
  const handoff = params.has(ACCELERATORS) || params.has(SPEED);
  for (const key of params.keys()) {
    if (key.startsWith('utm_')) continue;
    if (handoff && HANDOFF.includes(key) && params.getAll(key).length === 1) continue;
    if (!phoneViewport || handoff || !isUnofficialRunParam(key)) return null;
  }
  if (!handoff) return { comparison: null };

  const model = inferenceModelForPathname(location.pathname);
  const accelerators = params.get(ACCELERATORS);
  const speed = params.get(SPEED);
  if (!model || !accelerators || !speed) return null;
  const [subject, baseline, extra] = accelerators.split(',');
  const pair = { subject, baseline };
  const target = Number(speed);
  if (extra !== undefined || !validPair(pair) || !/^[1-9]\d*$/u.test(speed) || !validSpeed(target))
    return null;
  if (params.has(PRECISION) && params.get(PRECISION) !== Precision.FP4) return null;
  if (params.has(SCENARIO) && params.get(SCENARIO) !== Scenario.AgenticTraces) return null;
  if (!supportsComparisonPricing(params.get(METRIC) ?? OWNED, params.get(MEMORY) ?? 'provisioned'))
    return null;
  return {
    comparison: {
      model,
      selection: { source: 'official', pair, target },
      pinnedPrecision: params.has(PRECISION),
    },
  };
}
