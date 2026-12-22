import type { SystolicShape } from './model';

/**
 * Geometry of the systolic-array diagram in SVG user units, which are CSS pixels at the diagram's
 * natural size. The arrangement is the owner's original: the stationary matrix above the queue,
 * the moving matrix above the array's right half, the PE array in the middle, PSUM below its right
 * edge and the legend below its left edge. The queue and both N-wide matrices grow with N, so the
 * array's left edge and the width of the drawing depend on N.
 */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A PE, wide enough for `z += x · y` with three cells. */
const PE = { width: 138, height: 45, dx: 156, dy: 76 } as const;
/** A cell inside a PE, or a partial sum on its way down. */
const CELL = { width: 30, height: 22 } as const;
/** A moving value waiting in the queue. */
const QUEUE = { width: 28, dx: 30, gap: 9 } as const;
/** A cell of the stationary, moving and PSUM matrices. */
const MATRIX = { width: 30, height: 21, dx: 33, dy: 26 } as const;

const MARGIN = 22;
const LABEL_X = 14;
/** Room left of the queue for the `k=` row labels. */
const QUEUE_LEFT = 46;
const TITLE_BASELINE = 22;
const MATRIX_TOP = 34;
/** The elbow arrows and the `i=` column labels sit between the matrices and the array. */
const MATRIX_TO_ARRAY = 76;

export const SYSTOLIC_PE = PE;
export const SYSTOLIC_CELL = CELL;
export const SYSTOLIC_MATRIX = MATRIX;
export const SYSTOLIC_QUEUE = QUEUE;

