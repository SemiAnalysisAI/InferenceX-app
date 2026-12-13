import { expect, it } from 'bun:test';
import { CORE_PROFILE_GPU_KEYS, coreMemoryProfileResults } from './core-memory-profiles';
import { B200_CORE_MEMORY_PROFILE } from './blackwell/core-memory-profile/result';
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

it('serves each device with the profile of its own hardware set', () => {
  expect(coreMemoryProfileResults('Ascend 950PR_9579')[0]).toBe(ASCEND_CORE_MEMORY_PROFILE);
  expect(coreMemoryProfileResults('B200 SXM')).toEqual([B200_CORE_MEMORY_PROFILE]);
  expect(coreMemoryProfileResults()).toEqual([
    ASCEND_CORE_MEMORY_PROFILE,
    B200_CORE_MEMORY_PROFILE,
  ]);
});
