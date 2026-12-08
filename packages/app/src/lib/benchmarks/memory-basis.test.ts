import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';

import { transformBenchmarkRows } from './benchmark-transform';
import { applyByUseMemoryCost } from './memory-basis';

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
  return { provisioned: point, byUse: applyByUseMemoryCost([point], 'internal')[0] };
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
    // (16 + 64/4 - 384) GB DRAM credited, 2000/4 GB NVMe added, on MI355X's $1.50 owning TCO.
    const cost = 1.5 + (16 + 16 - 384) * 0.000507 + 500 * 0.0000107;
    expect(point.tokensPerDollarH?.y).toBeCloseTo(tokensPerDollar(cost), 6);
    expect(point.costh.y).toBeCloseTo(cost / 3.6, 9);
    expect(point.costhOutput?.y).toBeCloseTo(cost / 0.36, 9);
  });

  it('charges a point without offload only for the server floor', () => {
    const { byUse: point } = byUse(agenticRow('mi355x', { kv_offloading: 'none' }));
    expect(point.tokensPerDollarH?.y).toBeCloseTo(tokensPerDollar(1.5 + (16 - 384) * 0.000507), 6);
  });

  it('prices a measured run for what it used instead of its declared pools', () => {
    const { byUse: point } = byUse(
      agenticRow('mi355x', {
        kv_offloading: 'dram-nvme',
        kv_offload_dram_gb: 64,
        kv_offload_nvme_gb: 2000,
        host_dram_peak_gb: 200,
        local_disk_growth_gb: 300,
      }),
    );
    const cost = 1.5 + (200 / 4 - 384) * 0.000507 + (300 / 4) * 0.0000107;
    expect(point.tokensPerDollarH?.y).toBeCloseTo(tokensPerDollar(cost), 6);
  });

  it('prices a measured run with no offload pools, and ignores its disk writes', () => {
    const { byUse: point } = byUse(
      agenticRow('mi355x', {
        kv_offloading: 'none',
        host_dram_peak_gb: 812,
        local_disk_growth_gb: 40,
      }),
    );
    expect(point.tokensPerDollarH?.y).toBeCloseTo(
      tokensPerDollar(1.5 + (812 / 4 - 384) * 0.000507),
      6,
    );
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

  it('leaves provisioned points unchanged', () => {
    const { provisioned } = byUse(agenticRow('mi355x', { kv_offloading: 'none' }));
    expect(provisioned.tokensPerDollarH?.y).toBeCloseTo(tokensPerDollar(1.5), 6);
  });
});
