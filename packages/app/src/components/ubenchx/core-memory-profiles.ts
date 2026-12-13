import { smCoreMemoryProfile } from './blackwell/core-memory-profile/result';
import { ASCEND_CORE_MEMORY_PROFILE, CORE_PROFILE_GPU } from './huawei/core-memory-profile/result';
import { SM_L2_RUNS } from './sm-l2-data';

/**
 * The cross-vendor `test=core-memory-profiles` collection of the read-only API. It pulls in the
 * data of every device, so no page may import it: a page reads its own device's result module.
 */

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
