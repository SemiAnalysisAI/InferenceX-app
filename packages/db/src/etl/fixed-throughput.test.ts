import { describe, expect, it } from 'bun:test';

import { materializeFixedThroughput } from './fixed-throughput';

describe('materializeFixedThroughput', () => {
  const single = {
    fixed_throughput_version: 1,
    total_token_throughput: 15000.5,
    output_throughput: 12000,
    throughput_gpu_count: 8,
    is_multinode: false,
    tp: 4,
  };
  const split = {
    ...single,
    is_multinode: true,
    throughput_gpu_count: 28,
    num_prefill_gpu: 20,
    num_decode_gpu: 8,
  };

  it('leaves unversioned rows untouched even when raw fields are present', () => {
    const legacy = { tput_per_gpu: 99, total_token_throughput: 123 };
    expect(materializeFixedThroughput(legacy)).toBe(legacy);
  });

  it('uses allocated GPUs rather than TP and preserves the source row', () => {
    const result = materializeFixedThroughput(Object.freeze(single));
    expect(result).toEqual({
      ...single,
      tput_per_gpu: 1875.0625,
      input_tput_per_gpu: 375.0625,
      output_tput_per_gpu: 1500,
    });
    expect(materializeFixedThroughput(result)).toEqual(result);
  });

  it('converts native latency statistics and derives interactivity only for positive TPOT', () => {
    const row = {
      ...single,
      fixed_latency_ms: {
        mean_tpot_ms: 20,
        tpot_p50_ms: 25,
        p99_tpot_ms: 0,
        median_ttft_ms: 150.5,
        std_itl_ms: 12,
        'p99.9_e2el_ms': 1500,
        e2e_latency_p50_ms: 2000,
        p50_tpot_ms: NaN,
        mean_ttft_ms: '400',
        custom_metric_ms: 500,
        power_valid_ms: 1000,
        p101_tpot_ms: 10,
      },
    };
    expect(materializeFixedThroughput(row)).toEqual({
      ...materializeFixedThroughput(single),
      fixed_latency_ms: row.fixed_latency_ms,
      mean_tpot: 0.02,
      mean_intvty: 50,
      tpot_p50: 0.025,
      intvty_p50: 40,
      p99_tpot: 0,
      median_ttft: 0.1505,
      std_itl: 0.012,
      'p99.9_e2el': 1.5,
      e2e_latency_p50: 2,
    });
  });

  it('normalizes input and output by separate physical pools', () => {
    expect(materializeFixedThroughput(split)).toEqual({
      ...split,
      tput_per_gpu: 15000.5 / 28,
      input_tput_per_gpu: 3000.5 / 20,
      output_tput_per_gpu: 1500,
    });
  });

  it('uses all GPUs for aggregate deployments without decode workers', () => {
    const aggregate = { ...split, num_prefill_gpu: 28, num_decode_gpu: 0 };
    expect(materializeFixedThroughput(aggregate)).toEqual({
      ...aggregate,
      tput_per_gpu: 15000.5 / 28,
      input_tput_per_gpu: 3000.5 / 28,
      output_tput_per_gpu: 12000 / 28,
    });
  });

  it('retains zero measurements from failed benchmarks', () => {
    const failed = { ...single, total_token_throughput: 0, output_throughput: 0 };
    expect(materializeFixedThroughput(failed)).toEqual({
      ...failed,
      tput_per_gpu: 0,
      input_tput_per_gpu: 0,
      output_tput_per_gpu: 0,
    });
  });

  it('rejects unsupported versions, invalid rates and inconsistent allocations', () => {
    for (const override of [
      { fixed_throughput_version: 2 },
      { fixed_latency_ms: [] },
      { total_token_throughput: Infinity },
      { output_throughput: -1 },
      { output_throughput: 16000 },
      { output_throughput: null },
      { is_multinode: undefined },
      { throughput_gpu_count: 0 },
      { throughput_gpu_count: 32 },
      { num_prefill_gpu: 0, num_decode_gpu: 28 },
      { num_prefill_gpu: 29, num_decode_gpu: -1 },
      { num_prefill_gpu: 20.5, num_decode_gpu: 7.5 },
    ]) {
      expect(() => materializeFixedThroughput({ ...split, ...override })).toThrow();
    }
  });
});
