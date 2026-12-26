import type { TpcSkylineRun } from './tpc-skyline-data';

export interface TpcSkylineViewResult {
  readonly gpu: string;
  readonly tpcsPerGpc: readonly number[];
  /** The groups of each die, largest first; absent for a GPU of one die. */
  readonly tpcsPerGpcByDie?: readonly (readonly number[])[];
  readonly gpcCount: number;
  readonly tpcCount: number;
  readonly smCount: number;
  readonly metadata: Omit<TpcSkylineRun, 'tpcsPerGpc' | 'tpcsPerGpcByDie'>;
}

export function transformTpcSkylineRun(gpuKey: string, run: TpcSkylineRun): TpcSkylineViewResult {
  const { tpcsPerGpc, tpcsPerGpcByDie, ...metadata } = run;
  const tpcCount = tpcsPerGpc.reduce((total, tpcs) => total + tpcs, 0);
  return {
    gpu: gpuKey,
    tpcsPerGpc,
    ...(tpcsPerGpcByDie ? { tpcsPerGpcByDie } : {}),
    gpcCount: tpcsPerGpc.length,
    tpcCount,
    smCount: tpcCount * 2,
    metadata,
  };
}
