import { describe, expect, it } from 'bun:test';

import { DIE_SHARING_GROUPS_RESULT, DIE_SHARING_LAYOUT } from './huawei/die-sharing-groups/result';
import { dieGrids } from './huawei/die-sharing-groups/view-model';
import { SM_L2_LATENCY_RESULT } from './rubin/sm-l2-latency/result';
import { computePerDie, DIE_TILES } from './silicon-profile';
import { SM_L2_RUNS } from './sm-l2-data';
import { TPC_SKYLINE_RUNS } from './tpc-skyline-data';
import { TOPOLOGY_STRUCTURE } from './trainium3/topology/measure';

describe('hardware diagrams', () => {
  it('preserves the unequal Rubin TPC counts from cluster discovery', () => {
    const byDie = TPC_SKYLINE_RUNS['VR NVL72'].tpcsPerGpcByDie;
    expect(DIE_TILES.rubin).toEqual(byDie?.map((groups) => groups.reduce((sum, n) => sum + n, 0)));
  });

  it('labels the Rubin dies in the same order as the linked SM map', () => {
    const [rubin] = SM_L2_LATENCY_RESULT.smL2Distance.gpus;
    expect(computePerDie('rubin')).toEqual([rubin.dieACount, rubin.numSms - rubin.dieACount]);
  });

  it('represents two SMs per Blackwell TPC on each B200 die', () => {
    const { numSms, dieACount } = SM_L2_RUNS['B200 SXM'];
    expect(computePerDie('blackwell')).toEqual([dieACount, numSms - dieACount]);
  });

  it('shows the per-chip Trainium3 layout rather than the whole server', () => {
    const { cores_per_chip: cores, dies_per_chip: dies } = TOPOLOGY_STRUCTURE;
    expect(computePerDie('trainium3')).toEqual(Array.from({ length: dies }, () => cores / dies));
  });

  it('counts only observed Cube cores for the profiled Ascend SKU', () => {
    const grids = dieGrids(DIE_SHARING_GROUPS_RESULT, DIE_SHARING_LAYOUT);
    expect(computePerDie('huawei')).toEqual(grids.map((grid) => grid.observed.cube));
  });
});
