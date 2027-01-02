// @test-environment jsdom
import { expect, it, vi } from 'bun:test';

import { $$, dispatch, get, render } from '@/test/dom';
import { BenchmarkPlot } from './BenchmarkPlot';

const subject = {
  name: 'B200',
  runIndex: null,
  preview: false,
  points: [
    { x: 280, y: 180 },
    { x: 360, y: 80 },
  ],
};
const baseline = {
  ...subject,
  name: 'MI355X',
  points: [
    { x: 320, y: 110 },
    { x: 405, y: 60 },
  ],
};
const defaults = {
  curves: [subject, baseline],
  pairMode: true,
  anchor: 350,
  maximum: 1800,
  committed: 350,
  speed: 350,
  onSpeed: vi.fn(),
};
const shading = 'svg g[clip-path] > g[clip-path] > rect';

it('skips unsupported speeds for discrete input and respects the plotted window', () => {
  const onSpeed = vi.fn();
  const ranges = [
    { min: 320, max: 350 },
    { min: 365, max: 370 },
    { min: 1200, max: 1300 },
  ];
  const { rerender } = render(<BenchmarkPlot {...defaults} onSpeed={onSpeed} ranges={ranges} />);
  const slider = get<HTMLInputElement>('input[type="range"]');
  const change = (speed: number) => {
    slider.valueAsNumber = speed;
    dispatch(slider, new Event('input', { bubbles: true }));
  };
  change(351);
  expect(onSpeed).toHaveBeenLastCalledWith(365, true);
  rerender(
    <BenchmarkPlot {...defaults} speed={365} committed={365} onSpeed={onSpeed} ranges={ranges} />,
  );
  change(364);
  expect(onSpeed).toHaveBeenLastCalledWith(350, true);
  change(Number(slider.min));
  expect(onSpeed).toHaveBeenLastCalledWith(320, true);
  change(Number(slider.max));
  expect(onSpeed).toHaveBeenLastCalledWith(370, true);
});

it('clips both halves of the comparison to the overlapping measured domain', () => {
  const { rerender } = render(<BenchmarkPlot {...defaults} />);
  const ruler = get<HTMLInputElement>('input[type="range"]');
  const grid = get('svg g line');
  const left = Number(grid.getAttribute('x1'));
  const width = Number(grid.getAttribute('x2')) - left;
  const pixels = width / (Number(ruler.max) - Number(ruler.min));
  expect($$(shading)).toHaveLength(2);
  for (const area of $$(shading)) {
    expect(Number(area.getAttribute('x'))).toBeCloseTo(left + (320 - Number(ruler.min)) * pixels);
    expect(Number(area.getAttribute('width'))).toBeCloseTo((360 - 320) * pixels);
    expect(area.closest('g[clip-path]')?.parentElement?.hasAttribute('clip-path')).toBe(true);
    for (const group of [area.parentElement!, area.parentElement!.parentElement!]) {
      const reference = group.getAttribute('clip-path')!;
      const clip = get(`clipPath[id="${reference.slice(5, -1)}"]`);
      expect(get('path', clip).getAttribute('d')).not.toMatch(/NaN|Infinity|null/u);
    }
  }

  const later = {
    ...baseline,
    points: [
      { x: 370, y: 100 },
      { x: 400, y: 80 },
    ],
  };
  rerender(<BenchmarkPlot {...defaults} curves={[subject, later]} />);
  expect($$(shading)).toHaveLength(0);
  rerender(<BenchmarkPlot {...defaults} pairMode={false} />);
  expect($$(shading)).toHaveLength(0);
});

it('uses the run color and separate dashes when comparing two results from an overlay', () => {
  const overlay = defaults.curves.map((row) => ({ ...row, runIndex: 2 }));
  render(<BenchmarkPlot {...defaults} curves={overlay} />);
  expect(
    $$('svg .dot-group > path:first-child').map((p) => p.getAttribute('stroke-dasharray')),
  ).toEqual(['6 3', '2 3']);
  expect($$(shading).map((area) => area.getAttribute('fill'))).toEqual([
    'var(--overlay-run-2)',
    'var(--overlay-run-2)',
  ]);
});

it('keeps circle and diamond readings at their real positions as the curves cross', () => {
  const { rerender, container } = render(<BenchmarkPlot {...defaults} />);
  const markers = () => $$('svg > :is(circle, path)[stroke-width][fill="var(--ix-bg)"]', container);
  expect(markers().map((marker) => marker.nodeName)).toEqual(['circle', 'path']);
  rerender(
    <BenchmarkPlot {...defaults} curves={[subject, { ...baseline, points: subject.points }]} />,
  );
  const [circle, diamond] = markers();
  expect(circle.nodeName).toBe('circle');
  expect(diamond.nodeName).toBe('path');
  expect(circle.getAttribute('stroke')).toBe('var(--ix-series-a)');
  expect(diamond.getAttribute('stroke')).toBe('var(--ix-series-b)');
  expect(diamond.getAttribute('transform')).toBe(
    `translate(${circle.getAttribute('cx')},${circle.getAttribute('cy')})`,
  );
});

it('shows the speed once on the ruler and restores its value when a drag is cancelled', () => {
  const onSpeed = vi.fn();
  const { rerender } = render(<BenchmarkPlot {...defaults} onSpeed={onSpeed} />);
  const slider = get<HTMLInputElement>('input[type="range"]');
  expect($$('svg text').filter((label) => label.textContent === '350')).toHaveLength(1);
  const pointer = { bubbles: true, pointerId: 7, button: 0 };
  dispatch(slider, new PointerEvent('pointerdown', pointer));
  slider.valueAsNumber = 355;
  dispatch(slider, new Event('input', { bubbles: true }));
  expect(onSpeed).toHaveBeenLastCalledWith(355, false);
  rerender(<BenchmarkPlot {...defaults} speed={355} onSpeed={onSpeed} />);
  expect(slider.getAttribute('aria-valuetext')).toBe('355 tok/s/user');
  expect(get('svg g[transform] text').textContent).toBe('355');
  dispatch(slider, new PointerEvent('pointercancel', pointer));
  dispatch(slider, new PointerEvent('lostpointercapture', pointer));
  expect(onSpeed.mock.calls).toEqual([
    [355, false],
    [350, true],
  ]);
});
