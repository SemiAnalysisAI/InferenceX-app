import { withholdsLayout, withoutLayout } from '@/lib/benchmarks/partner-preview';
import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';

import {
  getBenchmarkSiblings,
  type BenchmarkSiblings,
} from '@semianalysisai/inferencex-db/queries/benchmark-siblings';

import { cachedQuery } from '@/lib/cache/api-cache';

import { idQueryRoute } from '../id-routes';

export const dynamic = 'force-dynamic';

const getCachedSiblings = cachedQuery(
  async (id: number): Promise<BenchmarkSiblings | null> =>
    getBenchmarkSiblings(await getPayloadDb(id), id),
  // v3 adds DCP/PCP. Roll the blob namespace so cached sibling payloads gain
  // the complete parallelism mapping used by chart point labels.
  'benchmark-siblings-v5',
);

/**
 * GET /api/v1/benchmark-siblings?id=N
 *
 * Returns the SKU (hw/framework/model/precision/spec/benchmark_type) of the
 * benchmark_result + all sibling rows that share that SKU within the same
 * workflow_run. Used by the agentic detail page to render a navigator.
 */
export const GET = idQueryRoute({
  logLabel: 'benchmark siblings',
  fetch: async (id) => {
    const result = await getCachedSiblings(id);
    if (!result || !withholdsLayout(result.sku.model)) return result;
    return { sku: withoutLayout(result.sku), siblings: result.siblings.map(withoutLayout) };
  },
});
