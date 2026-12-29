import {
  validateParams as validateViewParams,
  parseDateParam,
  parseEnumParam,
  parseFormatParam,
  parseListParam,
  parsePrecisionsParam,
  parseScenarioValue,
  resolveModelParam,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import type { NextRequest } from 'next/server';

import { GPU_KEYS } from '@semianalysisai/inferencex-constants';

import { resolveRowPrecisions } from '@/components/calculator/throughput-data';
import type { BenchmarkRow } from '@/lib/api/api';
import {
  getCachedBenchmarks,
  getCachedBenchmarksAsOf,
} from '@/lib/benchmarks/benchmark-data.server';
import { cachedJson } from '@/lib/cache/api-cache';
import { comparisonScenarioForModel } from '@/lib/compare/compare-agentx';
import {
  getAllComparableCompareSlugs,
  getCachedAvailability,
} from '@/lib/compare/compare-availability';
import { getComparePageDerivedData } from '@/lib/compare/compare-page-data.server';
import {
  canonicalCompareSlug,
  COMPARE_MODEL_SLUGS,
  getModelSlugEntryForDisplayName,
  parseCompareSlug,
  type CompareModelSlug,
} from '@/lib/compare/compare-slug';
import { computeSideStat, dateRangeForPair, summarize } from '@/lib/compare/compare-ssr';
import {
  compareTableDataFromPoints,
  emptyCompareTableData,
} from '@/lib/compare/compare-table-view';
import {
  getAllComparablePrecisionSlugs,
  getAllComparableSpecDecodeSlugs,
} from '@/lib/compare/compare-variant-availability';
import {
  orderPrecisionPair,
  parsePrecisionCompareSlug,
  parseSpecDecodeCompareSlug,
  PRECISION_SLUG_ORDER,
  SPEC_METHODS_ACTIVE,
} from '@/lib/compare/compare-variant-slug';
import {
  computeVariantCompareTableData,
  dateRangeForVariantPair,
  pickVariantPairDefaults,
  summarizeVariantSide,
} from '@/lib/compare/compare-variant-ssr';
import { type Model, Scenario } from '@/lib/catalog/data-mappings';
import {
  buildCompareAvailable,
  buildCompareTable,
  buildPrecisionBreakdown,
  buildSpecDecodeBreakdown,
  COMPARE_VARIANTS,
  compareAvailableCsvRows,
  comparePagePoints,
  compareRowsAtTiers,
  compareSelectionSides,
  compareSelectionSlug,
  compareViewCsvRows,
  pointRowsAtTiers,
  projectCompareStat,
  variantRowsAtTiers,
  variantSelectionSides,
  type CompareSelection,
  type VariantSelection,
} from '@/lib/views-api/compare-view';
import { csvResponse } from '@/lib/views-api/csv';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import { newestRowDate } from '@/lib/views-api/rankings-view';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/views/compare: JSON form of the four compare page families.
 *
 * A comparison is named by its page slug, or by `model=` plus `gpus=<a>,<b>` (two GPUs),
 * `gpu=` + `precisions=<a>,<b>` (two precisions) or `gpu=` + `precision=` + `specMethod=`
 * (speculative decoding on and off). Every spelling is canonicalized the way the pages
 * redirect. No selector at all lists the comparisons that exist.
 *
 * `date` and `precisions` follow the page controls: the server table covers only the default
 * selection, and any other one is built from the points the page table uses.
 */

const MAX_CUSTOM_TIERS = 12;

function parseTiersParam(value: string | null): number[] | null {
  if (!value) return null;
  const parts = value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > MAX_CUSTOM_TIERS) {
    throw new ViewsApiParamError(
      'tiers',
      `tiers must be 1-${MAX_CUSTOM_TIERS} comma-separated positive interactivity targets`,
    );
  }
  const tiers = parts.map((part) => {
    const tier = Number(part);
    if (!Number.isFinite(tier) || tier <= 0) {
      throw new ViewsApiParamError('tiers', `Invalid tier: ${part}`);
    }
    return tier;
  });
  return [...new Set(tiers)].toSorted((left, right) => left - right);
}

function selectorError(message: string): ViewsApiParamError {
  return new ViewsApiParamError('slug', message);
}

const SELECTOR_HELP =
  'Provide slug=<model>-<gpuA>-vs-<gpuB>, or model= plus gpus=<gpuA>,<gpuB>; gpu= plus precisions=<a>,<b>; or gpu=, precision= and specMethod=.';

