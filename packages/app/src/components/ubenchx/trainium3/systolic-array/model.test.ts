import { describe, expect, it } from 'bun:test';

import {
  buildSystolicModel,
  runSystolicSchedule,
  systolicEnterCycle,
  systolicOutputTimeline,
  systolicProductCycle,
  systolicSteps,
  systolicWriteCycle,
  type SystolicShape,
} from './model';

const ARTIFACT: SystolicShape = { k: 4, m: 4, n: 5 };
const SHAPES: SystolicShape[] = [
  ARTIFACT,
  { k: 4, m: 4, n: 3 },
  { k: 4, m: 4, n: 8 },
  { k: 3, m: 2, n: 4 },
  { k: 1, m: 1, n: 1 },
  { k: 2, m: 5, n: 1 },
];

/** xᵀ @ y computed directly from the stored K x M stationary and K x N moving matrices. */
function reference(x: number[][], y: number[][]): number[][] {
  const columns = x[0].length;
  const moving = y[0].length;
  return Array.from({ length: columns }, (_, i) =>
    Array.from({ length: moving }, (__, j) => x.reduce((sum, row, k) => sum + row[i] * y[k][j], 0)),
  );
}

describe('systolic array schedule', () => {
  it.each(SHAPES)(
    'takes N + K + M - 2 MultiplyMoving cycles after two setup frames: %o',
    (shape) => {
      const model = buildSystolicModel(shape);
      expect(model.steps).toBe(shape.n + shape.k + shape.m - 2);
      expect(model.steps).toBe(systolicSteps(shape));
      expect(model.schedule).toHaveLength(model.steps + 2);
      expect(model.schedule.map((frame) => frame.step)).toEqual(
        Array.from({ length: model.steps + 2 }, (_, step) => step),
      );
      expect(model.schedule.map((frame) => frame.phase)).toEqual([
        'empty',
        'LoadStationary',
        ...Array.from({ length: model.steps }, () => 'MultiplyMoving'),
      ]);
      expect(model.schedule.map((frame) => frame.cycle)).toEqual([
        null,
        null,
        ...Array.from({ length: model.steps }, (_, cycle) => cycle),
      ]);
    },
  );

  it('counts 11 cycles for the artifact shape and N + 254 for the 128 x 128 Tensor Engine', () => {
    expect(systolicSteps(ARTIFACT)).toBe(11);
    expect(systolicSteps({ k: 4, m: 4, n: 3 })).toBe(9);
    expect(systolicSteps({ k: 4, m: 4, n: 8 })).toBe(14);
    for (const n of [8, 64, 512]) expect(systolicSteps({ k: 128, m: 128, n })).toBe(n + 254);
  });

  it.each(SHAPES)('parks xᵀ[i][k] in the PE at row k, column i: %o', (shape) => {
    const model = buildSystolicModel(shape);
    expect(model.stationary).toHaveLength(shape.k * shape.m);
    for (const pe of model.stationary) {
      expect(pe.k).toBe(pe.row);
      expect(pe.i).toBe(pe.column);
    }
    expect(new Set(model.stationary.map((pe) => `${pe.row},${pe.column}`)).size).toBe(
      shape.k * shape.m,
    );
    expect(model.schedule.map((frame) => frame.loaded)).toEqual([
      false,
      ...Array.from({ length: model.steps + 1 }, () => true),
    ]);
  });

  it.each(SHAPES)(
    'gives every z[i][j] exactly K products, one per k, in row order: %o',
    (shape) => {
      const model = buildSystolicModel(shape);
      const byOutput = new Map<string, { k: number; cycle: number; terms: number }[]>();
      for (const frame of model.schedule)
        for (const product of frame.products) {
          const key = `${product.i},${product.j}`;
          byOutput.set(key, [
            ...(byOutput.get(key) ?? []),
            { k: product.k, cycle: frame.cycle!, terms: product.terms },
          ]);
        }
      expect(byOutput.size).toBe(shape.m * shape.n);
      for (let i = 0; i < shape.m; i++)
        for (let j = 0; j < shape.n; j++) {
          const products = byOutput.get(`${i},${j}`)!;
          // One product per contraction index, added on consecutive cycles as the sum moves down.
          expect(products.map((product) => product.k)).toEqual(
            Array.from({ length: shape.k }, (_, k) => k),
          );
          expect(products.map((product) => product.terms)).toEqual(
            Array.from({ length: shape.k }, (_, k) => k + 1),
          );
          expect(products.map((product) => product.cycle)).toEqual(
            Array.from({ length: shape.k }, (_, k) => i + j + k),
          );
        }
    },
  );

  it.each(SHAPES)('uses each PE at most once per cycle and each pair once overall: %o', (shape) => {
    const model = buildSystolicModel(shape);
    let total = 0;
    const seen = new Set<string>();
    for (const frame of model.schedule) {
      const busy = frame.products.map((product) => `${product.k},${product.i}`);
      expect(new Set(busy).size).toBe(busy.length);
      if (frame.phase !== 'MultiplyMoving') expect(frame.products).toEqual([]);
      for (const { i, k, j } of frame.products) {
        expect(seen.has(`${i},${k},${j}`)).toBe(false);
        seen.add(`${i},${k},${j}`);
        expect(frame.cycle).toBe(systolicProductCycle(i, k, j));
      }
      total += frame.products.length;
    }
    expect(total).toBe(shape.k * shape.m * shape.n);
    // The first and the last cycle each do one product, so no cycle of the count is idle.
    expect(model.schedule[2].products).toEqual([{ i: 0, k: 0, j: 0, terms: 1 }]);
    expect(model.schedule.at(-1)!.products).toEqual([
      { i: shape.m - 1, k: shape.k - 1, j: shape.n - 1, terms: shape.k },
    ]);
  });

  it.each(SHAPES)('writes every output once, when its last product is added: %o', (shape) => {
    const model = buildSystolicModel(shape);
    const writes = new Map<string, number>();
    for (const frame of model.schedule) {
      for (const { i, j } of frame.written) {
        expect(writes.has(`${i},${j}`)).toBe(false);
        writes.set(`${i},${j}`, frame.cycle!);
        expect(frame.products).toContainEqual({ i, k: shape.k - 1, j, terms: shape.k });
      }
      // `accumulated` is the running count of products per output.
      for (let i = 0; i < shape.m; i++)
        for (let j = 0; j < shape.n; j++) {
          const done = model.schedule
            .slice(0, frame.step + 1)
            .reduce(
              (count, earlier) =>
                count + earlier.products.filter((p) => p.i === i && p.j === j).length,
              0,
            );
          expect(frame.accumulated[i][j]).toBe(done);
        }
    }
    expect(writes.size).toBe(shape.m * shape.n);
    for (let i = 0; i < shape.m; i++)
      for (let j = 0; j < shape.n; j++)
        expect(writes.get(`${i},${j}`)).toBe(systolicWriteCycle(shape, i, j));
    expect(model.schedule.at(-1)!.accumulated).toEqual(
      Array.from({ length: shape.m }, () => Array.from({ length: shape.n }, () => shape.k)),
    );
    expect(model.schedule[1].accumulated).toEqual(
      Array.from({ length: shape.m }, () => Array.from({ length: shape.n }, () => 0)),
    );
  });

  it.each(SHAPES)('skews the queue: y[k][j] enters row k at cycle j + k: %o', (shape) => {
    const model = buildSystolicModel(shape);
    const all = shape.k * shape.n;
    // Nothing moves during LoadStationary: both setup frames hold the same queue.
    expect(model.schedule[0].waiting).toHaveLength(all);
    expect(model.schedule[1].waiting).toEqual(model.schedule[0].waiting);
    for (const { k, j, slot } of model.schedule[0].waiting) expect(slot).toBe(j + k + 1);
    const entered = new Map<string, number>();
    for (const frame of model.schedule) {
      for (const { k, j } of frame.entering) {
        expect(entered.has(`${k},${j}`)).toBe(false);
        entered.set(`${k},${j}`, frame.cycle!);
        // It enters at the first PE column, where it is multiplied in the same cycle.
        expect(frame.products).toContainEqual({ i: 0, k, j, terms: k + 1 });
      }
      for (const { k, j, slot } of frame.waiting) {
        expect(slot).toBeGreaterThanOrEqual(1);
        expect(slot).toBe(systolicEnterCycle(k, j) - (frame.cycle ?? -1));
      }
      expect(frame.waiting.length + entered.size).toBe(all);
    }
    for (let k = 0; k < shape.k; k++)
      for (let j = 0; j < shape.n; j++) expect(entered.get(`${k},${j}`)).toBe(j + k);
  });

  it('times the named cells of the artifact shape', () => {
    const model = buildSystolicModel(ARTIFACT);
    const at = (cycle: number) => model.schedule[cycle + 2];

    // Cycle 0: only y[0][0] has entered, and the top-left PE starts z[0][0].
    expect(at(0).entering).toEqual([{ k: 0, j: 0 }]);
    expect(at(0).products).toEqual([{ i: 0, k: 0, j: 0, terms: 1 }]);
    expect(at(0).written).toEqual([]);

    // Row 3 starts three cycles after row 0.
    expect(at(2).entering).toEqual([
      { k: 0, j: 2 },
      { k: 1, j: 1 },
      { k: 2, j: 0 },
    ]);
    expect(at(3).entering).toContainEqual({ k: 3, j: 0 });

    // z[0][0] gets its fourth product in the bottom-left PE at cycle K - 1 = 3 and is written.
    expect(at(3).products).toContainEqual({ i: 0, k: 3, j: 0, terms: 4 });
    expect(at(3).written).toEqual([{ i: 0, j: 0 }]);
    expect(at(3).accumulated[0]).toEqual([4, 3, 2, 1, 0]);
    expect(at(3).accumulated[3]).toEqual([1, 0, 0, 0, 0]);

    // Cycle 6: the PE at row 2, column 1 does z[1][3] += xᵀ[1][2] · y[2][3], its third product.
    expect(at(6).products).toContainEqual({ i: 1, k: 2, j: 3, terms: 3 });
    expect(at(6).entering).toEqual([
      { k: 2, j: 4 },
      { k: 3, j: 3 },
    ]);
    expect(at(6).written).toEqual([
      { i: 0, j: 3 },
      { i: 1, j: 2 },
      { i: 2, j: 1 },
      { i: 3, j: 0 },
    ]);

    // The last moving value, y[3][4], enters at cycle N + K - 2 = 7.
    expect(at(7).entering).toEqual([{ k: 3, j: 4 }]);
    expect(at(7).waiting).toEqual([]);
    expect(at(8).entering).toEqual([]);

    // The last output, z[3][4], is written in the last cycle, N + K + M - 3 = 10.
    expect(systolicWriteCycle(ARTIFACT, 3, 4)).toBe(10);
    expect(at(10).products).toEqual([{ i: 3, k: 3, j: 4, terms: 4 }]);
    expect(at(10).written).toEqual([{ i: 3, j: 4 }]);
  });

  it.each(SHAPES)('computes xᵀ @ y on sample matrices: %o', (shape) => {
    const model = buildSystolicModel(shape);
    // Distinct, sign-mixed integers, so a swapped index or a missing term changes the result.
    const x = Array.from({ length: shape.k }, (_, k) =>
      Array.from({ length: shape.m }, (__, i) => (k + 1) * 7 - (i + 2) * 3 + k * i),
    );
    const y = Array.from({ length: shape.k }, (_, k) =>
      Array.from({ length: shape.n }, (__, j) => (j + 1) * 5 - (k + 3) * 2 + ((k * j) % 4)),
    );
    expect(runSystolicSchedule(model, x, y)).toEqual(reference(x, y));
  });

  it('matches a hand-computed 2 x 2 product and writes nothing early', () => {
    const model = buildSystolicModel({ k: 2, m: 2, n: 2 });
    // Stored x is K x M, so xᵀ = [[1, 3], [2, 4]]; y = [[5, 6], [7, 8]].
    const x = [
      [1, 2],
      [3, 4],
    ];
    const y = [
      [5, 6],
      [7, 8],
    ];
    expect(runSystolicSchedule(model, x, y)).toEqual([
      [26, 30],
      [38, 44],
    ]);
    // Stopped before the last cycle, the last output is not in PSUM yet.
    const partial = { ...model, schedule: model.schedule.slice(0, -1) };
    expect(runSystolicSchedule(partial, x, y)).toEqual([
      [26, 30],
      [38, null],
    ]);
  });

  it('reads the timeline of one output off the schedule', () => {
    const model = buildSystolicModel(ARTIFACT);
    // z[1][2]: one product per row on cycles 3 to 6, written at the end of cycle 6 (step 8).
    expect(systolicOutputTimeline(model, 1, 2)).toEqual({
      products: [
        { k: 0, cycle: 3, step: 5 },
        { k: 1, cycle: 4, step: 6 },
        { k: 2, cycle: 5, step: 7 },
        { k: 3, cycle: 6, step: 8 },
      ],
      written: { cycle: 6, step: 8 },
    });
    expect(systolicOutputTimeline(model, 0, 0).written).toEqual({ cycle: 3, step: 5 });
    expect(systolicOutputTimeline(model, 3, 4).written).toEqual({ cycle: 10, step: 12 });
    for (let i = 0; i < ARTIFACT.m; i++)
      for (let j = 0; j < ARTIFACT.n; j++) {
        const { products, written } = systolicOutputTimeline(model, i, j);
        expect(products.map((product) => product.cycle)).toEqual(
          [0, 1, 2, 3].map((k) => systolicProductCycle(i, k, j)),
        );
        expect(written.cycle).toBe(systolicWriteCycle(ARTIFACT, i, j));
        expect(written.step).toBe(products.at(-1)!.step);
      }
    expect(() => systolicOutputTimeline(model, 4, 0)).toThrow('no output z[4][0]');
    expect(() => systolicOutputTimeline(model, 0, 5)).toThrow('no output z[0][5]');
  });

  it('rejects shapes and matrices that do not fit', () => {
    expect(() => buildSystolicModel({ k: 0, m: 4, n: 5 })).toThrow('K must be a positive integer');
    expect(() => buildSystolicModel({ k: 4, m: 4, n: 2.5 })).toThrow(
      'N must be a positive integer',
    );
    expect(() => buildSystolicModel({ k: 4, m: -1, n: 5 })).toThrow('M must be a positive integer');
    const model = buildSystolicModel({ k: 2, m: 2, n: 2 });
    const square = [
      [1, 2],
      [3, 4],
    ];
    expect(() => runSystolicSchedule(model, [[1, 2]], square)).toThrow('x must be 2 x 2');
    expect(() => runSystolicSchedule(model, square, [[1], [2]])).toThrow('y must be 2 x 2');
  });
});
