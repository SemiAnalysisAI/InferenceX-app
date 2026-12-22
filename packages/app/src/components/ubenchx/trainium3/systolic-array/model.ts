/**
 * Schedule of a weight-stationary systolic array computing z = xᵀ @ y, the way the Trainium3
 * Tensor Engine runs one `nc_matmul(stationary[K, M], moving[K, N])`.
 *
 * The array has K rows and M columns of processing elements (PEs). LoadStationary parks the
 * stored element x[k][i], read as xᵀ[i][k], in the PE at row k, column i. MultiplyMoving then
 * streams y through: y[k][j] enters row k at cycle j + k (each row starts one cycle after the row
 * above) and moves one column to the right per cycle, so it reaches column i at cycle i + j + k.
 * There the PE adds xᵀ[i][k] · y[k][j] to the partial sum of z[i][j], which moves down one row per
 * cycle and is written to PSUM row i, column j after the last row.
 *
 * This is an explanatory model, not a measurement, and it holds no data: the page and the
 * read-only API both read the schedule this module builds.
 */
export const SYSTOLIC_PHASES = ['empty', 'LoadStationary', 'MultiplyMoving'] as const;

export type SystolicPhase = (typeof SYSTOLIC_PHASES)[number];

export interface SystolicShape {
  /** Contraction size: rows of the array, and rows of the stored x and y. */
  k: number;
  /** Columns of the stationary x: columns of the array, and rows of z. */
  m: number;
  /** Columns of the moving y, and columns of z. */
  n: number;
}

/** The PE at array row `row`, column `column` holds xᵀ[i][k], stored as x[k][i]. */
export interface SystolicStationary {
  row: number;
  column: number;
  i: number;
  k: number;
}

/** y[k][j] waiting in row k's queue. Slot 1 enters at the next MultiplyMoving cycle. */
export interface SystolicWaiting {
  k: number;
  j: number;
  slot: number;
}

/** y[k][j] entering the first PE of row k. */
export interface SystolicEntering {
  k: number;
  j: number;
}

/**
 * One multiply-accumulate, done by the PE at row k, column i: z[i][j] += xᵀ[i][k] · y[k][j].
 * `terms` counts the products z[i][j] holds once this one is added.
 */
export interface SystolicProduct {
  i: number;
  k: number;
  j: number;
  terms: number;
}

/** z[i][j], complete and written to PSUM row i, column j. */
export interface SystolicOutput {
  i: number;
  j: number;
}

export interface SystolicFrame {
  /** Position in the schedule: 0 is the empty array, 1 is LoadStationary, 2 is cycle 0. */
  step: number;
  phase: SystolicPhase;
  /** The MultiplyMoving cycle, from 0; null for the two frames before it. */
  cycle: number | null;
  /** Whether the PEs hold the stationary elements listed in the model's `stationary`. */
  loaded: boolean;
  /** Moving values that have not entered the array, ordered by row, then column. */
  waiting: readonly SystolicWaiting[];
  /** Moving values entering the first PE column in this cycle. */
  entering: readonly SystolicEntering[];
  /** The multiply-accumulates of this cycle, at most one per PE, ordered by row, then column. */
  products: readonly SystolicProduct[];
  /** Outputs that received their last product in this cycle and are written to PSUM. */
  written: readonly SystolicOutput[];
  /** Products each output has accumulated so far: M rows of N counts. K means complete. */
  accumulated: readonly (readonly number[])[];
}

export interface SystolicModel extends SystolicShape {
  /** MultiplyMoving cycles from the first moving value entering to the last write: N + K + M - 2. */
  steps: number;
  /** What every PE holds from LoadStationary on, ordered by row, then column. */
  stationary: readonly SystolicStationary[];
  /** The empty array, LoadStationary, then one frame per MultiplyMoving cycle: `steps + 2` frames. */
  schedule: readonly SystolicFrame[];
}

/** MultiplyMoving cycles one matmul takes in the model: N to stream, K - 1 to fill, M - 1 to drain. */
export function systolicSteps({ k, m, n }: SystolicShape): number {
  return n + k + m - 2;
}

/** The cycle in which y[k][j] enters the first PE of row k. */
export function systolicEnterCycle(k: number, j: number): number {
  return j + k;
}

/** The cycle in which the PE at row k, column i multiplies xᵀ[i][k] by y[k][j]. */
export function systolicProductCycle(i: number, k: number, j: number): number {
  return i + j + k;
}

/** The cycle at whose end z[i][j] is complete and written to PSUM. */
export function systolicWriteCycle(shape: SystolicShape, i: number, j: number): number {
  return systolicProductCycle(i, shape.k - 1, j);
}

function checkShape(shape: SystolicShape): void {
  for (const [name, value] of Object.entries(shape) as [string, number][])
    if (!Number.isInteger(value) || value < 1)
      throw new RangeError(
        `Systolic model: ${name.toUpperCase()} must be a positive integer, got ${value}`,
      );
}

