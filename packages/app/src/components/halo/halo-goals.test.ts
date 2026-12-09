import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import {
  bestFirst,
  bestRun,
  beats,
  lastStanding,
  seriesBests,
  shareOfBest,
  worstRun,
} from './halo-goals';

const goalsFor = (yMetric: string) => stockGoals({ yMetric, xAxisMode: 'interactivity' })!;
const cost = goalsFor('costh');
const energy = goalsFor('jTotal');
const power = goalsFor('measuredAvgPower');
const throughput = goalsFor('tpPerGpu');

// Plotted runs as the cast reads them: two series, each with a cheap and a dear run.
const runs = [
  { name: 'H100 (SGLang)', value: 4.2 },
  { name: 'H100 (SGLang)', value: 1.9 },
  { name: 'B200 (SGLang)', value: 0.8 },
  { name: 'B200 (SGLang)', value: 3.1 },
  { name: 'MI355X (vLLM)', value: 2.5, interactive: false },
  { name: '', value: 0.1 },
];

describe('halo ranking on a lower-is-better metric', () => {
  for (const [label, goals] of [
    ['cost per million tokens', cost],
    ['joules per token', energy],
    ['measured power per chip', power],
  ] as const)
    it(`puts the smallest ${label} first`, () => {
      expect(goals.maximizeY).toBe(false);
      expect(bestRun(runs, goals)?.value).toBe(0.1);
      expect(worstRun(runs, goals)?.value).toBe(4.2);
      expect(beats(goals, { value: 1 }, { value: 2 })).toBe(true);
      expect(seriesBests(runs, goals).map((p) => [p.name, p.value])).toEqual([
        ['B200 (SGLang)', 0.8],
        ['H100 (SGLang)', 1.9],
      ]);
    });

  it('gives the leader 100% and a costlier run less', () => {
    expect(shareOfBest(0.8, 0.8, cost)).toBe(100);
    expect(shareOfBest(1.6, 0.8, cost)).toBe(50);
  });
});

describe('halo ranking on a higher-is-better metric', () => {
  it('puts the largest throughput first', () => {
    expect(throughput.maximizeY).toBe(true);
    expect(bestFirst(runs, throughput).map((p) => p.value)).toEqual([4.2, 3.1, 2.5, 1.9, 0.8, 0.1]);
    expect(seriesBests(runs, throughput).map((p) => [p.name, p.value])).toEqual([
      ['H100 (SGLang)', 4.2],
      ['B200 (SGLang)', 3.1],
    ]);
    expect(shareOfBest(2.1, 4.2, throughput)).toBe(50);
  });

  it('skips runs without a plotted value', () => {
    expect(bestRun([{ value: Number.NaN }, {}], throughput)).toBeUndefined();
  });
});

describe('lastStanding', () => {
  // A mixed-precision plot names runs with the precision; the legend checkbox carries the chip.
  const left = seriesBests(
    [
      { name: 'B200 FP4 (SGLang)', value: 0.6, datum: { hwKey: 'b200_sglang' } },
      { name: 'B200 FP8 (SGLang)', value: 0.9, datum: { hwKey: 'b200_sglang' } },
      { name: 'GB200 FP4 (SGLang)', value: 0.4, datum: { hwKey: 'gb200_sglang' } },
    ],
    cost,
  );

  it('finds the best run of the checked chip even when names carry the precision', () => {
    expect(lastStanding(left, 'checkbox-b200_sglang')?.name).toBe('B200 FP4 (SGLang)');
    expect(lastStanding(left, 'checkbox-scatter-b200_sglang')?.name).toBe('B200 FP4 (SGLang)');
  });

  it('does not take a chip whose key only ends the same way', () => {
    expect(lastStanding(left, 'checkbox-gb200_sglang')?.name).toBe('GB200 FP4 (SGLang)');
    expect(lastStanding(left, 'checkbox-h100_sglang')).toBeUndefined();
    expect(lastStanding(left, 'b200_sglang')).toBeUndefined();
  });
});
