import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import { normalizeArtifactRows } from '@/app/api/unofficial-run/route';
import { transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';

import { buildChartData } from './unofficial-chart-data';
import {
  overlaySelectionReducer,
  parseAvailableModelsAndScenarios,
  parseUnofficialRunIds,
  type OverlaySelectionState,
} from './unofficial-run-provider';

function stubRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: 1,
    hardware: 'h200',
    framework: 'sglang',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    offload_mode: 'off',
    isl: 1024,
    osl: 1024,
    conc: 128,
    image: null,
    metrics: { tput_per_gpu: 100, mean_ttft: 0.5, mean_tpot: 0.01, mean_e2el: 1, mean_intvty: 50 },
    date: '2026-03-01',
    run_url: null,
    ...overrides,
  };
}

function rawPowerArtifact(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    infmax_model_prefix: 'dsr1',
    hw: 'h200-nv',
    framework: 'sglang',
    precision: 'fp8',
    isl: 1024,
    osl: 1024,
    conc: 128,
    disagg: true,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 1,
    decode_num_workers: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    median_e2el: 1.4,
    median_intvty: 48,
    tput_per_gpu: 100.5,
    ...overrides,
  };
}

describe('parseAvailableModelsAndScenarios', () => {
  it('returns empty array for null input', () => {
    expect(parseAvailableModelsAndScenarios(null)).toEqual([]);
  });

  it('returns empty array for empty chart data', () => {
    expect(parseAvailableModelsAndScenarios({})).toEqual([]);
  });

  it('parses DeepSeek-R1 correctly', () => {
    const chartData = {
      'DeepSeek-R1-0528_1k/1k': {
        e2e: { data: [], gpus: {} },
        interactivity: { data: [], gpus: {} },
      },
    };
    const result = parseAvailableModelsAndScenarios(chartData);
    expect(result).toEqual([
      { model: Model.DeepSeek_R1, sequence: Scenario.OneK_OneK, precisions: [] },
    ]);
  });

  it('parses Kimi-K2.5 correctly', () => {
    const chartData = {
      'Kimi-K2.5_1k/1k': { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } },
      'Kimi-K2.5_1k/8k': { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } },
      'Kimi-K2.5_8k/1k': { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } },
    };
    const result = parseAvailableModelsAndScenarios(chartData);
    expect(result).toHaveLength(3);
    expect(result).toContainEqual({
      model: Model.Kimi_K2_5,
      sequence: Scenario.OneK_OneK,
      precisions: [],
    });
    expect(result).toContainEqual({
      model: Model.Kimi_K2_5,
      sequence: Scenario.OneK_EightK,
      precisions: [],
    });
    expect(result).toContainEqual({
      model: Model.Kimi_K2_5,
      sequence: Scenario.EightK_OneK,
      precisions: [],
    });
  });

  it('parses Qwen3_5 correctly', () => {
    const chartData = {
      'Qwen-3.5-397B-A17B_1k/1k': {
        e2e: { data: [], gpus: {} },
        interactivity: { data: [], gpus: {} },
      },
    };
    const result = parseAvailableModelsAndScenarios(chartData);
    expect(result).toEqual([
      { model: Model.Qwen3_5, sequence: Scenario.OneK_OneK, precisions: [] },
    ]);
  });

  it('parses MiniMax-M2.5 correctly', () => {
    const chartData = {
      'MiniMax-M2.5_1k/1k': { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } },
    };
    const result = parseAvailableModelsAndScenarios(chartData);
    expect(result).toEqual([
      { model: Model.MiniMax_M2_5, sequence: Scenario.OneK_OneK, precisions: [] },
    ]);
  });

  it('keeps keys whose model is unregistered under the raw identity', () => {
    const chartData = {
      'UnknownModel_1k/1k': { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } },
    };
    expect(parseAvailableModelsAndScenarios(chartData)).toEqual([
      { model: 'UnknownModel', sequence: Scenario.OneK_OneK, precisions: [] },
    ]);
  });

  it('skips keys without underscores', () => {
    const chartData = {
      'no-underscore': { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } },
    };
    expect(parseAvailableModelsAndScenarios(chartData)).toEqual([]);
  });

  it('deduplicates identical model/sequence combinations', () => {
    const entry = { e2e: { data: [], gpus: {} }, interactivity: { data: [], gpus: {} } };
    const chartData = Object.fromEntries([
      ['Kimi-K2.5_1k/1k', entry],
      ['Kimi-K2.5_1k/1k', entry],
    ]);
    const result = parseAvailableModelsAndScenarios(chartData);
    expect(result).toHaveLength(1);
  });
});

