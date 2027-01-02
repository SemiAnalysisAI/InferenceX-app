import {
  GPU_VENDOR_KEYS,
  rowToScenario,
  type ActiveTokenWeightSource,
} from '@semianalysisai/inferencex-constants';

import type { ChipBasis } from '@/lib/benchmarks/chip-basis';
import { applyByUseMemoryCost, type MemoryBasis } from '@/lib/benchmarks/memory-basis';
import { pointParallelismLabel } from '@/components/inference/utils/parallelism-label';
import {
  applyAgenticPercentileToXLabel,
  applyScopeFilters,
  dedupeRowsToLatestPerConfig,
  flipRooflineDirection,
  supportsPointTokenMetric,
  type RooflineDirection,
} from '@/components/inference/hooks/chart-data-core';
import {
  queryEnergyOmittedPoints,
  queryMeanMetric,
} from '@/components/inference/measured-metric-config';
import chartDefinitions, {
  isAllInMeasuredConfigKey,
  isQueryPercentileConfigKey,
  METRIC_REGISTRY,
  tokenBasisForMetric,
  tokenMetricTypeForConfigKey,
  type MetricConfigKey,
  type MetricKey,
} from '@/components/inference/metric-registry';
import {
  applyTokenRevenuePricing,
  usesTokenSalePricing,
} from '@/components/inference/token-revenue';
import type {
  ChartDefinition,
  InferenceData,
  TokenRevenuePricing,
} from '@/components/inference/types';
import { hasPowerRoleData } from '@/components/inference/powerx/powerx-role';
import { partitionChartDataByLimits } from '@/components/inference/utils';
import {
  bestSeriesPerSkuOnce,
  withUnrankedSkus,
} from '@/components/inference/utils/best-series-per-sku';
import {
  allInMeasuredTableData,
  allInMeasuredUnavailableReason,
} from '@/components/inference/utils/inference-table-data';
import {
  chartFrontier,
  displayedCurvesByDate,
  isPowerCurveMetric,
  upperPowerEnvelope,
} from '@/components/inference/utils/powerCurves';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { pointDeploymentMode, type QuickFilters } from '@/components/inference/utils/quickFilters';
import { pointTopologyKey } from '@/components/inference/utils/topology-filter';
import { applyUtilization, UTILIZATION_DEFAULT } from '@/components/inference/utils/utilization';
import {
  resolveXAxisField,
  type FixedSequenceStatistic,
} from '@/components/inference/utils/resolveXAxisField';
import type { BenchmarkRow } from '@/lib/api/api';
import {
  transformChartRowsForPrecisions,
  type TokenBasis,
} from '@/lib/benchmarks/benchmark-transform';
import { modelSystemPower } from '@/lib/power/modeled-system-power';
import {
  paretoMaximizesX,
  remapInferencePoint,
  type ParetoDirection,
} from '@/lib/charts/chart-utils';
import {
  type TcoBasis,
  DEFAULT_TCO_BASIS,
  GPU_ALIAS_TO_CANONICAL,
  getModelSortIndex,
  hardwareKeyMatchesBase,
} from '@/lib/catalog/constants';

