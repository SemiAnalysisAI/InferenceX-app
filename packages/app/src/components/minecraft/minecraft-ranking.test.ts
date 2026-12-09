import { describe, expect, test } from 'bun:test';

import { stockGoals, type StockGoals } from '@/components/effects/chart-goals';

import {
  bestOnScreen,
  bestOnScreenFirst,
  rankSeriesLines,
  redstoneSignal,
  runLabel,
  shareTowardBest,
  vendorFace,
  worstOnScreen,
} from './minecraft-ranking';

const goalsFor = (yMetric: string): StockGoals => {
  const goals = stockGoals({ yMetric, xAxisMode: 'interactivity' });
  if (!goals) throw new Error(`no stock goals for ${yMetric}`);
  return goals;
};
// Cost per million tokens: lower is better on the stock chart.
const cost = goalsFor('costh');
// Tokens per dollar: higher is better.
const tokens = goalsFor('tokensPerDollarH');

// Client coordinates on a plot from y=0 (top) to y=400 (bottom). A cheaper run sits lower.
const runs = [
  { key: 'b200-a', series: 'b200', x: 10, y: 60 },
  { key: 'b200-b', series: 'b200', x: 50, y: 90 },
  { key: 'mi355x-a', series: 'mi355x', x: 20, y: 380 },
  { key: 'mi355x-b', series: 'mi355x', x: 60, y: 300 },
  { key: 'h200-a', series: 'h200', x: 30, y: 200 },
  { key: 'h200-b', series: 'h200', x: 70, y: 240 },
];

describe('ranking runs on screen by the stock direction', () => {
  test('the stock goals say cost is minimised and tokens per dollar maximised', () => {
    expect(cost.maximizeY).toBe(false);
    expect(tokens.maximizeY).toBe(true);
  });

  test('on a lower-is-better metric the leader is the lowest run on screen', () => {
    expect(bestOnScreen(runs, cost)?.key).toBe('mi355x-a');
    expect(worstOnScreen(runs, cost)?.key).toBe('b200-a');
  });

  test('on a higher-is-better metric the leader is the topmost run', () => {
    expect(bestOnScreen(runs, tokens)?.key).toBe('b200-a');
    expect(worstOnScreen(runs, tokens)?.key).toBe('mi355x-a');
  });

  test('the comparator puts the cheapest run first on a cost chart', () => {
    const order = [...runs].sort(bestOnScreenFirst(cost)).map((run) => run.key);
    expect(order.slice(0, 2)).toEqual(['mi355x-a', 'mi355x-b']);
    expect(order.at(-1)).toBe('b200-a');
  });

  test('the leading and second series follow the direction', () => {
    const [leader, second] = rankSeriesLines(runs, cost);
    expect(leader.map((run) => run.key)).toEqual(['mi355x-a', 'mi355x-b']);
    expect(second.map((run) => run.key)).toEqual(['h200-a', 'h200-b']);
    expect(rankSeriesLines(runs, tokens)[0].map((run) => run.key)).toEqual(['b200-a', 'b200-b']);
  });

  test('a series with a single run cannot lead a line', () => {
    const lone = [...runs, { key: 'gb200-a', series: 'gb200', x: 5, y: 399 }];
    expect(rankSeriesLines(lone, cost)[0][0].series).toBe('mi355x');
  });
});

describe('boss bar share', () => {
  test('fills toward the better edge of the axis', () => {
    expect(shareTowardBest(100, 0, 400, tokens)).toBeCloseTo(0.75);
    expect(shareTowardBest(300, 0, 400, cost)).toBeCloseTo(0.75);
    expect(shareTowardBest(500, 0, 400, cost)).toBe(1);
  });
});

describe('redstone signal', () => {
  test('the leader itself gives a full signal', () => {
    expect(redstoneSignal(2, 2, cost)).toBe(15);
    expect(redstoneSignal(2000, 2000, tokens)).toBe(15);
  });

  test('a run twice as expensive as the leader gives half a signal on a cost chart', () => {
    expect(redstoneSignal(4, 2, cost)).toBe(7);
  });

  test('a run with half the leader’s tokens per dollar gives half a signal', () => {
    expect(redstoneSignal(1000, 2000, tokens)).toBe(7);
  });

  test('readings that cannot be compared give no signal', () => {
    expect(redstoneSignal(0, 2, cost)).toBeNull();
    expect(redstoneSignal(3, 0, tokens)).toBeNull();
    expect(redstoneSignal(Number.NaN, 2, tokens)).toBeNull();
  });
});

describe('run names on plates', () => {
  test('keep the framework and precision that tell two series apart', () => {
    const sglang = runLabel({ hw: 'b200_sglang', precision: 'fp8', concurrency: 64 }, false);
    const trt = runLabel({ hw: 'b200_trt', precision: 'fp8', concurrency: 64 }, false);
    const fp4 = runLabel({ hw: 'b200_sglang', precision: 'fp4', concurrency: 64 }, false);
    expect(sglang).toBe('B200 (SGLang) FP8 conc 64');
    expect(new Set([sglang, trt, fp4]).size).toBe(3);
  });

  test('localise the concurrency and skip what the run does not carry', () => {
    expect(runLabel({ hw: 'b200_trt', precision: 'fp4', concurrency: 8 }, true)).toBe(
      'B200 (TRTLLM) FP4 并发 8',
    );
    expect(runLabel({ hw: 'mi355x_vllm' }, false)).toBe('MI355X (vLLM)');
  });
});

describe('vendor faces', () => {
  test('come from the run’s hardware, whatever colour the palette gives it', () => {
    expect(vendorFace('mi355x_vllm')).toBe('tnt');
    expect(vendorFace('b200_sglang')).toBe('creeper');
    expect(vendorFace('h200')).toBe('creeper');
  });

  test('other vendors and unknown keys keep the ore block', () => {
    expect(vendorFace('tpuv7')).toBeNull();
    expect(vendorFace('trn3')).toBeNull();
    expect(vendorFace('not-a-gpu')).toBeNull();
    expect(vendorFace(undefined)).toBeNull();
  });
});
