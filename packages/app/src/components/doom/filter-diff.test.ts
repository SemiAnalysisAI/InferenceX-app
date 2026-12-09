import { describe, expect, it } from 'bun:test';

import { diffVisibleRuns } from './filter-diff';

const run = (runId: string, hw: string) => ({ runId, hw });

describe('diffVisibleRuns', () => {
  it('counts a removed run that shares hardware, precision, concurrency and rate with a kept one', () => {
    // Two GB300 runs at conc 64 with equal rounded throughput but different TP: a lossy
    // hw|precision|conc|rate key would see the kept one and count nothing as removed.
    const keptTp4 = run('gb300_trt|fp4|4|64|0|0|0', 'gb300_trt');
    const cutTp8 = run('gb300_trt|fp4|8|64|0|0|0', 'gb300_trt');
    const other = run('h200_vllm|fp8|8|64|0|0|0', 'h200_vllm');
    const diff = diffVisibleRuns([keptTp4, cutTp8, other], [keptTp4]);
    expect(diff.removed).toEqual([cutTp8, other]);
    expect(diff.beforeRuns).toBe(3);
    expect(diff.afterRuns).toBe(1);
    expect(diff.beforeFamilies).toBe(2);
    expect(diff.afterFamilies).toBe(1);
  });

  it('reports nothing crumbled when the filter removed nothing', () => {
    const runs = [run('a', 'b300_trt'), run('b', 'b300_trt')];
    const diff = diffVisibleRuns(runs, [...runs]);
    expect(diff.removed).toEqual([]);
    expect(diff.added).toEqual([]);
    expect(diff.beforeRuns).toBe(diff.afterRuns);
  });

  it('counts runs, not series, on both sides and ignores duplicate entries', () => {
    const before = [run('a', 'b300_trt'), run('a', 'b300_trt'), run('b', 'gb300_trt')];
    const after = [run('a', 'b300_trt'), run('c', 'gb300_trt'), run('d', 'gb300_trt')];
    const diff = diffVisibleRuns(before, after);
    expect(diff.beforeRuns).toBe(2);
    expect(diff.afterRuns).toBe(3);
    expect(diff.removed.map((r) => r.runId)).toEqual(['b']);
    expect(diff.added.map((r) => r.runId)).toEqual(['c', 'd']);
  });
});
