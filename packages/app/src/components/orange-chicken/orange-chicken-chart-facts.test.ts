import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import {
  LeaderWatch,
  leadingLineIndex,
  leadingRun,
  pointsOnPlot,
} from './orange-chicken-chart-facts';

const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const tput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;

const runs = [
  { id: 'cheap-slow', hwKey: 'b200_sglang', x: 10, y: 1 },
  { id: 'mid', hwKey: 'h200_vllm', x: 20, y: 2 },
  { id: 'dear-fast', hwKey: 'mi355x_vllm', x: 30, y: 3 },
];

describe('leadingRun', () => {
  it('names the cheapest run on a lower-is-better cost chart, not the highest point', () => {
    expect(cost.maximizeY).toBe(false);
    expect(leadingRun(runs, cost)?.id).toBe('cheap-slow');
  });

  it('names the highest run on a throughput chart', () => {
    expect(leadingRun(runs, tput)?.id).toBe('dear-fast');
  });

  it('names nobody without the chart goals', () => {
    expect(leadingRun(runs, null)).toBeUndefined();
  });
});

describe('leadingLineIndex', () => {
  // Client pixels: y grows downward, so the top of the plot has the smallest y.
  const high = [{ y: 40 }, { y: 20 }, { y: 60 }];
  const low = [{ y: 300 }, { y: 340 }, { y: 320 }, { y: 310 }];

  it('walks the line that reaches lowest on screen when lower y is better', () => {
    expect(leadingLineIndex([high, low], cost)).toBe(1);
  });

  it('walks the line that reaches highest on screen when higher y is better', () => {
    expect(leadingLineIndex([low, high], tput)).toBe(1);
  });

  it('falls back to the longest line without goals, and -1 without lines', () => {
    expect(leadingLineIndex([high, low], null)).toBe(1);
    expect(leadingLineIndex([], tput)).toBe(-1);
  });
});

describe('LeaderWatch', () => {
  const a = { name: 'B200 (SGLang) · FP8' };
  const b = { name: 'MI355X (vLLM) · FP8' };

  it('reports the previous leader when another series takes over on the same axes', () => {
    const watch = new LeaderWatch<typeof a>();
    expect(watch.update(cost, a)).toBeUndefined();
    expect(watch.update(cost, a)).toBeUndefined();
    expect(watch.update(cost, b)).toBe(a);
  });

  it('starts over silently when the goals change, so values on different axes are never compared', () => {
    const watch = new LeaderWatch<typeof a>();
    watch.update(cost, a);
    expect(watch.update(tput, b)).toBeUndefined();
    expect(watch.update(tput, a)).toBe(b);
  });

  it('stays silent after an empty chart, a chart without goals or a reset', () => {
    const watch = new LeaderWatch<typeof a>();
    watch.update(cost, a);
    expect(watch.update(cost, undefined)).toBeUndefined();
    expect(watch.update(cost, b)).toBeUndefined();
    expect(watch.update(null, a)).toBeUndefined();
    expect(watch.update(null, b)).toBeUndefined();
    watch.update(cost, a);
    watch.reset();
    expect(watch.update(cost, b)).toBeUndefined();
  });
});

describe('pointsOnPlot', () => {
  const plot = { left: 0, top: 0, right: 100, bottom: 100 };

  it('counts each interactive point inside the plot once', () => {
    const points = [
      { clientX: 10, clientY: 10, interactive: true },
      { clientX: 50, clientY: 50, interactive: true },
      { clientX: 90, clientY: 90, interactive: true },
    ];
    expect(pointsOnPlot(points, plot)).toBe(3);
  });

  it('leaves out points zoomed outside the plot and points that take no input', () => {
    const points = [
      { clientX: 10, clientY: 10, interactive: true },
      { clientX: 150, clientY: 50, interactive: true },
      { clientX: 50, clientY: -5, interactive: true },
      { clientX: 50, clientY: 50, interactive: false },
    ];
    expect(pointsOnPlot(points, plot)).toBe(1);
  });
});
