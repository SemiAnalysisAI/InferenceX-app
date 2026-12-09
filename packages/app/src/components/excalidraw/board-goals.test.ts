import { describe, expect, it } from 'bun:test';
import { stockGoals } from '@/components/effects/chart-goals';
import type { RichPoint, SetPieceScene } from './board-canvas-setpieces';
import { resolvePlusCommentMoment } from './board-depth-moments';
import { bestRun, boardFrontier, rankOf, rankRunsByY, worstRun } from './board-goals';

const run = (id: string, rawX: number, rawY: number): RichPoint => ({
  id,
  name: id.toUpperCase(),
  hwKey: id,
  precision: 'FP8',
  color: '#000',
  disagg: false,
  // Screen y grows downwards, so a larger data y sits higher on the plot.
  x: rawX * 10,
  y: 500 - rawY,
  rawX,
  rawY,
});

const fmt = (v: number | undefined) => (v === undefined ? '' : String(v));
const cost = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const e2eThroughput = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'e2e' })!;

describe('board ranking on a lower-is-better metric', () => {
  const cheap = run('cheap', 10, 1);
  const mid = run('mid', 20, 2);
  const dear = run('dear', 30, 3);
  const runs = [dear, cheap, mid];

  it('ranks the cheapest run first and the dearest last', () => {
    expect(cost.maximizeY).toBe(false);
    expect(rankRunsByY(runs, cost).map((r) => r.id)).toEqual(['cheap', 'mid', 'dear']);
    expect(bestRun(runs, cost)?.id).toBe('cheap');
    expect(worstRun(runs, cost)?.id).toBe('dear');
  });

  it('gives no rank to a run that is not in the list', () => {
    const ranked = rankRunsByY(runs, cost);
    expect(rankOf(ranked, cheap)).toBe(1);
    expect(rankOf(ranked, run('gone', 5, 0.5))).toBeNull();
  });
});

describe('boardFrontier', () => {
  it('minimises x on the e2e chart', () => {
    // Fast-but-low, slow-but-high and a slower run that the slow-but-high one beats.
    const fast = run('fast', 1, 10);
    const balanced = run('balanced', 2, 20);
    const slow = run('slow', 3, 15);
    expect(e2eThroughput.maximizeX).toBe(false);
    expect(boardFrontier([slow, balanced, fast], e2eThroughput).map((r) => r.id)).toEqual([
      'fast',
      'balanced',
    ]);
  });
});

describe('resolvePlusCommentMoment', () => {
  const cheap = run('cheap', 10, 1);
  const mid = run('mid', 20, 2);
  const dear = run('dear', 30, 3);
  const scene: SetPieceScene = {
    width: 400,
    height: 300,
    left: 0,
    top: 0,
    points: [dear, mid, cheap],
    frontier: [cheap, mid, dear],
    knee: mid,
    highest: cheap,
    widest: dear,
    obstacles: [],
    goals: cost,
  };

  it('prints #1 for the cheapest run on a cost chart', () => {
    const m = resolvePlusCommentMoment(scene, cheap, fmt);
    expect(m.rankIdx).toBe(1);
    expect(m.line1En).toContain('(#1/3)');
    expect(resolvePlusCommentMoment(scene, dear, fmt).line1En).toContain('(#3/3)');
  });

  it('labels the leader, not a pin that is no longer plotted', () => {
    const stale = { ...run('gone', 50, 9), x: 9999, y: 9999 };
    const m = resolvePlusCommentMoment(scene, stale, fmt);
    expect(m.focus).toBe(cheap);
    expect(m.rankIdx).toBe(1);
    expect(m.line2En.startsWith('Leader Y')).toBe(true);
  });
});