function buildFrame(shape: SystolicShape, step: number): SystolicFrame {
  const { k: rows, m: columns, n: moving } = shape;
  const cycle = step >= 2 ? step - 2 : null;
  // Before the first cycle every moving value is one slot further from the array.
  const now = cycle ?? -1;

  const waiting: SystolicWaiting[] = [];
  const entering: SystolicEntering[] = [];
  for (let k = 0; k < rows; k++)
    for (let j = 0; j < moving; j++) {
      const slot = systolicEnterCycle(k, j) - now;
      if (slot >= 1) waiting.push({ k, j, slot });
      else if (slot === 0) entering.push({ k, j });
    }

  const products: SystolicProduct[] = [];
  const written: SystolicOutput[] = [];
  if (cycle !== null)
    for (let k = 0; k < rows; k++)
      for (let i = 0; i < columns; i++) {
        // The moving column passing through this PE now, if any.
        const j = cycle - k - i;
        if (j < 0 || j >= moving) continue;
        products.push({ i, k, j, terms: k + 1 });
        if (k === rows - 1) written.push({ i, j });
      }

  const accumulated = Array.from({ length: columns }, (_, i) =>
    Array.from({ length: moving }, (__, j) => Math.min(rows, Math.max(0, now - i - j + 1))),
  );

  return {
    step,
    phase: SYSTOLIC_PHASES[Math.min(step, 2)],
    cycle,
    loaded: step >= 1,
    waiting,
    entering,
    products,
    written,
    accumulated,
  };
}

/** The full schedule for a K x M array and N moving columns. */
export function buildSystolicModel(shape: SystolicShape): SystolicModel {
  checkShape(shape);
  const { k, m, n } = shape;
  const steps = systolicSteps(shape);
  const stationary: SystolicStationary[] = [];
  for (let row = 0; row < k; row++)
    for (let column = 0; column < m; column++) stationary.push({ row, column, i: column, k: row });
  return {
    k,
    m,
    n,
    steps,
    stationary,
    schedule: Array.from({ length: steps + 2 }, (_, step) => buildFrame(shape, step)),
  };
}

/**
 * Runs the schedule on numbers: x is the stored K x M stationary matrix, y the K x N moving
 * matrix. Returns the M x N contents of PSUM, where an entry stays null until it is written.
 * It executes the frames' products and writes and uses no closed form, so comparing it with
 * xᵀ @ y checks the schedule.
 */
export function runSystolicSchedule(
  model: SystolicModel,
  x: readonly (readonly number[])[],
  y: readonly (readonly number[])[],
): (number | null)[][] {
  const { k: rows, m: columns, n: moving } = model;
  if (x.length !== rows || x.some((row) => row.length !== columns))
    throw new RangeError(`Systolic model: x must be ${rows} x ${columns}`);
  if (y.length !== rows || y.some((row) => row.length !== moving))
    throw new RangeError(`Systolic model: y must be ${rows} x ${moving}`);
  const held = new Map(model.stationary.map((pe) => [`${pe.row},${pe.column}`, x[pe.k][pe.i]]));
  const partial = Array.from({ length: columns }, () => Array.from({ length: moving }, () => 0));
  const psum: (number | null)[][] = Array.from({ length: columns }, () =>
    Array.from({ length: moving }, () => null),
  );
  for (const frame of model.schedule) {
    for (const { i, k, j } of frame.products) {
      if (!frame.loaded) throw new Error('Systolic model: a product before LoadStationary');
      partial[i][j] += held.get(`${k},${i}`)! * y[k][j];
    }
    for (const { i, j } of frame.written) psum[i][j] = partial[i][j];
  }
  return psum;
}

export interface SystolicOutputTimeline {
  /** One entry per k: the frame in which the PE at row k, column i adds its product to z[i][j]. */
  products: readonly { k: number; cycle: number; step: number }[];
  /** The frame at whose end z[i][j] is written to PSUM. */
  written: { cycle: number; step: number };
}

/** When z[i][j] receives each product and when it is written, read off the schedule. */
export function systolicOutputTimeline(
  model: SystolicModel,
  i: number,
  j: number,
): SystolicOutputTimeline {
  const products: { k: number; cycle: number; step: number }[] = [];
  let written: SystolicOutputTimeline['written'] | undefined;
  for (const frame of model.schedule) {
    if (frame.cycle === null) continue;
    for (const product of frame.products)
      if (product.i === i && product.j === j)
        products.push({ k: product.k, cycle: frame.cycle, step: frame.step });
    if (frame.written.some((output) => output.i === i && output.j === j))
      written = { cycle: frame.cycle, step: frame.step };
  }
  if (written === undefined) throw new RangeError(`Systolic model: no output z[${i}][${j}]`);
  return { products, written };
}
