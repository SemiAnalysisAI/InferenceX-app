import { describe, expect, it } from 'bun:test';

import type { AcceleratorCurve } from './accelerator-data';
import {
  advantageGeometry,
  advantageSamples,
  advantageWindow,
  speedLabels,
  crossoverOffset,
} from './advantage-plot';

const pair = { subject: 'b200', baseline: 'mi355x' };
function curve(
  gpu: string,
  from: number,
  to: number,
  first: number,
  last = first,
): AcceleratorCurve {
  return {
    gpu,
    name: gpu.toUpperCase(),
    source: 'official',
    runIndex: null,
    vendor: '',
    hwKey: `${gpu}_vllm`,
    precision: 'fp4',
    date: '2026-12-23',
    preview: false,
    points: [
      { x: from, y: first },
      { x: to, y: last },
    ],
  };
}

describe('landing advantage plot', () => {
  it('keeps neighboring labels when they clear the speed grip, including at both ends', () => {
    const curves = [curve('b200', 205, 725, 100), curve('mi355x', 58, 943, 80)];
    const plot = advantageGeometry(curves, pair, 300);
    expect(speedLabels(plot, 300, 300)).toEqual([250, 350, 400, 450, 500]);
    expect(speedLabels(plot, 300, 319)).not.toContain(350);
    expect(speedLabels(plot, 300, 205)).not.toContain(250);
    expect(speedLabels(plot, 300, 535)).not.toContain(500);
    expect(speedLabels(plot, 240, 300)).toContain(400);
  });

  it('positions the crossover note in available screen pixels, clearing the cursor and the edge', () => {
    const crossing = { x: (7 / 9) * 400, descending: true };
    expect(crossoverOffset(crossing, 230, 200)).toBeNull();
    expect(crossoverOffset(crossing, 600, 200)).toBe(0);
    expect(crossoverOffset(crossing, 600, crossing.x + 18)).toBeCloseTo(27);
    expect(crossoverOffset(crossing, 600, crossing.x + 50)).toBeNull();
    expect(crossoverOffset(crossing, 600, crossing.x + 72)).toBe(0);
    expect(crossoverOffset({ x: 90, descending: false }, 600, 70)).toBeCloseTo(30);
  });

  it('includes both example speeds and ignores outlier singleton readings', () => {
    const singleton = curve('mi355x', 1500, 2000, 200);
    singleton.points.pop();
    const curves = [curve('b200', 204.9, 724.6, 100), curve('mi355x', 57.2, 943.4, 80), singleton];
    expect(advantageWindow(curves, pair, 300)).toEqual({ from: 205, to: 535 });
  });

  it('uses the same denominator on both sides of a tie, without extrapolating', () => {
    const curves = [curve('b200', 300, 400, 120, 80), curve('mi355x', 300, 400, 100)];
    const [samples] = advantageSamples(curves, pair, 300, 250, 450);
    expect(samples[0].speed).toBe(300);
    expect(samples[0].change).toBeCloseTo(0.2);
    expect(samples[50].change).toBeCloseTo(0);
    expect(samples.at(-1)!.speed).toBe(400);
    expect(samples.at(-1)!.change).toBeCloseTo(-0.2);
    const plot = advantageGeometry(curves, pair, 300);
    expect(plot.y(0)).toBe(plot.zero);
    expect(plot.y(0.2)).toBeLessThan(plot.zero);
    expect(plot.y(-0.2)).toBeGreaterThan(plot.zero);
    expect(plot.crossing?.speed).toBe(350);
    expect(plot.crossing?.x).toBeCloseTo(plot.x(350));
    expect(plot.ticks).toContain(0);
    expect(plot.mesh).toContain('Q');
    expect(plot.mesh).not.toMatch(/NaN|Infinity/u);
    expect(plot.ticks.some((v) => v < 0)).toBe(true);
    expect(plot.ticks.some((v) => v > 0)).toBe(true);
    const forward = plot.trace(300, 400);
    const reverse = plot.trace(400, 300);
    expect(forward).toStartWith(`M${plot.x(300).toFixed(2)},${plot.y(0.2).toFixed(2)}`);
    expect(reverse).toStartWith(`M${plot.x(400).toFixed(2)},${plot.y(-0.2).toFixed(2)}`);
    expect(plot.trace(300, 300)).toBe('');
  });

  it('annotates a single change of lead within a sampled configuration only', () => {
    const baseline = curve('mi355x', 300, 400, 100);
    const subject = curve('b200', 300, 400, 110, 80);
    const crossing = advantageGeometry([subject, baseline], pair, 300).crossing;
    expect(crossing?.speed).toBe(333);
    expect(crossing?.descending).toBe(true);
    // A second change or a touch with no change must not present a unique crossover.
    subject.points.splice(1, 0, { x: 350, y: 90 });
    subject.points[2].y = 110;
    expect(advantageGeometry([subject, baseline], pair, 300).crossing).toBeUndefined();
    subject.points[1].y = 100;
    expect(advantageGeometry([subject, baseline], pair, 300).crossing).toBeUndefined();
  });

  it('breaks the area at changes of winning configuration and uncovered speeds', () => {
    const curves = [
      curve('b200', 280, 310, 90),
      { ...curve('b200', 300, 320, 120), hwKey: 'b200_sglang' },
      curve('b200', 350, 400, 80),
      curve('mi355x', 250, 400, 100),
    ];
    const segments = advantageSamples(curves, pair, 300, 250, 400);
    expect(segments.map((row) => [row[0].speed, row.at(-1)!.speed])).toEqual([
      [280, 299],
      [300, 320],
      [350, 400],
    ]);
    const plot = advantageGeometry(curves, pair, 300);
    expect(plot.area.match(/Z/gu)).toHaveLength(3);
    expect(plot.crossing).toBeUndefined();
    expect(plot.trace(290, 310)).toBe('');
    expect(plot.trace(310, 375)).toBe('');
  });

  it('does not invent a leader or scale for tied readings', () => {
    const plot = advantageGeometry(
      [curve('b200', 300, 400, 90), curve('mi355x', 300, 400, 90)],
      pair,
      300,
    );
    expect(plot.positive.width).toBe(0);
    expect(plot.negative.width).toBe(0);
    expect(plot.ticks).toEqual([0]);
    expect(plot.mesh).toBe('');
    expect(plot.edge).not.toMatch(/NaN|Infinity/u);
  });

  it('bounds the work for long tails while keeping the exact initial speed', () => {
    const curves = [curve('b200', 1, 10000, 100), curve('mi355x', 1, 10000, 90)];
    const [samples] = advantageSamples(curves, pair, 1234, 1, 10000);
    expect(samples.length).toBeLessThanOrEqual(386);
    expect(samples.some((p) => p.speed === 1234)).toBe(true);
  });
});
