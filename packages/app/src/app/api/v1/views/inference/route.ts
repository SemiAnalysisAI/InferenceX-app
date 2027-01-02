import {
  withholdsLayout,
  withoutLayout,
  withoutNestedLayout,
} from '@/lib/benchmarks/partner-preview';
import { getMeasuredMetricConfig } from '@/components/inference/measured-metric-config';
import {
  defaultInferenceHardware,
  defaultInferenceXAxisMode,
} from '@/components/inference/utils/model-defaults';
import { preferVrDefaultRun, VR_DEFAULT_RUN } from '@/components/inference/default-run-preference';
import { NORMALIZED_TOKEN_REVENUE_PRICING } from '@/components/inference/token-revenue';
import { parseUtilization, UTILIZATION_DEFAULT } from '@/components/inference/utils/utilization';
import {
  buildEqualServiceComparison,
  equalServiceSourceKey,
  getEqualServiceComparisonCurve,
  getEqualServiceSources,
  getPrefillSharePoints,
  getRolePoints,
  type EqualServiceComparison,
  type EqualServiceEstimate,
} from '@/components/inference/utils/equal-service-comparison';
import {
  buildMatchedConcurrencyTable,
  type MatchedConcurrencySide,
  type MatchedConcurrencyTable,
} from '@/components/inference/utils/matched-concurrency';
import {
  breakdownItWattsPerGpu,
  buildPowerBreakdowns,
  buildPowerBreakdownsWithOverlays,
  COMPARISON_MAX_RATIO,
  compareBreakdownsAt,
  parseComparedPoints,
  powerBreakdownInteractivity,
} from '@/components/inference/utils/power-breakdown';
import { buildPowerFits } from '@/components/inference/utils/power-fit';
import { resolveServiceField } from '@/components/inference/utils/resolveXAxisField';
import { supportsSystemRanking } from '@/components/inference/utils/system-readings';
import { pointTopologyKey } from '@/components/inference/utils/topology-filter';
import type {
  InferenceData,
  AggDataEntry,
  TokenRevenuePricing,
} from '@/components/inference/types';
import { fetchOpenRouterPricing } from '@/lib/calculator/openrouter-pricing.server';
import type { TcoBasis } from '@/lib/catalog/constants';
import type { ChipBasis } from '@/lib/benchmarks/chip-basis';
import {
  getModelDefaultPrecisions,
  getOpenRouterModelId,
  isBestPerSkuDefaultOff,
  Model,
  Percentile,
  PERCENTILE_OPTIONS,
  Scenario,
} from '@/lib/catalog/data-mappings';
import {
  buildSizingRows,
  SIZING_DEFAULT_HEADROOM,
  SIZING_DEFAULT_INTERACTIVITY,
} from '@/lib/power/gw-sizing';
import { buildHeadroomRows, HEADROOM_INTERACTIVITIES } from '@/lib/power/headroom';
import { SYSTEM_POWER_MODEL_REVISION } from '@/lib/power/system-power-categories';
import { resolveScenarioParam } from '@/lib/views-api/default-scenario.server';
import { ViewsApiParamError, runViewsRoute } from '@/lib/views-api/errors';
import {
  parseNumberMap,
  parseNumberParam,
  validateParams as validateViewParams,
  parseBoolParam,
  parseDateParam,
  parseDeploymentParam,
  parseEnumParam,
  parseFormatParam,
  parseFrameworkFamiliesParam,
  parseOpaqueKeyParam,
  parsePositiveListParam,
  parsePueParam,
  parseFreeListParam,
  parseListParam,
  parseSpecModesParam,
  parseMetricParam,
  parsePrecisionsParam,
  parseRunIdParam,
  parseTcoBasisParam,
  parseChipBasisParam,
  parseMemoryBasisParam,
  parseTokenBasisParam,
  parseVendorsParam,
  resolveModelParam,
} from '@/lib/views-api/params';
import { resolvePowerRoleParams, type PowerRoleSelection } from '@/lib/views-api/power-role';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { tokenBasisForMetric } from '@/components/inference/metric-registry';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import type { MemoryBasis } from '@/lib/benchmarks/memory-basis';
import { comparisonSelections, parseDrafterParam, unofficialRows } from '@/lib/views-api/source';
import type { NextRequest } from 'next/server';

import {
  HW_REGISTRY,
  resolveDrafterVariant,
  rowToScenario,
  rowInDrafterVariant,
} from '@semianalysisai/inferencex-constants';
import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';

import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import {
  filterOverviewHistoryRows,
  X_AXIS_MODES,
  type XAxisMode,
} from '@/components/inference/hooks/chart-data-core';
import { POWER_TIER_ORDER } from '@/components/inference/utils/quickFilters';
import { cachedJson } from '@/lib/cache/api-cache';
import {
  getCachedBenchmarks,
  getCachedBenchmarksForRun,
} from '@/lib/benchmarks/benchmark-query-cache.server';

