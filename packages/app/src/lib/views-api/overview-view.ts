import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import type { Model } from '@/lib/catalog/data-mappings';
import {
  OVERVIEW_TOKEN_MIXES,
  overviewApiPrice,
  overviewApiRatio,
  overviewTierTokenShares,
  tokenMixShares,
  type OverviewTokenMix,
  type OverviewTokenMixKey,
} from '@/lib/overview/overview-api-pricing';
import {
  OVERVIEW_SCENARIOS,
  OVERVIEW_TIERS,
  type OverviewConfigView,
  type OverviewHistoricalStatus,
  type OverviewHistoricalWindow,
  type OverviewMissingReason,
  type OverviewPageData,
  type OverviewScenario,
} from '@/lib/overview/overview-data';

export interface OverviewViewApiPriceTier {
  /** Longest request this band prices; null when the price is flat. */
  maxInputTokens: number | null;
  cacheHitPerMtok: number | null;
  inputPerMtok: number;
  outputPerMtok: number;
  inputShare: number;
  outputShare: number;
}

export interface OverviewViewApiPrice {
  status: 'priced' | 'unavailable';
  reason: 'no_official_api' | 'tier_mix_unknown' | null;
  costPerMtok: number | null;
  provider: string | null;
  providerShort: string | null;
  apiModelId: string | null;
  sourceUrl: string | null;
  asOf: string | null;
  note: { en: string; zh: string } | null;
  tokenMix: OverviewTokenMixKey | null;
  tokenMixShares: OverviewTokenMix | null;
  priceTiers: OverviewViewApiPriceTier[];
}

export interface OverviewViewCellConfig {
  /** Opaque; null when the model's deployment is withheld. */
  key: string | null;
  framework: string;
  frameworkLabel: string;
  precision: string;
  specMethod: string;
  specLabel: string;
  /** Null, like `multinode`, when the model's deployment is withheld. */
  disagg: boolean | null;
  multinode: boolean | null;
  latestDate: string;
}

export interface OverviewViewHistory {
  status: OverviewHistoricalStatus;
  baselineCostPerMtok: number | null;
  costDeltaPct: number | null;
  baselineDate: string | null;
  baselineConfigKey: string | null;
}

export interface OverviewViewCell {
  hardware: string;
  hardwareLabel: string;
  costPerMtok: number | null;
  throughputPerGpu: number | null;
  estimated: boolean;
  deltaVsRefPct: number | null;
  missingReason: OverviewMissingReason | null;
  config: OverviewViewCellConfig | null;
  apiRatio: number | null;
  evidenceDate: { from: string; to: string } | null;
  /** Null when the model's deployment is withheld. */
  evidenceTopologies: string[] | null;
  history?: OverviewViewHistory;
}

export interface OverviewViewRow {
  model: string;
  modelLabel: string;
  category: string;
  scenario: OverviewScenario;
  apiPrice: OverviewViewApiPrice;
  cells: OverviewViewCell[];
}

export interface OverviewViewPayload {
  tiers: readonly number[];
  scenarios: readonly OverviewScenario[];
  referenceHardware: string;
  historicalWindow: OverviewHistoricalWindow | null;
  unchangedRowCount: number;
  emptyRowCount: number;
  rows: OverviewViewRow[];
}

function projectApiPrice(model: Model, scenario: OverviewScenario): OverviewViewApiPrice {
  const read = overviewApiPrice(model, scenario);
  if (read.status === 'unavailable') {
    return {
      status: 'unavailable',
      reason: read.reason,
      costPerMtok: null,
      provider: null,
      providerShort: null,
      apiModelId: null,
      sourceUrl: null,
      asOf: null,
      note: null,
      tokenMix: null,
      tokenMixShares: null,
      priceTiers: [],
    };
  }
  const { pricing, mixKey } = read;
  const bands =
    'input' in pricing.pricing
      ? [{ maxInputTokens: null, band: pricing.pricing }]
      : pricing.pricing;
  const shares = bands.length > 1 ? overviewTierTokenShares(mixKey) : null;
  return {
    status: 'priced',
    reason: null,
    costPerMtok: read.costPerMtok,
    provider: pricing.provider,
    providerShort: pricing.providerShort ?? null,
    apiModelId: pricing.apiModelId,
    sourceUrl: pricing.sourceUrl,
    asOf: pricing.asOf,
    note: { en: pricing.note.en, zh: pricing.note.zh },
    tokenMix: mixKey,
    tokenMixShares: tokenMixShares(OVERVIEW_TOKEN_MIXES[mixKey]),
    priceTiers: bands.map(({ maxInputTokens, band }, index) => ({
      maxInputTokens,
      cacheHitPerMtok: band.cacheHit,
      inputPerMtok: band.input,
      outputPerMtok: band.output,
      // A tier past the measured split bills no tokens of this workload.
      inputShare: shares ? (shares[index]?.inputShare ?? 0) : 1,
      outputShare: shares ? (shares[index]?.outputShare ?? 0) : 1,
    })),
  };
}

