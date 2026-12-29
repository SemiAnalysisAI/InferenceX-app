import { describe, expect, it } from 'bun:test';

import { Model } from '@/lib/catalog/data-mappings';
import { overviewApiPrice, overviewApiRatio } from '@/lib/overview/overview-api-pricing';
import type { OverviewPageData, OverviewScenario } from '@/lib/overview/overview-data';

import { overviewViewCsvRows, overviewViewGeneratedAt, projectOverviewView } from './overview-view';

function emptyData(overrides: Partial<OverviewPageData> = {}): OverviewPageData {
  return {
    models: [],
    tier: 50,
    engineScope: 'community',
    comparisonMode: 'hardware',
    referenceHardware: 'b200',
    modelScope: 'default',
    rowScope: 'all',
    hardwareRowScope: 'all',
    unchangedRowCount: 0,
    emptyRowCount: 0,
    historicalWindow: null,
    ...overrides,
  } as OverviewPageData;
}

describe('overviewViewGeneratedAt', () => {
  it('is null for an empty matrix without a historical window', () => {
    expect(overviewViewGeneratedAt(emptyData())).toBeNull();
  });

  it('falls back to the historical snapshot date when no cell has a config', () => {
    const data = emptyData({
      comparisonMode: '30d',
      historicalWindow: {
        key: '30d',
        snapshotDate: '2026-08-19',
        targetDate: '2026-07-20',
        earliestDate: '2026-06-20',
      },
    });
    expect(overviewViewGeneratedAt(data)).toBe('2026-08-19');
  });
});

describe('projectOverviewView', () => {
  it('projects an empty matrix into an empty rows list with stable option domains', () => {
    const payload = projectOverviewView(emptyData({ emptyRowCount: 3 }));
    expect(payload.rows).toEqual([]);
    expect(payload.tiers).toEqual([30, 50, 75, 100, 150, 200]);
    expect(payload.scenarios).toEqual(['single_turn_8k1k', 'agentx']);
    expect(payload.referenceHardware).toBe('b200');
    expect(payload.emptyRowCount).toBe(3);
  });
});

function dataFor(model: Model, scenario: OverviewScenario): OverviewPageData {
  const config = {
    key: 'cfg-current',
    framework: 'sglang',
    frameworkLabel: 'SGLang',
    precision: 'fp4',
    specMethod: 'none',
    specLabel: 'STP',
    disagg: true,
    isMultinode: true,
    latestDate: '2026-08-20',
  };
  const read = {
    value: 9000,
    estimated: false,
    evidenceDate: { from: '2026-08-01', to: '2026-08-20' },
    evidenceTopologies: ['1P+2D'],
    config,
  };
  const platform = {
    hardware: 'b200',
    hardwareLabel: 'B200',
    read,
    missingReason: null,
    costPerMtok: 0.42,
    costVsReferencePct: null,
    historicalComparison: {
      status: 'comparable',
      baselineCostPerMtok: 0.5,
      costDeltaPct: -16,
      baselineDate: '2026-07-20',
      baselineConfig: { ...config, key: 'cfg-baseline' },
    },
  };
  const missing = {
    ...platform,
    hardware: 'h200',
    read: { ...read, value: null, evidenceDate: null, evidenceTopologies: [], config: null },
    costPerMtok: null,
    historicalComparison: null,
  };
  return emptyData({
    models: [
      { model, modelLabel: model, category: 'default', scenario, platforms: [platform, missing] },
    ],
  } as unknown as Partial<OverviewPageData>);
}

