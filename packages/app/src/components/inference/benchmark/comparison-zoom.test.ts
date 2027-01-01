import { expect, it, mock } from 'bun:test';
import { scaleLinear, type ZoomTransform } from 'd3';

import { focusComparison } from './comparison-zoom';

const xScale = scaleLinear([0, 2000], [0, 320]);
const yScale = scaleLinear([0, 3500], [500, 0]);

function chart() {
  const zoomTo = mock((_transform: ZoomTransform) => {});
  return {
    zoomTo,
    handle: { zoomTo, getScales: () => ({ xScale, yScale }) },
  };
}

it('brings the target and readings into view without changing any measurement or axis', () => {
  for (const [speed, a, b] of [
    [400, 95.89, 111.9],
    [5, 100, 100],
    [1975, 3000, 3100],
    [40, 9, 2000],
    [300, 350, 3400],
    [300, 3490, 5],
  ]) {
    const { zoomTo, handle } = chart();
    focusComparison(handle, speed, [a, b]);
    const [transform] = zoomTo.mock.calls[0];
    expect(transform.k).toBeGreaterThan(1);
    expect(transform.k).toBeLessThanOrEqual(8);
    const x = transform.applyX(xScale(speed));
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(320);
    for (const value of [a, b]) {
      const y = transform.applyY(yScale(value));
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(500);
    }
    focusComparison(handle, speed, [a, b]);
    expect(zoomTo.mock.calls[1][0]).toEqual(transform);
  }
  expect(xScale.domain()).toEqual([0, 2000]);
  expect(yScale.domain()).toEqual([0, 3500]);
});

it('ignores an unmounted chart and readings outside the plotted range', () => {
  const { zoomTo, handle } = chart();
  focusComparison(null, 400, [111.9]);
  focusComparison(handle, 400, []);
  focusComparison(handle, 400, [3501]);
  focusComparison(handle, 2200, [95]);
  focusComparison(handle, 400, [0, 3500]);
  expect(zoomTo).not.toHaveBeenCalled();
});