function resolveSlug(slugParam: string): CompareSelection {
  const slug = slugParam.toLowerCase();
  const precision = parsePrecisionCompareSlug(slug);
  if (precision) {
    const [precA, precB] = orderPrecisionPair(precision.precA, precision.precB);
    return { kind: 'precision', modelEntry: precision.model, gpu: precision.gpu, precA, precB };
  }
  const spec = parseSpecDecodeCompareSlug(slug);
  if (spec) {
    return {
      kind: 'spec-decode',
      modelEntry: spec.model,
      gpu: spec.gpu,
      precision: spec.precision,
      method: spec.method,
    };
  }
  const pair = parseCompareSlug(slug);
  if (!pair) {
    throw selectorError(
      `Unknown compare slug: ${slugParam}. Expected <model>-<gpuA>-vs-<gpuB>, e.g. deepseek-v4-b200-vs-mi355x.`,
    );
  }
  return { kind: 'gpu', modelEntry: pair.model, a: pair.a, b: pair.b };
}

function parseGpus(value: string, param: 'gpu' | 'gpus'): string[] {
  const gpus = value
    .split(',')
    .map((gpu) => gpu.trim().toLowerCase())
    .filter(Boolean);
  if (param === 'gpus' && (gpus.length !== 2 || gpus[0] === gpus[1])) {
    throw new ViewsApiParamError('gpus', 'gpus must list exactly 2 distinct GPU base keys');
  }
  if (param === 'gpu' && gpus.length !== 1) {
    throw new ViewsApiParamError('gpu', 'gpu must be one GPU base key');
  }
  for (const gpu of gpus) {
    if (!GPU_KEYS.has(gpu)) {
      throw new ViewsApiParamError(param, `Unknown gpu: ${gpu}`, [...GPU_KEYS].toSorted());
    }
  }
  return gpus;
}

function resolveCompareModel(modelParam: string): CompareModelSlug {
  const resolved = resolveModelParam(modelParam);
  const entry = getModelSlugEntryForDisplayName(resolved.displayName);
  if (!entry) {
    throw new ViewsApiParamError(
      'model',
      `No compare view for model: ${modelParam}`,
      COMPARE_MODEL_SLUGS.map((candidate) => candidate.slug),
    );
  }
  return entry;
}

function resolveSingleGpu(
  searchParams: URLSearchParams,
  modelEntry: CompareModelSlug,
  gpuParam: string,
): CompareSelection {
  const [gpu] = parseGpus(gpuParam, 'gpu');
  const precisionParam = searchParams.get('precision');
  const specMethodParam = searchParams.get('specMethod');
  const precisionsParam = searchParams.get('precisions');
  if (precisionsParam) {
    if (precisionParam || specMethodParam) {
      throw new ViewsApiParamError(
        'precisions',
        'With gpu, pass either precisions=<a>,<b> or precision= plus specMethod=, not both',
      );
    }
    const pair = parseListParam(precisionsParam, 'precisions', PRECISION_SLUG_ORDER);
    if (pair.length !== 2) {
      throw new ViewsApiParamError(
        'precisions',
        'With gpu, precisions must list exactly 2 distinct precisions',
        PRECISION_SLUG_ORDER,
      );
    }
    const [precA, precB] = orderPrecisionPair(pair[0], pair[1]);
    return { kind: 'precision', modelEntry, gpu, precA, precB };
  }
  if (!precisionParam || !specMethodParam) {
    throw new ViewsApiParamError(
      'gpu',
      'gpu needs precisions=<a>,<b>, or precision= plus specMethod=',
    );
  }
  return {
    kind: 'spec-decode',
    modelEntry,
    gpu,
    precision: parseEnumParam(precisionParam, 'precision', PRECISION_SLUG_ORDER, ''),
    method: parseEnumParam(specMethodParam, 'specMethod', [...SPEC_METHODS_ACTIVE], ''),
  };
}

/** Null when the request names no comparison at all. */
function resolveSelection(searchParams: URLSearchParams): CompareSelection | null {
  const slugParam = searchParams.get('slug');
  const modelParam = searchParams.get('model');
  const gpusParam = searchParams.get('gpus');
  const gpuParam = searchParams.get('gpu');

  let selection: CompareSelection;
  if (slugParam) {
    selection = resolveSlug(slugParam);
    if (gpuParam) {
      throw new ViewsApiParamError('gpu', 'gpu cannot be combined with slug');
    }
  } else if (gpusParam && gpuParam) {
    throw new ViewsApiParamError('gpu', 'Pass either gpu or gpus, not both');
  } else if (modelParam && gpuParam) {
    selection = resolveSingleGpu(searchParams, resolveCompareModel(modelParam), gpuParam);
  } else if (modelParam && gpusParam) {
    const modelEntry = resolveCompareModel(modelParam);
    const [a, b] = parseGpus(gpusParam, 'gpus');
    selection = { kind: 'gpu', modelEntry, a, b };
  } else {
    if ([...searchParams.keys()].every((key) => key === 'format')) return null;
    throw selectorError(SELECTOR_HELP);
  }

  if (slugParam || selection.kind === 'gpu') {
    for (const param of ['precision', 'specMethod']) {
      if (searchParams.get(param)) {
        throw new ViewsApiParamError(param, `${param} needs model= and gpu=`);
      }
    }
  }
  if (slugParam && selection.kind !== 'gpu' && searchParams.get('precisions')) {
    throw new ViewsApiParamError('precisions', 'This slug already fixes its precisions');
  }
  if (selection.kind !== 'gpu') return selection;
  // Canonicalize GPU order exactly like the page redirect so both spellings
  // of a pair produce one payload (summary sides included).
  const canonical = parseCompareSlug(
    canonicalCompareSlug(selection.modelEntry.slug, selection.a, selection.b),
  );
  return canonical ? { ...selection, a: canonical.a, b: canonical.b } : selection;
}

