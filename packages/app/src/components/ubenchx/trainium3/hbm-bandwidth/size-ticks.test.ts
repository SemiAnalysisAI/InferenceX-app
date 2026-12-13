import { describe, expect, it } from 'bun:test';
import { scaleLog } from 'd3';

import { hbmSizeTicks } from './size-ticks';

const sizes = [64, 128, 256, 512, 1024, 2048, 4096];
const axis = (width: number) => scaleLog().domain([59, 4450]).range([0, width]);
const labelWidth = (kib: number) => (kib < 1024 ? 42 : 31);

describe('HBM transfer-size ticks', () => {
  it('keeps both ends and spaces labels by projected distance on phones', () => {
    for (const width of [211, 226, 266]) {
      const scale = axis(width);
      const ticks = hbmSizeTicks(sizes, scale, labelWidth);
      expect(ticks).toEqual([64, 256, 1024, 4096]);
      for (const [i, tick] of ticks.entries()) {
        if (i > 0) expect(scale(tick) - scale(ticks[i - 1])).toBeGreaterThanOrEqual(54);
      }
    }
  });

  it('restores every size on a wide plot or export', () => {
    expect(hbmSizeTicks(sizes, axis(860), labelWidth)).toEqual(sizes);
  });

  it('recomputes visible endpoints when zooming between sizes', () => {
    const scale = axis(226);
    expect(hbmSizeTicks(sizes, scale.domain([120, 1100]), labelWidth)).toEqual([
      128, 256, 512, 1024,
    ]);
    expect(hbmSizeTicks(sizes, scale.domain([500, 540]), labelWidth)).toEqual([512]);
    expect(hbmSizeTicks(sizes, scale.domain([600, 800]), labelWidth)).toEqual([]);
  });

  it('reserves space for the clamped rightmost label after panning', () => {
    const scale = axis(162).domain([64, 512]);
    expect(hbmSizeTicks(sizes, scale, labelWidth)).toEqual([64, 128, 512]);
  });
});
