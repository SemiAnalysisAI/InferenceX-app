import { describe, expect, it } from 'bun:test';
import * as d3 from 'd3';

import { samplePath } from './plot-obstacles';

describe('samplePath', () => {
  it('follows a d3 curve through its data points', () => {
    const data: [number, number][] = [
      [0, 100],
      [60, 40],
      [200, 10.5],
    ];
    const samples = samplePath(d3.line().curve(d3.curveMonotoneX)(data)!)!;
    for (const [x, y] of data) {
      expect(samples.some(({ point }) => point.x === x && point.y === y)).toBe(true);
    }
    // Monotone in, monotone out, without gaps.
    for (let i = 1; i < samples.length; i++) {
      const [a, b] = [samples[i - 1].point, samples[i].point];
      expect(b.x).toBeGreaterThan(a.x);
      expect(b.y).toBeLessThanOrEqual(a.y);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(20);
    }
  });

  it('starts a new stretch at each move and leaves other commands to the browser', () => {
    expect(samplePath('M0,0L10,0M50,-5L60,1e1')?.map((s) => s.isMove)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(samplePath('M0,0A5,5,0,0,1,10,10')).toBeNull();
  });
});
