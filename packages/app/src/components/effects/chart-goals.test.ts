import { describe, expect, it } from 'bun:test';
import { METRIC_REGISTRY } from '@/components/inference/metric-registry';
import { bestByY, bestYFirst, stockGlobalFrontier, stockGoals } from './chart-goals';

const withPolarity = Object.entries(METRIC_REGISTRY).filter(
  ([, metric]) => 'polarity' in metric && metric.polarity,
) as [string, { polarity: 'higher' | 'lower' }][];

describe('stockGoals', () => {
  it('covers lower-is-better metrics', () => {
    expect(withPolarity.some(([, m]) => m.polarity === 'lower')).toBe(true);
  });

  for (const mode of ['interactivity', 'e2e'] as const)
    for (const [key, metric] of withPolarity)
      it(`maximises y for ${key} on ${mode} only when higher is better`, () => {
        expect(stockGoals({ yMetric: key, xAxisMode: mode })?.maximizeY).toBe(
          metric.polarity === 'higher',
        );
      });

  it('minimises x on the e2e chart and maximises it on interactivity', () => {
    expect(stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'e2e' })?.maximizeX).toBe(false);
    expect(stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })?.maximizeX).toBe(true);
  });
});

describe('ranking helpers', () => {
  const runs = [
    { id: 'cheap', x: 10, y: 1 },
    { id: 'mid', x: 20, y: 2 },
    { id: 'dear', x: 30, y: 3 },
  ];
  const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
  const tput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;

  it('picks the lowest y as best on a cost chart', () => {
    expect(bestByY(runs, cost)?.id).toBe('cheap');
    expect([...runs].sort(bestYFirst(cost)).map((r) => r.id)).toEqual(['cheap', 'mid', 'dear']);
  });

  it('picks the highest y as best on a throughput chart', () => {
    expect(bestByY(runs, tput)?.id).toBe('dear');
  });

  it('keeps the cheap fast run on the cost frontier', () => {
    expect(stockGlobalFrontier(runs, cost).map((r) => r.id)).toEqual(['cheap', 'mid', 'dear']);
    expect(stockGlobalFrontier(runs, tput).map((r) => r.id)).toEqual(['dear']);
  });
});
