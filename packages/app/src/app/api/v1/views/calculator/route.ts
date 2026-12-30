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

import { operatingPoint, sizeFleetForResult } from '@/components/calculator/fleet';
import {
  costCapPoints,
  interpolateForGPU,
  maxInteractivityAtCost,
  measuredInteractivityRange,
} from '@/components/calculator/interpolation';
import { hidesPointParallelism, pointParallelismLabel } from '@/components/calculator/point-layout';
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
import { runIdFromUrl } from '@/lib/benchmarks/run-url';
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
  theoreticalCacheHitRate: number | null;
  inputTokenShare: number | null;
  date: string | null;
  runId: number | null;
  runUrl: string | null;
  parallelism: string | null;
  disagg: boolean | null;
  clamped: boolean;
  clampedAbove: boolean;
  clampedBelow: boolean;
  nearest: {
    below: NearestPoint | null;
    above: NearestPoint | null;
  };
  fleet?: FleetStats | null;
}

interface PointSource {
  date: string | null;
  runId: number | null;
  runUrl: string | null;
  parallelism: string | null;
  disagg: boolean | null;
}

interface NearestPoint extends PointSource {
  interactivity: number;
  throughput: number;
  concurrency: number;
  precision: string | null;
  theoreticalCacheHitRate: number | null;
}

interface FleetStats {
  chips: number;
  totalTokPerSec: number;
  concurrentUsers: number;
  costPerHour: number;
  costPerMonth: number;
}

function pointSource(point: GPUDataPoint | undefined, hwKey: string): PointSource {
  const row = point?.sourceRow;
  const parallelism = pointParallelismLabel(point, hwKey, 'True');
  return {
    date: row?.date ?? null,
    runId: runIdFromUrl(row?.run_url) ?? null,
    runUrl: row?.run_url ?? null,
    parallelism: parallelism === '—' ? null : parallelism,
    disagg: hidesPointParallelism(point, hwKey) ? null : (point?.disagg ?? null),
  };
}

const toNearest = (point: GPUDataPoint | undefined, hwKey: string): NearestPoint | null =>
  point
    ? {
        interactivity: point.interactivity,
        throughput: point.throughput,
        concurrency: point.concurrency,
        precision: point.precision ?? null,
        theoreticalCacheHitRate: point.theoreticalCacheHitRate ?? null,
        ...pointSource(point, hwKey),
      }
    : null;

/**
 * `nearestPoints` is ordered by the *input* axis: one point at the frontier's edge,
 * otherwise the bracketing pair. Split it into below/above on that axis.
 */
function nearestOf(
  result: InterpolatedResult,
  target: number,
  mode: CalculatorMode,
  hwKey: string,
): HardwareResult['nearest'] {
  const [first, second] = result.nearestPoints;
  if (second) return { below: toNearest(first, hwKey), above: toNearest(second, hwKey) };
  const at = mode === 'interactivity_to_throughput' ? first.interactivity : first.throughput;
  return {
    below: at <= target ? toNearest(first, hwKey) : null,
    above: at >= target ? toNearest(first, hwKey) : null,
  };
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
    const table = parseEnumParam(search.get('table'), 'table', ['hardware', 'costCap'], 'hardware');
    if (table === 'costCap' && (format !== 'csv' || costcap === undefined)) {
      throw new ViewsApiParamError('table', 'table=costCap requires format=csv and costcap');
    }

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

    const identityOf = (groupKey: string) => {
      const meta = groupMeta[groupKey];
      return {
        source: groupKey.includes('|') ? groupKey.split('|')[0] : 'official',
        hwKey: meta.hwKey,
        resultKey: groupKey,
        precision:
          meta.precision ?? (multiPrecision ? null : (grouped[groupKey][0]?.precision ?? null)),
      };
    };

    // The dashboard's slider span: every plotted configuration, before the gpus filter.
    const interactivityRange = measuredInteractivityRange(Object.values(grouped).flat());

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
        ...identityOf(groupKey),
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
        theoreticalCacheHitRate: result.theoreticalCacheHitRate ?? null,
        inputTokenShare: result.inputTokenShare ?? null,
        ...pointSource(result.nearestPoints[0], meta.hwKey),
        clamped: Boolean(result.clamped),
        clampedAbove: Boolean(result.clampedAbove),
        clampedBelow: Boolean(result.clampedBelow),
        nearest: nearestOf(result, target, mode, meta.hwKey),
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
            ...identityOf(groupKey),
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
          ...identityOf(groupKey),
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
      if (table === 'costCap')
        return csvResponse((costCapResults ?? []).map((row) => ({ ...row })));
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
          cacheHitRate: entry.cacheHitRate,
          theoreticalCacheHitRate: entry.theoreticalCacheHitRate,
          inputTokenShare: entry.inputTokenShare,
          date: entry.date,
          runId: entry.runId,
          runUrl: entry.runUrl,
          parallelism: entry.parallelism,
          disagg: entry.disagg,
        })),
      );
    }

    return cachedJson(request, {
      view: 'calculator',
      apiVersion: 'v1',
      generatedAt,
      params: resolvedParams,
      interactivityRange,
      hardware,
      ...(costCapResults ? { costCap: costCapResults } : {}),
      count: hardware.length,
    });
  });
}

interface CostCapRow {
  source: string;
  hwKey: string;
  resultKey: string;
  precision: string | null;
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
