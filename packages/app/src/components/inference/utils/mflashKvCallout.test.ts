import { describe, expect, it } from 'bun:test';

import { rectsOverlap } from '@/lib/d3-chart/plot-obstacles';

import { mflashKvCallout, occupancy, placeCallout } from './mflashKvCallout';

const point = (framework: string, conc: number) => ({
  model: 'minimaxm4',
  framework,
  conc,
  x: conc,
  y: 1,
  benchmark_type: 'agentic_traces',
});

describe('mflashKvCallout', () => {
  it('marks only the MFlashKV points of the engine on the chart', () => {
    const sglang = [1, 16, 384, 960, 1800, 2432].map((conc) => point('sglang', conc));
    const vllm = [1, 20, 936, 960, 1600].map((conc) => point('dynamo-vllm', conc));
    const callout = mflashKvCallout(sglang, 'MiniMax-M4', 'en');
    expect(callout?.title).toBe('Congrats to SGLang');
    expect(callout?.points.map((p) => p.x)).toEqual([960, 1800, 2432]);
    expect(mflashKvCallout(vllm, 'MiniMax-M4', 'en')?.points.map((p) => p.x)).toEqual([1600]);
    expect(mflashKvCallout(vllm, 'MiniMax-M4', 'zh')?.title).toBe('祝贺 vLLM');
  });

  it('draws nothing without such a point or on another model', () => {
    expect(mflashKvCallout([point('sglang', 384)], 'MiniMax-M4', 'en')).toBeNull();
    expect(mflashKvCallout([point('sglang', 960)], 'Kimi-K3.1-Pro', 'en')).toBeNull();
  });
});

describe('placeCallout', () => {
  const plot = { width: 240, height: 320 };
  const size = { w: 140, h: 70 };
  const target = { x: 18, y: 29 };

  it('places the box clear of the drawn labels with a straight arrow', () => {
    const label = { x: 100, y: 0, w: 60, h: 40 };
    const placed = placeCallout(size, plot, [target], occupancy(plot, [label]))!;
    expect(placed.arrow).toHaveLength(2);
    expect(rectsOverlap(placed.box, label)).toBe(false);
  });

  it('turns the arrow around a label that blocks the straight line', () => {
    const label = { x: 28, y: 32, w: 103, h: 52 };
    const curve = Array.from({ length: 50 }, (_, i) => ({ x: 16 + i, y: 32 + i * 6, w: 4, h: 6 }));
    const placed = placeCallout(size, plot, [target], occupancy(plot, [label, ...curve]))!;
    expect(placed.arrow).toHaveLength(3);
    expect(rectsOverlap(placed.box, label)).toBe(false);
  });

  it('keeps the box without an arrow when no arrow is clear', () => {
    const wall = { x: 0, y: 48, w: 240, h: 20 };
    expect(placeCallout(size, plot, [target], occupancy(plot, [wall]))).toBeNull();
    expect(placeCallout(size, plot, [target], occupancy(plot, [wall]), true)?.arrow).toEqual([]);
  });

  it('gives up when the plot has no room', () => {
    expect(
      placeCallout(size, plot, [target], occupancy(plot, [{ x: 0, y: 0, w: 240, h: 320 }])),
    ).toBeNull();
  });
});
