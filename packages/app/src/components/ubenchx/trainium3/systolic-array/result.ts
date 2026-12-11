import type { Trainium3Result } from '../dataset';
import { buildSystolicModel, type SystolicModel } from './model';

/** The array is drawn with 4 rows (K) and 4 columns (M); the Tensor Engine has 128 of each. */
export const SYSTOLIC_ARRAY_K = 4;
export const SYSTOLIC_ARRAY_M = 4;

/** The values of the page's "Moving columns (N)" selector. */
export const SYSTOLIC_ARRAY_COLUMNS = [3, 5, 8] as const;

export type SystolicColumns = (typeof SYSTOLIC_ARRAY_COLUMNS)[number];

/** N of the owner's original diagram, and the page's default. */
export const SYSTOLIC_ARRAY_DEFAULT_COLUMNS: SystolicColumns = 5;

const modelFor = (n: SystolicColumns) =>
  buildSystolicModel({ k: SYSTOLIC_ARRAY_K, m: SYSTOLIC_ARRAY_M, n });

/** The schedule at each selectable N. The page animates these objects and the API returns them. */
export const SYSTOLIC_ARRAY_MODELS: Readonly<Record<SystolicColumns, SystolicModel>> = {
  3: modelFor(3),
  5: modelFor(5),
  8: modelFor(8),
};

/**
 * The systolic-array view has no measured data, so this result is built directly: no sources, no
 * charts. `extras.model` is the default schedule and `extras.variants` the other selectable ones.
 */
export const SYSTOLIC_ARRAY_RESULT: Trainium3Result = {
  test: 'systolic-array',
  metadata: {
    sources: [],
    run: {},
    method:
      'A step-by-step model of how the Trainium3 Tensor Engine computes z = xT @ y for one nc_matmul(stationary[K, M], moving[K, N]) on a weight-stationary systolic array, drawn with K = 4 rows and M = 4 columns of processing elements (PEs) in place of the engine’s 128 by 128. LoadStationary parks the stored element x[k][i], read as xT[i][k], in the PE at row k, column i. MultiplyMoving then streams y through: y[k][j] enters row k at cycle j + k and moves one column to the right per cycle, so the PE at row k, column i adds xT[i][k] * y[k][j] to z[i][j] at cycle i + j + k. Partial sums move down one row per cycle, and z[i][j] is written to PSUM row i, column j at the end of cycle i + j + K - 1. One matmul therefore takes steps = N + K + M - 2 MultiplyMoving cycles. schedule lists the empty array, LoadStationary, then one frame per cycle (steps + 2 frames); each frame gives the moving values still waiting (with their queue slot), those entering, the multiply-accumulates of every active PE, the outputs written, and the products each output has accumulated. extras.model is the page’s default (N = 5); extras.variants holds the same model at the other selectable N (3 and 8).',
    limitations: [
      'An explanatory model, not a measurement: nothing in it was observed on hardware, and it has no source files.',
      'The array is drawn 4 by 4 with 3, 5 or 8 moving columns. On a 128 by 128 array the same count is N + 254 cycles, which is a model of instruction latency and not a measured value; the measured latency and initiation interval are in the matmul-performance test.',
      'One step is one idealized cycle. Pipeline stages inside a PE, fixed per-instruction overhead, the time LoadStationary takes, a LoadStationary overlapping the previous multiply, and several matmuls in flight at once are left out.',
      'One tile of one matmul is shown. Row tiling, the FP8 double-row and MX modes, data types and precision, accumulation of several matmuls into one PSUM tile, and throttling are not modelled.',
    ],
  },
  charts: [],
  extras: {
    model: SYSTOLIC_ARRAY_MODELS[SYSTOLIC_ARRAY_DEFAULT_COLUMNS],
    variants: SYSTOLIC_ARRAY_COLUMNS.filter((n) => n !== SYSTOLIC_ARRAY_DEFAULT_COLUMNS).map(
      (n) => SYSTOLIC_ARRAY_MODELS[n],
    ),
  },
};
