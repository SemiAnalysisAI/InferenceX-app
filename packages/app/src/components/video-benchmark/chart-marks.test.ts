import { describe, expect, it } from 'bun:test';

import { POINT_LABEL, coversDot, labelShift, markBox, repeatsLabel } from './chart-marks';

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

describe('repeatsLabel', () => {
  // H100 and H200 at 8 GPUs, 3 px apart, as the published MiniMax-H3 chart draws them.
  const drawn = [{ x: 53, y: 27, says: '8' }];

  it('lets a touching point share the label that already names its GPU count', () => {
    expect(repeatsLabel({ x: 56, y: 30 }, '8', drawn)).toBe(true);
  });

  it('keeps the label of a touching point that says something else, and of one further off', () => {
    expect(repeatsLabel({ x: 56, y: 30 }, '4', drawn)).toBe(false);
    expect(repeatsLabel({ x: 75, y: 30 }, '8', drawn)).toBe(false);
  });
});

describe('coversDot', () => {
  const own = { x: 100, y: 100 };
  const above = { x0: 96, x1: 104, y0: 82, y1: 94 };

  it('finds another point under a label, never the label’s own point', () => {
    expect(coversDot(above, own, [own])).toBe(false);
    expect(coversDot(above, own, [own, { x: 102, y: 90 }])).toBe(true);
    expect(coversDot(above, own, [own, { x: 120, y: 90 }])).toBe(false);
  });
});
