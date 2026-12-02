import { describe, expect, it } from 'bun:test';

import { POINT_LABEL, labelShift, markBox } from './chart-marks';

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

describe('markBox', () => {
  const plot = { width: 300, height: 200 };
  const clear = { boxes: [], points: [], lines: [] };

  it('puts a point label above its point', () => {
    expect(markBox({ x: 100, y: 100 }, 8, plot, clear, POINT_LABEL)).toEqual({
      x0: 96,
      x1: 104,
      y0: 82,
      y1: 94,
    });
  });

  it('puts a point label below its point when an earlier mark has the space above', () => {
    const badge = { x0: 80, x1: 120, y0: 72, y1: 88 };
    expect(markBox({ x: 100, y: 100 }, 8, plot, { ...clear, boxes: [badge] }, POINT_LABEL)).toEqual(
      { x0: 96, x1: 104, y0: 106, y1: 118 },
    );
  });
});
