import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import { filmItinerary } from './ghibli-film-itineraries';
import { bestRun, frontierRuns } from './ghibli-goals';

const run = (id: string, x: number, y: number) => ({
  id,
  clientX: x,
  clientY: -y,
  datum: { x, y, hwKey: 'h100_vllm', precision: 'fp8', conc: x },
});

// Cheap and slow to dear and fast, plus one run that is fast but costs the most.
const runs = [run('cheap', 10, 1), run('mid', 20, 2), run('dear', 30, 3), run('costly', 25, 4)];
const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const throughput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;
const ids = (points: { id: string }[]) => points.map((p) => p.id);

describe('frontierRuns', () => {
  it('keeps every cheaper run on a lower-is-better cost chart', () => {
    expect(ids(frontierRuns(runs, cost))).toEqual(['cheap', 'mid', 'dear']);
  });

  it('keeps the higher runs on a throughput chart', () => {
    expect(ids(frontierRuns(runs, throughput))).toEqual(['costly', 'dear']);
  });
});

describe('bestRun', () => {
  it('picks the lowest cost as best', () => {
    expect(bestRun(runs, cost)?.id).toBe('cheap');
  });

  it('picks the highest throughput as best', () => {
    expect(bestRun(runs, throughput)?.id).toBe('costly');
  });
});

const itinerary = (
  k: Parameters<typeof filmItinerary>[0],
  goals: typeof cost | null,
  yKey = 'y_costh',
) =>
  filmItinerary(
    k,
    runs,
    undefined,
    '',
    0,
    false,
    'Cost',
    '$/M tok',
    (p) => p.id,
    'tok/s/user',
    0,
    String,
    goals,
    yKey,
  );

describe('filmItinerary', () => {
  it('counts the stock cost frontier for the castle caravan', () => {
    const spec = itinerary('caravan', cost);
    expect(spec && ids(spec.stops)).toEqual(['cheap', 'mid', 'dear']);
    expect(spec?.caption).toContain('3 Pareto frontier stops');
  });

  it('skips the caravan when the chart direction is unknown', () => {
    expect(itinerary('caravan', null)).toBeNull();
  });

  it('tells a tokens-per-dollar story only on a tokens-per-dollar metric', () => {
    expect(itinerary('ham', cost, 'y_costh')).toBeNull();
    expect(itinerary('ham', throughput, 'y_tokensPerDollarH')?.stops[0].id).toBe('costly');
    expect(itinerary('banquet', throughput, 'y_outputTokensPerRmbR')?.stops[0].id).toBe('cheap');
  });
});
