import { describe, expect, it } from 'bun:test';
import { pinnedThroughput } from './orange-chicken-window';

describe('pinnedThroughput', () => {
  it('reports the per-GPU range across pinned runs instead of adding them up', () => {
    const range = pinnedThroughput([
      { hwKey: 'b200_sglang', tput_per_gpu: 1200 },
      { hwKey: 'gb200_dynamo-trt', tput_per_gpu: 3400 },
      { hwKey: 'mi355x_vllm', tput_per_gpu: 2100 },
    ]);
    expect(range).toEqual({ low: 1200, high: 3400 });
  });

  it('has no range when a pinned run has no measured throughput or nothing is pinned', () => {
    expect(pinnedThroughput([{ tput_per_gpu: 1200 }, {}])).toBeUndefined();
    expect(pinnedThroughput([])).toBeUndefined();
  });
});
