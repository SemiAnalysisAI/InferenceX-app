import {
  modelDrafterVariants,
  resolveDrafterVariant,
  rowInDrafterVariant,
} from '@semianalysisai/inferencex-constants';

import { GET as unofficial } from '@/app/api/unofficial-run/route';
import type { ChipBasis } from '@/lib/benchmarks/chip-basis';
import { loadBenchmarks, parseBenchmarksQuery } from '@/lib/benchmarks/benchmarks-endpoint.server';
import { keepLatestReleaseRunPerLine } from '@/lib/benchmarks/benchmark-run-selection';
import {
  buildGpuGroups,
  resolveRowPrecisions,
  type GroupMeta,
  type OverlayGroupMeta,
} from '@/components/calculator/throughput-data';
import { resolveComparisonEntries } from '@/components/inference/utils/comparisonEntry';
import type { BenchmarkRow, EvalRow } from '@/lib/api/api';
import { isUnofficialRunUnavailableCode } from '@/lib/api/unofficial-run-unavailable';
import { Percentile, Scenario, type Model } from '@/lib/catalog/data-mappings';
import { overlayRunIndex } from '@/lib/charts/overlay-run-style';
import { NextRequest } from 'next/server';
import { ViewsApiParamError, ViewsUpstreamError } from './errors';
import {
  CALCULATOR_PERCENTILE_VALUES,
  matchesHardware,
  parseDateParam,
  parseEnumParam,
  parseFreeListParam,
  parsePrecisionsParam,
  parseRunIdListParam,
  parseRunIdParam,
  parseScenarioParam,
  parseTcoBasisParam,
  resolveModelParam,
} from './params';

export { CALCULATOR_PERCENTILE_VALUES, matchesHardware };

/**
 * Call only fixed, first-party GET handlers. No caller-controlled host or fetch URL.
 * The request carries no Accept-Encoding, so cachedJson answers with plain JSON:
 * direct handler calls never get fetch's transparent content decoding.
 */
export function sourceRequest(
  request: NextRequest,
  path: string,
  params: Record<string, string | undefined> = {},
) {
  const url = new URL(path, request.url);
  for (const [key, value] of Object.entries(params))
    if (value !== undefined) url.searchParams.set(key, value);
  return new NextRequest(url);
}

export function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new ViewsUpstreamError(response.status);
  return response.json() as Promise<T>;
}

export function selection(search: URLSearchParams, fallback = Scenario.AgenticTraces) {
  const { displayName: model } = resolveModelParam(search.get('model'));
  const scenario = parseScenarioParam(search, fallback);
  const date = parseDateParam(search.get('date'), 'date');
  const runId = parseRunIdParam(search.get('runId'));
  const percentile = parseEnumParam(
    search.get('percentile'),
    'percentile',
    CALCULATOR_PERCENTILE_VALUES,
    Percentile.P90,
  );
  const tcoBasis = parseTcoBasisParam(search.get('tcoBasis'));
  const precisions = parsePrecisionsParam(search.get('precisions'));
  const gpus = parseFreeListParam(search.get('gpus'));
  const engine = parseDrafterParam(model, search.get('engine'));
  return {
    model,
    engine,
    scenario,
    sequence: scenario,
    date,
    runId,
    percentile,
    tcoBasis,
    precisions,
    gpus,
  };
}
/**
 * The drafter whose graph a view reproduces: the requested one, or the model's default as on the
 * dashboard. `null` for a model served with one drafter.
 */
export function parseDrafterParam(model: string, value: string | null): string | null {
  const variants = modelDrafterVariants(model);
  if (value && !variants.some((v) => v.id === value)) {
    throw new ViewsApiParamError(
      'engine',
      `Unknown engine: ${value}`,
      variants.map((v) => v.id),
    );
  }
  return resolveDrafterVariant(model, value)?.id ?? null;
}

export type ViewSelection = Omit<ReturnType<typeof selection>, 'precisions'> & {
  precisions: string[];
  /** Only views that list `chipBasis` set it; the rest keep the per-pool default. */
  chipBasis?: ChipBasis;
};

export function comparisonSelections(search: URLSearchParams) {
  const startDate = parseDateParam(search.get('start'), 'start') ?? '';
  const endDate = parseDateParam(search.get('end'), 'end') ?? '';
  if (startDate && endDate && startDate > endDate)
    throw new ViewsApiParamError('end', 'end must not precede start');
  if (Boolean(startDate) !== Boolean(endDate))
    throw new ViewsApiParamError('start', 'Provide both start and end');
  const raw = search.get('dates')?.split(',').filter(Boolean) ?? [];
  const entries = resolveComparisonEntries(raw, { startDate, endDate });
  if (entries.length > 12)
    throw new ViewsApiParamError('dates', 'At most twelve comparison entries are supported');
  return entries.map((entry) => {
    const match = /^(?<date>\d{4}-\d{2}-\d{2})(?:~r(?<run>-?[1-9]\d*))?$/.exec(entry);
    if (!match) throw new ViewsApiParamError('dates', 'Use YYYY-MM-DD or YYYY-MM-DD~rRUN_ID');
    const date = parseDateParam(match.groups!.date, 'dates')!;
    const runId = parseRunIdParam(match.groups!.run ?? null, 'dates');
    return { entry, date, runId };
  });
}

