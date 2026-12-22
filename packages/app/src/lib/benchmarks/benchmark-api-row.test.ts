import { describe, expect, it } from 'bun:test';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import {
  AGENTIC_LEAD_METRIC_KEYS,
  BENCHMARK_API_EXTRA_KEYS,
  p90FirstMetrics,
  toBenchmarkApiRow,
} from './benchmark-api-row';

// Trimmed production rows from /api/v1/benchmarks?model=Qwen3.8-Flash-Next (2026-12-20).
const [aggRow, disaggRow] = [
  {
    id: '449884',
    hardware: 'b300',
    framework: 'sglang',
    model: 'qwen3.8next',
    precision: 'fp4',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    prefill_tp: 1,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 1,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 1,
    num_decode_gpu: 1,
    benchmark_type: 'agentic_traces',
    offload_mode: 'off',
    isl: null,
    osl: null,
    conc: 1,
    metrics: {
      pp: 1,
      p90_itl: 0.00336,
      dcp_size: 1,
      p90_e2el: 9.68545,
      p90_ttft: 0.86211,
      pcp_size: 1,
      mean_e2el: 3.51119,
      p90_intvty: 297.6190476190476,
      median_ttft: 0.28874,
      tput_per_gpu: 16067.50216,
      kv_offloading: 'none',
      median_intvty: 343.6426116838488,
      spec_algorithm: 'mtp',
      spec_draft_model: 'native',
      p90_full_response_itl: 0.00336,
    },
    date: '2026-12-18',
    workflow_run_id: '3188',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/49435339180/attempts/1',
  },
  {
    id: '449608',
    hardware: 'tpuv7',
    framework: 'vllm',
    model: 'qwen3.8next',
    precision: 'fp8',
    spec_method: 'mtp',
    disagg: true,
    is_multinode: true,
    prefill_tp: 1,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 8,
    decode_dp_attention: false,
    decode_num_workers: 1,
    num_prefill_gpu: 4,
    num_decode_gpu: 4,
    benchmark_type: 'agentic_traces',
    offload_mode: 'on',
    isl: null,
    osl: null,
    conc: 196,
    metrics: {
      p90_itl: 0.00506,
      p90_e2el: 12.53946,
      p90_ttft: 3.52377,
      decode_pp: 1,
      mean_e2el: 6.53682,
      p90_intvty: 197.62845849802372,
      prefill_pp: 8,
      median_ttft: 1.79027,
      tput_per_gpu: 120083.27826,
      kv_offloading: 'dram',
      median_intvty: 214.13276231263384,
      p90_full_response_itl: 0.00506,
    },
    date: '2026-12-15',
    workflow_run_id: '3154',
    run_url: null,
  },
] as unknown as BenchmarkRow[];

describe('toBenchmarkApiRow', () => {
  it('keeps every stored field and value unchanged', () => {
    const before = structuredClone(aggRow);
    const apiRow = toBenchmarkApiRow(aggRow);
    expect(aggRow).toEqual(before);
    expect(apiRow).toMatchObject(before);
    expect(apiRow.metrics).toEqual(before.metrics);
    expect(Object.keys(apiRow).slice(0, Object.keys(before).length)).toEqual(Object.keys(before));
  });

  it('puts P90 interactivity, TTFT and E2EL first in agentic metrics', () => {
    const keys = Object.keys(toBenchmarkApiRow(aggRow).metrics);
    expect(keys.slice(0, 3)).toEqual([...AGENTIC_LEAD_METRIC_KEYS]);
    const firstNonP90 = keys.findIndex((key) => !key.startsWith('p90_'));
    expect(keys.slice(firstNonP90).some((key) => key.startsWith('p90_'))).toBe(false);
  });

  it('adds the P90 headline, run metadata and parallelism the CSV export shows', () => {
    expect(toBenchmarkApiRow(aggRow)).toMatchObject({
      scenario: 'agentic-traces',
      github_run_id: '49435339180',
      github_run_attempt: 1,
      configuration: 'B300 (SGLang)',
      parallelism: 'TP1',
      topology: 'Single-node · GPU1 · DP? · TP1 · EP1 · PP? · DCP1 · PCP1 · DPA0 · offload off',
      physical_chips: 1,
      pp: 1,
      prefill_dcp_size: 1,
      decode_pcp_size: 1,
      prefill_dwdp_size: null,
      kv_offloading: 'none',
      spec_algorithm: 'mtp',
      spec_draft_model: 'native',
      headline: { stat: 'p90', intvty: 1 / 0.00336, ttft: 0.86211, e2el: 9.68545 },
    });
  });

  it('labels disaggregated rows per side and tolerates a missing run URL', () => {
    expect(toBenchmarkApiRow(disaggRow)).toMatchObject({
      github_run_id: null,
      github_run_attempt: null,
      parallelism: '1xTP1PP8+1xTEP8',
      physical_chips: 8,
      prefill_pp: 8,
      decode_pp: 1,
      kv_offloading: 'dram',
      headline: { stat: 'p90', ttft: 3.52377, e2el: 12.53946 },
    });
  });

  it('leaves fixed-sequence metrics in stored order with a null headline', () => {
    const row = {
      ...aggRow,
      benchmark_type: 'single_turn',
      isl: 8192,
      osl: 1024,
      metrics: { median_ttft: 1, p90_ttft: 2, tput_per_gpu: 3 },
    } as BenchmarkRow;
    const apiRow = toBenchmarkApiRow(row);
    expect(Object.keys(apiRow.metrics)).toEqual(['median_ttft', 'p90_ttft', 'tput_per_gpu']);
    expect(apiRow.headline).toBeNull();
    expect(apiRow.scenario).toBe('8k/1k');
  });

  it('returns null extras rather than failing on a row the dashboard cannot read', () => {
    const apiRow = toBenchmarkApiRow({ id: 1, benchmark_type: 'single_turn' } as BenchmarkRow);
    expect(apiRow).toMatchObject({ id: 1, parallelism: null, topology: null, headline: null });
    for (const key of BENCHMARK_API_EXTRA_KEYS) expect(apiRow).toHaveProperty(key);
  });
});

describe('p90FirstMetrics', () => {
  it('orders lead keys, then other P90 keys, then the rest, without changing values', () => {
    const metrics = { mean_ttft: 1, p90_itl: 2, p90_e2el: 3, pp: 4, p90_ttft: 5, p90_intvty: 6 };
    const ordered = p90FirstMetrics(metrics);
    expect(Object.keys(ordered)).toEqual([
      'p90_intvty',
      'p90_ttft',
      'p90_e2el',
      'p90_itl',
      'mean_ttft',
      'pp',
    ]);
    expect(ordered).toEqual(metrics);
  });
});
