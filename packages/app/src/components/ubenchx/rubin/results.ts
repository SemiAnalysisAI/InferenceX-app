import { LATENCY_SWEEP_RESULT, type RubinLatencySweepResult } from './latency-sweep/result';
import { MMA_BEST_K_RESULT, type RubinMmaBestKResult } from './mma-best-k/result';
import { MMA_SHAPES_RESULT, type RubinMmaShapesResult } from './mma-shapes/result';
import {
  RUBIN_POWER_THROTTLING_RESULT,
  type RubinPowerThrottlingResult,
} from './power-throttling/result';
import { SM_L2_LATENCY_RESULT, type RubinSmL2LatencyResult } from './sm-l2-latency/result';
import type { RubinTestSlug } from './tests';

/** What one Rubin test returns. Each view has a shape of its own; none has `charts`. */
export type RubinResult =
  | RubinSmL2LatencyResult
  | RubinLatencySweepResult
  | RubinMmaShapesResult
  | RubinMmaBestKResult
  | RubinPowerThrottlingResult;

/** Every Rubin result by test slug, for the read-only API. No page may import it. */
export const RUBIN_RESULTS: Record<RubinTestSlug, RubinResult> = {
  'sm-l2-latency': SM_L2_LATENCY_RESULT,
  'latency-sweep': LATENCY_SWEEP_RESULT,
  'mma-shapes': MMA_SHAPES_RESULT,
  'mma-best-k': MMA_BEST_K_RESULT,
  'power-throttling': RUBIN_POWER_THROTTLING_RESULT,
};
