import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';

import { transformBenchmarkRows } from './benchmark-transform';
import { applyByUseMemoryCost, parseHostMemoryPricing } from './memory-basis';

const PRICING = {
  dramUsdPerGbHour: 0.001,
  nvmeUsdPerGbHour: 0.00001,
  provisionedDramGbPerGpu: { mi355x: 300 },
};

function agenticRow(hardware: string, metrics: Record<string, number | string>): BenchmarkRow {
  return {
    id: 1,
    hardware,
    framework: 'vllm',
    model: 'minimaxm31flash',
    precision: 'fp4',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    prefill_tp: 4,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 4,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 4,
    num_decode_gpu: 4,
    benchmark_type: 'agentic_traces',
    offload_mode: 'on',
    isl: null,
    osl: null,
    conc: 32,
    image: 'vllm/vllm-openai-rocm:test',
    metrics: { tput_per_gpu: 1000, output_tput_per_gpu: 100, input_tput_per_gpu: 900, ...metrics },
    date: '2026-12-08',
    run_url: null,
  } as unknown as BenchmarkRow;
}

function byUse(row: BenchmarkRow) {
  const [point] = transformBenchmarkRows([row]).chartData[0];
  return { provisioned: point, byUse: applyByUseMemoryCost([point], 'internal', PRICING)[0] };
}

const tokensPerDollar = (costPerGpuHour: number) => (1000 * 3600) / costPerGpuHour;

describe('applyByUseMemoryCost', () => {
  it('prices a UMBP DRAM + NVMe point for its pools plus the per-GPU server floor', () => {
    const { byUse: point } = byUse(
      agenticRow('mi355x', {
        kv_offloading: 'dram-nvme',
        kv_offload_dram_gb: 64,
        kv_offload_nvme_gb: 2000,
      }),
    );
    // (16 + 64/4 - 300) GB DRAM credited, 2000/4 GB NVMe added, on MI355X's $1.50 owning TCO.
    const cost = 1.5 + (16 + 16 - 300) * 0.001 + 500 * 0.00001;
    expect(point.tokensPerDollarH?.y).toBeCloseTo(tokensPerDollar(cost), 6);
    expect(point.costh.y).toBeCloseTo(cost / 3.6, 9);
    expect(point.costhOutput?.y).toBeCloseTo(cost / 0.36, 9);
  });

  it('charges a point without offload only for the server floor', () => {
    const { byUse: point } = byUse(agenticRow('mi355x', { kv_offloading: 'none' }));
    expect(point.tokensPerDollarH?.y).toBeCloseTo(tokensPerDollar(1.5 + (16 - 300) * 0.001), 6);
  });

  it('drops owning-cost metrics where the pool size or provisioned DRAM is unknown', () => {
    for (const row of [
      agenticRow('mi355x', { kv_offloading: 'dram' }),
      agenticRow('mi355x', { kv_offloading: 'dram-nvme', kv_offload_nvme_gb: 2000 }),
      agenticRow('gb300', { kv_offloading: 'none' }),
    ]) {
      const { provisioned, byUse: point } = byUse(row);
      expect(point.tokensPerDollarH).toBeUndefined();
      expect(point.costh).toBeUndefined();
      expect(point.tokensPerDollarR).toEqual(provisioned.tokensPerDollarR);
    }
  });
});

describe('parseHostMemoryPricing', () => {
  it('disables the by-use basis when no pricing is deployed', () => {
    expect(parseHostMemoryPricing(undefined)).toBeNull();
    expect(parseHostMemoryPricing('')).toBeNull();
  });

  it('parses deployed pricing', () => {
    expect(parseHostMemoryPricing(JSON.stringify(PRICING))).toEqual(PRICING);
  });

  it('rejects pricing with a missing rate or a non-positive provisioned amount', () => {
    for (const pricing of [
      { ...PRICING, nvmeUsdPerGbHour: undefined },
      { ...PRICING, provisionedDramGbPerGpu: { mi355x: 0 } },
    ]) {
      expect(() => parseHostMemoryPricing(JSON.stringify(pricing))).toThrow(
        'NEXT_PUBLIC_HOST_MEMORY_PRICING is malformed',
      );
    }
  });
});
