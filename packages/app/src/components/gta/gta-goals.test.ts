import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import {
  bestPoint,
  frontierPoints,
  heatOf,
  leaderGain,
  nearestBeater,
  rankRows,
  screenSigns,
} from './gta-goals';

// Cost per million tokens: lower is better. Throughput per GPU: higher is better.
const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const tput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;

/** A plotted run: data x/y in the datum, screen x/y with y growing downwards. */
const run = (id: string, x: number, y: number) => ({
  id,
  x: x * 10,
  y: 500 - y * 10,
  datum: { x, y },
});

describe('gta goals on a lower-is-better metric', () => {
  const cheap = run('cheap', 20, 1);
  const mid = run('mid', 25, 4);
  const dear = run('dear', 30, 9);
  const board = [mid, dear, cheap];

  it('reads cost as minimised on y', () => {
    expect(cost.maximizeY).toBe(false);
    expect(screenSigns(cost)).toEqual({ sx: 1, sy: -1 });
  });

  it('calls the cheapest run the best, not the highest point', () => {
    expect(bestPoint(board, cost)?.id).toBe('cheap');
    expect(bestPoint(board, tput)?.id).toBe('dear');
  });

  it('ranks cab fares cheapest first, with no-fare rows last', () => {
    const rows = [
      { key: 'none', run: null },
      { key: 'dear', run: { y: 9 } },
      { key: 'cheap', run: { y: 1 } },
    ];
    expect(rankRows(rows, cost).map((row) => row.key)).toEqual(['cheap', 'dear', 'none']);
    expect(rankRows(rows, tput).map((row) => row.key)).toEqual(['dear', 'cheap', 'none']);
  });

  it('gives the cheapest run the most heat', () => {
    const ys = board.map((p) => p.datum);
    expect(heatOf(cheap.datum, ys, cost)).toEqual({ level: 4, pct: 1 });
    expect(heatOf(dear.datum, ys, cost).level).toBe(0);
    expect(heatOf(dear.datum, ys, tput).level).toBe(4);
  });

  it('tows a run to a cheaper, faster one, never to a dearer one', () => {
    const pinned = run('pinned', 10, 5);
    const cheaperFaster = run('cheaper-faster', 20, 3);
    const dearerFaster = run('dearer-faster', 12, 8);
    const slower = run('slower', 5, 2);
    const points = [pinned, cheaperFaster, dearerFaster, slower];
    expect(nearestBeater(pinned, points, cost)?.id).toBe('cheaper-faster');
    expect(nearestBeater(pinned, points, tput)?.id).toBe('dearer-faster');
    expect(nearestBeater(cheaperFaster, points, cost)).toBeNull();
  });

  it('keeps the cheap fast runs on the frontier', () => {
    const points = [run('a', 10, 1), run('b', 20, 2), run('c', 15, 5)];
    expect(frontierPoints(points, cost).map((p) => p.id)).toEqual(['a', 'b']);
    expect(frontierPoints(points, tput).map((p) => p.id)).toEqual(['c', 'b']);
  });
});

describe('leaderGain', () => {
  const read = { best: 2, axis: 'Cost ($/M tok)', yKey: 'y_costh', model: '/infx/inference/a' };

  it('compares two leaders read on the same model and metric', () => {
    expect(leaderGain({ ...read, best: 4 }, read)).toEqual({ pct: '-50.0%', axis: read.axis });
  });

  it('does not compare leaders across models or metrics', () => {
    expect(leaderGain({ ...read, model: '/infx/inference/b', best: 4 }, read)).toBeNull();
    expect(leaderGain({ ...read, yKey: 'y_tpPerGpu', best: 4 }, read)).toBeNull();
    expect(leaderGain(null, read)).toBeNull();
  });
});
