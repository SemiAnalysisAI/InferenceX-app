import { describe, expect, it } from 'bun:test';
import type { InferenceData } from '@/components/inference/types';
import { atlasSeries, focusedPoint, scoreWinner } from './selection';

const point = (hwKey: string, y: number, options: Partial<InferenceData> = {}) =>
  ({
    hwKey,
    x: 90,
    y,
    precision: 'fp4',
    run_url: 'https://example.org/run',
    ...options,
  }) as InferenceData;

describe('Atlas overview', () => {
  it('cites the focused system and run even when a different result is first', () => {
    const first = point('other', 6);
    const older = point('selected', 7, { actualDate: '2026-12-05' });
    const newer = point('selected', 9, {
      actualDate: '2026-12-12',
      run_url: 'https://example.org/runs/123/attempts/2',
    });
    const rows = [first, older, newer];
    expect(focusedPoint(rows, 'selected', '2026-12-12~r123')).toBe(newer);
    expect(focusedPoint(rows, 'selected', '2026-12-05')).toBe(older);
    expect(focusedPoint(rows, 'selected')).toBe(older);
    expect(focusedPoint([])).toBeUndefined();
  });
  it('selects at most five published series and preserves their measured points', () => {
    const peers = ['a', 'b', 'c', 'd', 'e', 'f'].map((hw, i) => point(hw, i + 1));
    const peak = point('a', 12, { x: 75 });
    const results = atlasSeries([...peers, peak, point('preview', 22, { run_url: undefined })]);
    expect(results.selected).toEqual([peak, peers[5], peers[4], peers[3], peers[2]]);
    expect(results.points).toEqual([peers[0], ...peers.slice(2), peak]);
    expect(results.total).toBe(7);
  });
  it('omits hidden and nonfinite observations and picks one precision per system', () => {
    const winner = point('a', 20);
    const data = [
      point('a', 30, { hidden: true }),
      point('a', 120, { x: Number.NaN }),
      point('a', Infinity),
      point('a', 19, { precision: 'fp8' }),
      winner,
    ];
    expect(atlasSeries(data)).toEqual({ selected: [winner], points: [winner], total: 2 });
  });
  it('keeps observations without URLs if no curve has a linked run', () => {
    const only = point('a', 0, { run_url: undefined });
    expect(atlasSeries([only]).selected).toEqual([only]);
    expect(atlasSeries([]).selected).toEqual([]);
  });
});

describe('Hardware scorecard', () => {
  it('does not guess a winner for ties, missing values or split outcomes', () => {
    expect(scoreWinner('10', '10')).toBeNull();
    expect(scoreWinner('10', 'N/A')).toBeNull();
    expect(scoreWinner('10 / 15', '11')).toBeNull();
  });
  it('checks both prices and ignores engine names after the measurement', () => {
    expect(scoreWinner('278.6', '147.0 (Dynamo vLLM)')).toBe(1);
    expect(scoreWinner('10 / 15', '16')).toBe(2);
  });
});