export async function benchmarkRows(
  params: Pick<ViewSelection, 'model' | 'date' | 'runId'> & { engine?: string | null },
  options: { exactDate?: boolean } = {},
): Promise<BenchmarkRow[]> {
  const search = Object.entries({
    model: params.model,
    engine: params.engine ?? undefined,
    date: params.date,
    exact: options.exactDate && !params.runId ? 'true' : undefined,
    runId: params.runId,
    exactRun: params.runId ? 'true' : undefined,
  }).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const query = parseBenchmarksQuery(new URLSearchParams(search));
  if (query instanceof Response) throw new ViewsUpstreamError(query.status);
  try {
    return keepLatestReleaseRunPerLine(await loadBenchmarks(query));
  } catch (error) {
    console.error('Error fetching benchmarks:', error);
    throw new ViewsUpstreamError(500);
  }
}

// Extensions retain raw telemetry for modeled-power estimates and carry overlay
// runIndex metadata for cache-reuse series. The calculator route uses trimmed
// rows and source-tagged keys; both paths share buildGpuGroups for the math.
export async function calculatorGroups(
  request: NextRequest,
  params: ViewSelection,
  sourceOptions: {
    exactDate?: boolean;
    overlayRows?: BenchmarkRow[];
    includeOverlay?: boolean;
  } = {},
) {
  const rows = await benchmarkRows(params, sourceOptions);
  // Comparisons reuse the primary overlay rows for precision resolution only. Overlay rows follow
  // the drafter's graph like official rows.
  const drafter = resolveDrafterVariant(params.model, params.engine);
  const overlayRows = (sourceOptions.overlayRows ?? (await unofficialRows(request))).filter((row) =>
    rowInDrafterVariant(drafter, row.spec_method, row.framework),
  );
  const precisions = resolveRowPrecisions(
    rows,
    params.model as Model,
    params.sequence,
    params.precisions,
    overlayRows,
  );
  const options = { ...params, precisions };
  const official = buildGpuGroups<GroupMeta>(rows, {
    ...options,
    classify: (hwKey, row) =>
      matchesHardware(hwKey, params.gpus)
        ? {
            key: precisions.length > 1 ? `${hwKey}__${row.precision}` : hwKey,
            meta: { hwKey, precision: precisions.length > 1 ? row.precision : undefined },
          }
        : null,
  });
  const overlayIds = parseRunIdListParam(
    request.nextUrl.searchParams.get('unofficialrun'),
    'unofficialrun',
  );
  const runIndexById = Object.fromEntries(overlayIds.map((id, index) => [id, index]));
  const overlay = buildGpuGroups<OverlayGroupMeta>(
    sourceOptions.includeOverlay === false ? [] : overlayRows,
    {
      ...options,
      classify: (hwKey, row) =>
        matchesHardware(hwKey, params.gpus)
          ? {
              key: `run:${row.run_url}:${hwKey}:${row.precision}`,
              meta: {
                hwKey,
                precision: precisions.length > 1 ? row.precision : undefined,
                runIndex: overlayRunIndex(row.run_url, runIndexById),
              },
            }
          : null,
    },
  );
  return { rows, overlayRows, params: { ...params, precisions }, official, overlay };
}

export interface UnofficialRunPayload {
  readonly benchmarks: BenchmarkRow[];
  readonly evaluations: EvalRow[];
}

const EMPTY_UNOFFICIAL: UnofficialRunPayload = { benchmarks: [], evaluations: [] };

/**
 * Overlay rows for `unofficialrun=` (up to eight run ids) from the first-party
 * `/api/unofficial-run` handler. Returns both payload halves so the benchmark
 * views and the evaluation view share one validation and one upstream call.
 */
export async function unofficialRunPayload(
  request: NextRequest,
  param = 'unofficialrun',
): Promise<UnofficialRunPayload> {
  const ids = parseRunIdListParam(request.nextUrl.searchParams.get(param), param);
  if (ids.length === 0) return EMPTY_UNOFFICIAL;
  const response = await unofficial(
    sourceRequest(request, '/api/unofficial-run', { runId: ids.join(',') }),
  );
  if (response.status === 404 || response.status === 410) {
    const body = (await response.json()) as { error?: string; code?: unknown };
    if (isUnofficialRunUnavailableCode(body.code))
      throw new ViewsUpstreamError(response.status, body.error, body.code);
  }
  return readResponse<UnofficialRunPayload>(response);
}

/** Unofficial-run benchmark rows narrowed to the request's `model=`. */
export async function unofficialRows(request: NextRequest): Promise<BenchmarkRow[]> {
  const { benchmarks: overlayRows } = await unofficialRunPayload(request);
  if (overlayRows.length === 0) return [];
  const model = resolveModelParam(request.nextUrl.searchParams.get('model'));
  return overlayRows.filter((row) => (model.dbModelKeys as readonly string[]).includes(row.model));
}