type DerivedComparison = Omit<
  Awaited<ReturnType<typeof getComparePageDerivedData>>,
  'initialPairBenchmarkRows'
> & { rows: BenchmarkRow[] };

async function defaultGpuComparison(
  { modelEntry, a, b }: Extract<CompareSelection, { kind: 'gpu' }>,
  requestedScenario: string | null,
): Promise<DerivedComparison> {
  const { initialPairBenchmarkRows: rows, ...derived } = await getComparePageDerivedData(
    modelEntry.dbKeys,
    a,
    b,
    requestedScenario,
    null,
    comparisonScenarioForModel(modelEntry).sequence,
  );
  return { ...derived, rows };
}

/** The server render of a /compare-precision or /compare-spec-decode page. */
function defaultVariantComparison(
  selection: VariantSelection,
  rows: BenchmarkRow[],
  requestedScenario: string | null,
): DerivedComparison {
  const { gpu, kind } = selection;
  const { sideA, sideB } = variantSelectionSides(selection);
  const defaults = pickVariantPairDefaults(kind, rows, gpu, sideA, sideB);
  const sequence = requestedScenario ?? defaults.sequence;
  return {
    ...computeVariantCompareTableData(rows, gpu, sequence, sideA, sideB),
    ...dateRangeForVariantPair(rows, gpu, sideA, sideB),
    sequence,
    precision: kind === 'spec-decode' ? selection.precision : null,
    summaryA: summarizeVariantSide(rows, gpu, sideA),
    summaryB: summarizeVariantSide(rows, gpu, sideB),
    rows,
  };
}

async function availableResponse(request: NextRequest): Promise<Response> {
  const format = parseFormatParam(request.nextUrl.searchParams.get('format'));
  const rows = await getCachedAvailability();
  const [gpu, precision, specDecode] = await Promise.all([
    getAllComparableCompareSlugs(rows),
    getAllComparablePrecisionSlugs(rows),
    getAllComparableSpecDecodeSlugs(rows),
  ]);
  const available = buildCompareAvailable({ gpu, precision, specDecode });
  if (format === 'csv') return csvResponse(compareAvailableCsvRows(available));
  return cachedJson(request, {
    view: 'compare',
    apiVersion: 'v1',
    generatedAt: rows.reduce<string | null>(
      (newest, { date }) => (newest === null || date > newest ? date : newest),
      null,
    ),
    params: { format },
    available,
  });
}

