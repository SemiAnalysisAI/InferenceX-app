import { describe, expect, it } from 'bun:test';

import { extractRuntimeMetadata } from './runtime-metadata';

describe('extractRuntimeMetadata', () => {
  it('normalizes current component objects and preserves versions', () => {
    expect(
      extractRuntimeMetadata({
        kv_offloading: ' dram ',
        kv_offload_backend: { name: 'mooncake', version: '0.3.11.post1' },
        kv_p2p_transfer: 'mori',
        router: { name: 'sglang-router', version: '0.3.2' },
      }),
    ).toEqual({
      kv_offloading: 'dram',
      kv_offload_backend: 'mooncake',
      kv_offload_backend_version: '0.3.11.post1',
      kv_p2p_transfer: 'mori',
      router_name: 'sglang-router',
      router_version: '0.3.2',
    });
  });

  it('accepts legacy backend strings and ignores empty or malformed components', () => {
    expect(
      extractRuntimeMetadata({
        kv_offload_backend: 'hicache',
        kv_p2p_transfer: '',
        router: { name: '', version: '0.1.14' },
      }),
    ).toEqual({ kv_offload_backend: 'hicache' });
  });

  it('keeps the pool chip keys only when the pools run on two registered chips', () => {
    expect(extractRuntimeMetadata({ prefill_hw: 'B200-nb', decode_hw: 'sn50' })).toEqual({
      prefill_hw: 'b200',
      decode_hw: 'sn50',
    });
    expect(extractRuntimeMetadata({ prefill_hw: 'b200', decode_hw: 'b200-nb' })).toEqual({});
    expect(extractRuntimeMetadata({ prefill_hw: 'b200' })).toEqual({});
    expect(extractRuntimeMetadata({ prefill_hw: 'b200', decode_hw: 'no-such-chip' })).toEqual({});
  });
});
