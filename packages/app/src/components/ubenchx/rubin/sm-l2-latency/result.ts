import type { SmL2GpcBound, SmL2Run } from '../../sm-l2-data';
import { transformSmL2Run, type SmL2ViewResult } from '../../sm-l2-transform';
import data from './data.json';

export const RUBIN_HEATMAP_GPU = 'VR NVL72';

/** `data.json` rows are `[SM id, GPC, die]`, already in the drawn order: die, GPC, SM id. */
function toRun(): SmL2Run {
  const smInfo = data.sms.map(([sm, gpc, die]) => ({
    sm,
    gpc,
    die: die === 0 ? ('A' as const) : ('B' as const),
  }));
  const gpcBounds: SmL2GpcBound[] = [];
  for (const [index, { gpc, die }] of smInfo.entries()) {
    const last = gpcBounds.at(-1);
    if (last && last.gpc === gpc && last.die === die)
      gpcBounds[gpcBounds.length - 1] = { ...last, end: index + 1, size: last.size + 1 };
    else gpcBounds.push({ start: index, end: index + 1, gpc, die, size: 1 });
  }
  return {
    metadata: { gpu: 'NVIDIA VR NVL72 (one Rubin GPU)', date: data.date },
    numSms: smInfo.length,
    dieACount: smInfo.filter((sm) => sm.die === 'A').length,
    orderedSms: smInfo.map((sm) => sm.sm),
    smInfo,
    gpcBounds,
    matrix: data.matrix,
  };
}

export interface RubinSmL2LatencyResult {
  test: 'sm-l2-latency';
  smClockMhz: number;
  smL2Distance: { gpus: readonly SmL2ViewResult[] };
}

/** The Rubin SM-to-SM Latency page and the read-only API both read this one result. */
export const SM_L2_LATENCY_RESULT: RubinSmL2LatencyResult = {
  test: 'sm-l2-latency',
  smClockMhz: data.smClockMhz,
  smL2Distance: { gpus: [transformSmL2Run(RUBIN_HEATMAP_GPU, toRun())] },
};
