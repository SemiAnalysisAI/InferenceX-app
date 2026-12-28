import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import type { CostTier } from '@/components/inference/metric-registry';
import { getGpuSpecs, type TcoBasis } from '@/lib/catalog/constants';

/** Per-chip $/hr for a tier; chips without a published rate are left out, not priced at $0. */
export function publishedCostsForTier(tier: CostTier, tcoBasis: TcoBasis): Record<string, number> {
  const field = tier === 'rental' ? 'costr' : 'costh';
  return Object.fromEntries(
    Object.keys(HW_REGISTRY).flatMap((base) => {
      const rate = getGpuSpecs(base, tcoBasis)[field];
      return rate > 0 ? [[base, rate]] : [];
    }),
  );
}

export function parseCustomCost(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** The prices that differ from the published ones, as `chip:price`. An emptied price has no number. */
export function customCostsToUrl(
  costs: Record<string, number | undefined>,
  tcoBasis: TcoBasis,
): string {
  const published = publishedCostsForTier('custom', tcoBasis);
  return Object.keys(HW_REGISTRY)
    .filter((base) => costs[base] !== published[base])
    .map((base) => `${base}:${costs[base] ?? ''}`)
    .join(',');
}

export function customCostsFromUrl(
  value: string | undefined,
  tcoBasis: TcoBasis,
): Record<string, number | undefined> | null {
  if (!value) return null;
  const costs: Record<string, number | undefined> = publishedCostsForTier('custom', tcoBasis);
  for (const pair of value.split(',')) {
    const [base, price = ''] = pair.split(':');
    if (Object.hasOwn(HW_REGISTRY, base)) costs[base] = parseCustomCost(price);
  }
  return costs;
}
