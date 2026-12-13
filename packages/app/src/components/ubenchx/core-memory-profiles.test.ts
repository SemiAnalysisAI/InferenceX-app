import { expect, it } from 'bun:test';
import { CORE_PROFILE_GPU_KEYS, coreMemoryProfileResults } from './core-memory-profiles';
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

it('serves each device with the object its own page draws', () => {
  expect(coreMemoryProfileResults('Ascend 950PR_9579')[0]).toBe(ASCEND_CORE_MEMORY_PROFILE);
});
