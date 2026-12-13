import { describe, expect, it } from 'bun:test';

import { SYSTOLIC_PE, SYSTOLIC_QUEUE, systolicLayout, type Box } from './layout';

const SHAPES = [3, 5, 8].map((n) => ({ k: 4, m: 4, n }));
const INDEX = [0, 1, 2, 3];

const right = (box: Box) => box.x + box.width;
const bottom = (box: Box) => box.y + box.height;
/** The numbers of an SVG path, in order. */
const numbers = (path: string) => path.match(/-?\d+(?:\.\d+)?/gu)!.map(Number);
const overlaps = (a: Box, b: Box) =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

describe('systolic array layout', () => {
  it('grows with N: the queue pushes the array right and the N-wide matrices widen', () => {
    expect(SHAPES.map((shape) => systolicLayout(shape).width)).toEqual([921, 1047, 1236]);
    expect(SHAPES.map((shape) => systolicLayout(shape).height)).toEqual([644, 644, 644]);
    expect(SHAPES.map((shape) => systolicLayout(shape).array.x)).toEqual([233, 293, 383]);
    expect(SHAPES.map((shape) => systolicLayout(shape).slots)).toEqual([6, 8, 11]);
  });

  it.each(SHAPES)('keeps every cell inside the drawing at N = $n', (shape) => {
    const layout = systolicLayout(shape);
    const moving = Array.from({ length: shape.n }, (_, j) => j);
    const boxes: Box[] = [
      ...INDEX.flatMap((k) => INDEX.map((i) => layout.pe(k, i))),
      ...INDEX.flatMap((k) => INDEX.map((i) => layout.stationary(k, i))),
      ...INDEX.flatMap((k) => moving.map((j) => layout.moving(k, j))),
      ...INDEX.flatMap((i) => moving.map((j) => layout.psum(i, j))),
      ...INDEX.map((k) => layout.queue(k, layout.slots)),
      ...INDEX.slice(0, 3).flatMap((k) => INDEX.map((i) => layout.transit(k, i))),
    ];
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(20);
      expect(right(box)).toBeLessThanOrEqual(layout.width - 20);
      expect(box.y).toBeGreaterThanOrEqual(20);
      expect(bottom(box)).toBeLessThanOrEqual(layout.height - 20);
    }
  });

  it.each(SHAPES)('keeps the queue clear of the row labels and of the array at N = $n', (shape) => {
    const layout = systolicLayout(shape);
    // The farthest slot any value starts in leaves room for `k=3` at x = 14.
    expect(layout.queue(3, layout.slots).x).toBe(46);
    expect(layout.rowLabel(3).x).toBe(14);
    const first = layout.queue(0, 1);
    expect(right(first)).toBe(layout.array.x - SYSTOLIC_QUEUE.gap);
    expect(layout.queue(0, 2).x).toBe(first.x - SYSTOLIC_QUEUE.dx);
    expect(overlaps(layout.queue(0, 2), first)).toBe(false);
    // A queue row is level with the cells inside its PE row.
    expect(first.y).toBe(layout.peMoving(0, 0).y);
  });

  it.each(SHAPES)(
    'separates the three matrices from each other and the array at N = $n',
    (shape) => {
      const layout = systolicLayout(shape);
      const stationaryRight = right(layout.stationary(0, 3));
      expect(stationaryRight).toBeLessThan(layout.array.x);
      expect(layout.moving(0, 0).x - stationaryRight).toBeGreaterThanOrEqual(60);
      expect(right(layout.moving(0, shape.n - 1))).toBeLessThan(right(layout.array));
      // Both matrices end above the arrows, which end above the array.
      expect(bottom(layout.stationary(3, 0))).toBeLessThan(layout.array.y - 60);
      // PSUM starts right of the last array column's wire and below the array.
      const lastWireX = layout.pe(3, 3).x + SYSTOLIC_PE.width / 2;
      expect(layout.psum(0, 0).x).toBeGreaterThan(lastWireX + 20);
      expect(layout.psum(0, 0).y).toBeGreaterThan(bottom(layout.array) + 30);
      expect(layout.legend(2).y + layout.legend(2).size).toBeLessThan(layout.height - 20);
      expect(layout.legend(0).y).toBeGreaterThan(bottom(layout.array) + 30);
    },
  );

  it('lays out z += x · y inside a PE without overlap', () => {
    const layout = systolicLayout({ k: 4, m: 4, n: 5 });
    const pe = layout.pe(2, 1);
    const [sum, held, passing] = [
      layout.peSum(2, 1),
      layout.peStationary(2, 1),
      layout.peMoving(2, 1),
    ];
    expect(pe).toEqual({ x: 449, y: 361, width: 138, height: 45 });
    for (const cell of [sum, held, passing]) {
      expect(cell.x).toBeGreaterThan(pe.x);
      expect(right(cell)).toBeLessThan(right(pe));
      expect(cell.y).toBeGreaterThan(pe.y);
      expect(bottom(cell)).toBeLessThan(bottom(pe));
    }
    expect(right(sum)).toBeLessThan(layout.pePlus(2, 1).x);
    expect(layout.pePlus(2, 1).x).toBeLessThan(held.x);
    expect(right(held)).toBeLessThan(layout.peDot(2, 1).x);
    expect(layout.peDot(2, 1).x).toBeLessThan(passing.x);
    // The partial sum on its way down sits between two PE rows, right of the arrow.
    const transit = layout.transit(2, 1);
    expect(transit.y).toBeGreaterThan(bottom(pe));
    expect(bottom(transit)).toBeLessThan(layout.pe(3, 1).y);
    expect(transit.x).toBeGreaterThan(layout.downArrow(2, 1).x);
    expect(right(transit)).toBeLessThan(layout.transitCount(2, 1).x);
  });

  it('spaces PEs one pitch apart, with the arrows in the gaps', () => {
    const layout = systolicLayout({ k: 4, m: 4, n: 5 });
    expect(layout.pe(0, 1).x - layout.pe(0, 0).x).toBe(SYSTOLIC_PE.dx);
    expect(layout.pe(1, 0).y - layout.pe(0, 0).y).toBe(SYSTOLIC_PE.dy);
    const across = layout.rightArrow(0, 0);
    expect(across.x1).toBeGreaterThan(right(layout.pe(0, 0)));
    expect(across.x2).toBeLessThan(layout.pe(0, 1).x);
    const down = layout.downArrow(0, 0);
    expect(down.y1).toBeGreaterThan(bottom(layout.pe(0, 0)));
    expect(down.y2).toBeLessThan(layout.pe(1, 0).y);
  });

  it.each(SHAPES)('routes column i of the array to row i of PSUM at N = $n', (shape) => {
    const layout = systolicLayout(shape);
    for (const i of INDEX) {
      // M x y1 V turn Q x y x+10 y H end
      const path = numbers(layout.wire(i));
      const [startX, startY, turnY] = path;
      const [endY, endX] = path.slice(6);
      const cell = layout.psum(i, 0);
      expect(startX).toBe(layout.pe(3, i).x + SYSTOLIC_PE.width / 2);
      expect(startY).toBeGreaterThan(bottom(layout.pe(3, i)));
      expect(turnY).toBeLessThan(endY);
      expect(endY).toBe(cell.y + cell.height / 2);
      expect(endX).toBeLessThan(cell.x);
      expect(endX).toBeGreaterThan(startX);
    }
  });

  it.each(SHAPES)(
    'lands the two instruction arrows on the array and on the queue at N = $n',
    (shape) => {
      const layout = systolicLayout(shape);
      const [loadX, loadY, loadTurn, loadEnd] = numbers(layout.loadArrow.path);
      expect(loadX).toBe((layout.stationary(0, 0).x + right(layout.stationary(0, 3))) / 2);
      expect(loadY).toBeGreaterThan(bottom(layout.stationary(3, 0)));
      expect(loadEnd).toBeLessThan(layout.array.x);
      expect(loadEnd).toBeGreaterThan(loadX);
      const [moveX, , moveTurn, queueX, queueY] = numbers(layout.multiplyArrow.path);
      expect(moveX).toBe((layout.moving(0, 0).x + right(layout.moving(0, shape.n - 1))) / 2);
      // The MultiplyMoving line runs below the LoadStationary arrow and above the column labels.
      expect(moveTurn).toBeGreaterThan(loadTurn + 10);
      expect(moveTurn).toBeLessThan(layout.columnLabel(0).y - 20);
      // It ends over a queue slot, just above the first queue row.
      expect(queueX).toBeGreaterThanOrEqual(layout.queue(0, layout.slots).x);
      expect(queueX).toBeLessThan(layout.array.x - SYSTOLIC_QUEUE.gap);
      expect(queueY).toBeLessThan(layout.queue(0, 1).y);
      expect(queueY).toBeGreaterThan(layout.array.y);
      // Each label starts right of its arrow's vertical run and above its horizontal run.
      expect(layout.loadArrow.label.x).toBeGreaterThan(loadX);
      expect(layout.loadArrow.label.y).toBeLessThan(loadTurn - 8);
      expect(layout.multiplyArrow.label.x).toBeGreaterThan(moveX);
      expect(layout.multiplyArrow.label.y).toBeLessThan(moveTurn - 8);
    },
  );
});