import { Scenario } from '@/lib/catalog/data-mappings';
import { isPreviewResult } from '@/lib/benchmarks/preview-results';
import { isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { mixedPoolHardware } from '@/lib/catalog/pool-specs';
import { calculateCostsForGpus, calculatePowerForGpus } from '@/lib/shared/utils';
import { hardwareLegendLabel, unitFromLabel } from '@/lib/views-api/legend';
import {
  pointPowerRole,
  powerRolePoints,
  type PowerRoleSelection,
} from '@/lib/views-api/power-role';

/**
 * Server-side equivalent of `useChartData`'s official-data path for the views
 * API: dedupe → transform → percentile remap → derived fields → quick filters →
 * GPU filter → pareto/best flags → group by hwKey. Every step reuses the same
 * pure functions the dashboard chart pipeline runs client-side.
 */

/** X-axis modes the API serves. */
export type SeriesXMode = 'interactivity' | 'ttft' | 'e2e' | 'e2e-normalized-interactivity';

export interface InferenceSeriesOptions {
  readonly sequence: Scenario;
  /** Latency percentile for agentic x fields (`p75` | `p90`). */
  readonly percentile: string;
  /** Resolved precisions (already defaulted by the route). */
  readonly precisions: readonly string[];
  readonly metricConfigKey: MetricConfigKey;
  readonly xmode: SeriesXMode;
  /** Fixed-sequence service-axis statistic; ignored for Agentic. */
  readonly fixedSequenceStatistic?: FixedSequenceStatistic;
  /** TTFT x metric override (e.g. `p90_ttft`); used by `ttft` mode and input metrics. */
  readonly xmetric: string;
  /** Explicit hwKey / bare-GPU selection; empty = all. */
  readonly gpus: readonly string[];
  readonly quickFilters: QuickFilters;
  /** Return only frontier points (upper boundary for measured power). */
  readonly optimal: boolean;
  /** Return only the best series per GPU SKU. */
  readonly best: boolean;
  readonly tcoBasis?: TcoBasis;
  /** Which chips divide disaggregated input/output throughput. Defaults to per pool. */
  readonly chipBasis?: ChipBasis;
  /**
   * Which input tokens token-rate metrics count, like the dashboard's `i_tokens`. Metrics that
   * count no input tokens always use `total` (`tokenBasisForMetric`). Defaults to `total`.
   */
  readonly tokenBasis?: TokenBasis;
  /** Host memory the owning cost prices, like the dashboard's `i_mem`. Defaults to provisioned. */
  readonly memoryBasis?: MemoryBasis;
  readonly allPoints?: boolean;
  readonly userCosts?: Record<string, number>;
  readonly userPowers?: Record<string, number>;
  readonly pricing?: TokenRevenuePricing;
  /**
   * PowerX GPU role, from `resolvePowerRoleParams` (its metric must equal
   * `metricConfigKey`). Omitted or `all`: every GPU, as before.
   */
  readonly powerRole?: PowerRoleSelection;
  /**
   * Facility PUE for every modeled facility value in place of the cooling default (air 1.3,
   * liquid 1.1). Omitted keeps the default.
   */
  readonly pue?: number;
  readonly utilization?: number;
  /** The one date the chart plots every row of this scope at; omitted keeps each curve's own. */
  readonly curveDate?: string;
  /** Unofficial-run rows are never an official preview. */
  readonly unofficial?: boolean;
}

/** One drawn curve: the points its line runs through, by x. Not in the payload. */
export interface InferenceCurve {
  readonly hwKey: string;
  readonly precision: string;
  readonly powerRole: 'prefill' | 'decode' | null;
  readonly label: string;
  readonly date: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface InferenceSeriesPoint {
  readonly id: number | null;
  readonly precision: string;
  readonly x: number;
  readonly y: number;
  readonly concurrency: number;
  readonly topologyKey: string;
  readonly tp: number;
  /** Day the producing run measured this point. */
  readonly date: string;
  /** Snapshot used to group the plotted curve, when different from the test day. */
  readonly curveDate?: string;
  readonly runId?: number;
  readonly frontier: boolean;
  readonly bestPerSku: boolean;
  /** Official preview result: the numbers may change before publication. */
  readonly preview: boolean;
  /** Dashboard table parallelism label, e.g. `TP8`, `TEP4` or `4xTP1+1xDEP8`. */
  readonly parallelism: string;
  /** Attention data-parallel size; null when not recorded. */
  readonly dp: number | null;
  /** Physical chips the deployment occupies (the CSV falls back to TP). */
  readonly physicalChips: number;
  /** Prefill and decode pool GPUs of a disaggregated point; null when aggregated. */
  readonly prefillGpus: number | null;
  readonly decodeGpus: number | null;
  /**
   * Chip key of each pool when the prefill and decode pools run on different chips
   * (`hwKey` then names the decode chip only); null for every other point.
   */
  readonly prefillHw: string | null;
  readonly decodeHw: string | null;
  /** P90 time to first token and end-to-end latency in seconds; null when not recorded. */
  readonly p90TtftS: number | null;
  readonly p90E2elS: number | null;
  readonly metrics: Readonly<Record<string, number>>;
  /** Median and P90 per query: how the request split counted cached tokens (per_request is Measured). */
  readonly queryWeightSource?: ActiveTokenWeightSource;
}

export interface InferenceSeriesEntry {
  readonly hwKey: string;
  readonly gpu: string;
  readonly framework: string;
  readonly specMethod: string;
  readonly label: string;
  readonly vendor?: string;
  readonly deployment: string;
  readonly kvOffload: boolean;
  readonly bestPerSku: boolean;
  /** Whether any returned point is an official preview result. */
  readonly preview: boolean;
  /** GPU pool the series draws under a role other than All GPUs. */
  readonly powerRole?: 'prefill' | 'decode';
  readonly points: readonly InferenceSeriesPoint[];
}

/** A chip whose rows have no prefill/decode telemetry under the requested GPU role. */
export interface InferenceRoleAggregatedEntry {
  readonly hwKey: string;
  readonly gpu: string;
  readonly framework: string;
  readonly label: string;
  /** Aggregated serving: every GPU does both prefill and decode, so it cannot be split. */
  readonly reason: 'aggregated';
  readonly points: number;
}

export interface InferenceTableRow extends Omit<InferenceSeriesPoint, 'x' | 'y'> {
  readonly hwKey: string;
  readonly gpu: string;
  readonly framework: string;
  readonly specMethod: string;
  readonly label: string;
  readonly vendor?: string;
  readonly deployment: string;
  readonly kvOffload: boolean;
  readonly x: number | null;
  readonly y: number | null;
  readonly measuredGpuWatts: number;
  readonly status: 'available' | 'unavailable';
  readonly unavailableReason: ReturnType<typeof allInMeasuredUnavailableReason>;
}

export interface InferenceSeriesMetricMeta {
  readonly key: MetricKey;
  readonly configKey: MetricConfigKey;
  readonly label: string;
  readonly labelZh: string;
  readonly unit: string | null;
  readonly polarity: 'higher' | 'lower' | null;
  readonly direction: ParetoDirection | null;
}

export interface InferenceSeriesResult {
  readonly series: readonly InferenceSeriesEntry[];
  /** Under a GPU role other than All GPUs: chips listed but not drawn (never 0 W). */
  readonly roleAggregated?: readonly InferenceRoleAggregatedEntry[];
  /** All in Measured table population, including unavailable system estimates. */
  readonly tableRows?: readonly InferenceTableRow[];
  /** Median or P90 per query: points Mean returns for the same request that have no split. */
  readonly queryEnergyOmitted?: number;
  readonly hardware: readonly { key: string; label: string; vendor?: string }[];
  readonly frontier: { direction: ParetoDirection | null; points: number };
  readonly metric: InferenceSeriesMetricMeta;
  readonly xAxis: { mode: SeriesXMode; field: string; label: string; statistic: string };
  /** Scoped observed points before frontier/best-only pruning, at measured energy; not a public raw-row payload. */
  readonly observedPoints: readonly InferenceData[];
  /** The curves the chart draws for the returned series; not in the payload. */
  readonly curves: readonly InferenceCurve[];
  /** Whether a scoped row has prefill/decode pool telemetry (the page's `powerRoleSplit`); not in the payload. */
  readonly roleSplit: boolean;
  readonly count: number;
  readonly hiddenByUtilization?: number;
  /**
   * Topology keys of the scoped precisions before quick filters, sorted (the page's
   * available topology pills). Used to validate `topologies`; not in the payload.
   */
  readonly availableTopologies: readonly string[];
}

/** GitHub Actions run id parsed from a point's run_url, when present. */
function runIdFromUrl(runUrl: string | undefined): number | undefined {
  if (!runUrl) return undefined;
  const match = /\/runs\/(?<runId>\d+)/u.exec(runUrl);
  return match?.groups?.runId === undefined ? undefined : Number(match.groups.runId);
}

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** A latency the CSV export reads: absent when the source row did not record the key. */
function rawLatency(point: InferenceData, key: 'p90_ttft' | 'p90_e2el'): number | null {
  if (point.rawMetricKeys && !point.rawMetricKeys.includes(key)) return null;
  const value = finiteOrNull(point[key]);
  return value !== null && value > 0 ? value : null;
}

/** The inference table and CSV columns a point carries beyond its x/y. */
function pointTableFields(point: InferenceData) {
  const mixed = mixedPoolHardware(point);
  return {
    parallelism: pointParallelismLabel(point),
    dp: finiteOrNull(point.dp),
    physicalChips: finiteOrNull(point.physicalChips) ?? point.tp ?? 0,
    prefillGpus: point.disagg ? finiteOrNull(point.num_prefill_gpu) : null,
    decodeGpus: point.disagg ? finiteOrNull(point.num_decode_gpu) : null,
    prefillHw: mixed?.prefillHw ?? null,
    decodeHw: mixed?.decodeHw ?? null,
    p90TtftS: rawLatency(point, 'p90_ttft'),
    p90E2elS: rawLatency(point, 'p90_e2el'),
  };
}

function extractMetricValue(point: InferenceData, metricKey: string): number | undefined {
  const value = point[metricKey as keyof InferenceData];
  if (value && typeof value === 'object' && 'y' in value) {
    return (value as { y: number }).y;
  }
  return undefined;
}

const THROUGHPUT_METRIC_KEYS = ['tpPerGpu', 'outputTputPerGpu', 'inputTputPerGpu'] as const;

/**
 * Raw metric values shipped with each point: the selected metric + throughput bases. J per
 * active token also ships J per total token and its cached prompt share, keyed by whether the
 * share is the engine's measured hit rate or the trace's assumed theoretical rate.
 */
function pointMetrics(point: InferenceData, metricKey: MetricKey): Record<string, number> {
  const metrics: Record<string, number> = {};
  const selected = extractMetricValue(point, metricKey);
  if (selected !== undefined) metrics[metricKey] = selected;
  for (const key of THROUGHPUT_METRIC_KEYS) {
    if (key === metricKey) continue;
    const value = extractMetricValue(point, key);
    if (value !== undefined) metrics[key] = value;
  }
  // The mean per query does not depend on the request split, so only the median and P90 carry it.
  const split = querySplit(point, metricKey);
  if (split) metrics.queryRequestCount = split.requestCount;
  const active = point.active_token_energy;
  if (metricKey === 'measuredJPerActiveToken' && active) {
    const total = extractMetricValue(point, 'measuredJPerTotalToken');
    if (total !== undefined) metrics.measuredJPerTotalToken = total;
    metrics[
      active.cachedShareSource === 'measured' ? 'cachedShareMeasured' : 'cachedShareAssumed'
    ] = active.cachedShare;
  }
  return metrics;
}

function querySplit(point: InferenceData, metricKey: MetricKey) {
  return isQueryPercentileConfigKey(`y_${metricKey}`) ? point.query_energy : undefined;
}

function queryWeightSource(
  point: InferenceData,
  metricKey: MetricKey,
): { queryWeightSource?: ActiveTokenWeightSource } {
  const split = querySplit(point, metricKey);
  return split ? { queryWeightSource: split.weightSource } : {};
}

/**
 * Resolve the x-axis label the dashboard would render for this selection.
 * Mirrors the display-label ladder in `useChartData.stableChartDefinitions`
 * for the explicit x-axis modes supported by this API.
 */
function resolveXAxisLabel(
  chartDef: ChartDefinition,
  branch: string,
  effectiveXMetric: string | null,
  isAgentic: boolean,
  percentile: string,
  xAxisField: string,
): string {
  let label = chartDef.x_label;
  if (branch === 'e2e-ttft-override') {
    const pctl = (effectiveXMetric ?? 'p90_ttft').replace(/_ttft$/u, '');
    const pctlWord = pctl === 'median' ? 'Median' : pctl.toUpperCase();
    label = `${pctlWord} Time To First Token (s)`;
  } else if (branch === 'e2e-normalized-override') {
    label = 'E2E Normalized Interactivity (tok/s/user)';
  }
  label = applyAgenticPercentileToXLabel(
    label,
    isAgentic ? percentile.toUpperCase() : xAxisField.startsWith('mean_') ? 'Mean' : 'Median',
  );
  return label;
}

export function buildInferenceSeries(
  rows: readonly BenchmarkRow[],
  options: InferenceSeriesOptions,
): InferenceSeriesResult {
  // A median or P90 per query leaves out what Mean returns for the same request without a split.
  const meanMetric = queryMeanMetric(options.metricConfigKey);
  const queryEnergyOmitted = meanMetric
    ? queryEnergyOmittedPoints(
        buildSeries(rows, { ...options, metricConfigKey: meanMetric }).drawn,
        options.metricConfigKey,
      ).length
    : 0;
  return buildSeries(rows, options, queryEnergyOmitted).result;
}

/** `drawn` holds the points behind `result.series`, after the frontier and best-only filters. */
function buildSeries(
  rows: readonly BenchmarkRow[],
  options: InferenceSeriesOptions,
  queryEnergyOmitted = 0,
): { result: InferenceSeriesResult; drawn: readonly InferenceData[] } {
  const {
    sequence: scenario,
    percentile,
    precisions,
    metricConfigKey,
    xmode,
    xmetric,
    gpus,
    quickFilters,
    optimal,
    best,
  } = options;

  const metricKey = metricConfigKey.slice(2) as MetricKey;
  const registryEntry = METRIC_REGISTRY[metricKey];
  const isAgentic = scenario === Scenario.AgenticTraces;

  // 1. Scope rows to the sequence and keep only each series' newest run.
  const seqRows = rows.filter((row) => rowToScenario(row) === scenario);
  const deduped = dedupeRowsToLatestPerConfig([...seqRows]);

  // 3. Pick the chart definition for the x mode (index order matches
  //    `chartDefinitions`: [interactivity, e2e]).
  const chartIndex = xmode === 'interactivity' ? 0 : 1;
  const chartDef = chartDefinitions[chartIndex] as ChartDefinition;
  const effectiveXMetric = xmode === 'e2e' ? null : xmetric;
  const resolved = resolveXAxisField(chartDef, metricConfigKey, effectiveXMetric, {
    isAgentic,
    percentile,
    xAxisMode: xmode,
    fixedSequenceStatistic: options.fixedSequenceStatistic,
  });

  // 4. Precision + scope filters (GPU picks and vendor/framework/deployment/spec pills).
  //    The dashboard's GPU selector passes full hardware keys (`b200_trt`), but
  //    API callers may pass base registry keys (`b200`), so expand base keys to
  //    every matching hardware key before reusing the dashboard scope filter.
  const precisionScoped = transformChartRowsForPrecisions(
    deduped,
    chartIndex,
    new Set(precisions),
    percentile,
    options.tcoBasis,
    options.chipBasis,
    options.pue === undefined
      ? modelSystemPower
      : (row) => modelSystemPower(row, { pue: options.pue }),
    tokenBasisForMetric(metricConfigKey, options.tokenBasis ?? 'total'),
  );
  const availableTopologies = [...new Set(precisionScoped.map(pointTopologyKey))].toSorted();
  const matchedHwKeys = [
    ...new Set(
      precisionScoped
        .map((point) => String(point.hwKey))
        .filter((hwKey) =>
          gpus.some(
            (g) => hwKey === g || hardwareKeyMatchesBase(GPU_ALIAS_TO_CANONICAL[hwKey] ?? hwKey, g),
          ),
        ),
    ),
  ];
  // An empty expansion must stay a filter (match nothing), not become "all":
  // fall back to the raw keys, which exact-match nothing by construction.
  const expandedGpus =
    gpus.length === 0 ? [] : matchedHwKeys.length > 0 ? matchedHwKeys : [...gpus];
  let scoped = applyScopeFilters(precisionScoped, expandedGpus, quickFilters);
  // The page reprices owning cost before user costs, user powers and token-sale pricing.
  if (options.memoryBasis === 'by-use')
    scoped = applyByUseMemoryCost(scoped, options.tcoBasis ?? DEFAULT_TCO_BASIS);
  if (options.userCosts && (metricKey === 'costUser' || metricKey === 'tokensPerDollarUser'))
    scoped = calculateCostsForGpus(scoped, options.userCosts, options.tcoBasis);
  if (options.userPowers && metricKey === 'powerUser')
    scoped = calculatePowerForGpus(scoped, options.userPowers, options.tcoBasis);
  if (usesTokenSalePricing(metricConfigKey))
    scoped = applyTokenRevenuePricing(scoped, options.pricing ?? null);
  const utilization = options.utilization ?? UTILIZATION_DEFAULT;
  const roleSelected = options.powerRole !== undefined && options.powerRole.role !== 'all';
  const measured = scoped;
  const utilized = applyUtilization(
    measured,
    metricConfigKey,
    roleSelected ? UTILIZATION_DEFAULT : utilization,
  );
  scoped = utilized.points;

  // 5. Metric coverage filter, then remap x/y to the selected metric and x field.
  const tokenType = tokenMetricTypeForConfigKey(metricConfigKey);
  const remap = (points: InferenceData[]) =>
    points
      .filter((point) => metricKey in point && supportsPointTokenMetric(point, tokenType))
      .map((point) => remapInferencePoint(point, metricKey, resolved.xAxisField));
  const remapped = remap(scoped);
  // 5b. GPU role: the page expands each disaggregated row per pool before clipping, then
  //     draws only the role's pools; aggregated rows are listed, not drawn.
  const powerRole = options.powerRole?.role === 'all' ? undefined : options.powerRole;
  const roleView = powerRole ? powerRolePoints(remapped, powerRole) : null;
  const plotLimits = (points: InferenceData[]) =>
    options.allPoints
      ? points.filter((point) => Number.isFinite(point.x))
      : partitionChartDataByLimits(points, chartDef, metricConfigKey, {
          isTtftX: resolved.xAxisField.endsWith('_ttft'),
          isAgentic,
        }).data;
  const observed = plotLimits(remapped);
  const mapped = roleView ? plotLimits(roleView.points) : observed;
  const observedMeasured = scoped === measured ? observed : plotLimits(remap(measured));

  // 6. Pareto direction: the chart's configured corner, flipped when the x-axis
  //    good-direction reverses (same rule as useChartData).
  const configuredDirection = chartDef[`${metricConfigKey}_roofline` as keyof ChartDefinition] as
    | RooflineDirection
    | undefined;
  const xAxisFlipped =
    resolved.xAxisField !== resolved.naturalX &&
    !(chartDef.chartType === 'e2e' && resolved.isTtftOverride);
  const direction =
    configuredDirection && xAxisFlipped
      ? flipRooflineDirection(configuredDirection)
      : (configuredDirection ?? null);

  // 7. Group by the plotted snapshot, including older points stitched into it.
  // Use the same date for frontier membership and readAt without changing the producer.
  const plottedDate = (point: InferenceData) => options.curveDate ?? point.curve_date ?? point.date;
  const pointDates = (point: InferenceData) => {
    const date = point.date ?? '';
    const curveDate = plottedDate(point);
    return curveDate === date ? { date } : { date, curveDate };
  };
  // Measured power represents load demand, so retain its upper boundary.
  const isMeasuredPower = isPowerCurveMetric(metricConfigKey);
  const maximizePowerX = direction !== null && paretoMaximizesX(direction);
  const frontierDirection = isMeasuredPower
    ? maximizePowerX
      ? 'upper_right'
      : 'upper_left'
    : direction;
  const frontierPoints = new Set<InferenceData>();
  if (direction) {
    const byHwDate = new Map<string, InferenceData[]>();
    let openBucket: InferenceData[] | undefined;
    let openBucketPoint: InferenceData | undefined;
    for (const point of mapped) {
      const date = plottedDate(point);
      if (
        !openBucket ||
        point.hwKey !== openBucketPoint!.hwKey ||
        point.precision !== openBucketPoint!.precision ||
        date !== plottedDate(openBucketPoint!) ||
        pointPowerRole(point) !== pointPowerRole(openBucketPoint!)
      ) {
        const key = `${point.hwKey}|${point.precision}|${date}|${pointPowerRole(point) ?? ''}`;
        openBucket = byHwDate.get(key);
        if (!openBucket) {
          openBucket = [];
          byHwDate.set(key, openBucket);
        }
        openBucketPoint = point;
      }
      openBucket.push(point);
    }
    for (const bucket of byHwDate.values()) {
      const frontier = isMeasuredPower
        ? upperPowerEnvelope(bucket, direction)
        : chartFrontier(bucket, direction);
      for (const point of frontier) {
        frontierPoints.add(point);
      }
    }
  }

  // 8. Best series per SKU over the full mapped point set.
  const bestHwKeys = direction ? bestSeriesPerSkuOnce(mapped, direction) : new Set<string>();

  // 9. Group into series by hwKey (and GPU pool under a role: prefill before decode).
  const byHwKey = new Map<string, Map<'prefill' | 'decode' | null, InferenceData[]>>();
  for (const point of mapped) {
    let pools = byHwKey.get(point.hwKey);
    if (!pools) {
      pools = new Map();
      byHwKey.set(point.hwKey, pools);
    }
    const pool = pointPowerRole(point);
    const bucket = pools.get(pool);
    if (bucket) bucket.push(point);
    else pools.set(pool, [point]);
  }

  const hwKeys = [...byHwKey.keys()].toSorted(
    (a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b),
  );
  const POOL_ORDER = [null, 'prefill', 'decode'] as const;
  const groups = hwKeys.flatMap((hwKey) =>
    POOL_ORDER.flatMap((pool) => {
      const points = byHwKey.get(hwKey)!.get(pool);
      return points ? [{ hwKey, pool, points }] : [];
    }),
  );

  const isPreview = (point: InferenceData) => !options.unofficial && isPreviewResult(point);
  const series: InferenceSeriesEntry[] = [];
  const drawn: InferenceData[] = [];
  const curves: InferenceCurve[] = [];
  for (const { hwKey, pool, points: allPoints } of groups) {
    const seriesIsBest = bestHwKeys.has(hwKey);
    if (best && bestHwKeys.size > 0 && !seriesIsBest) continue;

    const kept = optimal ? allPoints.filter((point) => frontierPoints.has(point)) : allPoints;
    if (kept.length === 0) continue;
    drawn.push(...kept);

    const sample = kept[0];
    const deployments = new Set(kept.map((point) => pointDeploymentMode(point)));
    const label = hardwareLegendLabel(hwKey, sample.model, allPoints);
    curves.push(
      ...drawnCurves(allPoints, metricConfigKey, direction, plottedDate).map((curve) => ({
        ...curve,
        hwKey,
        powerRole: pool,
        label,
      })),
    );

    series.push({
      hwKey,
      gpu: hwKey.split('_')[0],
      framework: sample.framework ?? '',
      specMethod: sample.spec_decoding ?? 'none',
      label,
      vendor: GPU_VENDOR_KEYS[hwKey.split('_')[0]],
      deployment: deployments.size === 1 ? [...deployments][0] : 'mixed',
      kvOffload: kept.some((point) =>
        isKvOffloadEnabled({
          kv_offloading: point.kv_offloading,
          offload_mode: point.offload_mode,
        }),
      ),
      bestPerSku: seriesIsBest,
      preview: kept.some(isPreview),
      ...(pool ? { powerRole: pool } : {}),
      points: kept
        .toSorted((a, b) => a.x - b.x)
        .map((point) => {
          const runId = runIdFromUrl(point.run_url);
          return {
            id: point.id ?? null,
            precision: point.precision,
            x: point.x,
            y: point.y,
            concurrency: point.conc ?? 0,
            topologyKey: pointTopologyKey(point),
            tp: point.tp ?? 0,
            ...pointDates(point),
            ...(runId === undefined ? {} : { runId }),
            frontier: frontierPoints.has(point),
            bestPerSku: seriesIsBest,
            preview: isPreview(point),
            ...pointTableFields(point),
            metrics: pointMetrics(point, metricKey),
            ...queryWeightSource(point, metricKey),
          };
        }),
    });
  }

  const count = series.reduce((total, entry) => total + entry.points.length, 0);
  // Remapping retains nested metric objects, including for transient rows without IDs.
  const frontierMetrics = new Set([...frontierPoints].map((point) => point[metricKey]));
  const allInRows = isAllInMeasuredConfigKey(metricConfigKey)
    ? allInMeasuredTableData(scoped, metricKey, resolved.xAxisField)
    : undefined;
  // Match the dashboard: ranked SKUs keep their winner and table-only SKUs stay.
  const tableHwKeys =
    allInRows && best && bestHwKeys.size > 0
      ? withUnrankedSkus(bestHwKeys, mapped, allInRows)
      : undefined;
  const tableRows = allInRows
    ? allInRows
        .filter((point) => !tableHwKeys || tableHwKeys.has(point.hwKey))
        .map((point): InferenceTableRow => {
          const unavailableReason = allInMeasuredUnavailableReason(point, metricKey);
          return {
            id: point.id ?? null,
            precision: point.precision,
            hwKey: point.hwKey,
            gpu: point.hwKey.split('_')[0],
            framework: point.framework ?? '',
            specMethod: point.spec_decoding ?? 'none',
            label: hardwareLegendLabel(point.hwKey, point.model, [point]),
            vendor: GPU_VENDOR_KEYS[point.hwKey.split('_')[0]],
            deployment: pointDeploymentMode(point),
            kvOffload: isKvOffloadEnabled(point),
            x: Number.isFinite(point.x) ? point.x : null,
            y: Number.isFinite(point.y) ? point.y : null,
            concurrency: point.conc ?? 0,
            topologyKey: pointTopologyKey(point),
            tp: point.tp ?? 0,
            ...pointDates(point),
            ...(runIdFromUrl(point.run_url) === undefined
              ? {}
              : { runId: runIdFromUrl(point.run_url) }),
            frontier: unavailableReason === null && frontierMetrics.has(point[metricKey]),
            bestPerSku: bestHwKeys.has(point.hwKey),
            preview: isPreview(point),
            ...pointTableFields(point),
            metrics: pointMetrics(point, metricKey),
            ...queryWeightSource(point, metricKey),
            measuredGpuWatts: point.measuredAvgPower!.y,
            status: unavailableReason === null ? 'available' : 'unavailable',
            unavailableReason,
          };
        })
    : undefined;

  const roleAggregated = roleView ? aggregatedEntries(roleView.aggregated, best, bestHwKeys) : null;

  const result: InferenceSeriesResult = {
    series,
    ...(roleAggregated ? { roleAggregated } : {}),
    ...(tableRows === undefined ? {} : { tableRows }),
    ...(queryEnergyOmitted ? { queryEnergyOmitted } : {}),
    // One entry per chip: its pool series under a role sit next to each other.
    hardware: series
      .filter((entry, index) => entry.hwKey !== series[index - 1]?.hwKey)
      .map((entry) => ({
        key: entry.hwKey,
        label: entry.label,
        ...(entry.vendor ? { vendor: entry.vendor } : {}),
      })),
    frontier: { direction: frontierDirection, points: frontierPoints.size },
    metric: {
      key: metricKey,
      configKey: metricConfigKey,
      label: registryEntry.label,
      labelZh: registryEntry.labelZh,
      unit: unitFromLabel(registryEntry.label),
      polarity: 'polarity' in registryEntry ? registryEntry.polarity : null,
      direction,
    },
    xAxis: {
      mode: xmode,
      statistic: isAgentic ? percentile : (options.fixedSequenceStatistic ?? 'median'),
      field: String(resolved.xAxisField),
      label: resolveXAxisLabel(
        chartDef,
        resolved.branch,
        effectiveXMetric,
        isAgentic,
        percentile,
        String(resolved.xAxisField),
      ),
    },
    observedPoints: observedMeasured,
    curves,
    roleSplit: scoped.some(hasPowerRoleData),
    count,
    availableTopologies,
    ...(utilization === UTILIZATION_DEFAULT
      ? {}
      : { hiddenByUtilization: hiddenInViewAt100(rows, options, measured, utilized.points) }),
  };
  return { result, drawn };
}

/** The curves the chart draws for one series: each precision's frontier or power envelope. */
function drawnCurves(
  points: readonly InferenceData[],
  metric: MetricConfigKey,
  direction: ParetoDirection | null,
  plottedDate: (point: InferenceData) => string,
): Pick<InferenceCurve, 'precision' | 'date' | 'points'>[] {
  if (!direction) return [];
  const dated = points.map((point) => {
    const date = plottedDate(point);
    return date === point.date ? point : { ...point, date };
  });
  return [...Map.groupBy(dated, scatterSeriesKey).values()].flatMap((bucket) =>
    [...displayedCurvesByDate(bucket, metric, direction)].map(([date, samples]) => ({
      precision: samples[0]?.precision ?? bucket[0].precision,
      date,
      points: (isPowerCurveMetric(metric) ? samples : chartFrontier(samples, direction))
        .toSorted((a, b) => a.x - b.x)
        .map(({ x, y }) => ({ x, y })),
    })),
  );
}

function seriesPointKey(point: InferenceData): string {
  return [
    point.hwKey,
    point.id ?? null,
    point.precision,
    point.date ?? '',
    point.conc ?? 0,
    pointTopologyKey(point),
    point.recipe_fingerprint ?? '',
    point.run_url ?? '',
  ].join('|');
}

function hiddenInViewAt100(
  rows: readonly BenchmarkRow[],
  options: InferenceSeriesOptions,
  measured: readonly InferenceData[],
  scaled: readonly InferenceData[],
): number {
  const field = options.metricConfigKey.slice(2);
  const lost = new Set(
    measured.flatMap((point, index) =>
      field in point && !(field in scaled[index]) ? [seriesPointKey(point)] : [],
    ),
  );
  if (lost.size === 0) return 0;
  return buildSeries(rows, { ...options, utilization: UTILIZATION_DEFAULT }).drawn.filter((point) =>
    lost.has(seriesPointKey(point)),
  ).length;
}

/** Chips with rows a GPU role cannot split, in chart order; best-per-SKU still applies. */
function aggregatedEntries(
  points: readonly InferenceData[],
  best: boolean,
  bestHwKeys: ReadonlySet<string>,
): InferenceRoleAggregatedEntry[] {
  const byHwKey = Map.groupBy(
    best && bestHwKeys.size > 0 ? points.filter((point) => bestHwKeys.has(point.hwKey)) : points,
    (point) => point.hwKey,
  );
  return [...byHwKey.entries()]
    .toSorted(([a], [b]) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b))
    .map(([hwKey, rows]) => ({
      hwKey,
      gpu: hwKey.split('_')[0],
      framework: rows[0].framework ?? '',
      label: hardwareLegendLabel(hwKey, rows[0].model, rows),
      reason: 'aggregated',
      points: rows.length,
    }));
}
