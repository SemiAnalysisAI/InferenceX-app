import { describe, expect, it } from 'bun:test';

import { stockGoals } from '@/components/effects/chart-goals';

import { seriesKeyOf } from './csgo-geo';
import {
  frontierShare,
  rankBest,
  seriesScores,
  shortfall,
  splitFront,
  worstByY,
} from './csgo-rank';

interface Run {
  id: string;
  series: string;
  x: number;
  y: number;
}

const run = (series: string, x: number, y: number): Run => ({ id: `${series}${x}`, series, x, y });

// Interactivity on x (higher is better). On cost per hour lower y is better, on throughput higher.
const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const tput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;
const bySeries = (r: Run) => r.series;

const runs = [
  run('a', 10, 1),
  run('a', 19, 2.1),
  run('a', 20, 2),
  run('a', 30, 5),
  run('b', 5, 0.8),
  run('b', 15, 3),
  run('b', 25, 2.5),
];

describe('ranking on a lower-is-better cost chart', () => {
  it('reads the directions from the stock goals', () => {
    expect(cost.maximizeY).toBe(false);
    expect(cost.maximizeX).toBe(true);
  });

  it('splits the stock frontier from the dominated points', () => {
    const { front, dominated } = splitFront(runs, cost);
    expect(front.map((r) => r.id).toSorted()).toEqual(['a10', 'a20', 'a30', 'b25', 'b5']);
    expect(dominated.map((r) => r.id).toSorted()).toEqual(['a19', 'b15']);
  });

  it('scores kills, deaths and assists per series, cheapest best point first', () => {
    const scores = seriesScores(runs, bySeries, cost);
    expect(scores.map((s) => [s.id, s.best.id, s.kills, s.deaths, s.assists])).toEqual([
      ['b', 'b5', 2, 1, 0],
      ['a', 'a10', 3, 1, 1],
    ]);
  });

  it('puts the highest-throughput series first on a throughput chart', () => {
    expect(seriesScores(runs, bySeries, tput).map((s) => [s.id, s.best.id])).toEqual([
      ['a', 'a30'],
      ['b', 'b15'],
    ]);
  });

  it('ranks each series by its cheapest point', () => {
    expect(rankBest(runs, bySeries, cost).map((r) => r.id)).toEqual(['b5', 'a10']);
  });

  it('names the cheapest series the leader, not the highest point', () => {
    const share = frontierShare(runs, bySeries, cost);
    expect(share.leader).toBe('b');
    expect(share.total).toBe(5);
    expect(share.held.get('a')).toBe(3);
    expect(share.outright).toBe(false);
  });

  it('is outright when the cheapest series holds every frontier point', () => {
    const share = frontierShare(
      [...runs.filter((r) => r.series === 'a'), run('b', 12, 4)],
      bySeries,
      cost,
    );
    expect(share.leader).toBe('a');
    expect(share.outright).toBe(true);
  });

  it('calls the most expensive run the worst', () => {
    expect(worstByY(runs, cost)?.id).toBe('a30');
    expect(worstByY(runs, tput)?.id).toBe('b5');
  });

  it('measures the shortfall against the cheapest frontier point at a better x', () => {
    const { dots, pct } = shortfall(splitFront(runs, cost), cost);
    // b15 trails a20 (2.0) by a third, a19 trails a20 by under 5%.
    expect(dots.map((r) => r.id)).toEqual(['b15', 'a19']);
    expect(pct).toBe(-5);
  });
});

describe('series identity', () => {
  it('keeps two frameworks on the same chip apart', () => {
    const trt = seriesKeyOf({ hw: 'b200', hwKey: 'b200_dynamo-trt', precision: 'fp4' });
    const sgl = seriesKeyOf({ hw: 'b200', hwKey: 'b200_sglang', precision: 'fp4' });
    expect(trt).not.toBe(sgl);
  });

  it('keeps two precisions of one config apart', () => {
    expect(seriesKeyOf({ hwKey: 'b200_sglang', precision: 'fp4' })).not.toBe(
      seriesKeyOf({ hwKey: 'b200_sglang', precision: 'fp8' }),
    );
  });
});