import {
  countCurvesByPrecision,
  resolveEffectivePrecisions,
} from '@/lib/benchmarks/default-precisions';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { MAX_PERF_RULERS } from '@/lib/d3-chart/layers/perf-ruler';
import { csvResponse } from '@/lib/views-api/csv';
import { buildCurveReadings, readingScale } from '@/lib/views-api/curve-readings';
import { knownIssueNotices, previewNotices } from '@/lib/views-api/result-notices';

import {
  buildInferenceSeries,
  type InferenceSeriesResult,
  type SeriesXMode,
} from '@/lib/views-api/series';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/views/inference
 *
 * Chart-ready series for the main /infx/inference scatter chart: the same dedupe →
 * transform → filter → remap → Pareto pipeline `useChartData` runs client-side,
 * executed server-side via `buildInferenceSeries` (lib/views-api/series.ts).
 *
 * Query params: model (required), sequence (default from `resolveScenarioParam`), precisions
 * (default: model and scenario defaults, then curve counts), metric (default
 * tokensPerDollarN), xmode (default interactivity; the trace-derived
 * e2e-normalized-interactivity mode falls back to interactivity, as the
 * dashboard does for fixed-seq), xmetric (default p90_ttft), percentile
 * (default p90), date, runId (exact workflow-run snapshot), gpus, vendors,
 * frameworks, deployment, spec, optimal, best, format (json|csv), role
 * (all|prefill|decode|split: the PowerX GPU role control, resolved by the same pure
 * transforms the page runs; old role-specific metric keys are rewritten onto it; a
 * selection with no prefill/decode pool telemetry resolves to all, as the page draws), pue
 * (optional facility PUE, finite and >= 1, in place of the model's assumed 1.3 air / 1.1
 * liquid; echoed in params only when given).
 */

const XMETRIC_VALUES = ['median_ttft', 'p75_ttft', 'p90_ttft', 'p95_ttft', 'p99_ttft'] as const;

interface InferenceViewParams {
  readonly model: string;
  /** The drafter whose graph to reproduce; null for a model served with one drafter. */
  readonly drafter: string | null;
  readonly dbModelKeys: readonly string[];
  readonly sequence: Scenario;
  readonly precisions: readonly string[];
  readonly precisionsExplicit: boolean;
  readonly metric: string;
  readonly xmode: SeriesXMode;
  readonly xstat: 'mean' | 'median';
  readonly xmetric: string;
  readonly percentile: string;
  readonly date?: string;
  readonly exact?: boolean;
  readonly runId?: string;
  readonly gpus: readonly string[];
  readonly vendors: readonly string[];
  readonly frameworks: readonly string[];
  readonly deployment: readonly string[];
  readonly spec: readonly string[];
  readonly optimal: boolean;
  readonly best: boolean;
  readonly tcoBasis: TcoBasis;
  readonly chipBasis: ChipBasis;
  readonly tokenBasis: TokenBasis;
  readonly memoryBasis: MemoryBasis;
  readonly power: readonly ('certified' | 'legacy')[];
  readonly topologies: readonly string[];
  readonly allPoints: boolean;
  readonly userCosts: Record<string, number>;
  readonly userPowers: Record<string, number>;
  readonly pricing?: TokenRevenuePricing;
  readonly powerRole: PowerRoleSelection;
  readonly utilization: number;
  readonly pue?: number;
  readonly curveDate?: string;
  readonly unofficial?: boolean;
}

interface InferenceViewData {
  readonly resolvedPrecisions: readonly string[];
  readonly result: InferenceSeriesResult;
}

async function fetchRows(params: InferenceViewParams): Promise<BenchmarkRow[]> {
  const variant = resolveDrafterVariant(params.model, params.drafter);
  const rows = await fetchModelRows(params);
  return variant === null
    ? rows
    : rows.filter((row) => rowInDrafterVariant(variant, row.spec_method, row.framework));
}

function fetchModelRows(params: InferenceViewParams): Promise<BenchmarkRow[]> {
  if (FIXTURES_MODE) return Promise.resolve(loadFixture<BenchmarkRow[]>('benchmarks'));
  if (params.runId) {
    return getCachedBenchmarksForRun([...params.dbModelKeys], params.runId);
  }
  return getCachedBenchmarks([...params.dbModelKeys], params.date, params.exact);
}

