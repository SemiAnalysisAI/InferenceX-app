import { describe, expect, it } from 'bun:test';

import { badgeBox, type Box, labelShift, RING_REACH } from './chart-marks';

describe('labelShift', () => {
  it('moves a label off the left edge', () => {
    expect(labelShift(4, 20, 300)).toBe(8);
  });

  it('moves a label off the right edge', () => {
    expect(labelShift(296, 20, 300)).toBe(-8);
  });

  it('leaves a label inside the plot alone', () => {
    expect(labelShift(150, 20, 300)).toBe(0);
  });
});

const plot = { width: 300, height: 200 };
const none = { boxes: [], points: [], lines: [] };
/** Whether `box` reaches any point's mark and ring. */
const coversPoint = (box: Box, points: readonly { x: number; y: number }[]) =>
  points.some(
    (point) =>
      box.x0 < point.x + RING_REACH &&
      point.x - RING_REACH < box.x1 &&
      box.y0 < point.y + RING_REACH &&
      point.y - RING_REACH < box.y1,
  );

describe('badgeBox', () => {
  it('sits centred above a point with room around it', () => {
    const box = badgeBox({ x: 150, y: 100 }, 40, plot, none);
    expect(box.y1).toBeLessThan(100);
    expect((box.x0 + box.x1) / 2).toBe(150);
  });

  it('goes below a point at the top of the plot', () => {
    const box = badgeBox({ x: 150, y: 10 }, 40, plot, none);
    expect(box.y0).toBeGreaterThan(10);
  });

  it('moves beside a point whose neighbours sit above and below it', () => {
    const points = [
      { x: 150, y: 100 },
      { x: 150, y: 76 },
      { x: 150, y: 124 },
    ];
    const box = badgeBox(points[0], 40, plot, { ...none, points });
    expect(coversPoint(box, points)).toBe(false);
    expect(box.y0).toBeLessThan(100);
    expect(box.y1).toBeGreaterThan(100);
  });

  it('steps a row further out when every slot next to a point covers a neighbour', () => {
    // The /vgx B200 8 GPU point and its neighbours on a 393px phone, relative to that point.
    const at = { x: 120, y: 150 };
    const points = [
      [0, 0],
      [-7, -12],
      [15, 3],
      [42, 9],
      [-4, -34],
      [6, -27],
      [58, -2],
      [0, -52],
      [14, -41],
      [44, -40],
      [98, -32],
    ].map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy }));
    const box = badgeBox(at, 55, plot, { ...none, points });
    expect(coversPoint(box, points)).toBe(false);
  });

  it('keeps clear of an earlier badge', () => {
    const earlier = { x0: 130, x1: 170, y0: 72, y1: 88 };
    const box = badgeBox({ x: 150, y: 100 }, 40, plot, { ...none, boxes: [earlier] });
    expect(box.y0 >= earlier.y1 || box.y1 <= earlier.y0 || box.x0 >= earlier.x1).toBe(true);
  });

  it('stays inside the plot next to its edge', () => {
    const box = badgeBox({ x: 4, y: 196 }, 60, plot, none);
    expect(box.x0).toBeGreaterThanOrEqual(0);
    expect(box.y1).toBeLessThanOrEqual(plot.height);
  });
});