describe('unofficial run with an unregistered model and hardware', () => {
  it('normalizes, groups and plots the artifact rows under raw identities', () => {
    const rows = normalizeArtifactRows(
      [
        rawPowerArtifact({ infmax_model_prefix: 'futuremodel9', hw: 'cluster:zx9-lab', conc: 64 }),
        rawPowerArtifact({ infmax_model_prefix: 'futuremodel9', hw: 'cluster:zx9-lab', conc: 128 }),
      ],
      '2026-11-11',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/900000001',
    );
    expect(rows.map((row) => [row.model, row.hardware, row.conc])).toEqual([
      ['futuremodel9', 'zx9', 64],
      ['futuremodel9', 'zx9', 128],
    ]);

    const chartData = buildChartData(rows);
    expect(parseAvailableModelsAndScenarios(chartData)).toEqual([
      { model: 'futuremodel9', sequence: Scenario.OneK_OneK, precisions: ['fp8'] },
    ]);
    const { data, gpus } = chartData['futuremodel9_1k/1k'].interactivity;
    expect(data.map((point) => point.conc).toSorted((a, b) => a - b)).toEqual([64, 128]);
    expect(new Set(data.map((point) => point.hwKey))).toEqual(new Set(['zx9_sglang']));
    expect(gpus.zx9_sglang).toMatchObject({ label: 'ZX9', suffix: '(SGLang)' });
  });
});