function buildView(rows: readonly BenchmarkRow[], params: InferenceViewParams): InferenceViewData {
  const seqRows = rows.filter((row) => rowToScenario(row) === params.sequence);
  const availablePrecisions = [...new Set(seqRows.map((row) => row.precision))].toSorted();
  const resolvedPrecisions = resolveEffectivePrecisions({
    selectedPrecisions: [...params.precisions],
    availablePrecisions,
    curveCounts: countCurvesByPrecision(seqRows),
    explicit: params.precisionsExplicit,
    modelDefaultPrecisions: getModelDefaultPrecisions(params.model as Model, params.sequence),
  });

  const result = buildInferenceSeries(rows, {
    sequence: params.sequence,
    percentile: params.percentile,
    precisions: resolvedPrecisions,
    metricConfigKey: parseMetricParam(params.metric),
    xmode: params.xmode,
    fixedSequenceStatistic: params.xstat,
    xmetric: params.xmetric,
    gpus: params.gpus,
    quickFilters: {
      vendors: [...params.vendors],
      frameworks: [...params.frameworks],
      deployment: [...params.deployment] as ('single-node' | 'multi-node' | 'disagg')[],
      spec: [...params.spec] as ('mtp' | 'stp')[],
      // Measured-power tier pills are a dashboard-only affordance; the API
      // returns every row regardless of power certification, like the default view.
      power: [...params.power],
      topologies: [...params.topologies],
    },
    optimal: params.optimal,
    best: params.best,
    tcoBasis: params.tcoBasis,
    chipBasis: params.chipBasis,
    tokenBasis: params.tokenBasis,
    memoryBasis: params.memoryBasis,
    allPoints: params.allPoints,
    userCosts: params.userCosts,
    userPowers: params.userPowers,
    pricing: params.pricing,
    powerRole: params.powerRole,
    utilization: params.utilization,
    ...(params.pue === undefined ? {} : { pue: params.pue }),
    ...(params.curveDate === undefined ? {} : { curveDate: params.curveDate }),
    ...(params.unofficial ? { unofficial: true } : {}),
  });

  return { resolvedPrecisions, result };
}

function csvRows(
  data: {
    result: Pick<InferenceSeriesResult, 'series' | 'tableRows' | 'hiddenByUtilization'>;
  },
  utilization: number,
) {
  const hidden = data.result.hiddenByUtilization;
  if (hidden === undefined) return rowsForCsv(data.result);
  const marker = { utilization, hiddenByUtilization: hidden };
  const rows = rowsForCsv(data.result);
  return rows.length === 0 ? [marker] : rows.map((row) => ({ ...row, ...marker }));
}

function rowsForCsv(result: Pick<InferenceSeriesResult, 'series' | 'tableRows'>) {
  if (result.tableRows)
    return result.tableRows.map(({ metrics, preview: _preview, ...row }) => ({
      ...row,
      ...Object.fromEntries(
        Object.entries(metrics).map(([key, value]) => [`metric_${key}`, value]),
      ),
    }));
  return result.series.flatMap((entry) =>
    entry.points.map((point) => ({
      hwKey: entry.hwKey,
      gpu: entry.gpu,
      framework: entry.framework,
      specMethod: entry.specMethod,
      label: entry.label,
      vendor: entry.vendor ?? '',
      deployment: entry.deployment,
      kvOffload: entry.kvOffload,
      ...(entry.powerRole ? { powerRole: entry.powerRole } : {}),
      x: point.x,
      y: point.y,
      concurrency: point.concurrency,
      topologyKey: point.topologyKey,
      tp: point.tp,
      date: point.date,
      runId: point.runId ?? '',
      frontier: point.frontier,
      bestPerSku: point.bestPerSku,
      parallelism: point.parallelism,
      dp: point.dp ?? '',
      physicalChips: point.physicalChips,
      prefillGpus: point.prefillGpus ?? '',
      decodeGpus: point.decodeGpus ?? '',
      p90TtftS: point.p90TtftS ?? '',
      p90E2elS: point.p90E2elS ?? '',
      prefillHw: point.prefillHw ?? '',
      decodeHw: point.decodeHw ?? '',
      ...(point.queryWeightSource ? { queryWeightSource: point.queryWeightSource } : {}),
      ...Object.fromEntries(
        Object.entries(point.metrics).map(([key, value]) => [`metric_${key}`, value]),
      ),
    })),
  );
}

/** Keep public endpoint provenance without serializing internal chart objects. */
function observedPointIdentity(point: InferenceData) {
  return {
    id: point.id ?? null,
    sourceKey: equalServiceSourceKey(point),
    hwKey: point.hwKey,
    precision: point.precision,
    concurrency: point.conc,
    topologyKey: pointTopologyKey(point),
    date: point.actualDate ?? point.date,
    runUrl: point.run_url ?? null,
    recipeFingerprint: point.recipe_fingerprint ?? null,
    image: point.image ?? null,
  };
}

const estimate = (value: EqualServiceEstimate | null) =>
  value === null
    ? null
    : {
        ...value,
        endpoints: value.endpoints.map(({ point, ...endpoint }) => ({
          ...endpoint,
          point: observedPointIdentity(point),
        })),
      };

function publicServiceComparison(comparison: EqualServiceComparison) {
  return {
    ...comparison,
    metrics: Object.fromEntries(
      Object.entries(comparison.metrics).map(([key, metric]) => [
        key,
        { ...metric, baseline: estimate(metric.baseline), comparator: estimate(metric.comparator) },
      ]),
    ),
  };
}

