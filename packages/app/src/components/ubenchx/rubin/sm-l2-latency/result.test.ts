import { describe, expect, it } from 'bun:test';

import { SM_L2_LATENCY_RESULT } from './result';

const [heatmap] = SM_L2_LATENCY_RESULT.smL2Distance.gpus;

describe('Rubin SM-to-SM Latency result', () => {
  it('holds a symmetric matrix of all 212 SMs, die A first', () => {
    expect([heatmap.numSms, heatmap.dieACount]).toEqual([212, 102]);
    expect(new Set(heatmap.orderedSms).size).toBe(212);
    expect(heatmap.matrix).toHaveLength(212);
    for (const [i, row] of heatmap.matrix.entries()) {
      expect(row).toHaveLength(212);
      expect(row[i]).toBe(0);
      for (const [j, value] of row.entries()) expect(value).toBe(heatmap.matrix[j][i]);
    }
    expect(heatmap.smInfo.slice(0, 102).every((sm) => sm.die === 'A')).toBe(true);
    expect(heatmap.smInfo.slice(102).every((sm) => sm.die === 'B')).toBe(true);
  });

  it('tiles the axis with 8 large GPCs and 14 two-SM groups', () => {
    const sizes = heatmap.gpcBounds.map((bound) => bound.size);
    expect(sizes.filter((size) => size === 2)).toHaveLength(14);
    expect(sizes.filter((size) => size > 2).toSorted((a, b) => a - b)).toEqual([
      16, 16, 24, 24, 24, 24, 28, 28,
    ]);
    expect(heatmap.gpcBounds.at(-1)!.end).toBe(212);
  });

  it('reproduces the block means of the source figure', () => {
    expect(heatmap.stats.sameDieMeans.A).toBeCloseTo(29.3, 1);
    expect(heatmap.stats.sameDieMeans.B).toBeCloseTo(29.6, 1);
    expect(heatmap.stats.crossDieMean).toBeCloseTo(402.45, 1);
  });
});
