import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import {
  daysToTuesday,
  leaderOf,
  leads,
  rankBest,
  soleLeader,
  steepestStep,
  tacoCountdown,
  weakestSeriesBest,
  widestSweep,
} from './lego-readings';

const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const throughput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;

const runs = [
  { key: 'a', value: 3, series: 'b200_sglang_fp8' },
  { key: 'b', value: 1, series: 'b200_sglang_fp8' },
  { key: 'c', value: 2, series: 'mi355x_sglang_fp8' },
  { key: 'd', value: 5, series: 'mi355x_sglang_fp8' },
  { key: 'e', value: Number.NaN, series: 'h100_vllm_fp8' },
];

describe('ranking on a lower-is-better chart', () => {
  it('puts the cheapest run on top of the podium', () => {
    expect(rankBest(runs, cost).map(({ key }) => key)).toEqual(['b', 'c', 'a', 'd']);
    expect(leaderOf(runs, cost)?.key).toBe('b');
  });

  it('lifts the series whose best run is weakest', () => {
    expect(weakestSeriesBest(runs, cost)?.key).toBe('c');
    expect(weakestSeriesBest(runs, throughput)?.key).toBe('a');
  });

  it('only crowns a leader no run beats', () => {
    expect(leads(runs[1], runs, cost)).toBe(true);
    expect(leads(runs[3], runs, cost)).toBe(false);
    expect(leads(runs[3], runs, throughput)).toBe(true);
  });
});

describe('ranking on a higher-is-better chart', () => {
  it('puts the highest run first', () => {
    expect(rankBest(runs, throughput).map(({ key }) => key)).toEqual(['d', 'a', 'c', 'b']);
  });

  it('has no sole leader on a tie', () => {
    const tied = [...runs, { key: 'f', value: 5, series: 'h200_trt_fp4' }];
    expect(soleLeader(tied, throughput)).toBeUndefined();
    expect(soleLeader(runs, throughput)?.key).toBe('d');
  });
});

const sweep = (series: string, config: string, points: [number, number][]) =>
  points.map(([concurrency, value]) => ({
    key: `${series}-${config}-${concurrency}`,
    series,
    config,
    label: String(concurrency),
    value,
  }));

describe('concurrency sweeps', () => {
  it('reports the change across one step, not per unit of concurrency', () => {
    const run = sweep('b200_sglang_fp8', 'TP8', [
      [1, 100],
      [256, 90],
      [512, 40],
    ]);
    const step = steepestStep(run);
    expect(step?.drop).toBe(50);
    expect([step?.high.label, step?.low.label]).toEqual(['256', '512']);
    const widest = widestSweep(run);
    expect(widest?.steps).toBe(2);
    expect(widest?.perStep).toBe(-30);
  });

  it('never pairs runs from different parallelism configs', () => {
    const mixed = [
      ...sweep('b200_sglang_fp8', 'TP8', [
        [4, 100],
        [16, 95],
      ]),
      ...sweep('b200_sglang_fp8', 'DEP8', [
        [8, 10],
        [32, 8],
      ]),
    ];
    expect(steepestStep(mixed)?.drop).toBe(5);
  });
});

describe('taco countdown', () => {
  it('counts whole days to the next Tuesday', () => {
    expect(daysToTuesday('2026-12-08')).toBe(0);
    expect(daysToTuesday('2026-12-07')).toBe(1);
    expect(daysToTuesday('2026-12-09')).toBe(6);
    expect(daysToTuesday('not a date')).toBeUndefined();
  });

  it('reads naturally for zero and one day', () => {
    expect(tacoCountdown(0, 'en')).toBe('it ran on a Tuesday');
    expect(tacoCountdown(1, 'en')).toBe('1 day to Tuesday');
    expect(tacoCountdown(3, 'en')).toBe('3 days to Tuesday');
  });
});
