import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import {
  bestOnScreen,
  rankByBest,
  seriesName,
  seriesRanks,
  tollMetric,
  worstOnScreen,
} from './chart-ranks';

const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const tput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;

const runs = [
  { series: 'b200_trt', val: 5 },
  { series: 'b200_trt', val: 9 },
  { series: 'h100_vllm', val: 3 },
  { series: 'mi355x_sglang', val: 7 },
  { series: 'h200_sglang' },
];

describe('seriesRanks', () => {
  it('ranks the cheapest series first on a cost chart, each by its cheapest run', () => {
    const ranked = seriesRanks(runs, cost);
    expect(ranked.map((r) => r.series)).toEqual(['h100_vllm', 'b200_trt', 'mi355x_sglang']);
    expect(ranked[1]?.val).toBe(5);
  });

  it('ranks the highest series first on a throughput chart, each by its highest run', () => {
    const ranked = seriesRanks(runs, tput);
    expect(ranked.map((r) => r.series)).toEqual(['b200_trt', 'mi355x_sglang', 'h100_vllm']);
    expect(ranked[0]?.val).toBe(9);
  });
});

describe('rankByBest', () => {
  const facts = [
    { id: 'dear', best: 12 },
    { id: 'cheap', best: 2 },
    { id: 'none', best: Infinity },
  ];

  it('puts the lowest best value first when lower is better', () => {
    expect(rankByBest(facts, cost).map((f) => f.id)).toEqual(['cheap', 'dear', 'none']);
  });

  it('puts the highest best value first when higher is better', () => {
    const up = facts.map((f) => (f.id === 'none' ? { ...f, best: -Infinity } : f));
    expect(rankByBest(up, tput).map((f) => f.id)).toEqual(['dear', 'cheap', 'none']);
  });
});

describe('best and worst point on screen', () => {
  // Screen y grows downward: y 10 is drawn near the top (a high value), y 90 near the bottom.
  const points = [
    { id: 'top', y: 10 },
    { id: 'middle', y: 50 },
    { id: 'bottom', y: 90 },
  ];

  it('takes the bottom point as best on a cost chart', () => {
    expect(bestOnScreen(points, cost)?.id).toBe('bottom');
    expect(worstOnScreen(points, cost)?.id).toBe('top');
  });

  it('takes the top point as best on a throughput chart', () => {
    expect(bestOnScreen(points, tput)?.id).toBe('top');
    expect(worstOnScreen(points, tput)?.id).toBe('bottom');
  });
});

describe('tollMetric', () => {
  it('prices the toll at the rental tier when a rental metric is plotted', () => {
    expect(tollMetric('y_tokensPerDollarR')).toEqual({
      metric: 'tokensPerDollarR',
      tier: 'rental',
    });
    expect(tollMetric('y_costr')).toEqual({ metric: 'tokensPerDollarR', tier: 'rental' });
  });

  it('prices the toll at the custom tier for custom cost metrics', () => {
    expect(tollMetric('y_costUser').metric).toBe('tokensPerDollarUser');
  });

  it('uses the hyperscaler tier for hyperscaler and untiered metrics', () => {
    expect(tollMetric('y_costh').metric).toBe('tokensPerDollarH');
    expect(tollMetric('y_tpPerGpu')).toEqual({ metric: 'tokensPerDollarH', tier: 'hyperscaler' });
    expect(tollMetric(undefined).tier).toBe('hyperscaler');
  });
});

describe('seriesName', () => {
  it('tells two frameworks on one GPU apart', () => {
    const trt = seriesName('b200_trt');
    const sglang = seriesName('b200_sglang');
    expect(trt).not.toBe(sglang);
    expect(trt.startsWith('B200')).toBe(true);
    expect(sglang.startsWith('B200')).toBe(true);
  });

  it('leaves ids that are not hardware keys as they are', () => {
    expect(seriesName('#536a61')).toBe('#536a61');
    expect(seriesName('H100 SXM')).toBe('H100 SXM');
  });
});
