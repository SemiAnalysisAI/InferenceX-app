import { ASCEND_CORE_MEMORY_PROFILE, CORE_PROFILE_GPU } from './huawei/core-memory-profile/result';
import { SM_L2_RUNS, type SmL2Run } from './sm-l2-data';
import { transformSmL2Run } from './sm-l2-transform';

/**
 * The cross-vendor `test=core-memory-profiles` collection of the read-only API. It pulls in the
 * data of every device, so no page may import it: a page reads its own device's result module.
 * The Ascend 950PR profile is the result of its page in the Ascend 950PR set. The B200 SM matrix
 * is the one the Blackwell TPC Skyline page draws (`blackwell/tpc-skyline/result.ts`), served here
 * with the unit, metric and limits this collection has always carried.
 */

/** The SM matrix of one run as a core memory-access profile, in its native units. */
function smCoreMemoryProfile(gpu: string, run: SmL2Run) {
  const view = transformSmL2Run(gpu, run);
  return {
    ...view,
    unit: 'clock64 cycles',
    metric: 'Mean absolute difference between matched-address latency profiles',
    colorLimits: [0, view.stats.max],
    limitations: [
      'Profile differences are not direct SM-to-SM communication latency or physical coordinates',
      'clock64 cycles and Ascend SYS_CNT ticks are not directly comparable',
    ],
  };
}

/** One API collection, preserving each benchmark's native units and schema. */
export const CORE_PROFILE_GPU_KEYS = [CORE_PROFILE_GPU, ...Object.keys(SM_L2_RUNS)];

export function coreMemoryProfileResults(gpu = 'all') {
  const nvidia = Object.entries(SM_L2_RUNS)
    .filter(([key]) => gpu === 'all' || gpu === key)
    .map(([key, run]) => smCoreMemoryProfile(key, run));
  return [
    ...(gpu === 'all' || gpu === CORE_PROFILE_GPU ? [ASCEND_CORE_MEMORY_PROFILE] : []),
    ...nvidia,
  ];
}
