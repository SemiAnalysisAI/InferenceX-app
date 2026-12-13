import { SM_L2_RUNS, type SmL2Run } from '../../sm-l2-data';
import { transformSmL2Run } from '../../sm-l2-transform';
import type { Trainium3Result } from '../../trainium3/dataset';

/** The B200 run among the SM matrices: its key there and its name in the API. */
export const B200_CORE_PROFILE_GPU = 'B200 SXM';

/** The SM matrix of one run as a core memory-access profile, in its native units. */
export function smCoreMemoryProfile(gpu: string, run: SmL2Run) {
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

/**
 * The B200 core memory-access profile: `extras.profile` of
 * `hardware=blackwell&test=core-memory-profile` and the B200 entry of the cross-vendor
 * `test=core-memory-profiles` collection. Its page draws the same run through the same transform
 * (`SmL2Content`).
 */
export const B200_CORE_MEMORY_PROFILE = smCoreMemoryProfile(
  B200_CORE_PROFILE_GPU,
  SM_L2_RUNS[B200_CORE_PROFILE_GPU],
);

const { gpu, driver, cuda, container, date, sourceUrl } = B200_CORE_MEMORY_PROFILE.metadata;

/**
 * The profile as a result of the Blackwell set, for the read-only API. It has no chart: the SM
 * matrix is in `extras.profile`. The run was published through an InferenceX pull request, not as
 * a result file at a pinned commit, so `sources` is empty and `run.source` names the pull request.
 */
export const CORE_MEMORY_PROFILE_RESULT: Trainium3Result = {
  test: 'core-memory-profile',
  metadata: {
    sources: [],
    run: { gpu, driver, cuda, container, date, source: sourceUrl },
    method:
      'One matrix over the 148 SMs of a B200, in extras.profile: each SM walks a linked list through L2 cache lines and records the latency of every hop with clock64(), and a cell is the mean absolute difference between the matched-address latency profiles of two SMs, in clock64 cycles. orderedSms and smInfo give the SM, GPC and die of every row and column, gpcBounds the GPC blocks and dieACount the size of die A; stats holds the minimum, maximum and mean over off-diagonal cells and the means within a GPC, between GPCs of one die and across the dies. colorLimits is the colour range of the page, 0 to the maximum. extras.profile is the object the cross-vendor test core-memory-profiles returns for gpu=B200 SXM, and its matrix and stats are those of the legacy test sm-l2-distance.',
    limitations: B200_CORE_MEMORY_PROFILE.limitations,
  },
  charts: [],
  extras: { profile: B200_CORE_MEMORY_PROFILE },
};
