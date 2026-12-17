import { describe, expect, it } from 'bun:test';

import { engineCacheHit, isKvOffloadEnabled } from './kv-offload';

describe('engineCacheHit', () => {
  it('shows separately corroborated TRT tiers', () => {
    expect(
      engineCacheHit({
        framework: 'trt',
        offload_mode: 'on',
        server_cache_tiers_verified: 1,
        server_gpu_cache_hit_rate: 0.65,
        server_cpu_cache_hit_rate: 0.2,
      }),
    ).toEqual({ chip: 0.65, cpu: 0.2, combined: false });
  });
  it('does not display impossible pairs or reinterpret a transfer as host reuse', () => {
    expect(engineCacheHit({ server_gpu_cache_hit_rate: 1.1 })).toBeUndefined();
    const pair = { server_gpu_cache_hit_rate: 0.95, server_cpu_cache_hit_rate: 0.25 };
    expect(engineCacheHit({ ...pair, offload_mode: 'on' })).toBeUndefined();
    expect(engineCacheHit({ ...pair, offload_mode: 'off' })?.cpu).toBeNull();
    expect(engineCacheHit({ ...pair, offload_mode: 'on', framework: 'trt' })).toEqual({
      chip: 0.95,
      cpu: null,
      combined: true,
    });
  });
});

describe('isKvOffloadEnabled', () => {
  it.each([
    [{ kv_offloading: 'dram', offload_mode: 'off' }, true],
    [{ kv_offloading: 'none', offload_mode: 'on' }, false],
    [{ kv_offloading: ' DRAM ' }, true],
    [{ offload_mode: 'on' }, true],
    [{ offload_mode: 'off' }, false],
    [{}, false],
  ] as const)('resolves %o to %s', (state, expected) => {
    expect(isKvOffloadEnabled(state)).toBe(expected);
  });
});
