import { describe, expect, it } from 'bun:test';

import { rectsOverlap } from '@/lib/d3-chart/plot-obstacles';

import { ssdOffloadCallout, placeCallout } from './ssdOffloadCallout';

const point = (framework: string, conc: number) => ({
  model: 'minimaxm4',
  framework,
  conc,
  x: conc,
  y: 1,
  benchmark_type: 'agentic_traces',
});

describe('ssdOffloadCallout', () => {
  it('marks only the SSD offload points and names the store the engine used', () => {
    const sglang = [1, 16, 384, 960, 1800, 2432].map((conc) => point('sglang', conc));
    const vllm = [1, 20, 936, 960, 1600].map((conc) => point('dynamo-vllm', conc));
    const callout = ssdOffloadCallout(sglang, 'MiniMax-M4', 'en');
    expect(callout?.label).toBe('SGLang at high concurrency with Mooncake SSD offload');
    expect(callout?.points.map((p) => p.x)).toEqual([960, 1800, 2432]);
    expect(ssdOffloadCallout(vllm, 'MiniMax-M4', 'en')?.points.map((p) => p.x)).toEqual([1600]);
    expect(ssdOffloadCallout(vllm, 'MiniMax-M4', 'en')?.label).toBe(
      'vLLM at high concurrency with Mooncake SSD offload',
    );
    expect(ssdOffloadCallout(sglang, 'MiniMax-M4', 'zh')?.label).toBe(
      'SGLang 高并发下使用 Mooncake SSD 卸载',
    );
    expect(ssdOffloadCallout(vllm, 'MiniMax-M4', 'zh')?.label).toBe(
      'vLLM 高并发下使用 Mooncake SSD 卸载',
    );
  });

  it('draws nothing without such a point or on another model', () => {
    expect(ssdOffloadCallout([point('sglang', 384)], 'MiniMax-M4', 'en')).toBeNull();
    expect(ssdOffloadCallout([point('sglang', 960)], 'Kimi-K3.1-Pro', 'en')).toBeNull();
  });
});

describe('placeCallout', () => {
  const plot = { width: 480, height: 320 };
  const size = { w: 200, h: 14 };
  const target = { x: 18, y: 29 };

  it('puts the text near the ring, clear of the drawn labels', () => {
    const label = { x: 30, y: 20, w: 120, h: 24 };
    const placed = placeCallout(size, plot, [target], [label])!;
    expect(rectsOverlap(placed.box, label)).toBe(false);
    const end = placed.leader[1];
    expect(Math.hypot(end.x - target.x, end.y - target.y)).toBeCloseTo(8);
  });

  it('gives up when no line to a ring is clear or the plot has no room', () => {
    const wall = { x: 0, y: 0, w: 480, h: 60 };
    expect(placeCallout(size, plot, [target], [wall])).toBeNull();
    expect(placeCallout(size, plot, [target], [{ x: 0, y: 0, w: 480, h: 320 }])).toBeNull();
  });
});
