import { expect, it } from 'bun:test';
import { CORE_PROFILE_GPU_KEYS, coreMemoryProfileResults } from './core-memory-profiles';
import { TPC_SKYLINE_RESULT } from './blackwell/tpc-skyline/result';
import { ASCEND_CORE_MEMORY_PROFILE } from './huawei/core-memory-profile/result';

it('filters the unified collection without inventing absent measurements', () => {
  expect(coreMemoryProfileResults('H100 SXM')).toEqual([]);
  expect(coreMemoryProfileResults('Ascend 950PR_9579')).toHaveLength(1);
  const all = coreMemoryProfileResults();
  expect(all.map((run) => run.gpu)).toEqual(['Ascend 950PR_9579', 'B200 SXM']);
  expect(CORE_PROFILE_GPU_KEYS).toEqual(all.map((run) => run.gpu));
  expect(coreMemoryProfileResults('B200 SXM')).toEqual([all[1]]);
  expect(coreMemoryProfileResults('Ascend 950PR_9579')).toEqual([all[0]]);
});

it('serves each device with the result its own hardware set draws', () => {
  // The Ascend 950PR entry is the result of that set's Core Memory-Access Profile page.
  expect(coreMemoryProfileResults('Ascend 950PR_9579')[0]).toBe(ASCEND_CORE_MEMORY_PROFILE);
  // The B200 entry is the matrix of the Blackwell TPC Skyline heatmap, with this collection's
  // unit, metric, colour limits and limitations added.
  const [heatmap] = TPC_SKYLINE_RESULT.smL2Distance.gpus;
  const [b200] = coreMemoryProfileResults('B200 SXM');
  expect(b200).toEqual({
    ...heatmap,
    unit: 'clock64 cycles',
    metric: 'Mean absolute difference between matched-address latency profiles',
    colorLimits: [0, heatmap.stats.max],
    limitations: [
      'Profile differences are not direct SM-to-SM communication latency or physical coordinates',
      'clock64 cycles and Ascend SYS_CNT ticks are not directly comparable',
    ],
  });
  expect(coreMemoryProfileResults()).toEqual([ASCEND_CORE_MEMORY_PROFILE, b200]);
});