describe('buildChartData', () => {
  it('labels unofficial TokenSpeed curves as SMG only when they contain SMG P/D', () => {
    const raw = {
      hw: 'cluster:gb200-nv',
      model: 'deepseek-ai/DeepSeek-V4.1-Flash',
      infmax_model_prefix: 'dsv41flash',
      framework: 'tokenspeed',
      precision: 'fp4',
      spec_decoding: 'mtp',
      scenario_type: 'agentic-coding',
      is_multinode: true,
      router: { name: 'smg' },
      request_metrics: {
        latency: { full_response_itl: { p50: 0.002, p90: 0.004 }, e2el: { p50: 2 } },
        throughput: { per_gpu: { total_tput_tps: 10000, output_tput_tps: 100 } },
      },
    };
    const rows = normalizeArtifactRows(
      [
        { ...raw, conc: 4, tp: 4, num_gpus: 4, disagg: false },
        {
          ...raw,
          conc: 3456,
          disagg: true,
          num_gpus: 28,
          prefill_tp: 4,
          prefill_num_workers: 3,
          num_prefill_gpu: 12,
          decode_tp: 16,
          decode_num_workers: 1,
          num_decode_gpu: 16,
        },
      ],
      '2026-12-07',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/47669065353',
    );
    const scenario = 'DeepSeek-V4.1-Flash_agentic-traces';
    const aggregate = buildChartData(rows.filter((row) => !row.disagg))[scenario].interactivity;
    expect(aggregate.gpus.gb200_tokenspeed.suffix).toBe('(TokenSpeed)');
    const mixed = buildChartData(rows)[scenario].interactivity;
    expect(mixed.gpus.gb200_tokenspeed.suffix).toBe('(SMG TokenSpeed)');
    expect(mixed.data.map(({ hwKey, conc }) => [hwKey, conc])).toEqual([
      ['gb200_tokenspeed', 4],
      ['gb200_tokenspeed', 3456],
    ]);
  });

  it('keeps A100 AgentX artifacts and prices overlay and official points identically', () => {
    const rows = normalizeArtifactRows(
      [
        {
          hw: 'cluster:a100-cw',
          model: 'deepseek-ai/DeepSeek-V4.1-Flash',
          infmax_model_prefix: 'dsv41flash',
          framework: 'vllm',
          precision: 'fp4',
          spec_decoding: 'mtp',
          scenario_type: 'agentic-coding',
          conc: 28,
          tp: 8,
          ep: 1,
          num_gpus: 8,
          disagg: false,
          is_multinode: false,
          request_metrics: {
            latency: {
              full_response_itl: { p50: 0.00775, p90: 0.01509 },
              e2el: { p50: 3.92612 },
            },
            throughput: {
              per_gpu: {
                total_tput_tps: 21089.85878,
                output_tput_tps: 135.93515,
                input_tput_tps: 20953.92363,
              },
            },
          },
        },
      ],
      '2026-11-11',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42940055863',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      hardware: 'a100',
      model: 'dsv41flash',
      framework: 'vllm',
      benchmark_type: 'agentic_traces',
      conc: 28,
      num_decode_gpu: 8,
    });
    const data = buildChartData(rows)['DeepSeek-V4.1-Flash_agentic-traces'];
    expect(data.interactivity.data).toHaveLength(1);
    const point = data.interactivity.data[0];
    expect(point.hwKey).toBe('a100_vllm');
    expect(point.tpPerGpu.y).toBe(21089.85878);
    expect(point.costh.y).toBeCloseTo(0.78 / (21089.85878 * 3600 * 1e-6));
    expect(point.tokensPerDollarH?.y).toBeCloseTo((21089.85878 * 3600) / 0.78);
    const official = transformBenchmarkRows(rows, 'median', 'external');
    const officialPoint = official.chartData.flat().find((p) => p.hwKey === 'a100_vllm')!;
    expect(officialPoint.tokensPerDollarH?.y).toBe(point.tokensPerDollarH?.y);
    expect(
      parseAvailableModelsAndScenarios({ 'DeepSeek-V4.1-Flash_agentic-traces': data }),
    ).toEqual([
      { model: Model.DeepSeek_V4_1_Flash, sequence: Scenario.AgenticTraces, precisions: ['fp4'] },
    ]);
  });

  it('rescales agentic overlay token rates on the uncached basis', () => {
    const rows = [
      stubRow({
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        metrics: {
          tput_per_gpu: 900,
          output_tput_per_gpu: 600,
          input_tput_per_gpu: 300,
          theoretical_cache_hit_rate: 0.8,
          mean_ttft: 0.5,
          mean_tpot: 0.01,
          mean_e2el: 1,
          mean_intvty: 50,
          power_valid: 1,
          power_metric_schema_version: 2,
          joules_per_total_token: 2,
          joules_per_output_token: 3,
          server_gpu_cache_hit_rate: 0.7,
          total_prompt_tokens: 500_000,
          total_requests_completed: 1000,
          mean_input_tokens: 500,
        },
      }),
    ];
    const [key] = Object.keys(buildChartData(rows));
    const total = buildChartData(rows)[key].interactivity.data[0];
    const uncached = buildChartData(rows, 'uncached')[key].interactivity.data[0];
    expect(total.tpPerGpu.y).toBe(900);
    expect(uncached.tpPerGpu.y).toBeCloseTo(660);
    expect(uncached.inputTputPerGpu?.y).toBeCloseTo(60);
    // 1800 J per GPU-second over 300 × (1 − 0.7) uncached input + 600 output tokens; the
    // uncached basis rescales J per total token only.
    expect(total.measuredJPerActiveToken?.y).toBeCloseTo(1800 / 690, 12);
    expect(uncached.measuredJPerActiveToken?.y).toBe(total.measuredJPerActiveToken?.y);
    expect(uncached.measuredJPerTotalToken?.y).toBeCloseTo((2 * 900) / 660, 12);
  });

  it('rescales disaggregated overlay input/output rates on the total chip basis', () => {
    const rows = [
      stubRow({
        hardware: 'gb300',
        framework: 'dynamo-sglang',
        disagg: true,
        is_multinode: true,
        prefill_num_workers: 1,
        decode_num_workers: 1,
        num_prefill_gpu: 4,
        num_decode_gpu: 12,
        isl: 1024,
        osl: 1024,
        metrics: {
          tput_per_gpu: 1000,
          output_tput_per_gpu: 133,
          input_tput_per_gpu: 3600,
          median_intvty: 50,
          median_e2el: 1,
        },
      }),
    ];
    const [key] = Object.keys(buildChartData(rows));
    const pool = buildChartData(rows)[key].interactivity.data[0];
    const total = buildChartData(rows, 'total', 'total')[key].interactivity.data[0];
    expect(pool.outputTputPerGpu?.y).toBe(133);
    expect(total.outputTputPerGpu?.y).toBeCloseTo((133 * 12) / 16, 9);
    expect(total.inputTputPerGpu?.y).toBeCloseTo(900, 9);
    expect(total.tpPerGpu.y).toBe(1000);
  });

  it('maps DB model key to display name in chart data keys', () => {
    const rows = [stubRow({ model: 'dsr1', isl: 1024, osl: 1024 })];
    const result = buildChartData(rows);
    expect(Object.keys(result)).toEqual(['DeepSeek-R1-0528_1k/1k']);
  });

  it('maps gptoss120b to gpt-oss-120b display name', () => {
    const rows = [stubRow({ model: 'gptoss120b', isl: 1024, osl: 8192 })];
    const result = buildChartData(rows);
    expect(Object.keys(result)).toEqual(['gpt-oss-120b_1k/8k']);
  });

  it('maps 8k/1k sequence correctly', () => {
    const rows = [stubRow({ model: 'dsr1', isl: 8192, osl: 1024 })];
    const result = buildChartData(rows);
    expect(Object.keys(result)).toEqual(['DeepSeek-R1-0528_8k/1k']);
  });

  it('prices TPUv7 overlay points on the external basis for later repricing', () => {
    const rows = [
      stubRow({
        model: 'qwen3.5-397b',
        hardware: 'tpuv7',
        framework: 'vllm',
        isl: 8192,
        osl: 1024,
      }),
    ];
    const result = buildChartData(rows);
    const [key] = Object.keys(result);
    const point = result[key].interactivity.data[0];
    expect(point.hwKey.startsWith('tpuv7')).toBe(true);
    expect(point.costh!.y).toBeCloseTo(1.21 / (100 * 3600 * 1e-6));
    expect(point.costh!.y).not.toBeCloseTo(1.03 / (100 * 3600 * 1e-6));
  });

  it('skips rows with unmapped ISL/OSL', () => {
    const rows = [stubRow({ model: 'dsr1', isl: 4096, osl: 4096 })];
    const result = buildChartData(rows);
    expect(Object.keys(result)).toEqual([]);
  });

  it('passes through unknown model names as-is', () => {
    const rows = [stubRow({ model: 'unknown-model', isl: 1024, osl: 1024 })];
    const result = buildChartData(rows);
    expect(Object.keys(result)).toEqual(['unknown-model_1k/1k']);
  });

  it('groups rows by model + sequence', () => {
    const rows = [
      stubRow({ model: 'dsr1', isl: 1024, osl: 1024, conc: 64 }),
      stubRow({ model: 'dsr1', isl: 1024, osl: 1024, conc: 128 }),
      stubRow({ model: 'dsr1', isl: 1024, osl: 8192, conc: 64 }),
    ];
    const result = buildChartData(rows);
    const keys = Object.keys(result).toSorted();
    expect(keys).toEqual(['DeepSeek-R1-0528_1k/1k', 'DeepSeek-R1-0528_1k/8k']);
  });

  it('produces e2e and interactivity chart data per group', () => {
    const rows = [stubRow({ model: 'dsr1', isl: 1024, osl: 1024 })];
    const result = buildChartData(rows);
    const group = result['DeepSeek-R1-0528_1k/1k'];
    expect(group).toBeDefined();
    expect(group.e2e).toBeDefined();
    expect(group.interactivity).toBeDefined();
    expect(group.e2e.gpus).toBeDefined();
    expect(group.interactivity.gpus).toBeDefined();
  });

  it('assigns e2e chart data with median_e2el x-values and interactivity with median_intvty', () => {
    const rows = [
      stubRow({
        model: 'dsr1',
        isl: 1024,
        osl: 1024,
        metrics: { tput_per_gpu: 100, median_e2el: 5, median_intvty: 150, mean_ttft: 0.5 },
      }),
    ];
    const result = buildChartData(rows);
    const group = result['DeepSeek-R1-0528_1k/1k'];
    expect(group.e2e.data[0].x).toBe(5);
    expect(group.interactivity.data[0].x).toBe(150);
  });

  it('includes pipeline stages when an unofficial artifact omits GPU counts', () => {
    const raw = rawPowerArtifact({
      disagg: false,
      prefill_tp: 4,
      decode_tp: 4,
      decode_num_workers: 0,
      prefill_pp: 2,
      decode_pp: 2,
    });
    delete raw.num_prefill_gpu;
    delete raw.num_decode_gpu;
    const rows = normalizeArtifactRows([raw], '2026-08-12');
    expect(rows[0].num_decode_gpu).toBe(8);
    expect(rows[0].num_prefill_gpu).toBe(8);
    const group = buildChartData(rows)['DeepSeek-R1-0528_1k/1k'];
    for (const chart of [group.e2e, group.interactivity]) {
      expect(chart.data[0].tp).toBe(8);
      expect(chart.data[0].decode_tp).toBe(4);
      expect(chart.data[0].pp).toBe(2);
      expect(chart.data[0].tpPerGpu.y).toBe(100.5);
    }
  });

  it('preserves all data points for disagg configs with different parallelism but same tp', () => {
    const rows = [
      stubRow({
        disagg: true,
        spec_method: 'mtp',
        num_prefill_gpu: 8,
        num_decode_gpu: 16,
        decode_ep: 1,
        decode_dp_attention: false,
        conc: 256,
        metrics: { tput_per_gpu: 800, median_e2el: 10, median_intvty: 48, mean_ttft: 0.5 },
      }),
      stubRow({
        disagg: true,
        spec_method: 'mtp',
        num_prefill_gpu: 8,
        num_decode_gpu: 16,
        decode_ep: 8,
        decode_dp_attention: true,
        conc: 256,
        metrics: { tput_per_gpu: 1000, median_e2el: 8, median_intvty: 55, mean_ttft: 0.4 },
      }),
    ];
    const result = buildChartData(rows);
    const group = result['DeepSeek-R1-0528_1k/1k'];
    expect(group.interactivity.data).toHaveLength(2);
    expect(group.e2e.data).toHaveLength(2);
    const [a, b] = group.interactivity.data;
    expect(a.x).not.toBe(b.x);
  });

  it('buildChartData keys are compatible with parseAvailableModelsAndScenarios', () => {
    const rows = [
      stubRow({ model: 'dsr1', isl: 1024, osl: 1024 }),
      stubRow({ model: 'gptoss120b', isl: 1024, osl: 8192 }),
      stubRow({ model: 'qwen3.5', isl: 8192, osl: 1024 }),
    ];
    const chartData = buildChartData(rows);
    const available = parseAvailableModelsAndScenarios(chartData);
    expect(available).toContainEqual({
      model: Model.DeepSeek_R1,
      sequence: Scenario.OneK_OneK,
      precisions: ['fp8'],
    });
    expect(available).toContainEqual({
      model: Model.GptOss,
      sequence: Scenario.OneK_EightK,
      precisions: ['fp8'],
    });
    expect(available).toContainEqual({
      model: Model.Qwen3_5,
      sequence: Scenario.EightK_OneK,
      precisions: ['fp8'],
    });
  });
});

