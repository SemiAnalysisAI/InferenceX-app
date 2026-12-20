import { describe, expect, it } from 'bun:test';

import { toCalculatorBenchmarkRows } from './benchmark-api-view';

const rows = [
  {
    benchmark_type: 'single_turn',
    isl: 1024,
    osl: 1024,
    metrics: {
      tput_per_gpu: 120,
      median_intvty: 35,
      avg_power_w: 700,
      unused_debug_metric: 99,
    },
    workers: [{ rank: 0, avg_power_w: 700 }],
    power_invalid_reasons: ['sampling_gap_exceeded'],
    power_audit: { sample_count: 4800, producer_sha: null, exporter_image_sha256: null },
  },
  {
    benchmark_type: 'single_turn',
    isl: 8192,
    osl: 1024,
    metrics: { tput_per_gpu: 80, median_intvty: 20 },
  },
  {
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    metrics: {
      output_tput_per_gpu: 42,
      p90_full_response_itl: 0.04,
      p90_ttlt: 12,
      p99_ttlt: 20,
    },
  },
];

describe('toCalculatorBenchmarkRows', () => {
  it('retains the legacy token mix for agentic pricing without creating evidence flags', () => {
    const metrics = {
      total_prompt_tokens: 900,
      total_generation_tokens: 100,
      server_gpu_cache_hit_rate: 0.7,
    };
    const [row] = toCalculatorBenchmarkRows(
      [{ benchmark_type: 'agentic_traces', isl: null, osl: null, metrics }],
      'agentic-traces',
    );
    expect(row.metrics).toEqual(metrics);
  });

  it('returns only the selected fixed sequence and calculator metrics', () => {
    expect(toCalculatorBenchmarkRows(rows, '1k/1k')).toEqual([
      {
        benchmark_type: 'single_turn',
        isl: 1024,
        osl: 1024,
        metrics: { tput_per_gpu: 120, median_intvty: 35 },
      },
    ]);
  });

  it('keeps time to first token at the percentiles the calculator pages read', () => {
    const [row] = toCalculatorBenchmarkRows(
      [
        {
          benchmark_type: 'agentic_traces',
          isl: null,
          osl: null,
          metrics: {
            tput_per_gpu: 100,
            median_ttft: 0.5,
            p75_ttft: 0.9,
            p90_ttft: 1.4,
            p99_ttft: 6,
            mean_ttft: 0.7,
          },
        },
      ],
      'agentic-traces',
    );
    expect(row.metrics).toEqual({
      tput_per_gpu: 100,
      median_ttft: 0.5,
      p75_ttft: 0.9,
      p90_ttft: 1.4,
    });
  });

  it('strips workers and the power audit provenance from the payload-trimmed view', () => {
    const [row] = toCalculatorBenchmarkRows(rows, '1k/1k');
    expect(row).not.toHaveProperty('workers');
    expect(row).not.toHaveProperty('power_invalid_reasons');
    expect(row).not.toHaveProperty('power_audit');
  });

  it('keeps all three cache tiers — the trim cannot know which one a row will use', () => {
    const cached = toCalculatorBenchmarkRows(
      [
        {
          benchmark_type: 'agentic_traces',
          isl: null,
          osl: null,
          metrics: {
            tput_per_gpu: 100,
            server_gpu_cache_hit_rate: 0.77,
            server_cache_tiers_verified: 1,
            server_metrics_ingest_version: 1,
            server_cache_incomplete: 1,
            server_external_cache_hit_rate: 0.06,
            server_cpu_cache_hit_rate: 0.055,
            theoretical_cache_hit_rate: 0.95,
          },
        },
      ],
      'agentic-traces',
    );
    expect(cached[0].metrics).toEqual({
      tput_per_gpu: 100,
      server_gpu_cache_hit_rate: 0.77,
      server_cache_tiers_verified: 1,
      server_metrics_ingest_version: 1,
      server_cache_incomplete: 1,
      server_external_cache_hit_rate: 0.06,
      server_cpu_cache_hit_rate: 0.055,
      theoretical_cache_hit_rate: 0.95,
    });
  });

  it('keeps the agentic percentile inputs used for interpolation', () => {
    expect(toCalculatorBenchmarkRows(rows, 'agentic-traces')).toEqual([
      {
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        metrics: {
          output_tput_per_gpu: 42,
          p90_full_response_itl: 0.04,
          p90_ttlt: 12,
        },
      },
    ]);
  });

  it('keeps the pool chip keys that mixed-hardware pricing needs', () => {
    const mixed = {
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      metrics: { tput_per_gpu: 10, prefill_hw: 'b200', decode_hw: 'sn50', unused: 1 },
    };
    expect(toCalculatorBenchmarkRows([mixed], 'agentic-traces')[0]!.metrics).toEqual({
      tput_per_gpu: 10,
      prefill_hw: 'b200',
      decode_hw: 'sn50',
    });
  });
});