describe('overview API price and evidence', () => {
  it.each([
    [Model.Kimi_K3_1_Pro, 'agentx'],
    [Model.Qwen3_5, 'agentx'],
    [Model.Qwen3_5, 'single_turn_8k1k'],
  ] as const)('returns the price and ratio the table shows for %s %s', (model, scenario) => {
    const [row] = projectOverviewView(dataFor(model, scenario)).rows;
    const read = overviewApiPrice(model, scenario);
    if (read.status !== 'priced') throw new Error('expected a price');
    expect(row.apiPrice).toMatchObject({
      status: 'priced',
      reason: null,
      costPerMtok: read.costPerMtok,
      provider: read.pricing.provider,
      apiModelId: read.pricing.apiModelId,
      sourceUrl: read.pricing.sourceUrl,
      asOf: read.pricing.asOf,
      tokenMix: read.mixKey,
    });
    expect(row.cells[0].apiRatio).toBe(overviewApiRatio(0.42, read.costPerMtok));
    expect(row.cells[1].apiRatio).toBeNull();
    // The published bands, shares and mix are enough to rebuild the price.
    const mix = row.apiPrice.tokenMixShares!;
    const { priceTiers } = row.apiPrice;
    const cached = priceTiers.length === 1 ? mix.cachedTokens : 0;
    const uncached = mix.uncachedInputTokens + mix.cachedTokens - cached;
    const rebuilt = priceTiers.reduce(
      (sum, tier) =>
        sum +
        tier.inputShare *
          (cached * (tier.cacheHitPerMtok ?? tier.inputPerMtok) + uncached * tier.inputPerMtok) +
        tier.outputShare * mix.outputTokens * tier.outputPerMtok,
      0,
    );
    expect(rebuilt).toBeCloseTo(read.costPerMtok, 10);
  });

  it('leaves the price null when no first-party price is recorded', () => {
    const [row] = projectOverviewView(dataFor(Model.DeepSeek_V4_Pro, 'agentx')).rows;
    expect(row.apiPrice).toMatchObject({
      status: 'unavailable',
      reason: 'no_official_api',
      costPerMtok: null,
      priceTiers: [],
    });
    expect(row.cells[0].apiRatio).toBeNull();
  });

  it('returns evidence and config keys, and appends the CSV columns', () => {
    const payload = projectOverviewView(dataFor(Model.DeepSeek_V4_Pro, 'agentx'));
    const [current, missing] = payload.rows[0].cells;
    expect(current.evidenceDate).toEqual({ from: '2026-08-01', to: '2026-08-20' });
    expect(current.evidenceTopologies).toEqual(['1P+2D']);
    expect(current.config?.key).toBe('cfg-current');
    expect(current.history?.baselineConfigKey).toBe('cfg-baseline');
    expect(missing.evidenceDate).toBeNull();
    expect(missing.evidenceTopologies).toEqual([]);
    const [csv] = overviewViewCsvRows(payload, 50);
    expect(Object.entries(csv).slice(-4)).toEqual([
      ['api_cost_per_mtok', null],
      ['api_ratio', null],
      ['evidence_from', '2026-08-01'],
      ['evidence_to', '2026-08-20'],
    ]);
  });

  it('withholds topology and config keys for a model with a private deployment', () => {
    const payload = projectOverviewView(dataFor(Model.MiniMax_M4, 'agentx'));
    const [cell] = payload.rows[0].cells;
    expect(cell.evidenceTopologies).toBeNull();
    expect(cell.config).toMatchObject({ key: null, disagg: null, multinode: null });
    expect(cell.config?.framework).toBeTruthy();
    expect(cell.history?.baselineConfigKey).toBeNull();
    expect(cell.evidenceDate).toEqual({ from: '2026-08-01', to: '2026-08-20' });
    expect(JSON.stringify(payload)).not.toMatch(/1P\+2D|cfg-/u);
    expect(overviewViewCsvRows(payload, 50)[0]).toMatchObject({ disagg: null, multinode: null });
  });

  it('keeps disagg and multinode for a public deployment', () => {
    const [cell] = projectOverviewView(dataFor(Model.DeepSeek_V4_Pro, 'agentx')).rows[0].cells;
    expect(typeof cell.config?.disagg).toBe('boolean');
    expect(typeof cell.config?.multinode).toBe('boolean');
  });
});
