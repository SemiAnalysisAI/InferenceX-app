import {
  resolveDrafterVariant,
  rowInDrafterVariant,
  rowToScenario,
} from '@semianalysisai/inferencex-constants';

import { VR_DEFAULT_RUN } from '@/components/inference/default-run-preference';
import { supportsPointTokenMetric } from '@/components/inference/hooks/chart-data-core';
import {
  POWER_TIMELINE_MAX_RUNS,
  POWER_TIMELINE_METRIC_KEY,
  parsePowerTimelineParams,
  planPowerTimelineRequests,
  traceKeyForPoint,
  type PowerTimelineRequest,
} from '@/components/inference/utils/powerTimeline';
import { benchmarksUrl, type BenchmarkRow } from '@/lib/api/api';
import { EARLY_FETCH_MAX_AGE_MS } from '@/lib/api/early-response';
import { indexAvailability } from '@/lib/benchmarks/availability-index';
import { dedupeRowsToLatestPerConfig } from '@/lib/benchmarks/benchmark-run-selection';
import type { CompactAvailability } from '@/lib/benchmarks/compact-availability';
import { getHardwareKey } from '@/lib/charts/chart-utils';
import { FEATURE_GATE_KEY } from '@/lib/runtime/feature-gate-key';
import {
  resolveMountedFilterRequest,
  resolveFilterSelection,
} from '@/providers/GlobalFilterContext';

// Only a complete latest link with one measured point per GPU has an unambiguous
// selection before the dashboard restores filters. All other cases wait for it.
const linkKeys = new Set([
  'g_model',
  'i_seq',
  'i_prec',
  'i_metric',
  'i_active',
  'i_best',
  'i_xmode',
  'i_ptconc',
  'i_ptaxis',
  'i_ptlines',
  'i_ptwindow',
  'i_ptutility',
  'i_ptraw',
]);

function selectedRequests(
  params: URLSearchParams,
  rows: BenchmarkRow[],
  availability: CompactAvailability,
) {
  const keys = new Set(params.get('i_active')?.split(','));
  const precision = params.get('i_prec');
  const { concurrency: load } = parsePowerTimelineParams({
    i_ptconc: params.get('i_ptconc') ?? undefined,
  });
  const sequence = params.get('i_seq');
  if (
    (params.has('i_xmode') && params.get('i_xmode') !== 'interactivity') ||
    keys.size === 0 ||
    keys.size > POWER_TIMELINE_MAX_RUNS ||
    !precision ||
    !sequence ||
    load === null ||
    [...keys].some((key) => !key.includes('_'))
  )
    return [];
  const request = resolveMountedFilterRequest({
    pathname: '/pwx',
    getUrlParam: (key) => params.get(key) ?? undefined,
    hasExplicitUrlParam: (key) => params.has(key),
    featureGateUnlocked: true,
  });
  const selection = resolveFilterSelection(indexAvailability(availability), request);
  if (
    request.model !== params.get('g_model') ||
    request.model === VR_DEFAULT_RUN.model ||
    !selection.scenarioResolved ||
    selection.effectiveScenario !== sequence ||
    selection.effectivePrecisions.length !== 1 ||
    selection.effectivePrecisions[0] !== precision ||
    selection.availableDates.length === 0
  )
    return [];
  // A new sweep can replace the entire old curve even if it omits the requested load.
  const drafter = resolveDrafterVariant(request.model, request.drafter);
  const current = dedupeRowsToLatestPerConfig(
    rows.filter(
      (row) =>
        rowToScenario(row) === sequence &&
        rowInDrafterVariant(drafter, row.spec_method, row.framework),
    ),
  );
  const matches = new Map<string, BenchmarkRow>();
  for (const row of current) {
    if (row.conc !== load || row.precision !== precision) continue;
    const key = getHardwareKey({
      hw: row.hardware,
      framework: row.framework,
      disagg: row.disagg,
      benchmark_type: row.benchmark_type,
      spec_decoding: row.spec_method,
    });
    if (!keys.has(key)) continue;
    if (
      matches.has(key) ||
      row.metrics.power_valid !== 1 ||
      !Number.isFinite(row.metrics.avg_power_w) ||
      !supportsPointTokenMetric({ rawMetricKeys: Object.keys(row.metrics) }, 'total') ||
      !traceKeyForPoint(row)
    )
      return [];
    matches.set(key, row);
  }
  return matches.size === keys.size ? planPowerTimelineRequests([...matches.values()]) : [];
}

/**
 * If both document requests finished before the page code arrived, plan the first
 * telemetry read. Otherwise the mounted chart owns the entire request.
 */
export function initialPowerTimelineRequests(): PowerTimelineRequest[] {
  const { pathname, search } = location;
  if (pathname !== '/pwx' && pathname !== '/zh/pwx') return [];
  const params = new URLSearchParams(search);
  const model = params.get('g_model');
  if (
    !model ||
    params.get('i_metric') !== POWER_TIMELINE_METRIC_KEY ||
    params.get('i_best') !== '0' ||
    [...params.keys()].some((key) => !linkKeys.has(key) || params.getAll(key).length !== 1)
  )
    return [];
  const entry = globalThis.__infxEarlyFetch?.[benchmarksUrl(model)];
  if (
    !entry?.timeline ||
    performance.now() - entry.startedAt > EARLY_FETCH_MAX_AGE_MS ||
    localStorage.getItem(FEATURE_GATE_KEY) !== '1'
  )
    return [];
  const [rows, availability] = entry.timeline;
  return Array.isArray(rows) && availability
    ? selectedRequests(params, rows, availability as CompactAvailability)
    : [];
}