function publicMatchedSide(side: MatchedConcurrencySide) {
  if (side.status === 'observed')
    return { status: side.status, values: side.values, point: observedPointIdentity(side.point) };
  if (side.status === 'ambiguous')
    return { status: side.status, points: side.points.map(observedPointIdentity) };
  return side;
}

function publicMatchedConcurrency(table: MatchedConcurrencyTable) {
  return {
    ...table,
    rows: table.rows.map((row) => ({
      ...row,
      baseline: publicMatchedSide(row.baseline),
      comparator: publicMatchedSide(row.comparator),
    })),
  };
}

/**
 * A serving-series key from `/api/v1/views/overview`. Fixed-sequence and mixed-chip keys name the
 * deployment, so matching one would confirm the layout of a model that withholds it.
 */
function parseConfigKeyParam(
  search: URLSearchParams,
  param: 'currentConfig' | 'baselineConfig',
  withheld: boolean,
): string | undefined {
  const key = parseOpaqueKeyParam(search.get(param), param);
  if (key !== undefined && withheld)
    throw new ViewsApiParamError(
      param,
      `${param} is unavailable for a model whose deployment details are withheld`,
    );
  return key;
}

/** A comparison or overlay scope as the payload returns it, without the route's internal fields. */
function publicScope<T extends InferenceSeriesResult>({
  observedPoints: _observedPoints,
  roleSplit: _roleSplit,
  availableTopologies: _availableTopologies,
  curves: _curves,
  ...scope
}: T) {
  return scope;
}

