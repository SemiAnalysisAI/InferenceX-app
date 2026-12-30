import { cache } from 'react';

import { resolveFrameworkPartLabel } from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '@/lib/api/api';
import { cachedDerivedData } from '@/lib/cache/api-cache';
import { getCachedBenchmarks } from '@/lib/benchmarks/benchmark-data.server';
import { rowToAggDataEntry } from '@/lib/benchmarks/benchmark-transform';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import { getChipHw } from '@/lib/catalog/chip-pages';
import { isModelVisible } from '@/lib/catalog/data-mappings';
import { getHardwareKey } from '@/lib/charts/chart-utils';
import { buildDbKeyToSlugMap, getCachedAvailability } from '@/lib/compare/compare-availability';
import {
  OVERVIEW_TIERS,
  overviewHardwareTierReader,
  overviewReadCostPerGpuHour,
  overviewHeadlineScenarioForModel,
  type OverviewScenario,
  type OverviewTier,
} from '@/lib/overview/overview-data';
import {
  getAllRankingPageEntries,
  type RankingPageEntry,
  type RankingRow,
} from '@/lib/live-seo/rankings';
import { getAllRunPageEntries, type RunPageEntry } from '@/lib/live-seo/run-pages';
import {
  rankingTierRows,
  selectRankingTier,
  unrankedHardwareLabels,
  type RankingTier,
} from '@/lib/live-seo/ranking-tier';

async function loadAvailableRunEntries(): Promise<RunPageEntry[]> {
  const rows = await getCachedAvailability();
  const dbKeyToSlug = buildDbKeyToSlugMap();
  const availableByModelSlug = new Map<string, Set<string>>();
  for (const row of rows) {
    const modelSlug = dbKeyToSlug.get(row.model);
    if (!modelSlug) continue;
    let set = availableByModelSlug.get(modelSlug);
    if (!set) {
      set = new Set<string>();
      availableByModelSlug.set(modelSlug, set);
    }
    set.add(row.hardware);
  }
  return getAllRunPageEntries().filter((entry) =>
    availableByModelSlug.get(entry.model.slug)?.has(entry.chip.hwKey),
  );
}

const getCachedAvailableRunEntries = cachedDerivedData(
  loadAvailableRunEntries,
  'run-pages-availability-v1',
);

export function getAvailableRunEntries(): Promise<RunPageEntry[]> {
  return getCachedAvailableRunEntries();
}

/** Public pairings with results, built at deploy time instead of on the first visit after it. */
export async function getPrerenderedRunParams(): Promise<{ slug: string }[]> {
  const entries = await getAvailableRunEntries();
  return entries
    .filter((entry) => isModelVisible(entry.model.model))
    .map((entry) => ({ slug: entry.slug }));
}

export interface RunTierRead {
  tier: OverviewTier;
  throughputPerGpu: number | null;
  costPerMtok: number | null;
  precision: string | null;
  framework: string | null;
  disagg: boolean | null;
}

export interface RunCostTier {
  tierLabel: 'hyperscaler' | 'retail';
  costPerGpuHour: number;
  costPerMtok: number;
}

export interface RunPageData {
  hasData: boolean;
  scenario: OverviewScenario;
  configCount: number;
  frameworks: string[];
  /** The chip and engine keys of the results, as the charts use them. */
  hwKeys: string[];
  precisions: string[];
  /** Null, like `hasMultinode` and the ladder's `disagg`, when the deployment is withheld. */
  hasDisagg: boolean | null;
  hasMultinode: boolean | null;
  /** Whether InferenceX CI ran every result, rather than a partner. */
  measuredByFleet: boolean;
  bestThroughputPerGpu: number | null;
  bestMedianTtft: number | null;
  bestMedianTpot: number | null;
  primaryTier: OverviewTier;
  tierLadder: RunTierRead[];
  costTiers: RunCostTier[];
  oldest: string | null;
  newest: string | null;
}

function costPerMtokAt(costPerGpuHour: number, throughputPerGpu: number): number {
  return (costPerGpuHour * 1_000_000) / (throughputPerGpu * 3600);
}