export function GET(request: NextRequest) {
  return runViewsRoute('compare', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['compare']);
    const searchParams = request.nextUrl.searchParams;
    const selection = resolveSelection(searchParams);
    if (!selection) return availableResponse(request);
    const { modelEntry } = selection;
    const scenarioParam = searchParams.get('scenario');
    const requestedScenario = scenarioParam
      ? parseScenarioValue(scenarioParam, Scenario.EightK_OneK, 'scenario')
      : null;
    const variant = parseEnumParam(
      searchParams.get('variant'),
      'variant',
      COMPARE_VARIANTS,
      'default',
    );
    if (selection.kind !== 'gpu' && (variant === 'precision' || variant === 'spec-decode')) {
      throw new ViewsApiParamError(
        'variant',
        `variant=${variant} breaks down a two-GPU comparison; this one is on a single GPU`,
        ['default', 'per-dollar'],
      );
    }
    const customTiers = parseTiersParam(searchParams.get('tiers'));
    const date = parseDateParam(searchParams.get('date'), 'date');
    const requestedPrecisions =
      selection.kind === 'gpu' ? parsePrecisionsParam(searchParams.get('precisions')) : [];
    const format = parseFormatParam(searchParams.get('format'));

    const usesControls = date !== undefined || requestedPrecisions.length > 0;
    const latestRows =
      selection.kind !== 'gpu' || usesControls ? await getCachedBenchmarks(modelEntry.dbKeys) : [];
    let derived =
      selection.kind === 'gpu'
        ? await defaultGpuComparison(selection, requestedScenario)
        : defaultVariantComparison(selection, latestRows, requestedScenario);
    let precisions =
      selection.kind === 'precision'
        ? [selection.precA, selection.precB]
        : derived.precision
          ? [derived.precision]
          : [];
    let points: ReturnType<typeof comparePagePoints> | null = null;

    // The newest date is the latest snapshot, which the page draws from the server table.
    const newestDate = newestRowDate(latestRows, null);
    const pastDate = date !== undefined && newestDate !== null && date < newestDate ? date : null;
    if (usesControls && derived.sequence) {
      const { sequence } = derived;
      const modelRows = pastDate
        ? await getCachedBenchmarksAsOf(modelEntry.dbKeys, pastDate)
        : latestRows;
      const resolvedPrecisions =
        selection.kind === 'gpu'
          ? resolveRowPrecisions(
              modelRows,
              modelEntry.displayName as Model,
              sequence as Scenario,
              requestedPrecisions.length > 0 ? requestedPrecisions : precisions,
            )
          : precisions;
      const differs = resolvedPrecisions.join(',') !== precisions.join(',');
      precisions = resolvedPrecisions;
      if (pastDate || differs) {
        points = comparePagePoints(modelRows, selection, sequence, precisions);
        const hasPoints = points.pointsA.length > 0 || points.pointsB.length > 0;
        derived = {
          ...derived,
          ...(selection.kind === 'gpu'
            ? {
                ...dateRangeForPair(modelRows, selection.a, selection.b),
                summaryA: summarize(modelRows, selection.a),
                summaryB: summarize(modelRows, selection.b),
                rows: modelRows,
              }
            : defaultVariantComparison(selection, modelRows, sequence)),
          ...(hasPoints
            ? compareTableDataFromPoints(points.pointsA, points.pointsB)
            : emptyCompareTableData()),
          precision: precisions.length === 1 ? precisions[0] : null,
        };
      }
    }

    const { rows, sequence } = derived;
    let ssrRows = derived.ssrRows;
    if (customTiers && points) {
      ssrRows = pointRowsAtTiers(points, derived.interactivityRange, customTiers);
    } else if (customTiers && sequence && selection.kind !== 'gpu') {
      ssrRows = variantRowsAtTiers(
        rows,
        selection,
        sequence,
        derived.interactivityRange,
        customTiers,
      );
    } else if (customTiers && sequence && selection.kind === 'gpu' && derived.precision) {
      ssrRows = compareRowsAtTiers(
        rows,
        selection.a,
        selection.b,
        sequence,
        derived.precision,
        derived.interactivityRange,
        customTiers,
      );
    }
    const { a, b } = compareSelectionSides(selection);
    const table = buildCompareTable(ssrRows, variant, a.id, b.id, {
      a: a.hardware,
      b: b.hardware,
    });
    const tiers = table.map((row) => row.tier);

    if (format === 'csv') {
      return csvResponse(compareViewCsvRows(table, modelEntry.displayName, a, b, sequence));
    }

    const summary: Record<string, unknown> = {
      a: derived.summaryA,
      b: derived.summaryB,
      // Head-to-head is always read at the page's default targets so it stays
      // stable regardless of any custom tiers requested for the table.
      headToHead: projectCompareStat(computeSideStat(a.label, b.label, derived.ssrRows)),
    };
    if (variant === 'precision' && selection.kind === 'gpu' && sequence) {
      summary.byPrecision = buildPrecisionBreakdown(rows, selection.a, selection.b, sequence);
    }
    if (variant === 'spec-decode' && selection.kind === 'gpu') {
      summary.bySpecDecode = sequence
        ? buildSpecDecodeBreakdown(
            rows,
            selection.a,
            selection.b,
            sequence,
            precisions,
            tiers.length > 0 ? tiers : derived.defaultTargets,
          )
        : [];
    }

    const gpus = selection.kind === 'gpu' ? [selection.a, selection.b] : [selection.gpu];
    return cachedJson(request, {
      view: 'compare',
      apiVersion: 'v1',
      generatedAt: derived.newest ?? null,
      params: {
        slug: compareSelectionSlug(selection),
        model: modelEntry.displayName,
        gpus,
        scenario: requestedScenario ?? 'auto',
        variant,
        tiers: customTiers ?? 'default',
        date: date ?? null,
        precisions: requestedPrecisions.length > 0 ? requestedPrecisions : 'default',
        format,
      },
      model: {
        slug: modelEntry.slug,
        displayName: modelEntry.displayName,
        label: modelEntry.label,
      },
      comparison: { kind: selection.kind, a, b },
      gpus,
      scenario: sequence,
      precision: derived.precision,
      precisions,
      variant,
      tiers,
      interactivityRange: derived.interactivityRange,
      dataRange: { oldest: derived.oldest ?? null, newest: derived.newest ?? null },
      table,
      summary,
    });
  });
}
