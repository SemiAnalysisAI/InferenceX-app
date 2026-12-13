import { describe, expect, it } from 'bun:test';

import { SM_L2_RUNS } from '../../sm-l2-data';
import { transformSmL2Run } from '../../sm-l2-transform';
import { TPC_SKYLINE_RUNS } from '../../tpc-skyline-data';
import { transformTpcSkylineRun } from '../../tpc-skyline-transform';
import { TPC_SKYLINE_HEATMAP_GPU, TPC_SKYLINE_RESULT } from './result';

describe('Blackwell TPC Skyline result', () => {
  it('lists the measured TPC groupings of every NVIDIA product, as the table shows them', () => {
    const { gpus } = TPC_SKYLINE_RESULT.tpcSkyline;
    expect(gpus.map((entry) => entry.gpu)).toEqual([
      'H100 SXM',
      'H200 SXM',
      'B200 SXM',
      'B300 SXM',
      'GB200 NVL72',
    ]);
    expect(gpus).toEqual(
      Object.entries(TPC_SKYLINE_RUNS).map(([key, run]) => transformTpcSkylineRun(key, run)),
    );
    const b200 = gpus.find((entry) => entry.gpu === 'B200 SXM')!;
    expect(b200.tpcsPerGpc).toEqual([10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1]);
    // 74 TPCs in 11 GPCs, two SMs each.
    expect([b200.gpcCount, b200.tpcCount, b200.smCount]).toEqual([11, 74, 148]);
  });

  it('holds the B200 heatmap in the order it is drawn: die A first, GPC by GPC', () => {
    const { gpus } = TPC_SKYLINE_RESULT.smL2Distance;
    expect(gpus).toHaveLength(1);
    const [heatmap] = gpus;
    expect(heatmap).toEqual(
      transformSmL2Run(TPC_SKYLINE_HEATMAP_GPU, SM_L2_RUNS[TPC_SKYLINE_HEATMAP_GPU]),
    );
    expect(heatmap.gpu).toBe('B200 SXM');
    // One row and one column per SM of the TPC table above.
    const b200 = TPC_SKYLINE_RESULT.tpcSkyline.gpus.find((entry) => entry.gpu === 'B200 SXM')!;
    expect(heatmap.numSms).toBe(b200.smCount);
    expect(heatmap.matrix).toHaveLength(heatmap.numSms);
    for (const row of heatmap.matrix) expect(row).toHaveLength(heatmap.numSms);
    expect(heatmap.smInfo).toHaveLength(heatmap.numSms);
    expect(heatmap.smInfo.slice(0, heatmap.dieACount).every((sm) => sm.die === 'A')).toBe(true);
    expect(heatmap.smInfo.slice(heatmap.dieACount).every((sm) => sm.die === 'B')).toBe(true);
    // The GPC blocks tile the axis without a gap, and one block per GPC of the table.
    expect(heatmap.gpcBounds).toHaveLength(b200.gpcCount);
    expect(heatmap.gpcBounds[0].start).toBe(0);
    expect(heatmap.gpcBounds.at(-1)!.end).toBe(heatmap.numSms);
    for (const [index, bound] of heatmap.gpcBounds.entries()) {
      if (index > 0) expect(bound.start).toBe(heatmap.gpcBounds[index - 1].end);
      for (const sm of heatmap.smInfo.slice(bound.start, bound.end)) {
        expect(sm.gpc).toBe(bound.gpc);
        expect(sm.die).toBe(bound.die);
      }
    }
  });

  it('separates the dies: SMs of one GPC differ least, SMs of different dies most', () => {
    const { stats } = TPC_SKYLINE_RESULT.smL2Distance.gpus[0];
    expect(stats.intraGpcMean).toBeLessThan(stats.interGpcSameDieMean);
    expect(stats.interGpcSameDieMean).toBeLessThan(stats.crossDieMean);
    // Across the dies the profiles differ by more than three times the difference within a GPC.
    expect(stats.crossDieMean).toBeGreaterThan(3 * stats.intraGpcMean);
    expect(stats.max).toBeGreaterThan(stats.crossDieMean);
  });
});
