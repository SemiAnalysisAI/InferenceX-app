import { getComparableTpPerMwForType } from '@/components/calculator/power-ranking';
import { resolveRowPrecisions } from '@/components/calculator/throughput-data';
import {
  validateParams as validateViewParams,
  matchesHardware,
  parseCostProviderParam,
  parseCostTypeParam,
  parseEnumParam,
  parseFormatParam,
  parseFreeListParam,
  parseNumberParam,
  parsePrecisionsParam,
  parseTcoBasisParam,
  resolveModelParam,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { CALCULATOR_PERCENTILE_VALUES, parseDrafterParam } from '@/lib/views-api/source';
import type { NextRequest } from 'next/server';

import {
  getModelReleaseDate,
  resolveDrafterVariant,
  rowInDrafterVariant,
  scenarioToIslOsl,
} from '@semianalysisai/inferencex-constants';
import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import { sizeChipFleets } from '@/components/calculator/fleet';
import {
  breakEvenPriceMultiple,
  configSuffix,
  hardwareLabel,
} from '@/components/calculator/fleet-config';
import {
  bestSoFarProgression,
  groupHistoryByHwKeyAndDate,
  mergeProgressionsByChip,
  selectBestFromGroups,
  type ProgressionStep,
  type SelectBestOptions,
} from '@/components/calculator/historical-best';
import {
  availabilityFromInterrupts,
  breakEvenPricePerMTok,
  computeLifecycle,
  effectiveTokPerSec,
  LIFECYCLE_DEFAULTS,
  LIFECYCLE_METRICS,
  metricValue,
  MS_PER_MONTH,
  type LifecycleAssumptions,
} from '@/components/calculator/lifecycle';

import type { InterpolatedResult } from '@/components/calculator/types';
import { cachedJson } from '@/lib/cache/api-cache';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import {
  getCachedAgenticBenchmarkHistory,
  getCachedBenchmarkHistory,
} from '@/lib/benchmarks/benchmark-query-cache.server';
import { getGpuSpecs, getHardwareConfig } from '@/lib/catalog/constants';
import { Percentile, Scenario, type Model } from '@/lib/catalog/data-mappings';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { getDisplayLabel } from '@/lib/shared/utils';
import { csvResponse } from '@/lib/views-api/csv';
import { resolveScenarioParam } from '@/lib/views-api/default-scenario.server';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';

export const dynamic = 'force-dynamic';

/**
 * Fixed internals, matching the dashboard context the Fleet Lifecycle page runs
 * under (`FleetLifecycle.tsx` + `LIFECYCLE_DEFAULTS`): the fleet is sized at the
 * default 35 tok/s/user target on H100-rental pricing over total tokens, and a
 * price that is not given keeps the published 4x output:input ratio.
 */
const OUTPUT_PRICE_MULTIPLE = LIFECYCLE_DEFAULTS.outputPriceMultiple;

/**
 * Same history rows the dashboard's `useHistoricalBest` consumes, through the
 * cache slots `/api/v1/benchmarks/history` owns. Fixed sequences are trimmed to
 * the calculator allowlist after the cache; agentic history has no ISL/OSL to
 * key on and no sequence to trim by, so it comes back whole.
 */
async function fleetHistoryRows(modelKeys: string[], scenario: Scenario): Promise<BenchmarkRow[]> {
  if (FIXTURES_MODE) return loadFixture<BenchmarkRow[]>('benchmarks-history');
  const islOsl = scenarioToIslOsl(scenario);
  if (!islOsl) return getCachedAgenticBenchmarkHistory(modelKeys);
  return toCalculatorBenchmarkRows(
    await getCachedBenchmarkHistory(modelKeys, islOsl.isl, islOsl.osl),
    scenario,
  );
}

export function GET(request: NextRequest): Promise<Response> {
  return runViewsRoute('fleet', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['fleet']);
    const search = request.nextUrl.searchParams;

    const model = resolveModelParam(search.get('model'));
    const engine = parseDrafterParam(model.displayName, search.get('engine'));
    const scenario = await resolveScenarioParam(search, model.dbModelKeys);
    const requestedPrecisions = parsePrecisionsParam(search.get('precisions'));
    const mwRaw = search.get('mw');
    if (mwRaw === null || mwRaw === '') {
      throw new ViewsApiParamError('mw', 'mw is required (facility power budget in MW, > 0)');
    }
    const mw = parseNumberParam(mwRaw, 'mw', 0);
    if (mw <= 0) {
      throw new ViewsApiParamError('mw', `Invalid mw: ${mw} (must be > 0)`);
    }
    const priceRaw = search.get('price');
    const price =
      priceRaw === null || priceRaw === ''
        ? undefined
        : parseNumberParam(priceRaw, 'price', 0, { min: 0 });
    const opriceRaw = search.get('oprice');
    const oprice =
      opriceRaw === null || opriceRaw === ''
        ? undefined
        : parseNumberParam(opriceRaw, 'oprice', 0, { min: 0 });
    const ramp = parseNumberParam(search.get('ramp'), 'ramp', LIFECYCLE_DEFAULTS.rampMonths, {
      min: 0,
    });
    const cache = parseNumberParam(
      search.get('cache'),
      'cache',
      LIFECYCLE_DEFAULTS.cachedInputPct,
      {
        min: 0,
        max: 100,
      },
    );
    const mtbi = parseNumberParam(search.get('mtbi'), 'mtbi', LIFECYCLE_DEFAULTS.mtbiDays, {
      min: 0,
    });
    const recovery = parseNumberParam(
      search.get('recovery'),
      'recovery',
      LIFECYCLE_DEFAULTS.recoveryHours,
      { min: 0 },
    );
    const horizonRaw = search.get('horizon');
    const horizonParam =
      horizonRaw === null || horizonRaw === ''
        ? undefined
        : parseNumberParam(horizonRaw, 'horizon', 0);
    if (horizonParam !== undefined && horizonParam <= 0) {
      throw new ViewsApiParamError('horizon', `Invalid horizon: ${horizonParam} (must be > 0)`);
    }
    const metric = parseEnumParam(search.get('metric'), 'metric', LIFECYCLE_METRICS, 'margin');
    const percentile = parseEnumParam(
      search.get('percentile'),
      'percentile',
      CALCULATOR_PERCENTILE_VALUES,
      Percentile.P90,
    );
    const gpus = parseFreeListParam(search.get('gpus'));
    const format = parseFormatParam(search.get('format'));
    const target = parseNumberParam(search.get('target'), 'target', 35, { min: 0.001 });
    const costProvider = parseCostProviderParam(search.get('costProvider'));
    const costType = parseCostTypeParam(search.get('costType'));
    const tcoBasis = parseTcoBasisParam(search.get('tcoBasis'));

    // Same engine graph as the dashboard's Fleet Lifecycle (`useHistoricalBest`).
    const variant = resolveDrafterVariant(model.displayName, engine);
    const modelRows = await fleetHistoryRows([...model.dbModelKeys], scenario);
    const rows = modelRows.filter((row) =>
      rowInDrafterVariant(variant, row.spec_method, row.framework),
    );

    const precisions = resolveRowPrecisions(
      rows,
      model.displayName as Model,
      scenario,
      requestedPrecisions,
    );

    // Stage one/two of `useHistoricalBest`: per-(hwKey, date) frontiers, then each
    // hwKey's best-so-far staircase at the target. The rank accessor is
    // `getComparableTpPerMwForType(result, 'total')`, which for the fixed 'total'
    // basis is exactly `result.tpPerMw` — inlined here because that accessor
    // lives in a 'use client' d3 module.
    const groups = groupHistoryByHwKeyAndDate({
      rows,
      sequence: scenario,
      precisions,
      percentile,
      tokenType: costType,
      tcoBasis,
    });
    const bestOptions: SelectBestOptions = {
      targetValue: target,
      mode: 'interactivity_to_throughput',
      costProvider,
      rank: (result: InterpolatedResult) => getComparableTpPerMwForType(result, costType),
    };
    const progressions = bestSoFarProgression(groups, bestOptions).filter((progression) =>
      matchesHardware(progression.hwKey, gpus),
    );
    const hardwareConfig = Object.fromEntries(
      [...groups.byHwKey.keys()].flatMap((hwKey) => {
        const config = getHardwareConfig(hwKey, model.displayName);
        return config ? [[hwKey, config]] : [];
      }),
    );
    const labelled = (hwKey: string) => ({ hwKey, label: hardwareLabel(hwKey, hardwareConfig) });
    const unmeasured = selectBestFromGroups(groups, bestOptions)
      .unmeasured.filter((entry) => matchesHardware(entry.hwKey, gpus))
      .map(({ hwKey, ...range }) => ({ ...labelled(hwKey), ...range }));
    const chips = mergeProgressionsByChip(progressions);

    // Month 0 = the model's release date, so every chip's line starts where the
    // market did; models without one anchor at their earliest measured sweep.
    const releaseDate = getModelReleaseDate(model.displayName);
    let anchorDate: string | null = releaseDate;
    if (!anchorDate) {
      for (const chip of chips) {
        const first = chip.steps[0]?.date;
        if (first && (anchorDate === null || first < anchorDate)) anchorDate = first;
      }
    }
    const anchorMs = anchorDate ? Date.parse(`${anchorDate}T00:00:00Z`) : Number.NaN;

    // A cached input token sells for a tenth of a fresh one; only agentic traces
    // measure a cached fraction for the discount to apply to.
    const isAgentic = scenario === Scenario.AgenticTraces;
    const cacheReadRatio = isAgentic ? Math.min(1, cache / 100) : 1;

    const { fleets, unplottable, unpriced } = sizeChipFleets(chips, {
      mw,
      specsFor: (baseGpu) => getGpuSpecs(baseGpu, tcoBasis),
      costProvider,
      costType,
      interactivity: target,
      anchorMs,
      cacheReadRatio,
    });

    const layoutWithheld = withholdsLayout(model.displayName);
    const describeStep = (step: ProgressionStep, baseGpu: string) => {
      const hwKey = step.result.hwKey ?? baseGpu;
      const point = step.result.nearestPoints[0];
      const software = configSuffix(hwKey, baseGpu, hardwareConfig);
      return {
        date: step.date,
        month: (Date.parse(`${step.date}T00:00:00Z`) - anchorMs) / MS_PER_MONTH,
        hwKey,
        config: software === '—' ? null : software,
        precision: point?.precision ?? null,
        disagg: layoutWithheld ? null : (point?.disagg ?? null),
        concurrency: step.result.concurrency > 0 ? step.result.concurrency : null,
        tpPerMw: step.rankValue,
        factorOverFirst: step.factorOverFirst,
        runUrls: step.runUrls,
      };
    };

    const availability = availabilityFromInterrupts(mtbi, recovery);

    const breakEvenMultiple = breakEvenPriceMultiple(price ?? null, oprice ?? null);

    // Competitive floor: the cheapest fleet's break-even at its latest config,
    // interrupts included — the price the default seeds sit on.
    const breakEvenOf = (fleet: (typeof fleets)[number]): number | null => {
      const latest = fleet.steps.at(-1);
      if (!latest) return null;
      return breakEvenPricePerMTok(
        fleet.costPerHour,
        effectiveTokPerSec(
          latest.billableInputTokPerSec,
          latest.outputTokPerSec,
          breakEvenMultiple,
        ),
        availability,
      );
    };
    let breakEven: number | null = null;
    for (const fleet of fleets) {
      const value = breakEvenOf(fleet);
      if (value !== null && (breakEven === null || value < breakEven)) breakEven = value;
    }

    // Price seeding mirrors the dashboard: give one price and the other derives
    // through the fixed 4x multiple; give neither and both seed from break-even.
    const inputPrice =
      price ?? (oprice === undefined ? (breakEven ?? 0) : oprice / OUTPUT_PRICE_MULTIPLE);
    const outputPrice =
      oprice ??
      (price === undefined
        ? (breakEven ?? 0) * OUTPUT_PRICE_MULTIPLE
        : price * OUTPUT_PRICE_MULTIPLE);

    // Horizon default: a short tail past the last measured sweep so the final
    // step is readable — `max(1, ceil(measuredMonths + 2))`, like the page.
    let measuredMonths: number | null = null;
    if (Number.isFinite(anchorMs)) {
      let latest = -Infinity;
      for (const fleet of fleets) {
        const last = fleet.chip.steps.at(-1)?.date;
        if (!last) continue;
        latest = Math.max(latest, (Date.parse(`${last}T00:00:00Z`) - anchorMs) / MS_PER_MONTH);
      }
      if (Number.isFinite(latest)) measuredMonths = latest;
    }
    const horizonMonths =
      horizonParam ?? (measuredMonths === null ? 1 : Math.max(1, Math.ceil(measuredMonths + 2)));

    const assumptions: LifecycleAssumptions = {
      mtbiDays: mtbi,
      recoveryHours: recovery,
      inputPricePerMTok: inputPrice,
      outputPricePerMTok: outputPrice,
      rampMonths: ramp,
    };

    const series = fleets.flatMap((fleet) => {
      const lifecycle = computeLifecycle({
        steps: fleet.steps,
        costPerHour: fleet.costPerHour,
        provisionedMw: fleet.provisionedMw,
        horizonMonths,
        assumptions,
      });
      if (!lifecycle) return [];
      const steps = fleet.chip.steps.map((step) => describeStep(step, fleet.chip.baseGpu));
      const now = steps.at(-1)!;
      const baseConfig = getHardwareConfig(fleet.chip.baseGpu, model.displayName);
      return [
        {
          hwKey: fleet.chip.key,
          label: baseConfig ? getDisplayLabel(baseConfig) : fleet.chip.baseGpu,
          hwKeysUsed: fleet.chip.hwKeysUsed,
          disagg: layoutWithheld ? null : fleet.chip.disagg,
          configNow: now.config,
          tpPerMw: now.tpPerMw,
          steps,
          gpus: fleet.gpus,
          provisionedMw: fleet.provisionedMw,
          costPerHour: fleet.costPerHour,
          concurrentUsersNow: fleet.concurrentUsersNow,
          availability: lifecycle.availability,
          breakEvenPricePerMTok: breakEvenOf(fleet),
          improvementFactor: lifecycle.improvementFactor,
          improvementCount: lifecycle.improvementCount,
          paybackMonth: lifecycle.paybackMonth,
          lifetimeMargin: lifecycle.lifetimeMargin,
          revenuePerDay: lifecycle.revenuePerDay,
          costPerDay: lifecycle.costPerDay,
          marginPerDay: lifecycle.marginPerDay,
          startMonth: lifecycle.startMonth,
          endMonth: lifecycle.endMonth,
          rampEndMonth: lifecycle.rampEndMonth,
          points: lifecycle.points.map((point) => ({
            month: point.month,
            value: metricValue(point, metric),
            revenue: point.revenue,
            cost: point.cost,
            margin: point.margin,
            revenuePerMw: point.revenuePerMw,
            marginPerMw: point.marginPerMw,
            cumulative: point.cumulative,
            cumulativeRevenue: point.cumulativeRevenue,
            isStep: point.isStep,
            isRamp: point.isRamp,
          })),
        },
      ];
    });

    // Latest run date in the fetched rows — a stable, cache-friendly timestamp.
    const generatedAt = rows.reduce<string | null>(
      (latest, row) => (latest === null || (row.date && row.date > latest) ? row.date : latest),
      null,
    );

    const resolvedParams = {
      model: model.displayName,
      engine,
      scenario,
      sequence: scenario,
      precisions,
      mw,
      price: inputPrice,
      oprice: outputPrice,
      ramp,
      cache,
      mtbi,
      recovery,
      horizon: horizonMonths,
      metric,
      percentile,
      gpus,
      format,
    };

    if (format === 'csv') {
      return csvResponse(
        series.flatMap((entry) =>
          entry.points.map((point) => ({
            hwKey: entry.hwKey,
            label: entry.label,
            month: point.month,
            value: point.value,
            revenue: point.revenue,
            cost: point.cost,
            margin: point.margin,
            revenuePerMw: point.revenuePerMw,
            marginPerMw: point.marginPerMw,
            cumulative: point.cumulative,
            cumulativeRevenue: point.cumulativeRevenue,
            isStep: point.isStep,
            isRamp: point.isRamp,
          })),
        ),
      );
    }

    return cachedJson(request, {
      view: 'fleet',
      apiVersion: 'v1',
      generatedAt,
      params: resolvedParams,
      assumptions: {
        target,
        costProvider,
        costType,
        tcoBasis,
        mtbiDays: mtbi,
        recoveryHours: recovery,
        inputPricePerMTok: inputPrice,
        outputPricePerMTok: outputPrice,
        outputPriceMultiple: breakEvenMultiple,
        rampMonths: ramp,
        cachedInputPct: cache,
        cacheReadRatio,
        availability,
        breakEvenPricePerMTok: breakEven,
        anchorDate,
        horizonMonths,
      },
      series,
      count: series.length,
      unmeasured,
      unplottable: unplottable.map(labelled),
      unpriced: unpriced.map(labelled),
    });
  });
}
