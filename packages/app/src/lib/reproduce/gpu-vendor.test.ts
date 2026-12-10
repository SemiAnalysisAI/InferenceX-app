import { describe, expect, it } from 'bun:test';

import { canReproduce, gpuVendor } from './gpu-vendor';

describe('gpuVendor', () => {
  it('reads the vendor from the hardware registry, then from the name or image', () => {
    expect(gpuVendor('h100', null)).toBe('nvidia');
    expect(gpuVendor('mi355x', null)).toBe('amd');
    expect(gpuVendor('tpuv7', null)).toBe('other');
    expect(gpuVendor('unknown-chip', 'rocm/vllm:latest')).toBe('amd');
    expect(gpuVendor('trn2', null)).toBe('other');
  });

  it('offers reproduce only for NVIDIA and AMD GPUs', () => {
    expect(canReproduce({ hw: 'tpuv7' })).toBe(false);
    expect(canReproduce({ hw: 'mi355x' })).toBe(true);
    expect(canReproduce({ hw: 'b200' })).toBe(true);
  });
});
