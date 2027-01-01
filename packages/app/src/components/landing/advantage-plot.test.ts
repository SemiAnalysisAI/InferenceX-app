import { describe, expect, it } from 'bun:test';

import type { AcceleratorCurve } from './accelerator-data';
import { advantageGeometry, advantageSamples, advantageWindow } from './advantage-plot';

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
  });

  it('does not invent a leader or scale for tied readings', () => {
    const plot = advantageGeometry(
      [curve('b200', 300, 400, 90), curve('mi355x', 300, 400, 90)],
      pair,
      300,
    );
    expect(plot.positive.width).toBe(0);
    expect(plot.negative.width).toBe(0);
    expect(plot.edge).not.toMatch(/NaN|Infinity/u);
  });

  it('bounds the work for long tails while keeping the exact initial speed', () => {
    const curves = [curve('b200', 1, 10000, 100), curve('mi355x', 1, 10000, 90)];
    const [samples] = advantageSamples(curves, pair, 1234, 1, 10000);
    expect(samples.length).toBeLessThanOrEqual(386);
    expect(samples.some((p) => p.speed === 1234)).toBe(true);
  });
});
