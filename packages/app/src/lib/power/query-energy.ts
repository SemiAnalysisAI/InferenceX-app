import {
  isActiveTokenWeightSource,
  type ActiveTokenWeightSource,
} from '@semianalysisai/inferencex-constants';

/**
 * Window GPU energy split across a point's completed requests by each one's active
 * tokens (uncached prompt + output, OpenAI eq. 1). The mean of the split is
 * `joules_per_successful_query`, so only the median and P90 are stored.
 */
export interface QueryEnergy {
  medianJ: number;
  p90J: number;
  requestCount: number;
  weightSource: ActiveTokenWeightSource;
}

/** Which per-query value a chart shows: `average` is the stored mean, today's value. */
export type QueryStatistic = 'average' | 'median' | 'p90';
export const QUERY_STATISTICS = ['average', 'median', 'p90'] as const satisfies QueryStatistic[];

const isPositive = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

export function queryEnergy(
  metrics: Partial<
    Record<
      | 'active_token_joules_per_query_p50'
      | 'active_token_joules_per_query_p90'
      | 'active_token_request_count',
      number
    >
  >,
  weightSource: unknown,
): QueryEnergy | undefined {
  const medianJ = metrics.active_token_joules_per_query_p50;
  const p90J = metrics.active_token_joules_per_query_p90;
  const requestCount = metrics.active_token_request_count;
  if (!isPositive(medianJ) || !isPositive(p90J) || p90J < medianJ) return undefined;
  if (!isPositive(requestCount) || !Number.isSafeInteger(requestCount)) return undefined;
  if (!isActiveTokenWeightSource(weightSource)) return undefined;
  return { medianJ, p90J, requestCount, weightSource };
}

/** GPU joules per query for one statistic; the mean needs no per-request data. */
export function joulesPerQuery(
  point: { joules_per_successful_query?: number; query_energy?: QueryEnergy },
  statistic: QueryStatistic,
): number | undefined {
  if (statistic === 'average') return point.joules_per_successful_query;
  const energy = point.query_energy;
  if (!energy) return undefined;
  return statistic === 'median' ? energy.medianJ : energy.p90J;
}

/**
 * Short labels for how a point's window energy was split across its queries; the
 * Per-Query Statistic help defines each one. Per-request cached counts make the split
 * Measured. The two fallbacks assume every request had the point's engine cache share,
 * or no cached prompt at all; on ATOM runs, where both can be checked, they read the
 * median 8% to 68% high.
 */
export const QUERY_WEIGHT_SOURCE_LABELS: Record<
  ActiveTokenWeightSource,
  { en: string; zh: string; assumed: boolean }
> = {
  per_request: {
    en: 'per-request cache (Measured)',
    zh: '逐请求缓存（实测）',
    assumed: false,
  },
  uniform_share: {
    en: 'point cache share (Assumed)',
    zh: '数据点缓存占比（假设）',
    assumed: true,
  },
  total_tokens: {
    en: 'all tokens (Assumed)',
    zh: '全部 token（假设）',
    assumed: true,
  },
};
