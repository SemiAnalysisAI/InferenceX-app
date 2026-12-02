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
