import { describe, expect, it } from 'bun:test';

import { publicPreviewRow, withoutNestedLayout } from './partner-preview';

const metrics = {
  tput_per_gpu: 900,
  server_gpu_cache_hit_rate: 0.6,
  pp: 2,
  dcp_size: 4,
  pcp_size: 8,
  prefill_dwdp_size: 2,
  kv_offloading: 'on',
  kv_offload_backend: 'mooncake',
  kv_offload_dram_gb: 64,
  kv_p2p_transfer: 'nixl',
};
const row = { model: 'minimaxm4', disagg: true, offload_mode: 'on', metrics };
const stripped = {
  model: 'minimaxm4',
  metrics: { tput_per_gpu: 900, server_gpu_cache_hit_rate: 0.6 },
};

describe('publicPreviewRow', () => {
  it('drops layout from the row and from its metrics without changing the row', () => {
    expect(publicPreviewRow(row)).toEqual(stripped as never);
    expect(withoutNestedLayout({ rows: [row] })).toEqual({ rows: [stripped] });
    expect(row.metrics.dcp_size).toBe(4);
  });

  it('returns every other model as it is', () => {
    const published = { ...row, model: 'dsv4' };
    expect(publicPreviewRow(published)).toBe(published);
  });
});
