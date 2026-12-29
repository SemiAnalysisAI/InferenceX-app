import { NORMALIZED_TOKEN_REVENUE_PRICING } from '@/components/inference/token-revenue';
import { fetchOpenRouterPricing } from '@/lib/calculator/openrouter-pricing.server';
import {
  getModelDefaultPrecisions,
  getOpenRouterModelId,
  type Model,
  Scenario,
} from '@/lib/catalog/data-mappings';
import {
  validateParams as validateViewParams,
  matchesHardware,
  parseDateParam,
  parseDeploymentParam,
  parseEnumParam,
  parseFormatParam,
  parseFrameworkFamiliesParam,
  parseFreeListParam,
  parseMetricParam,
  parseNumberParam,
  parsePrecisionsParam,
  parseTcoBasisParam,
  parseChipBasisParam,
  parseVendorsParam,
  resolveModelParam,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import type { NextRequest } from 'next/server';

import {
  resolveDrafterVariant,
  rowInDrafterVariant,
  rowToScenario,
  scenarioToIslOsl,
  vendorDisplayName,
} from '@semianalysisai/inferencex-constants';
import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';

import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import {
  buildTrendLines,
  groupTrendRowsByDate,
  historicalInteractivityAxis,
  trendMetricDependencies,
} from '@/components/inference/hooks/interpolated-trend-core';
import {
  ACTIVE_TOKEN_ENERGY_CONFIG_KEY,
  isQueryPercentileConfigKey,
  METRIC_REGISTRY,
  resolveMetricConfigKey,
  type MetricKey,
} from '@/components/inference/metric-registry';
import type { YAxisMetricKey } from '@/components/inference/types';
import { pointDeploymentMode, pointVendor } from '@/components/inference/utils/quickFilters';
import { cachedJson } from '@/lib/cache/api-cache';
import {
  getCachedAgenticBenchmarkHistory,
  getCachedBenchmarkHistory,
} from '@/lib/benchmarks/benchmark-query-cache.server';
import { benchmarkCurveDate } from '@/lib/benchmarks/benchmark-run-selection';
import { rowToAggDataEntry } from '@/lib/benchmarks/benchmark-transform';
import { getHardwareKey } from '@/lib/charts/chart-utils';

import {
  countCurvesByPrecision,
  resolveEffectivePrecisions,
} from '@/lib/benchmarks/default-precisions';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { csvResponse } from '@/lib/views-api/csv';
import { resolveScenarioParam } from '@/lib/views-api/default-scenario.server';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import { hardwareLegendLabel } from '@/lib/views-api/legend';
import { getHardwareConfig } from '@/lib/catalog/constants';
import {
  buildFrontierHistory,
  comparisonBuckets,
  frontierAreas,
  frontierChapters,
  frontierHistoryToCsv,
  frontierRegressions,
  FRONTIER_COMPARISON_BUCKETS,
  leadMargins,
  averageSoftwareGain,
  commonSoftwareGainRate,
  GAIN_RATE_WINDOWS,
  softwareGainRates,
  softwareGainByInteractivity,
  softwareGains,
  territoryShares,
  vendorsAtOtherPrecisions,
} from '@/components/trends/frontier-history-core';
import { GET as getWorkflowInfo } from '@/app/api/v1/workflow-info/route';
import { parseDrafterParam, readResponse, sourceRequest } from '@/lib/views-api/source';
import type { WorkflowInfoResponse } from '@/lib/api/api';
import {
  buildImprovementWaterfall,
  matchingChanges,
  pullRequestLinks,
} from '@/components/inference/utils/improvement-waterfall';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/views/historical
 *
 * Interpolated historical trend lines — the Historical Trends dashboard's
 * math, run server-side: for every benchmark snapshot date, the selected
 * metric is interpolated at a target interactivity per hardware config, then
 * assembled into date-sorted lines (shared `interpolated-trend-core`).
 *
 * Query params: model (required), sequence (default from `resolveScenarioParam`), metric (default
 * tokensPerDollarN), target (tok/s/user interactivity, default 35), precisions
 * (default: model and scenario defaults, then curve counts), gpus, vendors, frameworks,
 * deployment, start, end (YYYY-MM-DD snapshot-date bounds), format (json|csv).
 *
 * Like the dashboard, lines extend to the current UTC date unless extendToDate
 * is provided. Synthetic extension points carry `synthetic: true` and do not
 * represent additional measurements.
 */

const DEFAULT_TARGET_INTERACTIVITY = 35;

export function GET(request: NextRequest) {
  return runViewsRoute('historical', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['historical']);
    const search = request.nextUrl.searchParams;

    const { displayName, dbModelKeys } = resolveModelParam(search.get('model'));
    const engine = parseDrafterParam(displayName, search.get('engine'));
    const scenario = await resolveScenarioParam(search, dbModelKeys);
    const metricConfigKey = parseMetricParam(search.get('metric'));
    // Each point's cached share is Measured or Assumed; a trend value blends points, so it could
    // not say which. The per-point metric stays on the inference view.
    if (metricConfigKey === ACTIVE_TOKEN_ENERGY_CONFIG_KEY) {
      throw new ViewsApiParamError(
        'metric',
        'measuredJPerActiveToken is reported per point only; use /api/v1/views/inference',
      );
    }
    if (isQueryPercentileConfigKey(metricConfigKey)) {
      throw new ViewsApiParamError(
        'metric',
        'median and P90 energy per query are reported per point only; use /api/v1/views/inference',
      );
    }
    const target = parseNumberParam(search.get('target'), 'target', DEFAULT_TARGET_INTERACTIVITY, {
      min: 1,
      max: 1000,
    });
    const precisions = parsePrecisionsParam(search.get('precisions'));
    const gpus = parseFreeListParam(search.get('gpus'));
    const vendors = parseVendorsParam(search.get('vendors'));
    const frameworks = parseFrameworkFamiliesParam(search.get('frameworks'));
    const deployment = parseDeploymentParam(search.get('deployment'));
    const start = parseDateParam(search.get('start'), 'start');
    const end = parseDateParam(search.get('end'), 'end');
    const format = parseFormatParam(search.get('format'));
    const chart = parseEnumParam(
      search.get('chart'),
      'chart',
      ['line', 'waterfall', 'frontier'],
      'line',
    );
    const groupBy = parseEnumParam(
      search.get('groupBy'),
      'groupBy',
      ['gpu', 'config', 'vendor'],
      'gpu',
    );
    // Order is kept: with two keys the first is the reference the comparison reads from.
    const compare = [
      ...new Set(
        (search.get('compare') ?? '')
          .split(',')
          .map((key) => key.trim())
          .filter(Boolean),
      ),
    ];
    if (start && end && start > end)
      throw new ViewsApiParamError('end', 'end must not precede start');
    const extendToDate =
      parseDateParam(search.get('extendToDate'), 'extendToDate') ??
      new Date().toISOString().slice(0, 10);
    const tcoBasis = parseTcoBasisParam(search.get('tcoBasis'));
    const chipBasis = parseChipBasisParam(search.get('chipBasis'));
    const priceSource = parseEnumParam(
      search.get('priceSource'),
      'priceSource',
      ['normalized', 'openrouter'],
      'normalized',
    );
    const pricingId = getOpenRouterModelId(displayName as Model);
    if (priceSource === 'openrouter' && !pricingId)
      throw new ViewsApiParamError('priceSource', 'No OpenRouter price configured');
    const pricing =
      priceSource === 'openrouter'
        ? await fetchOpenRouterPricing(pricingId!)
        : NORMALIZED_TOKEN_REVENUE_PRICING;

    const isAgentic = scenario === Scenario.AgenticTraces;
    const interactivity = historicalInteractivityAxis(isAgentic);
    const islOsl = scenarioToIslOsl(scenario);
    const modelRows: BenchmarkRow[] = FIXTURES_MODE
      ? loadFixture<BenchmarkRow[]>('benchmarks').filter((row) => rowToScenario(row) === scenario)
      : isAgentic
        ? await getCachedAgenticBenchmarkHistory([...dbModelKeys])
        : await getCachedBenchmarkHistory([...dbModelKeys], islOsl?.isl ?? 0, islOsl?.osl ?? 0);
    // Same engine graph as the dashboard's Historical Trends.
    const variant = resolveDrafterVariant(displayName, engine);
    const allRows = modelRows.filter((row) =>
      rowInDrafterVariant(variant, row.spec_method, row.framework),
    );

    const availablePrecisions = [...new Set(allRows.map((row) => row.precision))].toSorted();
    const resolvedPrecisions = resolveEffectivePrecisions({
      selectedPrecisions: [...precisions],
      availablePrecisions,
      curveCounts: countCurvesByPrecision(allRows),
      explicit: precisions.length > 0,
      modelDefaultPrecisions: getModelDefaultPrecisions(displayName as Model, scenario),
    });

    const trendMetricKey = resolveMetricConfigKey(metricConfigKey).slice(2) as YAxisMetricKey;
    const registryEntry = METRIC_REGISTRY[trendMetricKey as MetricKey];

    const vendorSet = new Set<string>(vendors);
    const familySet = new Set<string>(frameworks);
    const deploymentSet = new Set<string>(deployment);
    const hasRowFilter =
      gpus.length > 0 ||
      vendorSet.size > 0 ||
      familySet.size > 0 ||
      deploymentSet.size > 0 ||
      start !== undefined ||
      end !== undefined;

    // Same vendor/family/topology classification as the dashboard quick filters
    // (`matchesQuickFilters`), applied to raw rows before trend grouping.
    const rowFilter = hasRowFilter
      ? (row: BenchmarkRow): boolean => {
          const date = benchmarkCurveDate(row);
          if (start !== undefined && date < start) return false;
          if (end !== undefined && date > end) return false;
          if (deploymentSet.size > 0 && !deploymentSet.has(pointDeploymentMode(row))) return false;
          if (familySet.size > 0) {
            const family = frameworkFamily(row.framework);
            if (!family || !familySet.has(family)) return false;
          }
          if (gpus.length > 0 || vendorSet.size > 0) {
            const hwKey = getHardwareKey(rowToAggDataEntry(row));
            if (!matchesHardware(hwKey, gpus)) return false;
            if (vendorSet.size > 0) {
              const vendor = pointVendor(hwKey);
              if (!vendor || !vendorSet.has(vendor)) return false;
            }
          }
          return true;
        }
      : undefined;

    if (chart === 'frontier') {
      const frontierOptions = {
        selectedPrecisions: resolvedPrecisions,
        selectedYAxisMetric: metricConfigKey,
        metricKey: trendMetricKey,
        requestedMetrics: trendMetricDependencies(trendMetricKey),
        higherIsBetter: registryEntry?.polarity !== 'lower',
        tcoBasis,
        chipBasis,
        tokenRevenuePricing: pricing,
        groupBy,
        ...(rowFilter ? { rowFilter } : {}),
      };
      const history = buildFrontierHistory(allRows, frontierOptions);
      const labelOf = (key: string) => {
        const series = history.series.find((entry) => entry.key === key);
        if (!series) return key;
        if (groupBy === 'vendor') return vendorDisplayName(series.key);
        return groupBy === 'gpu'
          ? getHardwareConfig(series.hwKey).label
          : hardwareLegendLabel(series.hwKey);
      };
      const params = {
        model: displayName,
        scenario: scenario as string,
        sequence: scenario as string,
        metric: metricConfigKey,
        precisions: resolvedPrecisions,
        gpus,
        vendors,
        frameworks,
        deployment,
        tcoBasis,
        chipBasis,
        priceSource,
        start: start ?? null,
        end: end ?? null,
        format,
        chart,
        groupBy,
        compare,
      };
      const areas = frontierAreas(history);
      const gains = softwareGains(history);
      const gainRates = GAIN_RATE_WINDOWS.map(
        (days) => [days, softwareGainRates(history, days)] as const,
      );
      const keyByLowercase = new Map(
        history.series.map((series) => [series.key.toLowerCase(), series.key]),
      );
      const compareKeys = [
        ...new Set(compare.flatMap((key) => keyByLowercase.get(key.toLowerCase()) ?? [])),
      ];
      const buckets = comparisonBuckets(history, FRONTIER_COMPARISON_BUCKETS);
      if (format === 'csv') {
        const { headers, rows } = frontierHistoryToCsv(history, labelOf);
        return csvResponse(
          rows.map((row) => Object.fromEntries(headers.map((header, i) => [header, row[i]]))),
        );
      }
      return cachedJson(request, {
        view: 'historical',
        apiVersion: 'v1',
        params,
        metric: {
          key: trendMetricKey,
          configKey: metricConfigKey,
          label: registryEntry?.label ?? trendMetricKey,
          labelZh:
            registryEntry && 'labelZh' in registryEntry ? registryEntry.labelZh : trendMetricKey,
        },
        target,
        interactivity,
        hwKeysWithData: history.series.map((series) => series.hwKey),
        series: [],
        frontier: {
          dates: history.dates,
          levels: history.levels,
          higherIsBetter: history.higherIsBetter,
          series: history.series.map((series) => {
            const byInteractivity = softwareGainByInteractivity(
              history,
              series.key,
              history.dates.length - 1,
              buckets,
            );
            return {
              ...series,
              label: labelOf(series.key),
              areas: areas.get(series.key) ?? [],
              softwareGain: gains.get(series.key) ?? [],
              softwareGainByInteractivity: byInteractivity,
              softwareGainAverage: averageSoftwareGain(byInteractivity),
              softwareGainRate: Object.fromEntries(
                gainRates.map(([days, rates]) => [days, rates.get(series.key) ?? []]),
              ),
            };
          }),
          commonSoftwareGainRate: Object.fromEntries(
            gainRates.map(([days, rates]) => [
              days,
              commonSoftwareGainRate(rates, history.dates.length),
            ]),
          ),
          overtakes: history.overtakes,
          territory: history.dates.map((date, index) => ({
            date,
            shares: territoryShares(history, index),
          })),
          otherPrecisionVendors: vendorsAtOtherPrecisions(allRows, frontierOptions),
          regressions: frontierRegressions(
            history,
            history.dates.length - 1,
            history.series.map((series) => series.key),
          ),
          chapters: frontierChapters(
            history,
            history.series.map((series) => series.key),
            true,
          ),
          comparison:
            compareKeys.length > 0
              ? {
                  keys: compareKeys,
                  chapters: frontierChapters(history, compareKeys, false),
                  buckets,
                  margins: history.dates.map((date, index) => ({
                    date,
                    margins: leadMargins(history, index, compareKeys, buckets),
                  })),
                }
              : null,
        },
        count: history.overtakes.length,
      });
    }

    const dateGroupedData = groupTrendRowsByDate(allRows, {
      selectedPrecisions: resolvedPrecisions,
      selectedYAxisMetric: metricConfigKey,
      requestedMetrics: trendMetricDependencies(trendMetricKey),
      tcoBasis,
      chipBasis,
      tokenRevenuePricing: pricing,
      ...(rowFilter ? { rowFilter } : {}),
    });

    const { trendLines, hwKeysWithData } = buildTrendLines(dateGroupedData, {
      targetInteractivity: target,
      trendMetricKey,
      extendToDate,
      tokenRevenuePricing: pricing,
    });

    const series = [...trendLines.entries()]
      .map(([groupKey, points]) => {
        const hwKey = groupKey.includes('__') ? groupKey.split('__')[0] : groupKey;
        const precision = groupKey.includes('__') ? groupKey.split('__')[1] : null;
        return {
          key: groupKey,
          hwKey,
          precision,
          label: hardwareLegendLabel(hwKey),
          vendor: pointVendor(hwKey) ?? null,
          points: points.map((point) => ({
            date: point.date,
            value: point.value,
            ...(point.synthetic
              ? { synthetic: true, sources: [] }
              : { sources: point.sources ?? [] }),
          })),
        };
      })
      .toSorted((a, b) => a.key.localeCompare(b.key));

    const waterfall =
      chart === 'waterfall'
        ? series.map((entry) => ({
            ...entry,
            excludedPointCount: (trendLines.get(entry.key) ?? []).filter(
              (point) => !point.synthetic && point.waterfallEligible === false,
            ).length,
            steps: buildImprovementWaterfall(
              trendLines.get(entry.key) ?? [],
              registryEntry?.polarity === 'lower',
            ),
          }))
        : [];
    const dates = [
      ...new Set(
        waterfall.flatMap((entry) =>
          entry.steps.flatMap((step) => step.sources.map((source) => source.date)),
        ),
      ),
    ];
    const workflows: WorkflowInfoResponse[] = [];
    const failedDates = new Set<string>();
    // Bound database fan-out for long histories and many selected configurations.
    for (let offset = 0; offset < dates.length; offset += 8) {
      await Promise.all(
        dates.slice(offset, offset + 8).map(async (date) => {
          try {
            workflows.push(
              await readResponse<WorkflowInfoResponse>(
                await getWorkflowInfo(
                  sourceRequest(request, '/api/v1/workflow-info', {
                    date,
                    benchmarkType: isAgentic ? 'agentic_traces' : undefined,
                  }),
                ),
              ),
            );
          } catch {
            failedDates.add(date);
          }
        }),
      );
    }
    const waterfallSeries = waterfall.map((entry) => ({
      ...entry,
      steps: entry.steps.map((step) => ({
        ...step,
        prLinks: pullRequestLinks(matchingChanges(step.sources, workflows)),
        linksAvailable: !step.sources.some((source) => failedDates.has(source.date)),
      })),
    }));

    const resolvedParams = {
      model: displayName,
      engine,
      scenario: scenario as string,
      sequence: scenario as string,
      metric: metricConfigKey,
      target,
      precisions: resolvedPrecisions,
      gpus,
      vendors,
      frameworks,
      deployment,
      tcoBasis,
      chipBasis,
      priceSource,
      extendToDate,
      start: start ?? null,
      end: end ?? null,
      format,
      chart,
    };

    if (format === 'csv') {
      if (chart === 'waterfall') {
        return csvResponse(
          waterfallSeries.flatMap((entry) =>
            entry.steps.map((step) => ({
              key: entry.key,
              hwKey: entry.hwKey,
              precision: entry.precision ?? '',
              kind: step.kind,
              date: step.date,
              from: step.from,
              to: step.to,
              delta: step.delta,
              runUrls: JSON.stringify(step.sources.map((source) => source.runUrl)),
              prLinks: JSON.stringify(step.prLinks),
              linksAvailable: step.linksAvailable,
              targetInteractivity: target,
              interactivityStatistic: interactivity.statistic,
              interactivityField: interactivity.field,
            })),
          ),
        );
      }
      return csvResponse(
        series.flatMap((entry) =>
          entry.points.map((point) => ({
            key: entry.key,
            hwKey: entry.hwKey,
            precision: entry.precision ?? '',
            label: entry.label,
            vendor: entry.vendor ?? '',
            date: point.date,
            value: point.value,
            synthetic: 'synthetic' in point,
            targetInteractivity: target,
            interactivityStatistic: interactivity.statistic,
            interactivityField: interactivity.field,
            runUrls: JSON.stringify((point.sources ?? []).map((source) => source.runUrl)),
          })),
        ),
      );
    }

    return cachedJson(request, {
      view: 'historical',
      apiVersion: 'v1',
      params: resolvedParams,
      metric: {
        key: trendMetricKey,
        configKey: metricConfigKey,
        label: registryEntry?.label ?? trendMetricKey,
        labelZh:
          registryEntry && 'labelZh' in registryEntry ? registryEntry.labelZh : trendMetricKey,
      },
      target,
      hwKeysWithData,
      interactivity,
      series: chart === 'waterfall' ? waterfallSeries : series,
      count: series.reduce((total, entry) => total + entry.points.length, 0),
    });
  });
}
