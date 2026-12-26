import { describe, expect, it } from 'bun:test';

import { TPC_SKYLINE_RUNS } from '../../tpc-skyline-data';
import { RUBIN_TPCS_PER_GPC_BY_DIE, SM_L2_LATENCY_RESULT } from './result';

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

  it('gives the TPC skyline of each die, largest first', () => {
    expect(RUBIN_TPCS_PER_GPC_BY_DIE).toEqual([
      [14, 12, 12, 8, 1, 1, 1, 1, 1],
      [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    ]);
    // Two SMs make one TPC, and every SM of the run belongs to exactly one group.
    const smsPerDie = RUBIN_TPCS_PER_GPC_BY_DIE.map(
      (tpcs) => tpcs.reduce((total, count) => total + count, 0) * 2,
    );
    expect(smsPerDie).toEqual([heatmap.dieACount, heatmap.numSms - heatmap.dieACount]);
  });

  it('is the run the cross-hardware TPC Skyline table lists as VR NVL72', () => {
    const entry = TPC_SKYLINE_RUNS['VR NVL72'];
    expect(entry.tpcsPerGpcByDie).toEqual(RUBIN_TPCS_PER_GPC_BY_DIE);
    // The flat list the table's other devices use: every die's groups together, largest first.
    expect(entry.tpcsPerGpc).toEqual(RUBIN_TPCS_PER_GPC_BY_DIE.flat().toSorted((a, b) => b - a));
    expect(entry.date).toBe(heatmap.metadata.date);
    expect(heatmap.metadata.gpu.startsWith(entry.gpu)).toBe(true);
  });

  it('reproduces the block means of the source figure', () => {
    expect(heatmap.stats.sameDieMeans.A).toBeCloseTo(29.3, 1);
    expect(heatmap.stats.sameDieMeans.B).toBeCloseTo(29.6, 1);
    expect(heatmap.stats.crossDieMean).toBeCloseTo(402.45, 1);
  });
});
