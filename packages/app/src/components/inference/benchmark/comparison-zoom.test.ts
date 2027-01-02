// @test-environment jsdom
import { expect, it, mock } from 'bun:test';
import { scaleLinear, select, timerFlush, zoomIdentity, type ZoomTransform } from 'd3';

import {
  captureComparisonZoom,
  reconcilePairFrame,
  frameCrowdedPair,
  focusComparison,
  keepComparisonVisible,
  restoreComparisonZoom,
} from './comparison-zoom';

const xScale = scaleLinear([0, 2000], [0, 320]);
const yScale = scaleLinear([0, 3500], [500, 0]);

function chart() {
  const zoomTo = mock((_transform: ZoomTransform) => {});
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  return {
    zoomTo,
    svg,
    handle: { zoomTo, getSvgElement: () => svg, getScales: () => ({ xScale, yScale }) },
  };
}

function expectVisible(transform: ZoomTransform, speed: number, values: number[]) {
  expect(transform.k).toBeGreaterThan(1);
  expect(transform.k).toBeLessThanOrEqual(8);
  const x = transform.applyX(xScale(speed));
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x).toBeLessThanOrEqual(320);
  for (const value of values) {
    const y = transform.applyY(yScale(value));
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(500);
  }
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
    expectVisible(transform, speed, [a, b]);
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

// Visible speeds 250–1250, visible values 875–2625 on the inverted y-axis.
const manual = zoomIdentity.translate(-80, -250).scale(2);

const surrounding = [
  { x: 396.83, y: 98.32 },
  { x: 490.2, y: 61.04 },
  { x: 344.83, y: 141 },
  { x: 515.46, y: 81.32 },
];

it('frames a pair crowded along the bottom while retaining the measured runs around it', () => {
  const { zoomTo, handle } = chart();
  frameCrowdedPair(handle, 400, [95.89, 111.9], surrounding);
  expect(zoomTo).toHaveBeenCalledTimes(1);
  const [transform] = zoomTo.mock.calls[0];
  expectVisible(transform, 400, [95.89, 111.9]);
  for (const p of surrounding) expectVisible(transform, p.x, [p.y]);
  expect(transform.applyX(xScale(400))).toBeCloseTo(160);
});

it('releases only an untouched automatic view when a filter or the axes change', () => {
  const { svg, handle, zoomTo } = chart();
  const frame = frameCrowdedPair(handle, 400, [95.89, 111.9], surrounding);
  expect(frame).toBeDefined();
  const applied = zoomTo.mock.calls[0][0];
  select(svg).property('__zoom', applied);
  expect(reconcilePairFrame(handle, frame!, true)).toBe(frame!);
  const changed = {
    ...handle,
    getScales: () => ({ xScale, yScale: yScale.copy().domain([0, 200]) }),
  };
  expect(reconcilePairFrame(changed, frame!, true)).toBeNull();
  expect(zoomTo).toHaveBeenLastCalledWith(zoomIdentity);
  expect(reconcilePairFrame(handle, frame!, false)).toBeNull();
  expect(zoomTo).toHaveBeenCalledTimes(3);
  select(svg).property('__zoom', applied.translate(10, 0));
  expect(reconcilePairFrame(changed, frame!, true)).toBeNull();
  expect(zoomTo).toHaveBeenCalledTimes(3);
});

for (const view of ['Chart', 'Table']) {
  it(`tracks automatic recentering after a speed edit in ${view} unless the reader took control`, () => {
    const { svg, handle, zoomTo } = chart();
    const element = select(svg);
    zoomTo.mockImplementation((transform) => {
      element.property('__zoom', transform);
    });
    const values = [95.89, 111.9];
    const initial = frameCrowdedPair(handle, 400, values, surrounding)!;
    expect(initial.k).toBe(6);
    const applied = zoomTo.mock.calls[0][0];
    const edit = (speed: number) => {
      if (view === 'Chart') return keepComparisonVisible(handle, speed, values, initial);
      const saved = captureComparisonZoom(handle);
      element.property('__zoom', zoomIdentity); // Table remounts the chart.
      return restoreComparisonZoom(handle, saved, speed, values, initial);
    };
    expect(edit(410)).toEqual(initial);
    const moved = edit(1800);
    expect(moved?.k).toBe(8);
    expect(moved).toEqual(captureComparisonZoom(handle));
    expect(reconcilePairFrame(handle, moved!, true)).toBe(moved!);
    expect(reconcilePairFrame(handle, moved!, false)).toBeNull();
    expect(zoomTo).toHaveBeenLastCalledWith(zoomIdentity);

    for (const adjusted of [applied.translate(10, 0), manual]) {
      element.property('__zoom', adjusted);
      expect(edit(1800)).toBeNull();
      expect(captureComparisonZoom(handle)).toEqual(moved);
    }
  });
}

it('does not save a partial transform while resetting to the full range', () => {
  const { svg, handle } = chart();
  const element = select(svg).property('__zoom', manual);
  element.transition('zoom').duration(300);
  try {
    timerFlush();
    expect(captureComparisonZoom(handle)).toBeNull();
  } finally {
    element.interrupt('zoom');
  }
});

