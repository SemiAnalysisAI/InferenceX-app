import {
  buildCacheReuse,
  defaultCacheReuseGroup,
  measuredCacheTiers,
} from '@/components/calculator/cache-reuse';
import {
  DEFAULT_FIRST_TOKEN_CAPS,
  parseFirstTokenCaps,
  selectFirstTokenWinners,
} from '@/components/calculator/first-token-limits';
import {
  applyTheoreticalCacheHitRate,
  DEFAULT_UTILIZATION_PCT,
  listPricingToTokenRevenuePricing,
  profitModelDefaults,
} from '@/components/calculator/profit-estimator';
import {
  estimateProfitByPower,
  interpolateProfitForGPU,
} from '@/components/calculator/profit-power';
import type { GPUDataPoint } from '@/components/calculator/types';
import type { BenchmarkRow } from '@/lib/api/api';
import type { TokenRevenuePricing } from '@/components/inference/types';
import { fetchOpenRouterPricing } from '@/lib/calculator/openrouter-pricing.server';
import {
  publicPreviewRow,
  withholdsLayout,
  withoutNestedLayout,
} from '@/lib/benchmarks/partner-preview';
import { cachedJson } from '@/lib/cache/api-cache';
import { deploymentSpecsFor } from '@/components/calculator/fleet';
import { getGpuSpecs } from '@/lib/catalog/constants';
import { getOpenRouterModelId, Scenario, type Model } from '@/lib/catalog/data-mappings';
import { POWER_BASIS_LABELS } from '@/lib/power/power-basis';
import type { NextRequest } from 'next/server';
import {
  CACHE_REUSE_CSV_COLUMNS,
  cacheReuseCsvRows,
  extensionCsvResponse,
  FIRST_TOKEN_CSV_COLUMNS,
  firstTokenCsvRows,
  PROFIT_CSV_COLUMNS,
  profitCsvRows,
} from './calculator-extension-csv';
import { runViewsRoute, ViewsApiParamError } from './errors';
import {
  parseCostProviderParam,
  parseCostTypeParam,
  parseChipBasisParam,
  parseEnumParam,
  parseFormatParam,
  parseNumberMap,
  parseNumberParam,
  parsePueParam,
  scenarioParamName,
  validateParams,
} from './params';
import { VIEW_QUERY_PARAMS } from './registry';
import { calculatorGroups, comparisonSelections, selection } from './source';

export type CalculatorExtension =
  | 'first-token'
  | 'cache-reuse'
  | 'profit-estimator'
  | 'profit-estimator-per-gigawatt';

