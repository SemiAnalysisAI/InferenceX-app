import { expect, it } from 'bun:test';
import { UBENCHX_RUNS } from './ubenchx-data';
import { formatBytes, sizeAxisTicks, transformUbenchxRun } from './ubenchx-transform';

it('spaces binary-size labels independently of dense sample clusters', () => {
  expect(sizeAxisTicks(8, 17179869184)).toEqual([
    8, 256, 8192, 262144, 8388608, 268435456, 17179869184,
  ]);
  expect(sizeAxisTicks(4096, 4096)).toEqual([4096]);
  expect(() => sizeAxisTicks(0, 1024)).toThrow('Invalid');
  expect(sizeAxisTicks(8, 17179869184, 4)).toEqual([8, 2048, 524288, 134217728, 17179869184]);
});

it('labels sizes between powers of two with three significant digits', () => {
  expect(formatBytes(8)).toBe('8 B');
  expect(formatBytes(1016)).toBe('1016 B');
  expect(formatBytes(4096)).toBe('4 KiB');
  expect(formatBytes(3145728)).toBe('3 MiB');
  expect(formatBytes(17179869184)).toBe('16 GiB');
  expect(formatBytes(4784128)).toBe('4.56 MiB');
  expect(formatBytes(1090)).toBe('1.06 KiB');
  expect(formatBytes(10603200512)).toBe('9.88 GiB');
  // Every size already published keeps its label.
  for (const gpu of ['H100 SXM', 'Huawei 950PR'])
    for (const row of transformUbenchxRun(gpu, UBENCHX_RUNS[gpu]).rows)
      expect(row.sizeLabel).toMatch(/^\d+ (?:B|KiB|MiB|GiB)$/u);
});
