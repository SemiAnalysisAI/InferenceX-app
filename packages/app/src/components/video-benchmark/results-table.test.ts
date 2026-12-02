import { describe, expect, it } from 'bun:test';

import { gpuSecondsPerClip, latencyRange } from './results-table';

describe('gpuSecondsPerClip', () => {
  it('spreads the participating GPUs’ wall time over the valid clips', () => {
    // B200, SGLang, 8 GPU, MiniMax-H3 as published: 390.865 s for 20 clips.
    expect(gpuSecondsPerClip({ valid: 20, wallSeconds: 390.865, participating: 8 })).toBeCloseTo(
      156.346,
      3,
    );
  });

  it('is null without a positive clip count, wall time or whole GPU count', () => {
    expect(gpuSecondsPerClip({ valid: 0, wallSeconds: 390.865, participating: 8 })).toBeNull();
    expect(gpuSecondsPerClip({ valid: 20, wallSeconds: null, participating: 8 })).toBeNull();
    expect(gpuSecondsPerClip({ valid: 20, wallSeconds: 390.865, participating: 1.5 })).toBeNull();
    expect(gpuSecondsPerClip({ valid: 20, wallSeconds: 390.865, participating: null })).toBeNull();
  });
});

describe('latencyRange', () => {
  it('returns the fastest and the slowest clip', () => {
    expect(latencyRange([19.36, 19.49, 19.97])).toEqual([19.36, 19.97]);
    expect(latencyRange([42])).toEqual([42, 42]);
  });

  it('is null when the cell kept no per-clip times', () => {
    expect(latencyRange([])).toBeNull();
    expect(latencyRange(null)).toBeNull();
  });
});