export function calculatorExtension(view: CalculatorExtension, request: NextRequest) {
  return runViewsRoute(view, async () => {
    const search = new URLSearchParams(request.nextUrl.searchParams);
    // Accept old profit links without letting them change pricing or bypass duplicate checks.
    if (view === 'profit-estimator' || view === 'profit-estimator-per-gigawatt') {
      const modes = search.getAll('cacheHitMode');
      if (modes.length === 1) {
        parseEnumParam(modes[0], 'cacheHitMode', ['actual', 'theoretical'], 'theoretical');
        search.delete('cacheHitMode');
      }
    }
    validateParams(search, VIEW_QUERY_PARAMS[view]);
    const format = parseFormatParam(search.get('format'));
    const params =
      view === 'first-token'
        ? { ...selection(search), chipBasis: parseChipBasisParam(search.get('chipBasis')) }
        : selection(search);
    if (view !== 'first-token' && params.scenario !== Scenario.AgenticTraces)
      throw new ViewsApiParamError(scenarioParamName(search), 'This view requires agentic-traces', [
        'agentic-traces',
      ]);
    const groups = await calculatorGroups(request, params);
    const envelope = { apiVersion: 'v1', view, params: { ...groups.params, format } };
    const withheld = withholdsLayout(params.model);
    const options = {
      official: groups.official.grouped,
      officialMeta: groups.official.groupMeta,
      overlay: groups.overlay.grouped,
      overlayMeta: groups.overlay.groupMeta,
    };
    if (view === 'first-token') {
      const rawCaps = search.get('caps');
      const entries = rawCaps?.split(',');
      const caps = rawCaps === null ? [...DEFAULT_FIRST_TOKEN_CAPS] : parseFirstTokenCaps(rawCaps);
      if (
        !caps ||
        (entries?.length ?? 0) > 8 ||
        entries?.some((entry) => !Number.isFinite(Number(entry)) || Number(entry) <= 0)
      )
        throw new ViewsApiParamError(
          'caps',
          'Expected one to eight distinct positive first-token caps in seconds',
        );
      const minInteractivity = parseNumberParam(
        search.get('minInteractivity'),
        'minInteractivity',
        params.sequence === Scenario.AgenticTraces ? 150 : 35,
        { min: 0 },
      );
      const costProvider = parseCostProviderParam(search.get('costProvider'));
      const costType = parseCostTypeParam(search.get('costType'));
      const data = selectFirstTokenWinners({
        ...options,
        caps,
        minInteractivity,
        costProvider,
        costType,
      });
      if (format === 'csv')
        return extensionCsvResponse(firstTokenCsvRows(data), FIRST_TOKEN_CSV_COLUMNS);
      return cachedJson(request, {
        ...envelope,
        params: { ...envelope.params, caps, minInteractivity, costProvider, costType },
        data: withheld ? withoutNestedLayout(data) : data,
      });
    }
    if (view === 'cache-reuse') {
      const configurations = { ...groups.official.groupMeta, ...groups.overlay.groupMeta };
      const config =
        search.get('config') ??
        defaultCacheReuseGroup(groups.official.grouped, groups.official.groupMeta) ??
        defaultCacheReuseGroup(groups.overlay.grouped, groups.overlay.groupMeta);
      if (config && !configurations[config])
        throw new ViewsApiParamError(
          'config',
          'Unknown configuration',
          Object.keys(configurations),
        );
      // The dashboard labels recipes from the public row, so a withheld layout never names one.
      const publicPoints = (points: GPUDataPoint[]) =>
        withheld
          ? points.map((point) => ({
              ...point,
              sourceRow: point.sourceRow && (publicPreviewRow(point.sourceRow) as BenchmarkRow),
            }))
          : points;
      const data = config
        ? buildCacheReuse({
            ...options,
            overlay: Object.fromEntries(
              Object.entries(options.overlay).map(([key, points]) => [key, publicPoints(points)]),
            ),
            official: publicPoints(groups.official.grouped[config] ?? []),
            config: configurations[config],
            recipe: search.get('recipe') ?? undefined,
          })
        : null;
      if (format === 'csv')
        return extensionCsvResponse(
          cacheReuseCsvRows(data, config ? configurations[config] : undefined),
          CACHE_REUSE_CSV_COLUMNS,
        );
      const measured = data && {
        ...data,
        bars: data.bars.map((bar) => ({
          ...bar,
          share: { ...bar.share, ...measuredCacheTiers(bar) },
        })),
      };
      return cachedJson(request, {
        ...envelope,
        params: { ...envelope.params, config, recipe: data?.recipe ?? null },
        configurations,
        data: withheld ? withoutNestedLayout(measured) : measured,
      });
    }
    const defaults = profitModelDefaults(params.model as Model);
    const basis = view === 'profit-estimator' ? 'chip-hour' : 'gw-year';
    const target = parseNumberParam(search.get('target'), 'target', defaults.interactivity, {
      min: 0.001,
    });
    const throughputMode = parseEnumParam(
      search.get('throughputMode'),
      'throughputMode',
      ['interpolated', 'measured'],
      'measured',
    );
    const utilization = parseNumberParam(
      search.get('utilization'),
      'utilization',
      DEFAULT_UTILIZATION_PCT,
      { min: 0, max: 100 },
    );
    const labCut = parseNumberParam(search.get('labCut'), 'labCut', defaults.labCutPct, {
      min: 0,
      max: 100,
    });
    const costProvider = parseEnumParam(
      search.get('costProvider'),
      'costProvider',
      ['costh', 'costr', 'custom'],
      basis === 'chip-hour' ? 'costr' : 'costh',
    );
    const customCosts = parseNumberMap(search.get('customCosts'), 'customCosts');
    const powerBasis = parseEnumParam(
      search.get('powerBasis'),
      'powerBasis',
      ['provisioned', 'modeled', 'compare'],
      'provisioned',
    );
    // Facility PUE for the modeled (All in Measured) budget; provisioned power has no PUE.
    const pue = parsePueParam(search.get('pue'));
    if (pue !== undefined && powerBasis === 'provisioned')
      throw new ViewsApiParamError('pue', 'pue requires powerBasis=modeled or compare', [
        'modeled',
        'compare',
      ]);
    const priceSource = parseEnumParam(
      search.get('priceSource'),
      'priceSource',
      ['list', 'openrouter', 'custom'],
      defaults.listPricing ? 'list' : 'openrouter',
    );
    let pricing: TokenRevenuePricing;
    if (priceSource === 'list') {
      if (!defaults.listPricing)
        throw new ViewsApiParamError('priceSource', 'This model has no configured list price', [
          'openrouter',
          'custom',
        ]);
      pricing = listPricingToTokenRevenuePricing(defaults.listPricing);
    } else if (priceSource === 'openrouter') {
      const id = getOpenRouterModelId(params.model as Model);
      if (!id)
        throw new ViewsApiParamError(
          'priceSource',
          'This model has no OpenRouter price; supply custom prices',
          ['custom'],
        );
      pricing = await fetchOpenRouterPricing(id);
    } else {
      pricing = {
        source: 'normalized',
        inputPerMillion: parseNumberParam(search.get('inputPrice'), 'inputPrice', 1, { min: 0 }),
        cachedInputPerMillion: parseNumberParam(
          search.get('cachedInputPrice'),
          'cachedInputPrice',
          0.1,
          { min: 0 },
        ),
        outputPerMillion: parseNumberParam(search.get('outputPrice'), 'outputPrice', 1, { min: 0 }),
      };
    }
    const assumptions = {
      utilizationPct: utilization,
      labCutPct: labCut,
      basis,
      powerBasis,
    } as const;
    function estimate(group: typeof groups.official) {
      const raw = Object.entries(group.grouped).flatMap(([key, points]) => {
        const result = interpolateProfitForGPU(
          points,
          target,
          'interactivity_to_throughput',
          costProvider === 'custom' ? 'costh' : costProvider,
          basis === 'gw-year' ? powerBasis : 'provisioned',
          throughputMode,
          pue,
        );
        return result && result.value > 0
          ? [{ ...result, ...group.groupMeta[key], resultKey: key }]
          : [];
      });
      const results = applyTheoreticalCacheHitRate(raw);
      return estimateProfitByPower(
        results,
        (hwKey, result) => {
          const specs = deploymentSpecsFor(result, getGpuSpecs(hwKey, params.tcoBasis));
          return {
            powerKwPerGpu: specs.power,
            costPerGpuHour:
              costProvider === 'custom'
                ? (customCosts[hwKey.split('_')[0]] ?? 0)
                : specs[costProvider],
          };
        },
        pricing,
        assumptions,
        powerBasis,
        target,
        {
          provisioned: POWER_BASIS_LABELS['utility-provisioned'].en,
          modeled: POWER_BASIS_LABELS['utility-modeled'].en,
          extrapolated: 'Full-chassis extrapolation',
        },
        pue,
      );
    }
    const selections = comparisonSelections(search);
    const comparisons = await Promise.all(
      selections.map(async ({ entry, date, runId }) => {
        const group = await calculatorGroups(
          request,
          { ...groups.params, date, runId },
          { exactDate: true, includeOverlay: false, overlayRows: groups.overlayRows },
        );
        return { entry, data: estimate(group.official) };
      }),
    );
    const official = estimate(groups.official);
    const overlays = estimate(groups.overlay);
    if (format === 'csv')
      return extensionCsvResponse(
        [
          ...profitCsvRows('official', official, withheld),
          ...profitCsvRows('overlay', overlays, withheld),
          ...comparisons.flatMap(({ entry, data }) =>
            profitCsvRows('comparison', data, withheld, entry),
          ),
        ],
        PROFIT_CSV_COLUMNS,
      );
    return cachedJson(request, {
      ...envelope,
      params: {
        ...envelope.params,
        target,
        throughputMode,
        costProvider,
        customCosts,
        priceSource,
        utilization,
        labCut,
        cacheHitMode: 'theoretical',
        powerBasis,
        basis,
        dates: selections.map((s) => s.entry),
        // Echoed only when given, so responses without it are unchanged.
        ...(pue === undefined ? {} : { pue }),
      },
      pricing,
      data: official,
      overlays,
      comparisons,
    });
  });
}
