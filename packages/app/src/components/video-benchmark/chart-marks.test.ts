import { describe, expect, it } from 'bun:test';

import { labelShift } from './chart-marks';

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