function projectConfig(
  config: OverviewConfigView | null,
  withheld: boolean,
): OverviewViewCellConfig | null {
  if (!config) return null;
  return {
    // The key encodes disaggregation, node count, offload and pool hardware.
    key: withheld ? null : config.key,
    framework: config.framework,
    frameworkLabel: config.frameworkLabel,
    precision: config.precision,
    specMethod: config.specMethod,
    specLabel: config.specLabel,
    disagg: withheld ? null : config.disagg,
    multinode: withheld ? null : config.isMultinode,
    latestDate: config.latestDate,
  };
}

export function projectOverviewView(data: OverviewPageData): OverviewViewPayload {
  return {
    tiers: OVERVIEW_TIERS,
    scenarios: OVERVIEW_SCENARIOS,
    referenceHardware: data.referenceHardware,
    historicalWindow: data.historicalWindow,
    unchangedRowCount: data.unchangedRowCount,
    emptyRowCount: data.emptyRowCount,
    rows: data.models.map((summary) => {
      const apiPrice = projectApiPrice(summary.model, summary.scenario);
      const withheld = withholdsLayout(summary.model);
      return {
        model: summary.model,
        modelLabel: summary.modelLabel,
        category: summary.category,
        scenario: summary.scenario,
        apiPrice,
        cells: summary.platforms.map((platform) => ({
          hardware: platform.hardware,
          hardwareLabel: platform.hardwareLabel,
          costPerMtok: platform.costPerMtok,
          throughputPerGpu: platform.read.value,
          estimated: platform.read.estimated,
          deltaVsRefPct: platform.costVsReferencePct,
          missingReason: platform.missingReason,
          config: projectConfig(platform.read.config, withheld),
          apiRatio: overviewApiRatio(platform.costPerMtok, apiPrice.costPerMtok),
          evidenceDate: platform.read.evidenceDate,
          evidenceTopologies: withheld ? null : [...platform.read.evidenceTopologies],
          ...(platform.historicalComparison
            ? {
                history: {
                  status: platform.historicalComparison.status,
                  baselineCostPerMtok: platform.historicalComparison.baselineCostPerMtok,
                  costDeltaPct: platform.historicalComparison.costDeltaPct,
                  baselineDate: platform.historicalComparison.baselineDate,
                  baselineConfigKey: withheld
                    ? null
                    : (platform.historicalComparison.baselineConfig?.key ?? null),
                },
              }
            : {}),
        })),
      };
    }),
  };
}

export function overviewViewGeneratedAt(data: OverviewPageData): string | null {
  let latest: string | null = null;
  for (const summary of data.models) {
    for (const platform of summary.platforms) {
      const date = platform.read.config?.latestDate;
      if (date && (latest === null || date > latest)) latest = date;
    }
  }
  return latest ?? data.historicalWindow?.snapshotDate ?? null;
}

export function overviewViewCsvRows(
  payload: OverviewViewPayload,
  tier: number,
): Record<string, unknown>[] {
  return payload.rows.flatMap((row) =>
    row.cells.map((cell) => ({
      model: row.model,
      scenario: row.scenario,
      tier,
      hardware: cell.hardware,
      cost_per_mtok: cell.costPerMtok,
      throughput_per_gpu: cell.throughputPerGpu,
      estimated: cell.estimated,
      delta_vs_ref_pct: cell.deltaVsRefPct,
      missing_reason: cell.missingReason,
      framework: cell.config?.frameworkLabel ?? null,
      precision: cell.config?.precision ?? null,
      spec_method: cell.config?.specMethod ?? null,
      disagg: cell.config?.disagg ?? null,
      multinode: cell.config?.multinode ?? null,
      history_status: cell.history?.status ?? null,
      baseline_cost_per_mtok: cell.history?.baselineCostPerMtok ?? null,
      history_delta_pct: cell.history?.costDeltaPct ?? null,
      baseline_date: cell.history?.baselineDate ?? null,
      api_cost_per_mtok: row.apiPrice.costPerMtok,
      api_ratio: cell.apiRatio,
      evidence_from: cell.evidenceDate?.from ?? null,
      evidence_to: cell.evidenceDate?.to ?? null,
    })),
  );
}
