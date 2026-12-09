import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import {
  beats,
  behindLine,
  bestRun,
  frontierRuns,
  rankRuns,
  weakSpots,
  worstRun,
  type Measured,
} from './run-goals';

const run = (hw: string, x: number, y: number): Measured => ({ x: 0, y: 0, hw, row: { x, y } });
const ids = (runs: readonly Measured[]) => runs.map((r) => r.hw);

// Cost per million tokens: lower is better.
const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
// Throughput per GPU: higher is better.
const tput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;

describe('ranking a cost chart', () => {
  const runs = [run('cheap', 10, 1), run('mid', 20, 2), run('dear', 30, 3)];

  it('names the cheapest run as the leader and the dearest as the weakest', () => {
    expect(bestRun(runs, cost)?.hw).toBe('cheap');
    expect(worstRun(runs, cost)?.hw).toBe('dear');
    expect(ids(rankRuns(runs, cost))).toEqual(['cheap', 'mid', 'dear']);
  });

  it('still names the highest run as the leader on a throughput chart', () => {
    expect(bestRun(runs, tput)?.hw).toBe('dear');
    expect(worstRun(runs, tput)?.hw).toBe('cheap');
  });

  it('keeps every cheaper, slower run on the cost frontier', () => {
    expect(ids(frontierRuns(runs, cost))).toEqual(['cheap', 'mid', 'dear']);
    expect(ids(frontierRuns(runs, tput))).toEqual(['dear']);
  });

  it('does not let a dearer run beat a cheaper pin', () => {
    const pin = { x: 20, y: 1 },
      dearer = { x: 30, y: 3 },
      cheaper = { x: 30, y: 0.5 };
    expect(beats(dearer, pin, cost)).toBe(false);
    expect(beats(cheaper, pin, cost)).toBe(true);
    expect(beats(dearer, pin, tput)).toBe(true);
    expect(beats(pin, pin, cost)).toBe(false);
  });
});

describe('weakSpots', () => {
  const series = [run('a', 1, 5), run('b', 2, 3), run('c', 3, 4), run('d', 4, 2), run('e', 5, 6)];

  it('marks local minima when higher is better', () => {
    expect(ids(weakSpots(series, tput))).toEqual(['b', 'd']);
  });

  it('marks local maxima, ends included, when lower is better', () => {
    expect(ids(weakSpots(series, cost))).toEqual(['a', 'c', 'e']);
  });

  it('marks only the first run of a plateau', () => {
    const flat = [run('a', 1, 4), run('b', 2, 2), run('c', 3, 2), run('d', 4, 4)];
    expect(ids(weakSpots(flat, tput))).toEqual(['b']);
  });
});

describe('behindLine', () => {
  it('counts a run drawn below its line as behind only when higher is better', () => {
    // Screen y grows downward: 120 is drawn below a line at 100.
    expect(behindLine(120, 100, tput)).toBe(20);
    expect(behindLine(120, 100, cost)).toBe(-20);
    expect(behindLine(80, 100, cost)).toBe(20);
  });
});
