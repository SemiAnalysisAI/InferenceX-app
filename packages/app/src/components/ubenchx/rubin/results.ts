import { SM_L2_LATENCY_RESULT, type RubinSmL2LatencyResult } from './sm-l2-latency/result';
import type { RubinTestSlug } from './tests';

/** Every Rubin result by test slug, for the read-only API. No page may import it. */
export const RUBIN_RESULTS: Record<RubinTestSlug, RubinSmL2LatencyResult> = {
  'sm-l2-latency': SM_L2_LATENCY_RESULT,
};