function buildRunPageData(entry: RunPageEntry, rows: BenchmarkRow[]): RunPageData {
  const hwKey = entry.chip.hwKey;
  // Withheld rows can store placeholder flags, so neither true nor false may be published.
  const withheld = withholdsLayout(entry.model.model);
  const hwRows = rows.filter((row) => row.hardware === hwKey);
  const scenario = overviewHeadlineScenarioForModel(entry.model.model, rows);

  const frameworks = new Set<string>();
  const hwKeys = new Set<string>();
  const precisions = new Set<string>();
  let hasDisagg = false;
  let hasMultinode = false;
  let bestThroughputPerGpu: number | null = null;
  let bestMedianTtft: number | null = null;
  let bestMedianTpot: number | null = null;
  let oldest: string | null = null;
  let newest: string | null = null;

  for (const row of hwRows) {
    frameworks.add(resolveFrameworkPartLabel(entry.model.model, row.framework));
    hwKeys.add(getHardwareKey(rowToAggDataEntry(row)));
    precisions.add(row.precision);
    if (row.disagg) hasDisagg = true;
    if (row.is_multinode) hasMultinode = true;
    const metrics = row.metrics ?? {};
    const tput = typeof metrics.tput_per_gpu === 'number' ? metrics.tput_per_gpu : null;
    const ttft = typeof metrics.median_ttft === 'number' ? metrics.median_ttft : null;
    const tpot = typeof metrics.median_tpot === 'number' ? metrics.median_tpot : null;
    if (tput !== null && (bestThroughputPerGpu === null || tput > bestThroughputPerGpu)) {
      bestThroughputPerGpu = tput;
    }
    if (ttft !== null && (bestMedianTtft === null || ttft < bestMedianTtft)) {
      bestMedianTtft = ttft;
    }
    if (tpot !== null && (bestMedianTpot === null || tpot < bestMedianTpot)) {
      bestMedianTpot = tpot;
    }
    if (row.date && (oldest === null || row.date < oldest)) oldest = row.date;
    if (row.date && (newest === null || row.date > newest)) newest = row.date;
  }

  const readAt = overviewHardwareTierReader(entry.model.model, rows, scenario);
  const tierLadder: RunTierRead[] = OVERVIEW_TIERS.map((tier) => {
    const { read, costPerMtok } = readAt(hwKey, tier);
    const config = read.value === null ? null : read.config;
    return {
      tier,
      throughputPerGpu: read.value,
      costPerMtok,
      precision: config?.precision ?? null,
      framework: config?.frameworkLabel ?? null,
      disagg: withheld ? null : (config?.disagg ?? null),
    };
  });

  // Run-page headline costs keep their own tier, independent of overview defaults.
  const primaryTier = 50;
  const primaryRead = tierLadder.find((read) => read.tier === primaryTier);
  const hw = getChipHw(entry.chip);
  // A read backed by mixed-hardware points is priced at their average chip, like the ladder.
  const { read: primary } = readAt(hwKey, primaryTier);
  const rateAt = (tier: 'costh' | 'costr') =>
    overviewReadCostPerGpuHour(primary.config, primary.evidenceTopologies, tier) ?? hw[tier];
  const costTiers: RunCostTier[] =
    primaryRead?.throughputPerGpu && primaryRead.throughputPerGpu > 0
      ? (
          [
            ['hyperscaler', rateAt('costh')],
            ['retail', rateAt('costr')],
          ] as const
        )
          .filter(([, costPerGpuHour]) => costPerGpuHour > 0)
          .map(([tierLabel, costPerGpuHour]) => ({
            tierLabel,
            costPerGpuHour,
            costPerMtok: costPerMtokAt(costPerGpuHour, primaryRead.throughputPerGpu as number),
          }))
      : [];

  return {
    hasData: hwRows.length > 0,
    scenario,
    configCount: hwRows.length,
    frameworks: [...frameworks].sort(),
    hwKeys: [...hwKeys].sort(),
    precisions: [...precisions].sort(),
    hasDisagg: withheld ? null : hasDisagg,
    hasMultinode: withheld ? null : hasMultinode,
    measuredByFleet: hwRows.every((row) =>
      row.run_url?.startsWith('https://github.com/SemiAnalysisAI/'),
    ),
    bestThroughputPerGpu,
    bestMedianTtft,
    bestMedianTpot,
    primaryTier,
    tierLadder,
    costTiers,
    oldest,
    newest,
  };
}

async function loadRunPageData(slug: string): Promise<RunPageData | null> {
  const entry = getAllRunPageEntries().find((candidate) => candidate.slug === slug);
  if (!entry) return null;
  const rows = await getCachedBenchmarks(entry.dbKeys);
  return buildRunPageData(entry, rows);
}

const getCachedRunPageData = cachedDerivedData(loadRunPageData, 'run-page-data-v8');

export const getRunPageData: (slug: string) => Promise<RunPageData | null> =
  cache(getCachedRunPageData);

export interface RankingPageData {
  scenario: OverviewScenario;
  tier: RankingTier;
  rows: RankingRow[];
  unranked: string[];
  oldest: string | null;
  newest: string | null;
}

async function loadRankingPageData(slug: string): Promise<RankingPageData | null> {
  const entry: RankingPageEntry | undefined = getAllRankingPageEntries().find(
    (candidate) => candidate.slug === slug,
  );
  if (!entry) return null;
  const rows = await getCachedBenchmarks(entry.dbKeys);
  const scenario = overviewHeadlineScenarioForModel(entry.model.model, rows);
  const choice = selectRankingTier(entry.model.model, rows, scenario);
  let oldest: string | null = null;
  let newest: string | null = null;
  for (const row of rows) {
    if (!row.date) continue;
    if (oldest === null || row.date < oldest) oldest = row.date;
    if (newest === null || row.date > newest) newest = row.date;
  }
  return {
    scenario: choice.summary.scenario,
    tier: choice.tier,
    rows: rankingTierRows(choice, entry.kind),
    unranked: unrankedHardwareLabels(choice),
    oldest,
    newest,
  };
}

const getCachedRankingPageData = cachedDerivedData(loadRankingPageData, 'ranking-page-data-v8');

export const getRankingPageData: (slug: string) => Promise<RankingPageData | null> =
  cache(getCachedRankingPageData);