export function systolicLayout({ k: rows, m: columns, n: moving }: SystolicShape) {
  // The last row's last value starts this many slots from the array.
  const slots = moving + rows - 1;
  const arrayLeft = QUEUE_LEFT + QUEUE.gap + QUEUE.width + (slots - 1) * QUEUE.dx;
  const matrixHeight = (rows - 1) * MATRIX.dy + MATRIX.height;
  const matrixBottom = MATRIX_TOP + matrixHeight;
  const arrayTop = matrixBottom + MATRIX_TO_ARRAY;
  const arrayRight = arrayLeft + (columns - 1) * PE.dx + PE.width;
  const arrayBottom = arrayTop + (rows - 1) * PE.dy + PE.height;

  const peX = (column: number) => arrayLeft + column * PE.dx;
  const peY = (row: number) => arrayTop + row * PE.dy;
  const cellY = (row: number) => peY(row) + (PE.height - CELL.height) / 2;

  const stationaryWidth = (columns - 1) * MATRIX.dx + MATRIX.width;
  const stationaryLeft = arrayLeft - 10 - stationaryWidth;
  const movingWidth = (moving - 1) * MATRIX.dx + MATRIX.width;
  const movingRight = arrayRight - 118;
  const movingLeft = movingRight - movingWidth;

  const psumLeft = peX(columns - 1) + PE.width / 2 + MATRIX.dx;
  const psumTop = arrayBottom + 43;
  const psumRight = psumLeft + movingWidth;
  const psumBottom = psumTop + (columns - 1) * MATRIX.dy + MATRIX.height;

  const queueSlotX = (slot: number) => arrayLeft - QUEUE.gap - QUEUE.width - (slot - 1) * QUEUE.dx;
  const stationaryCenter = stationaryLeft + stationaryWidth / 2;
  const movingCenter = movingLeft + movingWidth / 2;
  // The MultiplyMoving arrow lands on the queue, a few slots out from the array.
  const queueArrowX = queueSlotX(Math.min(5, slots)) + QUEUE.width / 2;

  return {
    width: Math.max(arrayRight, psumRight) + MARGIN,
    height: psumBottom + 20,
    slots,
    array: {
      x: arrayLeft,
      y: arrayTop,
      width: arrayRight - arrayLeft,
      height: arrayBottom - arrayTop,
    },

    /** The PE at array row `row`, column `column`. */
    pe: (row: number, column: number): Box => ({
      x: peX(column),
      y: peY(row),
      width: PE.width,
      height: PE.height,
    }),
    /** Inside a PE, left to right: the partial sum, `+=`, the stationary cell, `·`, the moving cell. */
    peSum: (row: number, column: number): Box => ({ x: peX(column) + 10, y: cellY(row), ...CELL }),
    pePlus: (row: number, column: number) => ({ x: peX(column) + 49, y: peY(row) + PE.height / 2 }),
    peStationary: (row: number, column: number): Box => ({
      x: peX(column) + 58,
      y: cellY(row),
      ...CELL,
    }),
    peDot: (row: number, column: number) => ({ x: peX(column) + 93, y: peY(row) + PE.height / 2 }),
    peMoving: (row: number, column: number): Box => ({
      x: peX(column) + 98,
      y: cellY(row),
      ...CELL,
    }),
    /** The arrow carrying a moving value to the next column. */
    rightArrow: (row: number, column: number) => ({
      x1: peX(column) + PE.width + 2,
      x2: peX(column + 1) - 3,
      y: peY(row) + PE.height / 2,
    }),
    /** The arrow carrying a partial sum to the next row. */
    downArrow: (row: number, column: number) => ({
      x: peX(column) + PE.width / 2,
      y1: peY(row) + PE.height + 2,
      y2: peY(row + 1) - 3,
    }),
    /** The partial sum drawn on its way to the next row, and its `terms/K` count. */
    transit: (row: number, column: number): Box => ({
      x: peX(column) + PE.width / 2 + 6,
      y: peY(row) + PE.height + 5,
      width: CELL.width,
      height: MATRIX.height,
    }),
    transitCount: (row: number, column: number) => ({
      x: peX(column) + PE.width / 2 + CELL.width + 12,
      y: peY(row) + PE.height + 5 + MATRIX.height / 2,
    }),

    rowLabel: (row: number) => ({ x: LABEL_X, y: peY(row) + PE.height / 2 }),
    columnLabel: (column: number) => ({ x: peX(column) + PE.width / 2, y: arrayTop - 8 }),

    /** A queue slot of row `row`; slot 1 is next to the array. */
    queue: (row: number, slot: number): Box => ({
      x: queueSlotX(slot),
      y: cellY(row),
      width: QUEUE.width,
      height: CELL.height,
    }),

    stationaryTitle: { x: stationaryLeft, y: TITLE_BASELINE },
    /** The stored x[k][i] in the stationary matrix: row k, column i. */
    stationary: (row: number, column: number): Box => ({
      x: stationaryLeft + column * MATRIX.dx,
      y: MATRIX_TOP + row * MATRIX.dy,
      width: MATRIX.width,
      height: MATRIX.height,
    }),
    movingTitle: { x: movingRight, y: TITLE_BASELINE },
    /** y[k][j] in the moving matrix: row k, column j. */
    moving: (row: number, column: number): Box => ({
      x: movingLeft + column * MATRIX.dx,
      y: MATRIX_TOP + row * MATRIX.dy,
      width: MATRIX.width,
      height: MATRIX.height,
    }),
    psumTitle: { x: psumLeft, y: arrayBottom + 16 },
    /** z[i][j] in PSUM: row i, column j. */
    psum: (row: number, column: number): Box => ({
      x: psumLeft + column * MATRIX.dx,
      y: psumTop + row * MATRIX.dy,
      width: MATRIX.width,
      height: MATRIX.height,
    }),

    /** LoadStationary: from under the stationary matrix to the array's top-left corner. */
    loadArrow: {
      path: `M${stationaryCenter} ${matrixBottom + 6} V${matrixBottom + 28} H${arrayLeft - 6}`,
      label: { x: stationaryCenter + 9, y: matrixBottom + 15 },
    },
    /** MultiplyMoving: from under the moving matrix, across the array, down onto the queue. */
    multiplyArrow: {
      path: `M${movingCenter} ${matrixBottom + 6} V${matrixBottom + 44} H${queueArrowX} V${arrayTop + 6}`,
      label: { x: movingCenter + 9, y: matrixBottom + 24 },
    },
    /** From the bottom of array column `column` to PSUM row `column`. */
    wire: (column: number) => {
      const x = peX(column) + PE.width / 2;
      const y = psumTop + column * MATRIX.dy + MATRIX.height / 2;
      return `M${x} ${arrayBottom + 2} V${y - 10} Q${x} ${y} ${x + 10} ${y} H${psumLeft - 5}`;
    },

    legend: (index: number) => ({ x: 30, y: arrayBottom + 52 + index * 27, size: 16 }),
  };
}

export type SystolicLayout = ReturnType<typeof systolicLayout>;