export function GET(request: NextRequest) {
  return runViewsRoute('inference', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['inference']);
    const search = request.nextUrl.searchParams;

    const { displayName, dbModelKeys } = resolveModelParam(search.get('model'));
    const withheld = dbModelKeys.some(withholdsLayout);
    const drafter = parseDrafterParam(displayName, search.get('engine'));
    const scenario = await resolveScenarioParam(search, dbModelKeys);
    const precisions = parsePrecisionsParam(search.get('precisions'));
    // The GPU role pins the metric the page pins and rewrites old role-specific metric keys.
    const requestedMetric = parseMetricParam(search.get('metric'));
    const powerRole = resolvePowerRoleParams(requestedMetric, search.get('role'));
    const { metric } = powerRole;
    const requestedXMode = parseEnumParam<XAxisMode>(
      search.get('xmode'),
      'xmode',
      X_AXIS_MODES,
      defaultInferenceXAxisMode(displayName),
    );
    // Fixed-sequence results have no normalized value; like the dashboard, show interactivity.
    const xmode: SeriesXMode =
      requestedXMode === 'e2e-normalized-interactivity' && scenario !== Scenario.AgenticTraces
        ? 'interactivity'
        : requestedXMode;
    const xstat = parseEnumParam(search.get('xstat'), 'xstat', ['mean', 'median'], 'median');
    const xmetric = parseEnumParam(search.get('xmetric'), 'xmetric', XMETRIC_VALUES, 'p90_ttft');
    const percentile = parseEnumParam(
      search.get('percentile'),
      'percentile',
      PERCENTILE_OPTIONS,
      Percentile.P90,
    );
    const date = parseDateParam(search.get('date'), 'date');
    const runId = parseRunIdParam(search.get('runId'));
    const gpus =
      !search.has('gpus') && displayName === Model.Qwen3_5 && !getMeasuredMetricConfig(metric)
        ? [...defaultInferenceHardware(displayName, new Set(Object.keys(HW_REGISTRY)))]
        : parseFreeListParam(search.get('gpus'));
    const vendors = parseVendorsParam(search.get('vendors'));
    const frameworks = parseFrameworkFamiliesParam(search.get('frameworks'));
    const deployment = parseDeploymentParam(search.get('deployment'));
    const spec = parseSpecModesParam(search.get('spec'));
    const optimal = parseBoolParam(search.get('optimal'), 'optimal', true);
    const best = parseBoolParam(
      search.get('best'),
      'best',
      !isBestPerSkuDefaultOff(displayName as Model, scenario),
    );
    const format = parseFormatParam(search.get('format'));
    const serviceCompare = parseBoolParam(search.get('serviceCompare'), 'serviceCompare', false);
    const roleShare = parseBoolParam(search.get('roleShare'), 'roleShare', false);
    const powerFit = parseBoolParam(search.get('powerFit'), 'powerFit', false);
    const powerBreakdown = parseBoolParam(search.get('powerBreakdown'), 'powerBreakdown', false);
    const headroom = parseBoolParam(search.get('headroom'), 'headroom', false);
    const sizing = parseBoolParam(search.get('sizing'), 'sizing', false);
    const sizingAt = parseNumberParam(
      search.get('sizingAt'),
      'sizingAt',
      SIZING_DEFAULT_INTERACTIVITY,
      { min: Number.MIN_VALUE },
    );
    const sizingHeadroom = parseNumberParam(
      search.get('sizingHeadroom'),
      'sizingHeadroom',
      SIZING_DEFAULT_HEADROOM,
      { min: 0, max: 200 },
    );
    const requestedServiceBaseline = search.get('serviceBaseline');
    const requestedServiceComparator = search.get('serviceComparator');
    const serviceTarget = search.has('serviceTarget')
      ? parseNumberParam(search.get('serviceTarget'), 'serviceTarget', 0, { min: Number.MIN_VALUE })
      : null;
    if (serviceTarget !== null && serviceTarget <= 0)
      throw new ViewsApiParamError('serviceTarget', 'serviceTarget must be positive');
    const readAt = parsePositiveListParam(search.get('readAt'), 'readAt', MAX_PERF_RULERS);
    const readBaseline = parseOpaqueKeyParam(search.get('readBaseline'), 'readBaseline');
    if (readBaseline !== undefined && readAt.length === 0)
      throw new ViewsApiParamError('readBaseline', 'readBaseline requires readAt');
    const [breakdownAt] = parsePositiveListParam(search.get('breakdownAt'), 'breakdownAt', 1);
    const rawBreakdownPoints = search.get('breakdownPoints');
    const breakdownPoints = parseComparedPoints(rawBreakdownPoints);
    if (rawBreakdownPoints) {
      if (breakdownAt === undefined)
        throw new ViewsApiParamError('breakdownPoints', 'breakdownPoints requires breakdownAt');
      if (Object.keys(breakdownPoints).length !== rawBreakdownPoints.split(',').length)
        throw new ViewsApiParamError(
          'breakdownPoints',
          'breakdownPoints must be a comma-separated list of unique key:concurrency pairs',
        );
    }
    const currentConfig = parseConfigKeyParam(search, 'currentConfig', withheld);
    const baselineConfig = parseConfigKeyParam(search, 'baselineConfig', withheld);
    // These two panels key their sources by topology, recipe and image.
    if (withheld && (serviceCompare || powerFit))
      throw new ViewsApiParamError(
        serviceCompare ? 'serviceCompare' : 'powerFit',
        'Source panels are unavailable for a model whose deployment details are withheld',
      );
    if (
      format === 'csv' &&
      (serviceCompare || roleShare || powerFit || powerBreakdown || headroom || sizing)
    )
      throw new ViewsApiParamError(
        'format',
        'Equal-service, role-share, power-fit, power-breakdown, headroom and sizing panels require format=json',
      );
    if (format === 'csv' && (readAt.length > 0 || breakdownAt !== undefined))
      throw new ViewsApiParamError('format', 'readAt and breakdownAt require format=json');
    const tcoBasis = parseTcoBasisParam(search.get('tcoBasis'));
    const chipBasis = parseChipBasisParam(search.get('chipBasis'));
    const tokenBasis = parseTokenBasisParam(search.get('tokenBasis'));
    // Only AgentX points declare their offload pools, so the page applies by-use there alone.
    const requestedMemoryBasis = parseMemoryBasisParam(search.get('memoryBasis'));
    const memoryBasis: MemoryBasis =
      scenario === Scenario.AgenticTraces ? requestedMemoryBasis : 'provisioned';
    const power = parseListParam(search.get('power'), 'power', POWER_TIER_ORDER);
    // Topology keys are opaque values returned by this view, not case-folded names;
    // they are checked against the selection's keys once its rows are built.
    const topologies = [
      ...new Set(
        (search.get('topologies') ?? '')
          .split(',')
          .map((key) => key.trim())
          .filter(Boolean),
      ),
    ].toSorted();
    const allPoints = parseBoolParam(search.get('allPoints'), 'allPoints', false);
    const rawUtilization = search.get('utilization');
    const utilization =
      rawUtilization === null || rawUtilization === ''
        ? UTILIZATION_DEFAULT
        : parseUtilization(rawUtilization);
    if (utilization === null)
      throw new ViewsApiParamError(
        'utilization',
        `Invalid utilization: ${rawUtilization} (a whole number from 10 to 100)`,
      );
    // Facility PUE override for modeled facility values; omitted keeps the cooling default.
    const pue = parsePueParam(search.get('pue'));
    const userCosts = parseNumberMap(search.get('userCosts'), 'userCosts');
    const userPowers = parseNumberMap(search.get('userPowers'), 'userPowers');
    const priceSource = parseEnumParam(
      search.get('priceSource'),
      'priceSource',
      ['normalized', 'openrouter'],
      'normalized',
    );
    const pricingId = getOpenRouterModelId(displayName as Model);
    if (priceSource === 'openrouter' && !pricingId)
      throw new ViewsApiParamError('priceSource', 'No OpenRouter model configured');
    const pricing =
      priceSource === 'openrouter'
        ? await fetchOpenRouterPricing(pricingId!)
        : NORMALIZED_TOKEN_REVENUE_PRICING;

    const params: InferenceViewParams = {
      model: displayName,
      drafter,
      dbModelKeys,
      sequence: scenario,
      precisions,
      precisionsExplicit: precisions.length > 0,
      metric,
      xmode,
      xstat,
      xmetric,
      percentile,
      ...(date ? { date } : {}),
      ...(runId ? { runId } : {}),
      gpus,
      vendors,
      frameworks,
      deployment,
      spec,
      optimal,
      best,
      tcoBasis,
      chipBasis,
      tokenBasis,
      memoryBasis,
      power,
      topologies,
      allPoints,
      userCosts,
      userPowers,
      pricing,
      powerRole,
      utilization,
      ...(pue === undefined ? {} : { pue }),
    };

    const dates = comparisonSelections(search);
    if (baselineConfig !== undefined && dates.length === 0)
      throw new ViewsApiParamError(
        'baselineConfig',
        'baselineConfig requires dates or start and end',
      );
    let rows = await fetchRows(params);
    if (
      !date &&
      !runId &&
      dates.length === 0 &&
      !search.has('unofficialrun') &&
      displayName === VR_DEFAULT_RUN.model &&
      scenario === VR_DEFAULT_RUN.sequence &&
      VR_DEFAULT_RUN.enabled &&
      !FIXTURES_MODE
    )
      rows = preferVrDefaultRun(
        rows,
        await getCachedBenchmarks([...dbModelKeys], VR_DEFAULT_RUN.date, true),
      );
    rows = filterOverviewHistoryRows(rows, currentConfig);
    const comparisonScopes = dates.map(({ date: comparisonDate, runId: comparisonRunId }) => ({
      date: comparisonDate,
      runId: comparisonRunId,
      exact: true,
    }));
    const comparisonRows = await Promise.all(
      comparisonScopes.map(async (scope) =>
        filterOverviewHistoryRows(await fetchRows({ ...params, ...scope }), baselineConfig),
      ),
    );
    const drafterVariant = resolveDrafterVariant(displayName, drafter);
    const allOverlayRows = await unofficialRows(request);
    const overlayRows = filterOverviewHistoryRows(
      allOverlayRows.filter((row) =>
        rowInDrafterVariant(drafterVariant, row.spec_method, row.framework),
      ),
      currentConfig,
    );
    const overlayUrls = [...new Set(overlayRows.map((row) => row.run_url))];
    /** The official, comparison and overlay scopes under one metric and GPU role. */
    const buildScopes = (view: InferenceViewParams) => ({
      view,
      data: buildView(rows, { ...view, ...(date ? { curveDate: date } : {}) }),
      comparisons: dates.map(({ entry }, index) => ({
        entry,
        ...buildView(comparisonRows[index], {
          ...view,
          ...comparisonScopes[index],
          ...(comparisonScopes[index].date ? { curveDate: comparisonScopes[index].date } : {}),
        }).result,
      })),
      overlays: overlayUrls.map((url) => ({
        runUrl: url,
        ...buildView(
          overlayRows.filter((row) => row.run_url === url),
          { ...view, unofficial: true },
        ).result,
      })),
    });
    let built = buildScopes(params);
    // The page's rule (`powerRoleSplit`): when no official or unofficial-run row of the
    // selection has pool telemetry, it draws All GPUs under the requested metric.
    if (
      powerRole.role !== 'all' &&
      ![built.data.result, ...built.overlays].some((scope) => scope.roleSplit)
    ) {
      const allGpus = resolvePowerRoleParams(requestedMetric, 'all');
      built = buildScopes({
        ...params,
        metric: allGpus.metric,
        powerRole: allGpus,
      });
    }
    const { data } = built;
    // Like other enums, an unknown topology is a 400 rather than an empty chart.
    const availableTopologies = withheld
      ? []
      : [
          ...new Set(
            [data.result, ...built.comparisons, ...built.overlays].flatMap(
              (scope) => scope.availableTopologies,
            ),
          ),
        ].toSorted();
    const unknownTopologies = topologies.filter((key) => !availableTopologies.includes(key));
    if (unknownTopologies.length > 0)
      throw new ViewsApiParamError(
        'topologies',
        `Unknown topologies: ${unknownTopologies.join(',')}`,
        availableTopologies,
      );
    // Service/role panels pool every scope's observed points; the payload omits them.
    const publishedPoints = [data.result, ...built.comparisons].flatMap(
      (scope) => scope.observedPoints,
    );
    const overlayPoints = built.overlays.flatMap((scope) => scope.observedPoints);
    const observedPoints = [...publishedPoints, ...overlayPoints];
    const publishedScopes = [
      { source: 'official', ...data.result },
      ...built.comparisons.map((scope) => ({ source: scope.entry, ...scope })),
    ];
    const allScopes = [
      ...publishedScopes,
      ...built.overlays.map((scope) => ({ source: scope.runUrl ?? 'unofficial', ...scope })),
    ];
    const curveReadings =
      readAt.length === 0
        ? null
        : buildCurveReadings(
            allScopes,
            readAt,
            readBaseline ?? null,
            readingScale(allScopes, data.result.metric.configKey, data.result.xAxis.field),
            xmode === 'interactivity' && supportsSystemRanking(data.result.metric.configKey),
          );
    const comparisons = built.comparisons.map(publicScope);
    const overlays = built.overlays.map(publicScope);

    const serviceSources = serviceCompare ? getEqualServiceSources(observedPoints) : [];
    const serviceBaseline = requestedServiceBaseline ?? serviceSources[0]?.key ?? '';
    const serviceComparator = requestedServiceComparator ?? serviceSources[1]?.key ?? '';
    const serviceOptions = {
      baseline: serviceBaseline,
      comparator: serviceComparator,
      xField: data.result.xAxis.field as keyof AggDataEntry,
    };
    const servicePanels = serviceCompare
      ? {
          serviceSources,
          equalServiceComparison:
            serviceTarget === null
              ? null
              : publicServiceComparison(
                  buildEqualServiceComparison(observedPoints, {
                    ...serviceOptions,
                    target: serviceTarget,
                  }),
                ),
          equalServiceCurve: getEqualServiceComparisonCurve(observedPoints, serviceOptions).map(
            publicServiceComparison,
          ),
          matchedConcurrency: publicMatchedConcurrency(
            buildMatchedConcurrencyTable(observedPoints, {
              baseline: serviceBaseline,
              comparator: serviceComparator,
              // The dashboard reads streaming speed at the selected statistic.
              interactivityField: resolveServiceField('median_intvty', {
                isAgentic: scenario === Scenario.AgenticTraces,
                percentile,
                fixedSequenceStatistic: xstat,
              }),
            }),
          ),
        }
      : {};
    const rolePanel = roleShare
      ? {
          roleEnergyShares: getPrefillSharePoints(observedPoints, serviceOptions.xField).map(
            ({ point, ...energy }) => ({
              ...energy,
              point: observedPointIdentity(point),
              decodeShare: 100 - energy.prefillShare,
            }),
          ),
          rolePoints: getRolePoints(observedPoints, serviceOptions.xField).map(
            ({ point, ...role }) => ({ ...role, point: observedPointIdentity(point) }),
          ),
        }
      : {};
    const fitPanel = powerFit
      ? {
          powerFits: buildPowerFits(observedPoints).map(({ observations, ...fit }) => ({
            ...fit,
            observations: observations.map(({ point, ...observation }) => ({
              ...observation,
              point: observedPointIdentity(point),
            })),
          })),
        }
      : {};
    const breakdownInteractivity = powerBreakdownInteractivity(serviceOptions.xField);
    const breakdownPanel = powerBreakdown
      ? {
          powerBreakdowns: buildPowerBreakdowns(observedPoints, 'en', breakdownInteractivity).map(
            ({ points, ...series }) => ({
              ...series,
              interactivityField: breakdownInteractivity.field,
              modelRevision: SYSTEM_POWER_MODEL_REVISION,
              points: points.map(({ point, configKey: _configKey, ...entry }) => ({
                ...entry,
                point: observedPointIdentity(point),
              })),
            }),
          ),
        }
      : {};

    // Compare at: each chip's benchmark point nearest the target, as the Breakdown bars pick it.
    const breakdownComparison =
      breakdownAt === undefined
        ? null
        : compareBreakdownsAt(
            buildPowerBreakdownsWithOverlays(
              observedPoints,
              {
                points: overlayPoints,
                runIndexByUrl: Object.fromEntries(overlayUrls.map((url, index) => [url, index])),
                runInfos: [],
              },
              'en',
              breakdownInteractivity,
            ),
            breakdownAt,
            COMPARISON_MAX_RATIO,
            breakdownPoints,
          );
    const breakdownComparisonPanel = breakdownComparison
      ? {
          breakdownComparison: {
            at: breakdownAt,
            maxRatio: COMPARISON_MAX_RATIO,
            interactivityField: breakdownInteractivity.field,
            modelRevision: SYSTEM_POWER_MODEL_REVISION,
            rows: breakdownComparison.rows.map(
              ({ series, pinned, entry: { point, configKey: _configKey, ...entry } }) => ({
                key: series.key,
                hwKey: series.hwKey,
                precision: series.precision,
                label: series.label,
                runUrl:
                  series.overlayRunIndex === undefined ? null : overlayUrls[series.overlayRunIndex],
                pinned,
                ...entry,
                itWattsPerGpu: breakdownItWattsPerGpu(entry),
                point: observedPointIdentity(point),
              }),
            ),
            outOfRange: breakdownComparison.outOfRange.map(({ key, points }) => ({
              key,
              interactivityMin: points[0].interactivity,
              interactivityMax: points.at(-1)!.interactivity,
            })),
          },
        }
      : {};

    // PowerX headroom table: avg and P90 W per chip, % TDP and headroom at four
    // interactivities, read along each chip's frontier with the chart's interpolation.
    const headroomPanel = headroom
      ? {
          headroom: {
            interactivities: [...HEADROOM_INTERACTIVITIES],
            interactivityField: breakdownInteractivity.field,
            rows: buildHeadroomRows(observedPoints),
          },
        }
      : {};

    // PowerX sizing to measured power: GPUs per GW at P90 × (1 + headroom) against the rating.
    const sizingPanel = sizing
      ? {
          sizing: {
            interactivity: sizingAt,
            interactivityField: breakdownInteractivity.field,
            headroomPercent: sizingHeadroom,
            rows: buildSizingRows(observedPoints, {
              interactivity: sizingAt,
              headroomPercent: sizingHeadroom,
            }),
          },
        }
      : {};

    const resolvedParams = {
      model: displayName,
      engine: drafter,
      scenario: scenario as string,
      sequence: scenario as string,
      precisions: data.resolvedPrecisions,
      metric: built.view.metric,
      role: built.view.powerRole.role,
      xmode,
      xstat: scenario === Scenario.AgenticTraces ? null : xstat,
      xmetric,
      percentile,
      date: date ?? null,
      runId: runId ?? null,
      gpus,
      vendors,
      frameworks,
      deployment,
      spec,
      topologies,
      optimal,
      best,
      format,
      tcoBasis,
      chipBasis,
      tokenBasis: tokenBasisForMetric(data.result.metric.configKey, tokenBasis),
      memoryBasis,
      power,
      allPoints,
      userCosts,
      userPowers,
      priceSource,
      utilization,
      dates,
      unofficialrun: search.get('unofficialrun') ?? null,
      serviceCompare,
      serviceBaseline: serviceCompare ? serviceBaseline : null,
      serviceComparator: serviceCompare ? serviceComparator : null,
      serviceTarget: serviceCompare ? serviceTarget : null,
      roleShare,
      powerFit,
      powerBreakdown,
      headroom,
      sizing,
      sizingAt: sizing ? sizingAt : null,
      sizingHeadroom: sizing ? sizingHeadroom : null,
      // Echoed only when given, so responses without it are unchanged.
      ...(pue === undefined ? {} : { pue }),
      ...(readAt.length === 0 ? {} : { readAt, readBaseline: curveReadings?.baseline ?? null }),
      ...(breakdownAt === undefined ? {} : { breakdownAt, breakdownPoints }),
      ...(currentConfig === undefined ? {} : { currentConfig }),
      ...(baselineConfig === undefined ? {} : { baselineConfig }),
    };

    if (format === 'csv') {
      const exportRows = [
        ...csvRows(data, utilization).map((row) => ({ source: 'official', ...row })),
        ...comparisons.flatMap((item) =>
          csvRows({ ...data, result: item }, utilization).map((row) => ({
            source: item.entry,
            ...row,
          })),
        ),
        ...overlays.flatMap((item) =>
          csvRows({ ...data, result: item }, utilization).map((row) => ({
            source: item.runUrl,
            ...row,
          })),
        ),
      ];
      return csvResponse(withheld ? exportRows.map(withoutLayout) : exportRows);
    }

    const payload = {
      view: 'inference',
      apiVersion: 'v1',
      params: resolvedParams,
      metric: data.result.metric,
      xAxis: data.result.xAxis,
      frontier: data.result.frontier,
      hardware: data.result.hardware,
      series: data.result.series,
      ...(data.result.roleAggregated === undefined
        ? {}
        : { roleAggregated: data.result.roleAggregated }),
      ...(data.result.tableRows === undefined ? {} : { tableRows: data.result.tableRows }),
      ...(data.result.queryEnergyOmitted === undefined
        ? {}
        : { queryEnergyOmitted: data.result.queryEnergyOmitted }),
      count: data.result.count,
      availableTopologies,
      ...(data.result.hiddenByUtilization === undefined
        ? {}
        : { hiddenByUtilization: data.result.hiddenByUtilization }),
      comparisons,
      overlays,
      pricing,
      knownIssues: knownIssueNotices(displayName, allScopes),
      previews: previewNotices(displayName, publishedScopes),
      ...(curveReadings ? { readings: curveReadings.readings } : {}),
      ...servicePanels,
      ...rolePanel,
      ...fitPanel,
      ...breakdownPanel,
      ...breakdownComparisonPanel,
      ...headroomPanel,
      ...sizingPanel,
    };
    return cachedJson(request, withheld ? withoutNestedLayout(payload) : payload);
  });
}
