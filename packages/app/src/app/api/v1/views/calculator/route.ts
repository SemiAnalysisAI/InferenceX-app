import {
  validateParams as validateViewParams,
  CALCULATOR_DEFAULT_TARGET,
  CALCULATOR_MODE_TO_INTERNAL,
  CALCULATOR_MODE_VALUES,
  CALCULATOR_PERCENTILE_VALUES,
  matchesHardware,
  parseBoolParam,
  parseCostProviderParam,
  parseCostTypeParam,
  parseDateParam,
  parseEnumParam,
  parseFormatParam,
  parseFreeListParam,
  parseNumberParam,
  parsePrecisionsParam,
  parseRunIdParam,
  parseTcoBasisParam,
  parseChipBasisParam,
  resolveModelParam,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { parseDrafterParam, unofficialRows } from '@/lib/views-api/source';
import type { NextRequest } from 'next/server';

import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';
import { resolveDrafterVariant, rowInDrafterVariant } from '@semianalysisai/inferencex-constants';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import { sizeFleetForResult } from '@/components/calculator/fleet';
import {
  costCapPoints,
  interpolateForGPU,
  maxInteractivityAtCost,
} from '@/components/calculator/interpolation';
import { getThroughputForType } from '@/components/calculator/power-ranking';
import {
  buildGpuGroups,
  resolveRowPrecisions,
  type GroupMeta,
} from '@/components/calculator/throughput-data';
import type {
  CalculatorMode,
  CostProvider,
  CostType,
  GPUDataPoint,
  InterpolatedResult,
} from '@/components/calculator/types';
import { cachedJson } from '@/lib/cache/api-cache';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import { keepLatestReleaseRunPerLine } from '@/lib/benchmarks/benchmark-run-selection';
import {
  getCachedBenchmarksForRun,
  getCachedCalculatorBenchmarks,
} from '@/lib/benchmarks/benchmark-query-cache.server';
import { getGpuSpecs, getHardwareConfig, type TcoBasis } from '@/lib/catalog/constants';
import { Percentile, type Model, type Scenario } from '@/lib/catalog/data-mappings';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { getDisplayLabel } from '@/lib/shared/utils';
import { csvResponse } from '@/lib/views-api/csv';
import { resolveScenarioParam } from '@/lib/views-api/default-scenario.server';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';

export const dynamic = 'force-dynamic';

/**
 * Same rows and trim the dashboard's calculator fetch gets from
 * `/api/v1/benchmarks?view=calculator` (or `runId=&exactRun=true`), through the
 * cache slots that endpoint already owns.
 */
async function calculatorRows(
  dbModelKeys: string[],
  scenario: Scenario,
  date: string | undefined,
  runId: string | undefined,
): Promise<BenchmarkRow[]> {
  if (FIXTURES_MODE) {
    return toCalculatorBenchmarkRows(loadFixture<BenchmarkRow[]>('benchmarks'), scenario);
  }
  return runId
    ? toCalculatorBenchmarkRows(await getCachedBenchmarksForRun(dbModelKeys, runId), scenario)
    : keepLatestReleaseRunPerLine(await getCachedCalculatorBenchmarks(dbModelKeys, scenario, date));
}

/**
 * The interactivity and total throughput actually served at this operating
 * point. On the target axis a clamped read sits at the frontier's nearest edge
 * point rather than at the requested target — `interpolateForGPU` resolves the
 * off-axis metrics against that clamped position (its `clampedTarget`), so the
 * fleet must be sized against the edge value, not the requested one.
 */
function operatingPoint(
  result: InterpolatedResult,
  target: number,
  mode: CalculatorMode,
): { interactivity: number; totalThroughput: number } {
  const edge = result.nearestPoints[0];
  if (mode === 'interactivity_to_throughput') {
    return {
      interactivity: result.clamped && edge ? edge.interactivity : target,
      totalThroughput: result.value,
    };
  }
  return {
    interactivity: result.value,
    totalThroughput: result.clamped && edge ? edge.throughput : target,
  };
}

interface HardwareResult {
  source: string;
  hwKey: string;
  resultKey: string;
  precision: string | null;
  label: string;
  value: number;
  inputThroughput: number;
  outputThroughput: number;
  cost: { total: number | null; input: number | null; output: number | null };
  tpPerMw: number;
  inputTpPerMw: number;
  outputTpPerMw: number;
  concurrency: number;
  cacheHitRate: number | null;
  inputTokenShare: number | null;
  clamped: boolean;
  clampedAbove: boolean;
  clampedBelow: boolean;
  nearest: {
    below: NearestPoint | null;
    above: NearestPoint | null;
  };
  fleet?: FleetStats | null;
}

interface NearestPoint {
  interactivity: number;
  throughput: number;
  concurrency: number;
}

interface FleetStats {
  chips: number;
  totalTokPerSec: number;
  concurrentUsers: number;
  costPerHour: number;
  costPerMonth: number;
}

const toNearest = (point: GPUDataPoint | undefined): NearestPoint | null =>
  point
    ? {
        interactivity: point.interactivity,
        throughput: point.throughput,
        concurrency: point.concurrency,
      }
    : null;

/**
 * `nearestPoints` is ordered by the *input* axis: one edge point when clamped,
 * otherwise the bracketing pair. Split it into below/above on that axis.
 */
function nearestOf(result: InterpolatedResult): HardwareResult['nearest'] {
  const [first, second] = result.nearestPoints;
  if (result.nearestPoints.length === 1) {
    return result.clampedAbove
      ? { below: toNearest(first), above: null }
      : result.clampedBelow
        ? { below: null, above: toNearest(first) }
        : { below: toNearest(first), above: toNearest(first) };
  }
  return { below: toNearest(first), above: toNearest(second) };
}

export function GET(request: NextRequest): Promise<Response> {
  return runViewsRoute('calculator', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['calculator']);
    const search = request.nextUrl.searchParams;

    const model = resolveModelParam(search.get('model'));
    const drafter = parseDrafterParam(model.displayName, search.get('engine'));
    const drafterVariant = resolveDrafterVariant(model.displayName, drafter);
    const onDrafterGraph = (row: BenchmarkRow) =>
      rowInDrafterVariant(drafterVariant, row.spec_method, row.framework);
    const scenario = await resolveScenarioParam(search, model.dbModelKeys);
    const requestedPrecisions = parsePrecisionsParam(search.get('precisions'));
    const target = parseNumberParam(search.get('target'), 'target', CALCULATOR_DEFAULT_TARGET, {
      min: 0,
    });
    if (target <= 0) {
      throw new ViewsApiParamError('target', `Invalid target: ${target} (must be > 0)`);
    }
    const modeParam = parseEnumParam(
      search.get('mode'),
      'mode',
      CALCULATOR_MODE_VALUES,
      'interactivity-to-throughput',
    );
    const mode = CALCULATOR_MODE_TO_INTERNAL[modeParam];
    const costProvider = parseCostProviderParam(search.get('costProvider'));
    const costType = parseCostTypeParam(search.get('costType'));
    const percentile = parseEnumParam(
      search.get('percentile'),
      'percentile',
      CALCULATOR_PERCENTILE_VALUES,
      Percentile.P90,
    );
    const mwRaw = search.get('mw');
    const mw = mwRaw === null || mwRaw === '' ? undefined : parseNumberParam(mwRaw, 'mw', 0);
    if (mw !== undefined && mw <= 0) {
      throw new ViewsApiParamError('mw', `Invalid mw: ${mw} (must be > 0)`);
    }
    const costcapRaw = search.get('costcap');
    const costcap =
      costcapRaw === null || costcapRaw === ''
        ? undefined
        : parseNumberParam(costcapRaw, 'costcap', 0);
    if (costcap !== undefined && costcap <= 0) {
      throw new ViewsApiParamError('costcap', `Invalid costcap: ${costcap} (must be > 0)`);
    }
    const date = parseDateParam(search.get('date'), 'date');
    const runId = parseRunIdParam(search.get('runId'));
    const gpus = parseFreeListParam(search.get('gpus'));
    const tcoBasis = parseTcoBasisParam(search.get('tcoBasis'));
    const chipBasis = parseChipBasisParam(search.get('chipBasis'));
    const hideSkuAboveConfigLimit = parseBoolParam(
      search.get('hideSkuAboveConfigLimit'),
      'hideSkuAboveConfigLimit',
      true,
    );
    const format = parseFormatParam(search.get('format'));

    const modelRows = await calculatorRows([...model.dbModelKeys], scenario, date, runId);
    const rows = modelRows.filter(onDrafterGraph);

    const allOverlayRows = await unofficialRows(request);
    const overlayRows = allOverlayRows.filter(onDrafterGraph);
    const precisions = resolveRowPrecisions(
      rows,
      model.displayName as Model,
      scenario,
      requestedPrecisions,
      overlayRows,
    );
    const multiPrecision = precisions.length > 1;

    // Same group identity as the dashboard's official path in
    // `useThroughputData`: one bar per hwKey, split per precision only when the
    // effective selection spans more than one.
    const { grouped, groupMeta, hwConfigMap } = buildGpuGroups<GroupMeta>(
      [...rows, ...overlayRows],
      {
        sequence: scenario,
        precisions,
        percentile,
        tokenType: costType,
        tcoBasis,
        chipBasis,
        classify: (hwKey, row) => {
          const prefix = overlayRows.includes(row) ? `${row.run_url}|` : '';
          return multiPrecision
            ? {
                key: `${prefix}${hwKey}__${row.precision}`,
                meta: { hwKey, precision: row.precision },
              }
            : { key: `${prefix}${hwKey}`, meta: { hwKey } };
        },
      },
    );

    const labelOf = (hwKey: string): string => {
      const config = hwConfigMap[hwKey] ?? getHardwareConfig(hwKey, model.displayName);
      return config ? getDisplayLabel(config) : hwKey;
    };

    const hardware: HardwareResult[] = [];
    for (const [groupKey, points] of Object.entries(grouped)) {
      const meta = groupMeta[groupKey];
      if (!matchesHardware(meta.hwKey, gpus)) continue;
      const result = interpolateForGPU(points, target, mode, costProvider);
      if (!result || result.value <= 0 || (hideSkuAboveConfigLimit && result.clampedAbove))
        continue;

      const point = operatingPoint(result, target, mode);
      // Same sizing call the dashboard makes (CostTargetPanel/FleetLifecycle):
      // chips from the power budget, streams from the measured mix.
      const fleet =
        mw === undefined
          ? undefined
          : computeFleetStatsForResult(
              result,
              point.interactivity,
              point.totalThroughput,
              meta.hwKey,
              mw,
              { costProvider, costType, tcoBasis },
            );

      hardware.push({
        source: groupKey.includes('|') ? groupKey.split('|')[0] : 'official',
        hwKey: meta.hwKey,
        resultKey: groupKey,
        precision: meta.precision ?? (multiPrecision ? null : (points[0]?.precision ?? null)),
        label: labelOf(meta.hwKey),
        value: result.value,
        inputThroughput: result.inputTputValue,
        outputThroughput: result.outputTputValue,
        // A cost of 0 has no published rate or no throughput behind it: unavailable, never $0.
        cost: {
          total: result.cost > 0 ? result.cost : null,
          input: result.costInput > 0 ? result.costInput : null,
          output: result.costOutput > 0 ? result.costOutput : null,
        },
        tpPerMw: result.tpPerMw,
        inputTpPerMw: result.inputTpPerMw,
        outputTpPerMw: result.outputTpPerMw,
        concurrency: result.concurrency,
        cacheHitRate: result.cacheHitRate ?? null,
        inputTokenShare: result.inputTokenShare ?? null,
        clamped: Boolean(result.clamped),
        clampedAbove: Boolean(result.clampedAbove),
        clampedBelow: Boolean(result.clampedBelow),
        nearest: nearestOf(result),
        ...(mw === undefined ? {} : { fleet }),
      });
    }
    hardware.sort((a, b) => b.value - a.value);

    // Cost-cap table (mirrors CostTargetPanel): the highest interactivity each
    // config can serve without exceeding the cap, and its operating point there.
    let costCapResults: CostCapRow[] | undefined;
    if (costcap !== undefined) {
      costCapResults = [];
      for (const [groupKey, groupPoints] of Object.entries(grouped)) {
        const meta = groupMeta[groupKey];
        if (!matchesHardware(meta.hwKey, gpus)) continue;
        const points = costCapPoints(groupPoints, costcap, costProvider, costType);
        const maxIv = maxInteractivityAtCost(points, costcap, costProvider, costType);
        if (maxIv === null) {
          costCapResults.push({
            hwKey: meta.hwKey,
            resultKey: groupKey,
            label: labelOf(meta.hwKey),
            maxInteractivity: null,
            throughput: null,
            concurrentUsers: null,
          });
          continue;
        }
        const atIv = interpolateForGPU(points, maxIv, 'interactivity_to_throughput', costProvider);
        if (!atIv) continue;
        let concurrentUsers: number | null = null;
        if (mw !== undefined) {
          // Cost-cap rows interpolate forward at maxIv, so the total throughput
          // is the interpolation's own value — same as CostTargetPanel.
          const stats = computeFleetStatsForResult(atIv, maxIv, atIv.value, meta.hwKey, mw, {
            costProvider,
            costType,
            tcoBasis,
          });
          concurrentUsers = stats?.concurrentUsers ?? null;
        }
        costCapResults.push({
          hwKey: meta.hwKey,
          resultKey: groupKey,
          label: labelOf(meta.hwKey),
          maxInteractivity: maxIv,
          throughput: getThroughputForType(atIv, costType),
          concurrentUsers,
        });
      }
      costCapResults.sort(
        (a, b) => (b.maxInteractivity ?? -Infinity) - (a.maxInteractivity ?? -Infinity),
      );
    }

    // Latest run date in the fetched rows — a stable, cache-friendly timestamp.
    const generatedAt = rows.reduce<string | null>(
      (latest, row) => (latest === null || row.date > latest ? row.date : latest),
      null,
    );

    const resolvedParams = {
      model: model.displayName,
      engine: drafter,
      scenario,
      sequence: scenario,
      precisions,
      target,
      mode: modeParam,
      costProvider,
      costType,
      percentile,
      tcoBasis,
      chipBasis,
      hideSkuAboveConfigLimit,
      ...(mw === undefined ? {} : { mw }),
      ...(costcap === undefined ? {} : { costcap }),
      ...(date ? { date } : {}),
      ...(runId ? { runId } : {}),
      gpus,
      format,
      unofficialrun: search.get('unofficialrun') ?? null,
    };

    if (format === 'csv') {
      return csvResponse(
        hardware.map((entry) => ({
          hwKey: entry.hwKey,
          source: entry.source,
          resultKey: entry.resultKey,
          precision: entry.precision ?? '',
          label: entry.label,
          value: entry.value,
          inputThroughput: entry.inputThroughput,
          outputThroughput: entry.outputThroughput,
          costTotal: entry.cost.total ?? '',
          costInput: entry.cost.input ?? '',
          costOutput: entry.cost.output ?? '',
          tpPerMw: entry.tpPerMw,
          concurrency: entry.concurrency,
          clamped: entry.clamped,
          clampedAbove: entry.clampedAbove,
          clampedBelow: entry.clampedBelow,
          ...(mw === undefined
            ? {}
            : {
                fleetChips: entry.fleet?.chips ?? '',
                fleetTotalTokPerSec: entry.fleet?.totalTokPerSec ?? '',
                fleetConcurrentUsers: entry.fleet?.concurrentUsers ?? '',
                fleetCostPerHour: entry.fleet?.costPerHour ?? '',
                fleetCostPerMonth: entry.fleet?.costPerMonth ?? '',
              }),
        })),
      );
    }

    return cachedJson(request, {
      view: 'calculator',
      apiVersion: 'v1',
      generatedAt,
      params: resolvedParams,
      hardware,
      ...(costCapResults ? { costCap: costCapResults } : {}),
      count: hardware.length,
    });
  });
}

interface CostCapRow {
  hwKey: string;
  resultKey: string;
  label: string;
  maxInteractivity: number | null;
  throughput: number | null;
  concurrentUsers: number | null;
}

function computeFleetStatsForResult(
  result: InterpolatedResult,
  interactivity: number,
  totalThroughput: number,
  hwKey: string,
  mw: number,
  options: { costProvider: CostProvider; costType: CostType; tcoBasis: TcoBasis },
): FleetStats | null {
  // Specs come from the base chip like the dashboard's fleet sizing does.
  const stats = sizeFleetForResult(result, {
    mw,
    specs: getGpuSpecs(hwKey, options.tcoBasis),
    costProvider: options.costProvider,
    costType: options.costType,
    interactivity,
    totalThroughput,
  });
  if (!stats) return null;
  return {
    chips: stats.gpus,
    totalTokPerSec: stats.fleetTokPerSec,
    concurrentUsers: stats.concurrentUsers,
    costPerHour: stats.costPerHour,
    costPerMonth: stats.costPerMonth,
  };
}
