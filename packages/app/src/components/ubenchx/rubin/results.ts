import { LATENCY_SWEEP_RESULT, type RubinLatencySweepResult } from './latency-sweep/result';
import { MMA_BEST_K_RESULT, type RubinMmaBestKResult } from './mma-best-k/result';
import {
  isaPeakFlopPerCycleSm,
  MMA_SHAPES_RESULT,
  mmaSolBound,
  type MmaShapePoint,
  type MmaShapeSeries,
  type MmaSolBound,
  type RubinMmaShapesResult,
} from './mma-shapes/result';
import {
  RUBIN_POWER_THROTTLING_RESULT,
  type RubinPowerThrottlingResult,
} from './power-throttling/result';
import { SM_L2_LATENCY_RESULT, type RubinSmL2LatencyResult } from './sm-l2-latency/result';
import type { RubinTestSlug } from './tests';

/** The shapes with the ISA peak and the SOL bound the page computes while drawing. */
interface MmaShapesWithSol extends Omit<RubinMmaShapesResult, 'mmaShapes'> {
  mmaShapes: {
    series: readonly (Omit<MmaShapeSeries, 'points'> & {
      isaPeakFlopPerCycleSm: number;
      points: readonly (MmaShapePoint & { sol: MmaSolBound })[];
    })[];
  };
}

const MMA_SHAPES_WITH_SOL: MmaShapesWithSol = {
  ...MMA_SHAPES_RESULT,
  mmaShapes: {
    series: MMA_SHAPES_RESULT.mmaShapes.series.map((series) => ({
      ...series,
      isaPeakFlopPerCycleSm: isaPeakFlopPerCycleSm(series.k),
      points: series.points.map((point) => ({ ...point, sol: mmaSolBound(series, point.n) })),
    })),
  },
};

/** What one Rubin test returns. Each view has a shape of its own; none has `charts`. */
export type RubinResult =
  | RubinSmL2LatencyResult
  | RubinLatencySweepResult
  | MmaShapesWithSol
  | RubinMmaBestKResult
  | RubinPowerThrottlingResult;

/** Every Rubin result by test slug, for the read-only API. No page may import it. */
export const RUBIN_RESULTS: Record<RubinTestSlug, RubinResult> = {
  'sm-l2-latency': SM_L2_LATENCY_RESULT,
  'latency-sweep': LATENCY_SWEEP_RESULT,
  'mma-shapes': MMA_SHAPES_WITH_SOL,
  'mma-best-k': MMA_BEST_K_RESULT,
  'power-throttling': RUBIN_POWER_THROTTLING_RESULT,
};