describe('schema-v2 measured-power overlay data flow', () => {
  it('normalizes an overlay artifact and exposes J/query, Wh/query, and percent TDP', () => {
    const rows = normalizeArtifactRows(
      [
        rawPowerArtifact({
          power_valid: '1',
          power_metric_schema_version: '2',
          avg_power_w: 560,
          joules_per_successful_query: 1800,
        }),
      ],
      '2026-08-12',
    );
    const point = buildChartData(rows)['DeepSeek-R1-0528_1k/1k'].interactivity.data[0];

    expect(rows[0].metrics.power_valid).toBe(1);
    expect(rows[0].metrics.power_metric_schema_version).toBe(2);
    expect(point.measuredJPerSuccessfulQuery?.y).toBe(1800);
    expect(point.measuredWhPerSuccessfulQuery?.y).toBe(0.5);
    expect(point.measuredPowerPercentTdp?.y).toBe(80);
  });

  it.each([
    {
      name: 'malformed boolean verdict and junk schema',
      contract: { power_valid: true, power_metric_schema_version: '2garbage' },
    },
    {
      name: 'malformed string verdict',
      contract: { power_valid: 'garbage', power_metric_schema_version: 2 },
    },
    {
      name: 'explicit invalid verdict',
      contract: { power_valid: 0, power_metric_schema_version: 2 },
    },
  ])('withholds measured values for $name', ({ contract }) => {
    const rows = normalizeArtifactRows(
      [
        rawPowerArtifact({
          ...contract,
          avg_power_w: 560,
          joules_per_successful_query: 1800,
          avg_temp_c: 68.4,
          workers: [{ role: 'agg', worker_idx: 0, num_gpus: 8, avg_power_w: 560 }],
        }),
      ],
      '2026-08-12',
    );
    const point = buildChartData(rows)['DeepSeek-R1-0528_1k/1k'].interactivity.data[0];

    expect(rows[0].metrics.power_valid).toBe(0);
    expect(point.avg_power_w).toBeUndefined();
    expect(point.joules_per_successful_query).toBeUndefined();
    expect(point.avg_temp_c).toBeUndefined();
    expect(point.workers).toBeUndefined();
    expect(point.measuredJPerSuccessfulQuery).toBeUndefined();
    expect(point.measuredWhPerSuccessfulQuery).toBeUndefined();
    expect(point.measuredPowerPercentTdp).toBeUndefined();
  });
});