it('preserves the overview for ranks, legible pairs, wide brackets and a pre-existing zoom', () => {
  const { zoomTo, handle, svg } = chart();
  frameCrowdedPair(handle, 400, [95.89], surrounding);
  frameCrowdedPair(handle, 400, [95.89, 1800], surrounding);
  frameCrowdedPair(handle, 400, [95.89, 111.9], [...surrounding, { x: 1999, y: 80 }]);
  frameCrowdedPair(handle, 400, [95.89, 111.9], [{ x: 400, y: NaN }]);
  select(svg).property('__zoom', manual);
  frameCrowdedPair(handle, 400, [95.89, 111.9], surrounding);
  expect(zoomTo).not.toHaveBeenCalled();
});

it('leaves the overview, unmounted chart and visible manual zoom untouched', () => {
  const { zoomTo, svg, handle } = chart();
  keepComparisonVisible(null, 400, [95]);
  keepComparisonVisible({ ...handle, getSvgElement: () => null }, 400, [95]);
  keepComparisonVisible(handle, 400, [95]);
  select(svg).property('__zoom', manual);
  keepComparisonVisible({ ...handle, getScales: () => null }, 400, [95]);
  keepComparisonVisible(handle, 250, [875, 2625]);
  keepComparisonVisible(handle, 1250, [1750]);
  keepComparisonVisible(handle, 900, [1250, 2250]);
  keepComparisonVisible(handle, 2200, [1750]);
  keepComparisonVisible(handle, 400, [3501]);
  keepComparisonVisible(handle, 400, []);
  expect(zoomTo).not.toHaveBeenCalled();
});

it('refocuses when the speed or either reading leaves the manual zoom', () => {
  for (const [speed, a, b] of [
    [249, 1500, 2000],
    [1251, 1500, 2000],
    [900, 874, 1750],
    [900, 1750, 2626],
    [400, 3490, 5],
  ]) {
    const { zoomTo, svg, handle } = chart();
    select(svg).property('__zoom', manual);
    keepComparisonVisible(handle, speed, [a, b]);
    expect(zoomTo).toHaveBeenCalledTimes(1);
    const [next] = zoomTo.mock.calls[0];
    expectVisible(next, speed, [a, b]);
  }
});

it('uses the full extent only when the readings span the entire y-axis', () => {
  const { zoomTo, svg, handle } = chart();
  select(svg).property('__zoom', manual);
  keepComparisonVisible(handle, 900, [3500, 0]);
  expect(zoomTo).toHaveBeenCalledWith(zoomIdentity);
});

it('does not save an overview or an unmounted plot, or restore an absent zoom', () => {
  const { zoomTo, svg, handle } = chart();
  expect(captureComparisonZoom(null)).toBeNull();
  expect(captureComparisonZoom(handle)).toBeNull();
  select(svg).property('__zoom', manual);
  expect(captureComparisonZoom({ ...handle, getScales: () => null })).toBeNull();
  restoreComparisonZoom(handle, null, 800, [1750]);
  expect(zoomTo).not.toHaveBeenCalled();
});

it('restores the user’s pan after a resize even if they had panned away from the target', () => {
  const { svg, handle } = chart();
  select(svg).property('__zoom', manual);
  const saved = captureComparisonZoom(handle);
  expect(saved).toMatchObject({ x: -0.25, y: -0.5, k: 2 });
  const next = chart();
  const resized = {
    ...next.handle,
    getScales: () => ({
      xScale: xScale.copy().range([0, 640]),
      yScale: yScale.copy().range([250, 0]),
    }),
  };
  restoreComparisonZoom(resized, saved, null, [95, 111]);
  expect(next.zoomTo).toHaveBeenCalledTimes(1);
  expect(next.zoomTo).toHaveBeenCalledWith(zoomIdentity.translate(-160, -125).scale(2));
});

it('preserves an intentional zoom out when returning from Table', () => {
  const { svg, handle, zoomTo } = chart();
  const wider = zoomIdentity.scale(0.8);
  select(svg).property('__zoom', wider);
  restoreComparisonZoom(handle, captureComparisonZoom(handle), null, [95, 111]);
  expect(zoomTo).toHaveBeenCalledWith(wider);
});

it('drops a stale viewport when a different series changes either axis domain', () => {
  const { svg, handle, zoomTo } = chart();
  select(svg).property('__zoom', manual);
  const saved = captureComparisonZoom(handle);
  for (const changed of [
    { xScale: xScale.copy().domain([0, 8000]), yScale },
    { xScale, yScale: yScale.copy().domain([0, 12000]) },
  ]) {
    restoreComparisonZoom({ ...handle, getScales: () => changed }, saved, null, [95, 111]);
  }
  expect(zoomTo).not.toHaveBeenCalled();
});

it('applies one transform on return from Table and refocuses only an offscreen edit', () => {
  const { svg, handle } = chart();
  select(svg).property('__zoom', manual);
  const saved = captureComparisonZoom(handle);
  const visible = chart();
  restoreComparisonZoom(visible.handle, saved, 750, [1000, 2000]);
  expect(visible.zoomTo).toHaveBeenCalledTimes(1);
  expect(visible.zoomTo).toHaveBeenCalledWith(manual);
  const moved = chart();
  restoreComparisonZoom(moved.handle, saved, 1800, [95, 111]);
  expect(moved.zoomTo).toHaveBeenCalledTimes(1);
  expectVisible(moved.zoomTo.mock.calls[0][0], 1800, [95, 111]);
});
