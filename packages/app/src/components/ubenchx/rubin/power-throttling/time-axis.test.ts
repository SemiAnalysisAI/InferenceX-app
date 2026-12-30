import { describe, expect, it } from 'bun:test';

import { RUBIN_POWER_THROTTLING_RESULT } from './result';
import { piecewiseLogAxis } from './time-axis';

/** The axis of the page: 10 ms to 10 s, with 0.1 s at its middle. */
const axis = piecewiseLogAxis({ from: 0.01, breakpoint: 0.1, to: 10, split: 0.5 });

describe('piecewise log time axis', () => {
  it('puts the start at 0, the breakpoint at the middle and the end at 1', () => {
    expect(axis.position(0.01)).toBeCloseTo(0, 12);
    expect(axis.position(0.1)).toBe(0.5);
    expect(axis.position(10)).toBeCloseTo(1, 12);
  });

  it('is log base 10 inside each piece', () => {
    // One decade takes the left half, so a factor of sqrt(10) is a quarter of the axis.
    expect(axis.position(0.01 * Math.sqrt(10))).toBeCloseTo(0.25, 12);
    expect(axis.position(0.03)).toBeCloseTo(0.5 * Math.log10(3), 12);
    // Two decades share the right half: a quarter of the axis each.
    expect(axis.position(1)).toBeCloseTo(0.75, 12);
    expect(axis.position(0.3)).toBeCloseTo(0.5 + 0.25 * Math.log10(3), 12);
    expect(axis.position(3)).toBeCloseTo(0.75 + 0.25 * Math.log10(3), 12);
  });

  it('gives a decade twice the room before the breakpoint as after it', () => {
    const before = axis.position(0.1) - axis.position(0.01);
    const after = axis.position(1) - axis.position(0.1);
    expect(before / after).toBeCloseTo(2, 12);
  });

  it('rises with time over every window end of the run', () => {
    const times = RUBIN_POWER_THROTTLING_RESULT.powerThrottling.series[0].points.map(
      (point) => point.t,
    );
    expect(times.length).toBeGreaterThan(300);
    const positions = times.map((time) => axis.position(time));
    for (const [index, position] of positions.entries())
      if (index > 0) expect(position).toBeGreaterThan(positions[index - 1]);
  });

  it('inverts every position back to its time, on both sides of the breakpoint', () => {
    for (const time of [0.01, 0.02, 0.03, 0.05, 0.09, 0.1, 0.11, 0.3, 1, 3, 9.9, 10])
      expect(axis.invert(axis.position(time))).toBeCloseTo(time, 12);
    expect(axis.invert(0)).toBeCloseTo(0.01, 12);
    expect(axis.invert(0.5)).toBeCloseTo(0.1, 12);
    expect(axis.invert(1)).toBeCloseTo(10, 12);
    for (const position of [0, 0.1, 0.25, 0.5, 0.6, 0.75, 1])
      expect(axis.position(axis.invert(position))).toBeCloseTo(position, 12);
  });

  it('continues each piece beyond the ends of the axis, as a zoomed or padded plot needs', () => {
    // A decade below the start is another half of the axis; one above the end, another quarter.
    expect(axis.position(0.001)).toBeCloseTo(-0.5, 12);
    expect(axis.position(100)).toBeCloseTo(1.25, 12);
    expect(axis.invert(-0.02)).toBeLessThan(0.01);
    expect(axis.invert(1.02)).toBeGreaterThan(10);
    expect(axis.invert(axis.position(180))).toBeCloseTo(180, 9);
  });

  it('takes any split and breakpoint', () => {
    const uneven = piecewiseLogAxis({ from: 1, breakpoint: 100, to: 1000, split: 0.8 });
    expect(uneven.position(1)).toBeCloseTo(0, 12);
    expect(uneven.position(10)).toBeCloseTo(0.4, 12);
    expect(uneven.position(100)).toBeCloseTo(0.8, 12);
    expect(uneven.position(1000)).toBeCloseTo(1, 12);
    expect(uneven.invert(0.9)).toBeCloseTo(10 ** 2.5, 9);
  });

  it('rejects an axis that is not in order, or a split outside the axis', () => {
    expect(() => piecewiseLogAxis({ from: 0, breakpoint: 0.1, to: 10, split: 0.5 })).toThrow();
    expect(() => piecewiseLogAxis({ from: 0.1, breakpoint: 0.1, to: 10, split: 0.5 })).toThrow();
    expect(() => piecewiseLogAxis({ from: 0.01, breakpoint: 10, to: 10, split: 0.5 })).toThrow();
    expect(() => piecewiseLogAxis({ from: 0.01, breakpoint: 0.1, to: 10, split: 0 })).toThrow();
    expect(() => piecewiseLogAxis({ from: 0.01, breakpoint: 0.1, to: 10, split: 1 })).toThrow();
  });
});