const initialSelection = (): OverlaySelectionState => ({
  availabilityKey: '1,2',
  activeOverlayHwTypes: new Set(['b200', 'h100']),
  availableOverlayHwTypes: new Set(['b200', 'h100']),
  localOfficialOverride: null,
  scopeKey: null,
  scopeOverlayHwTypes: new Set(),
  scopeReady: false,
  bestSelectionKey: '',
  bestPerSku: false,
  requestedOfficialKey: '',
});

describe('unofficial URL and overlay selection state', () => {
  it('canonicalizes whitespace, leading zeroes, and duplicate run IDs', () => {
    expect(parseUnofficialRunIds('?UnofficialRuns=0022,%2011,22')).toEqual(['22', '11']);
  });

  it('seeds a mixed official/overlay scope only when official readiness is known', () => {
    const pending = overlaySelectionReducer(initialSelection(), {
      type: 'scope',
      input: {
        scopeKey: 'model|sequence|1,2',
        officialHwTypes: new Set(['h200']),
        overlayHwTypes: new Set(['b200']),
        bestOfficialHwTypes: new Set(['h200']),
        bestOverlayHwTypes: new Set(['b200']),
        bestPerSku: false,
        ready: false,
      },
    });
    expect(pending.localOfficialOverride).toBeNull();
    expect(pending.activeOverlayHwTypes).toEqual(new Set(['b200', 'h100']));

    const ready = overlaySelectionReducer(pending, {
      type: 'scope',
      input: {
        scopeKey: 'model|sequence|1,2',
        officialHwTypes: new Set(['h200']),
        overlayHwTypes: new Set(['b200']),
        bestOfficialHwTypes: new Set(['h200']),
        bestOverlayHwTypes: new Set(['b200']),
        bestPerSku: false,
        ready: true,
      },
    });
    expect(ready.localOfficialOverride).toEqual(new Set(['h200']));
  });

  it('reconciles best-per-SKU in the reducer and restores the full scope when disabled', () => {
    const scope = {
      scopeKey: 'model|sequence|1,2',
      officialHwTypes: new Set(['h100', 'h200']),
      overlayHwTypes: new Set(['b100', 'b200']),
      bestOfficialHwTypes: new Set(['h200']),
      bestOverlayHwTypes: new Set(['b200']),
      bestPerSku: true,
      ready: true,
    };
    const best = overlaySelectionReducer(initialSelection(), { type: 'scope', input: scope });
    expect(best.localOfficialOverride).toEqual(new Set(['h200']));
    expect(best.activeOverlayHwTypes).toEqual(new Set(['h100', 'b200']));

    const restored = overlaySelectionReducer(best, {
      type: 'scope',
      input: { ...scope, bestPerSku: false },
    });
    expect(restored.localOfficialOverride).toEqual(new Set(['h100', 'h200']));
    expect(restored.activeOverlayHwTypes).toEqual(new Set(['h100', 'b100', 'b200']));
  });

  describe('requested official hardware', () => {
    const scope = {
      scopeKey: 'model|sequence|1,2',
      officialHwTypes: new Set(['h100', 'h200', 'b300']),
      overlayHwTypes: new Set(['b200']),
      bestOfficialHwTypes: new Set(['b300']),
      bestOverlayHwTypes: new Set(['b200']),
      bestPerSku: false,
      ready: true,
    };

    it('limits the official selection to the requested hardware and keeps the overlay', () => {
      const next = overlaySelectionReducer(initialSelection(), {
        type: 'scope',
        input: { ...scope, requestedOfficialHwTypes: new Set(['h200', 'mi355x']) },
      });
      expect(next.localOfficialOverride).toEqual(new Set(['h200']));
      expect(next.activeOverlayHwTypes).toEqual(new Set(['b200', 'h100']));
    });

    it('keeps the full official scope without a request or when nothing requested is in scope', () => {
      for (const requestedOfficialHwTypes of [undefined, null, new Set(['mi355x'])]) {
        const next = overlaySelectionReducer(initialSelection(), {
          type: 'scope',
          input: { ...scope, requestedOfficialHwTypes },
        });
        expect(next.localOfficialOverride).toEqual(new Set(['h100', 'h200', 'b300']));
      }
    });

    it('applies a request that resolves after the scope is ready, and drops it when withdrawn', () => {
      const full = overlaySelectionReducer(initialSelection(), { type: 'scope', input: scope });
      expect(full.localOfficialOverride).toEqual(new Set(['h100', 'h200', 'b300']));

      const requested = overlaySelectionReducer(full, {
        type: 'scope',
        input: { ...scope, requestedOfficialHwTypes: new Set(['h100']) },
      });
      expect(requested.localOfficialOverride).toEqual(new Set(['h100']));

      const withdrawn = overlaySelectionReducer(requested, {
        type: 'scope',
        input: { ...scope, requestedOfficialHwTypes: null },
      });
      expect(withdrawn.localOfficialOverride).toEqual(new Set(['h100', 'h200', 'b300']));
    });

    it('keeps a legend selection made after the request while the request is unchanged', () => {
      const input = { ...scope, requestedOfficialHwTypes: new Set(['h100']) };
      const requested = overlaySelectionReducer(initialSelection(), { type: 'scope', input });
      const picked = overlaySelectionReducer(requested, {
        type: 'selection',
        official: new Set(['h100', 'b300']),
        overlay: new Set(['b200']),
      });
      expect(overlaySelectionReducer(picked, { type: 'scope', input })).toBe(picked);
    });

    it('lets best-per-SKU replace the request', () => {
      const next = overlaySelectionReducer(initialSelection(), {
        type: 'scope',
        input: { ...scope, bestPerSku: true, requestedOfficialHwTypes: new Set(['h100']) },
      });
      expect(next.localOfficialOverride).toEqual(new Set(['b300']));
    });
  });

  it('resets dismissed-run selection exactly once when the canonical query key changes', () => {
    const selected = overlaySelectionReducer(initialSelection(), {
      type: 'selection',
      official: new Set(['h200']),
      overlay: new Set(['b200']),
    });
    const dismissed = overlaySelectionReducer(selected, {
      type: 'availability',
      key: '1',
      allOverlayHwTypes: new Set(['b100']),
    });
    expect(dismissed.activeOverlayHwTypes).toEqual(new Set(['b100']));
    expect(dismissed.localOfficialOverride).toBeNull();
    expect(
      overlaySelectionReducer(dismissed, {
        type: 'availability',
        key: '1',
        allOverlayHwTypes: new Set(['b100']),
      }),
    ).toBe(dismissed);
  });
});

const overlayPoint = (engine: string) => {
  const [framework, spec_decoding] = engine.split(':');
  return { precision: 'fp4', framework, spec_decoding } as never;
};
const overlayGroup = (engines: string[]) => ({
  e2e: { data: engines.map(overlayPoint), gpus: {} },
  interactivity: { data: [], gpus: {} },
});

describe('parseAvailableModelsAndScenarios engines', () => {
  it('records each framework and spec method once, only for a model split by engine', () => {
    const parsed = parseAvailableModelsAndScenarios({
      'Kimi-K3.1-Pro_agentic-traces': overlayGroup([
        'tokenspeed:draft_model',
        'tokenspeed:draft_model',
        'tokenspeed:mtp',
      ]),
      'Kimi-K3_agentic-traces': overlayGroup(['vllm:mtp']),
    } as never);
    expect(parsed.find((e) => e.model === 'Kimi-K3.1-Pro')?.engines).toEqual([
      { framework: 'tokenspeed', specMethod: 'draft_model' },
      { framework: 'tokenspeed', specMethod: 'mtp' },
    ]);
    expect(parsed.find((e) => e.model === 'Kimi-K3')).not.toHaveProperty('engines');
  });
});
