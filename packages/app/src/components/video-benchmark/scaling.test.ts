import { describe, expect, it } from 'bun:test';
import { withoutMapGroupBy } from '@/test/helpers';
import { scalingLine } from './scaling';

/** A cell of 20 valid clips: its GPU count, median seconds, wall seconds and modelled $ per clip. */
const cell = (
  participating: number,
  p50: number | null,
  wallSeconds: number | null,
  perVideo: number | null,
) => ({
  point: { participating, p50, wallSeconds, valid: 20 },
  cost: {
    participating: perVideo === null ? null : { perVideo, perVideoSecond: null, perHour: 1 },
    allocated: null,
  },
});

describe('scalingLine', () => {
  it('lets the faster layout stand for a GPU count two layouts share, at the baseline and above it', () => {
    const slow = cell(2, 220, 4400, 0.14),
      fast = cell(2, 200, 4000, 0.13),
      four = cell(4, 110, 2200, 0.143);
    const line = scalingLine([slow, fast, cell(4, 120, 2400, 0.15), four], 'participating')!;
    expect(line.baseline).toBe(fast);
    expect(line.steps.map((step) => step.cell)).toEqual([four]);
  });

  it('draws the same line in browsers without Map.groupBy', () => {
    const cells = [cell(2, 220, 4400, 0.14), cell(2, 200, 4000, 0.13), cell(4, 110, 2200, 0.143)];
    expect(withoutMapGroupBy(() => scalingLine(cells, 'participating'))).toEqual(
      scalingLine(cells, 'participating'),
    );
  });
});
