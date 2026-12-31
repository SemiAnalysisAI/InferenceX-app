import { describe, it, expect } from 'bun:test';

import {
  inferenceChartToCsv,
  evaluationChartToCsv,
  calculatorChartToCsv,
  historicalTrendToCsv,
} from './csv-export-helpers';
import type { InferenceData } from '@/components/inference/types';
import type { ParetoDirection } from '@/lib/charts/chart-utils';
import { expandPowerCompareSeries } from '@/components/inference/utils/power-compare';
import { MIXED_POOLS } from '@/lib/testing/mixed-pools';

const makePoint = (overrides: Partial<InferenceData> = {}): InferenceData => ({
  x: 100,
  y: 50,
  hwKey: 'h100-sxm-sglang',
  hw: 'H100 SXM (SGLang)',
  framework: 'sglang',
  precision: 'fp8',
  tp: 4,
  conc: 8,
  date: '2025-01-15',
  disagg: false,
  tput_per_gpu: 4800,
  output_tput_per_gpu: 3200,
  input_tput_per_gpu: 1600,
  mean_ttft: 0.12,
  median_ttft: 0.11,
  p99_ttft: 0.25,
  std_ttft: 0.03,
  mean_tpot: 0.015,
  median_tpot: 0.014,
  p99_tpot: 0.028,
  std_tpot: 0.004,
  mean_intvty: 66,
  median_intvty: 71,
  p99_intvty: 35,
  std_intvty: 12,
  mean_itl: 0.016,
  median_itl: 0.015,
  p99_itl: 0.03,
  std_itl: 0.005,
  mean_e2el: 5,
  median_e2el: 4.8,
  p99_e2el: 8,
  std_e2el: 1.2,
  tpPerGpu: { y: 1200, roof: false },
  tpPerMw: { y: 694, roof: false },
  costh: { y: 0.5, roof: false },
  costr: { y: 0.3, roof: false },
  costhi: { y: 0.6, roof: false },
  costri: { y: 0.4, roof: false },
  ...overrides,
});

const querySplitPoint = (weightSource: 'per_request' | 'total_tokens', requestCount: number) =>
  makePoint({
    measuredP90WhPerSuccessfulQuery: { y: 2, roof: false },
    query_energy: { medianJ: 1800, p90J: 7200, requestCount, weightSource },
  });

const activeTokenPoint = (cachedShareSource: 'measured' | 'assumed') =>
  makePoint({
    measuredJPerActiveToken: { y: 2.44, roof: false },
    measuredJPerTotalToken: { y: 0.0546, roof: false },
    active_token_energy: {
      joulesPerToken: 2.44,
      joulesPerTotalToken: 0.0546,
      cachedShare: 0.984,
      cachedShareSource,
    },
  });

describe('inferenceChartToCsv', () => {
  it.each(['34926284365', '35879254139', '37181045340'])(
    'preserves canonical CSV keys for UMBP run %s and overlays',
    (runId) => {
      const target = makePoint({
        hwKey: 'mi355x_mori-sglang',
        framework: 'mori-sglang',
        run_url: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${runId}/attempts/1`,
      });
      const historical = {
        ...target,
        run_url: target.run_url!.replace(runId, '34926284364'),
      };
      const { headers, rows } = inferenceChartToCsv(
        [target, historical],
        'DeepSeek-V4-Pro',
        '1k/1k',
        [target, historical],
      );
      expect(rows.map((row) => row[headers.indexOf('Framework')])).toEqual([
        'mori-sglang',
        'mori-sglang',
        'mori-sglang',
        'mori-sglang',
      ]);
      expect(rows.map((row) => row[headers.indexOf('Hardware Key')])).toEqual(
        Array.from({ length: 4 }, () => 'mi355x_mori-sglang'),
      );
    },
  );

  it('exports benchmark summary fields', () => {
    const data = [makePoint()];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');

    expect(headers).toContain('Throughput/Chip (tok/s)');
    expect(headers).toContain('Mean TTFT (s)');
    expect(headers).toContain('P99 TTFT (s)');
    expect(headers).toContain('Mean Interactivity (tok/s/user)');
    expect(headers).toContain('Mean E2E Latency (s)');
    expect(headers).toContain('Disaggregated');
    expect(headers).toContain('EP');
    expect(headers).toContain('DP Attention');
    expect(headers).toContain('Run URL');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveLength(headers.length);
  });

  it('exports per-side parallelism for disaggregated points', () => {
    const data = [
      makePoint({
        disagg: true,
        prefill_tp: 4,
        prefill_ep: 4,
        prefill_dp_attention: true,
        decode_tp: 8,
        decode_ep: 16,
        decode_dp_attention: false,
      } as Partial<InferenceData>),
    ];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');
    const row = rows[0];
    for (const h of ['Parallelism', 'Topology', 'Prefill TP', 'Decode EP', 'Decode PCP']) {
      expect(headers).toContain(h);
    }
    expect(row[headers.indexOf('Prefill TP')]).toBe(4);
    expect(row[headers.indexOf('Decode TP')]).toBe(8);
    expect(row[headers.indexOf('Decode EP')]).toBe(16);
    expect(row[headers.indexOf('Prefill DP Attention')]).toBe(true);
    expect(String(row[headers.indexOf('Parallelism')])).not.toBe('');
    expect(row).toHaveLength(headers.length);
  });

  it('includes Model, ISL, and OSL columns from model and sequence', () => {
    const data = [makePoint()];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/8k');
    const row = rows[0];

    expect(headers[0]).toBe('Model');
    expect(headers[1]).toBe('ISL');
    expect(headers[2]).toBe('OSL');
    expect(row[0]).toBe('llama-3.1-405b');
    expect(row[1]).toBe(1024);
    expect(row[2]).toBe(8192);
  });

  it('includes throughput and latency values in correct columns', () => {
    const data = [makePoint()];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');
    const row = rows[0];

    const tputIdx = headers.indexOf('Throughput/Chip (tok/s)');
    expect(row[tputIdx]).toBe(4800);

    const ttftIdx = headers.indexOf('Mean TTFT (s)');
    expect(row[ttftIdx]).toBe(0.12);

    const p99IntIdx = headers.indexOf('P99 Interactivity (tok/s/user)');
    expect(row[p99IntIdx]).toBe(35);
  });

  it('exports the derived Y metric and X value displayed by the table', () => {
    const data = [makePoint({ x: 42, costh: { y: 0.512, roof: false } })];
    const overlay = makePoint({
      x: 37,
      hwKey: 'b200-sxm-vllm',
      costh: { y: 0.431, roof: false },
    });
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k', [overlay], {
      yHeader: 'Cost per Million Total Tokens ($)',
      yPath: 'costh.y',
      xHeader: 'Interactivity (tok/s/user)',
    });

    expect(rows[0][headers.indexOf('Cost per Million Total Tokens ($)')]).toBe(0.512);
    expect(rows[0][headers.indexOf('Interactivity (tok/s/user)')]).toBe(42);
    expect(rows[1][headers.indexOf('Cost per Million Total Tokens ($)')]).toBe(0.431);
    expect(rows[1][headers.indexOf('Interactivity (tok/s/user)')]).toBe(37);
    expect(rows.every((row) => row.length === headers.length)).toBe(true);
  });

  it('marks the rows on the frontier of their own line, date and unofficial run', () => {
    const run_url = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/37181045340';
    const official = [
      makePoint({ x: 20, y: 900 }),
      makePoint({ x: 40, y: 500 }),
      makePoint({ x: 45, y: 700 }),
      makePoint({ x: 45, y: 700, conc: 16 }),
      makePoint({ x: 30, y: 300, date: '2025-01-01' }),
      makePoint({ x: 10, y: 100, hwKey: 'b200_vllm' }),
    ];
    const overlay = [makePoint({ x: 15, y: 50, run_url }), makePoint({ x: 5, y: 40, run_url })];
    const csv = (yPath: string, direction?: ParetoDirection) =>
      inferenceChartToCsv(official, 'dsr1', '8k/1k', overlay, {
        yHeader: 'Y',
        yPath,
        xHeader: 'Interactivity (tok/s/user)',
        direction,
      });
    const { headers, rows } = csv('tpPerGpu.y', 'upper_left');
    expect(headers.at(-1)).toBe('Optimal');
    expect(rows.map((row) => row.at(-1))).toEqual([
      true,
      false,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(csv('tpPerGpu.y').headers).not.toContain('Optimal');
    // The chart draws an envelope for power, not the frontier.
    expect(csv('measuredAvgPower.y', 'upper_left').headers).not.toContain('Optimal');
  });

  it('exports J per active token beside J per total token and the cached share source', () => {
    const data = [activeTokenPoint('measured'), activeTokenPoint('assumed')];
    const csv = (yPath: string) =>
      inferenceChartToCsv(data, 'dsv41flash', 'agentic-traces', [], {
        yHeader: 'Y',
        yPath,
        xHeader: 'X',
      });
    const { headers, rows } = csv('measuredJPerActiveToken.y');
    const column = (header: string) => rows.map((row) => row[headers.indexOf(header)]);
    expect(column('Measured J per Total Token (J/tok)')).toEqual([0.0546, 0.0546]);
    expect(column('Cached Prompt Share')).toEqual([0.984, 0.984]);
    expect(column('Cached Share Source')).toEqual(['Measured', 'Assumed']);
    // J per total token exports keep their columns.
    expect(csv('measuredJPerTotalToken.y').headers).not.toContain('Cached Share Source');
  });

  it('exports a median or P90 per query beside its request split, Measured or Assumed', () => {
    const data = [querySplitPoint('per_request', 12), querySplitPoint('total_tokens', 40)];
    const csv = (yPath: string) =>
      inferenceChartToCsv(data, 'dsr1', '8k/1k', [], { yHeader: 'Y', yPath, xHeader: 'X' });
    const { headers, rows } = csv('measuredP90WhPerSuccessfulQuery.y');
    const column = (header: string) => rows.map((row) => row[headers.indexOf(header)]);
    expect(column('Per-Query Split')).toEqual([
      'per-request cache (Measured)',
      'all tokens (Assumed)',
    ]);
    expect(column('Per-Query Requests')).toEqual([12, 40]);
    // The mean does not depend on the split, so its export keeps its columns.
    expect(csv('measuredWhPerSuccessfulQuery.y').headers).not.toContain('Per-Query Split');
  });

  it('does not duplicate an agentic P99 X metric already in the fixed schema', () => {
    const { headers, rows } = inferenceChartToCsv(
      [makePoint({ x: 35 })],
      'agentx-model',
      'agentic',
      [],
      {
        yHeader: 'Cost per Million Total Tokens ($)',
        yPath: 'costh.y',
        xHeader: 'P99 Interactivity (tok/s/user)',
      },
    );

    expect(headers.filter((header) => header === 'P99 Interactivity (tok/s/user)')).toHaveLength(1);
    expect(rows[0][headers.indexOf('P99 Interactivity (tok/s/user)')]).toBe(35);
    expect(new Set(headers).size).toBe(headers.length);
    expect(rows[0]).toHaveLength(headers.length);
  });

  it('labels raw latency statistics as seconds without changing their values', () => {
    const issueMetrics = {
      mean_ttft: 1.615576321,
      median_ttft: 0.403875659,
      p99_ttft: 20.67356789,
      std_ttft: 3.964372301,
      mean_tpot: 0.048823025,
      median_tpot: 0.0490139,
      p99_tpot: 0.061919564,
      std_tpot: 0.005588959,
      mean_itl: 0.048892513,
      median_itl: 0.02832133,
      p99_itl: 0.190448091,
      std_itl: 0.091604103,
      mean_e2el: 46.55299096,
      median_e2el: 45.77583359,
      p99_e2el: 75.47229264,
      std_e2el: 8.356892074,
    };
    const { headers, rows } = inferenceChartToCsv(
      [makePoint(issueMetrics)],
      'llama-3.1-405b',
      '1k/1k',
    );
    const row = rows[0];

    for (const [metric, value] of Object.entries(issueMetrics)) {
      const [stat, ...nameParts] = metric.split('_');
      const metricName =
        nameParts.join('_') === 'e2el' ? 'E2E Latency' : nameParts.join('_').toUpperCase();
      const statName = stat === 'std' ? 'Std' : `${stat[0].toUpperCase()}${stat.slice(1)}`;
      const header = `${statName} ${metricName} (s)`;

      expect(headers).toContain(header);
      expect(row[headers.indexOf(header)]).toBe(value);
    }

    expect(headers.filter((header) => header.endsWith('(ms)'))).toEqual([]);
  });

  it('exports visible unofficial-run rows with their provenance', () => {
    const official = makePoint({
      hwKey: 'h100-sxm-sglang',
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/100',
    });
    const overlay = makePoint({
      hwKey: 'b200-sxm-vllm',
      hw: 'B200 SXM (vLLM)',
      framework: 'vllm',
      mean_tpot: 0.048823025,
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/2405',
    });
    const { headers, rows } = inferenceChartToCsv([official], 'llama-3.1-405b', '1k/1k', [overlay]);

    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.length === headers.length)).toBe(true);
    expect(rows[1][headers.indexOf('Hardware Key')]).toBe('b200-sxm-vllm');
    expect(rows[1][headers.indexOf('Mean TPOT (s)')]).toBe(0.048823025);
    expect(rows[1][headers.indexOf('Run URL')]).toBe(
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/2405',
    );
  });

  it('filters out hidden data points', () => {
    const data = [makePoint(), makePoint({ hidden: true })];
    const { rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');
    expect(rows).toHaveLength(1);
  });

  it('includes disaggregated and parallelism fields', () => {
    const data = [makePoint({ disagg: true, num_prefill_gpu: 2, num_decode_gpu: 6, ep: 4 })];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');
    const row = rows[0];

    expect(row[headers.indexOf('Disaggregated')]).toBe(true);
    expect(row[headers.indexOf('Num Prefill Chips')]).toBe(2);
    expect(row[headers.indexOf('Num Decode Chips')]).toBe(6);
    expect(row[headers.indexOf('EP')]).toBe(4);
  });

  it('handles empty data', () => {
    const { rows } = inferenceChartToCsv([], 'llama-3.1-405b', '1k/1k');
    expect(rows).toHaveLength(0);
  });

  it('only includes data matching selected precisions when pre-filtered (mirrors ChartDisplay export)', () => {
    const fp4Point = makePoint({ hwKey: 'h100-sxm-sglang', precision: 'fp4' });
    const fp8Point = makePoint({ hwKey: 'h100-sxm-sglang', precision: 'fp8' });
    const allData = [fp4Point, fp8Point];

    const activeHwTypes = new Set(['h100-sxm-sglang']);
    const selectedPrecisions = ['fp4'];
    const visibleData = allData.filter(
      (d) => activeHwTypes.has(d.hwKey as string) && selectedPrecisions.includes(d.precision),
    );

    const { headers, rows } = inferenceChartToCsv(visibleData, 'llama-3.1-405b', '1k/1k');
    expect(rows).toHaveLength(1);
    expect(rows[0][headers.indexOf('Precision')]).toBe('fp4');
  });

  it('filters by both GPU and precision (mirrors ChartDisplay export)', () => {
    const data = [
      makePoint({ hwKey: 'h100-sxm-sglang', precision: 'fp4' }),
      makePoint({ hwKey: 'h100-sxm-sglang', precision: 'fp8' }),
      makePoint({ hwKey: 'b200-sxm-sglang', precision: 'fp4' }),
      makePoint({ hwKey: 'b200-sxm-sglang', precision: 'fp8' }),
    ];

    const activeHwTypes = new Set(['h100-sxm-sglang']);
    const selectedPrecisions = ['fp4'];
    const visibleData = data.filter(
      (d) => activeHwTypes.has(d.hwKey as string) && selectedPrecisions.includes(d.precision),
    );

    const { headers, rows } = inferenceChartToCsv(visibleData, 'llama-3.1-405b', '1k/1k');
    expect(rows).toHaveLength(1);
    expect(rows[0][headers.indexOf('Hardware Key')]).toBe('h100-sxm-sglang');
    expect(rows[0][headers.indexOf('Precision')]).toBe('fp4');
  });

  it('includes multiple precisions when all are selected', () => {
    const data = [
      makePoint({ hwKey: 'h100-sxm-sglang', precision: 'fp4' }),
      makePoint({ hwKey: 'h100-sxm-sglang', precision: 'fp8' }),
    ];

    const activeHwTypes = new Set(['h100-sxm-sglang']);
    const selectedPrecisions = ['fp4', 'fp8'];
    const visibleData = data.filter(
      (d) => activeHwTypes.has(d.hwKey as string) && selectedPrecisions.includes(d.precision),
    );

    const { rows } = inferenceChartToCsv(visibleData, 'llama-3.1-405b', '1k/1k');
    expect(rows).toHaveLength(2);
  });

  it('uses empty string for missing optional fields', () => {
    const data = [
      {
        x: 1,
        y: 2,
        hwKey: 'test',
        precision: 'fp8',
        tp: 1,
        conc: 1,
        date: '2025-01-01',
        tpPerGpu: { y: 0, roof: false },
        tpPerMw: { y: 0, roof: false },
        costh: { y: 0, roof: false },
        costr: { y: 0, roof: false },
        costhi: { y: 0, roof: false },
        costri: { y: 0, roof: false },
      } as InferenceData,
    ];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');
    const row = rows[0];

    expect(row[headers.indexOf('Hardware')]).toBe('');
    expect(row[headers.indexOf('Framework')]).toBe('');
    expect(row[headers.indexOf('Throughput/Chip (tok/s)')]).toBe('');
    expect(row[headers.indexOf('EP')]).toBe('');
  });

  it('exports missing source metrics as blank while preserving a measured zero', () => {
    const data = [
      makePoint({
        rawMetricKeys: ['median_ttft'],
        mean_ttft: 0,
        median_ttft: 0,
      }),
    ];
    const { headers, rows } = inferenceChartToCsv(data, 'llama-3.1-405b', '1k/1k');

    expect(rows[0][headers.indexOf('Mean TTFT (s)')]).toBe('');
    expect(rows[0][headers.indexOf('Median TTFT (s)')]).toBe(0);
  });
});

const makeEvalPoint = (
  overrides: Partial<{
    configLabel: string;
    hwKey: string;
    score: number;
    scoreError: number;
    minScore: number;
    maxScore: number;
    model: string;
    benchmark: string;
    specDecode: string;
    precision: string;
    framework: string;
    tp: number;
    ep: number;
    dp_attention: boolean;
    conc: number;
    date: string;
  }> = {},
) => ({
  configLabel: 'H100 SXM\n(vLLM, FP8, TP4)',
  hwKey: 'h100-sxm-vllm',
  score: 0.9234,
  model: 'llama-3.1-8b',
  benchmark: 'mmlu',
  specDecode: 'none',
  precision: 'fp8',
  framework: 'vllm',
  tp: 4,
  ep: 1,
  dp_attention: false,
  conc: 1,
  date: '2025-01-15',
  ...overrides,
});

describe('evaluationChartToCsv (mirrors EvaluationChartDisplay export)', () => {
  it('exports all evaluation fields', () => {
    const data = [makeEvalPoint({ scoreError: 0.01, minScore: 0.91, maxScore: 0.935 })];
    const { headers, rows } = evaluationChartToCsv(data);

    expect(headers).toContain('Model');
    expect(headers).toContain('Benchmark');
    expect(headers).toContain('Score Error');
    expect(headers).toContain('Spec Decoding');
    expect(headers).toContain('EP');
    expect(headers).toContain('DP Attention');

    const row = rows[0];
    expect(row[headers.indexOf('Configuration')]).toBe('H100 SXM (vLLM, FP8, TP4)');
    expect(row[headers.indexOf('Model')]).toBe('llama-3.1-8b');
    expect(row[headers.indexOf('Benchmark')]).toBe('mmlu');
    expect(row[headers.indexOf('Mean Score')]).toBe(0.9234);
    expect(row[headers.indexOf('Score Error')]).toBe(0.01);
  });

  it('handles missing optional fields', () => {
    const data = [makeEvalPoint()];
    const { headers, rows } = evaluationChartToCsv(data);

    expect(rows[0][headers.indexOf('Score Error')]).toBe('');
    expect(rows[0][headers.indexOf('Min Score')]).toBe('');
    expect(rows[0][headers.indexOf('Max Score')]).toBe('');
  });

  it('exports all chartData entries directly (no extra filtering needed)', () => {
    const data = [
      makeEvalPoint({ hwKey: 'h100-sxm-vllm', precision: 'fp8' }),
      makeEvalPoint({ hwKey: 'b200-sxm-sglang', precision: 'fp4' }),
    ];

    const { headers, rows } = evaluationChartToCsv(data);
    expect(rows).toHaveLength(2);
    expect(rows[0][headers.indexOf('Hardware Key')]).toBe('h100-sxm-vllm');
    expect(rows[1][headers.indexOf('Hardware Key')]).toBe('b200-sxm-sglang');
    expect(rows[0][headers.indexOf('Precision')]).toBe('fp8');
    expect(rows[1][headers.indexOf('Precision')]).toBe('fp4');
  });

  it('includes Benchmark column reflecting the selected eval type (pre-filtered by context)', () => {
    const data = [
      makeEvalPoint({ benchmark: 'mmlu', hwKey: 'h100-sxm-vllm' }),
      makeEvalPoint({ benchmark: 'mmlu', hwKey: 'b200-sxm-sglang' }),
    ];

    const { headers, rows } = evaluationChartToCsv(data);
    expect(headers).toContain('Benchmark');
    expect(rows[0][headers.indexOf('Benchmark')]).toBe('mmlu');
    expect(rows[1][headers.indexOf('Benchmark')]).toBe('mmlu');
  });

  it('only contains data for one benchmark at a time (context filters by selectedBenchmark)', () => {
    const data = [
      makeEvalPoint({ benchmark: 'humaneval', hwKey: 'h100-sxm-vllm' }),
      makeEvalPoint({ benchmark: 'humaneval', hwKey: 'b200-sxm-sglang' }),
    ];

    const { headers, rows } = evaluationChartToCsv(data);
    expect(rows.every((r) => r[headers.indexOf('Benchmark')] === 'humaneval')).toBe(true);
  });
});

describe('calculatorChartToCsv (mirrors ThroughputCalculatorDisplay export)', () => {
  it('exports calculator results with target interactivity', () => {
    const results = [
      {
        resultKey: 'h100-sxm-sglang',
        hwKey: 'h100-sxm-sglang',
        value: 1200,
        outputTputValue: 800,
        inputTputValue: 400,
        cost: 0.52,
        costInput: 0.35,
        costOutput: 0.89,
        tpPerMw: 694,
        inputTpPerMw: 231,
        outputTpPerMw: 463,
        concurrency: 16,
      },
    ];

    const { headers, rows } = calculatorChartToCsv(results, 125);

    expect(headers[0]).toBe('Chip');
    expect(headers[13]).toBe('Target Interactivity (tok/s/user)');
    expect(rows).toHaveLength(1);
    expect(rows[0][3]).toBe(1200);
    expect(rows[0][13]).toBe(125);
  });

  it('exports an unpriced cost as an empty cell, never 0', () => {
    const { headers, rows } = calculatorChartToCsv(
      [
        // Rented SN50: the tier publishes no rate, so every cost is the 0 sentinel.
        { resultKey: 'sn50', hwKey: 'sn50', value: 900, cost: 0, costInput: 0, costOutput: 0 },
        { resultKey: 'b200', hwKey: 'b200', value: 800, cost: 0.4, costInput: 0.1, costOutput: 2 },
      ],
      125,
    );
    const costs = [
      'Cost per Million Total Tokens ($)',
      'Cost per Million Input Tokens ($)',
      'Cost per Million Output Tokens ($)',
    ].map((header) => headers.indexOf(header));
    expect(costs.map((index) => rows[0][index])).toEqual(['', '', '']);
    expect(costs.map((index) => rows[1][index])).toEqual([0.4, 0.1, 2]);
  });

  it('uses getLabel to resolve display names', () => {
    const results = [
      {
        resultKey: 'h100-sxm-sglang',
        hwKey: 'h100-sxm-sglang',
        value: 1200,
      },
    ];

    const { rows } = calculatorChartToCsv(results, 125, () => 'H100 SXM (SGLang)');
    expect(rows[0][0]).toBe('H100 SXM (SGLang)');
  });

  it('falls back to resultKey when no getLabel provided', () => {
    const results = [
      {
        resultKey: 'h100-sxm-sglang',
        hwKey: 'h100-sxm-sglang',
        value: 1200,
      },
    ];

    const { rows } = calculatorChartToCsv(results, 125);
    expect(rows[0][0]).toBe('h100-sxm-sglang');
  });

  it('handles multi-precision results with precision field', () => {
    const results = [
      { resultKey: 'b200__fp4', hwKey: 'b200-sxm-sglang', precision: 'FP4', value: 2000 },
      { resultKey: 'b200__fp8', hwKey: 'b200-sxm-sglang', precision: 'FP8', value: 1500 },
    ];

    const { rows } = calculatorChartToCsv(results, 200);
    expect(rows).toHaveLength(2);
    expect(rows[0][2]).toBe('FP4');
    expect(rows[1][2]).toBe('FP8');
  });

  it('handles empty results', () => {
    const { headers, rows } = calculatorChartToCsv([], 100);
    expect(headers).toHaveLength(14);
    expect(rows).toHaveLength(0);
  });

  it('exports results with label resolver (mirrors ThroughputCalculatorDisplay export)', () => {
    const results = [
      {
        resultKey: 'h100-sxm-sglang',
        hwKey: 'h100-sxm-sglang',
        precision: 'FP8',
        value: 1200,
        cost: 0.52,
        concurrency: 16,
      },
      {
        resultKey: 'b200-sxm-sglang',
        hwKey: 'b200-sxm-sglang',
        precision: 'FP4',
        value: 2000,
        cost: 0.35,
        concurrency: 32,
      },
    ];

    const labelMap: Record<string, string> = {
      'h100-sxm-sglang': 'H100 SXM (SGLang)',
      'b200-sxm-sglang': 'B200 SXM (SGLang)',
    };

    const { headers, rows } = calculatorChartToCsv(
      results,
      125,
      (hwKey) => labelMap[hwKey] ?? hwKey,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0][headers.indexOf('Chip')]).toBe('H100 SXM (SGLang)');
    expect(rows[0][headers.indexOf('Precision')]).toBe('FP8');
    expect(rows[0][headers.indexOf('Cost per Million Total Tokens ($)')]).toBe(0.52);
    expect(rows[1][headers.indexOf('Chip')]).toBe('B200 SXM (SGLang)');
    expect(rows[1][headers.indexOf('Precision')]).toBe('FP4');
  });
});

describe('historicalTrendToCsv (mirrors HistoricalTrendsDisplay export)', () => {
  it('labels AgentX operating points as P90 without changing the values', () => {
    const lines = new Map([['h200_trt', [{ date: '2026-03-01', value: 300, x: 35 }]]]);
    const result = historicalTrendToCsv(
      lines,
      [{ id: 'h200_trt', label: 'H200' }],
      'Throughput',
      35,
      'p90',
    );
    expect(result.headers).toContain('P90 Interactivity (tok/s/user)');
    expect(result.headers).toContain('Target P90 Interactivity (tok/s/user)');
    expect(result.rows[0][4]).toBe(300);
    expect(result.rows[0][5]).toBe(35);
  });
  it('flattens trend lines into rows with GPU labels', () => {
    const trendLines = new Map([
      [
        'h100-sxm-sglang',
        [
          { date: '2025-01-10', value: 1100, x: 35 },
          { date: '2025-01-11', value: 1200, x: 35 },
        ],
      ],
      ['b200-sxm-sglang__fp4', [{ date: '2025-01-10', value: 2000, x: 35, synthetic: true }]],
    ]);

    const lineConfigs = [
      { id: 'h100-sxm-sglang', label: 'H100 SXM (SGLang)', precision: 'fp8' },
      { id: 'b200-sxm-sglang__fp4', label: 'B200 SXM (SGLang) (FP4)', precision: 'fp4' },
    ];

    const { headers, rows } = historicalTrendToCsv(trendLines, lineConfigs, 'Throughput/Chip', 35);

    expect(headers).toContain('Chip');
    expect(headers).toContain('Throughput/Chip');
    expect(headers).toContain('Synthetic');
    expect(headers).toContain('Target Interactivity (tok/s/user)');
    expect(rows).toHaveLength(3);

    expect(rows[0][0]).toBe('H100 SXM (SGLang)');
    expect(rows[0][1]).toBe('h100-sxm-sglang');
    expect(rows[0][2]).toBe('fp8');
    expect(rows[0][3]).toBe('2025-01-10');
    expect(rows[0][4]).toBe(1100);

    expect(rows[2][0]).toBe('B200 SXM (SGLang) (FP4)');
    expect(rows[2][1]).toBe('b200-sxm-sglang');
    expect(rows[2][6]).toBe(true);
  });

  it('skips groups not in lineConfigs (hidden GPUs)', () => {
    const trendLines = new Map([
      ['h100', [{ date: '2025-01-10', value: 1000, x: 35 }]],
      ['b200', [{ date: '2025-01-10', value: 2000, x: 35 }]],
    ]);

    const lineConfigs = [{ id: 'h100', label: 'H100' }];

    const { rows } = historicalTrendToCsv(trendLines, lineConfigs, 'Metric', 35);
    expect(rows).toHaveLength(1);
    expect(rows[0][0]).toBe('H100');
  });

  it('handles empty trend lines', () => {
    const { headers, rows } = historicalTrendToCsv(new Map(), [], 'Metric', 100);
    expect(headers).toHaveLength(8);
    expect(rows).toHaveLength(0);
  });

  it('exports with dynamic metric label and target interactivity (mirrors HistoricalTrendsDisplay export)', () => {
    const trendLines = new Map([
      [
        'h100-sxm-sglang',
        [
          { date: '2025-01-10', value: 800, x: 50 },
          { date: '2025-01-15', value: 950, x: 50 },
        ],
      ],
    ]);

    const lineConfigs = [{ id: 'h100-sxm-sglang', label: 'H100 SXM (SGLang)', precision: 'fp8' }];

    const { headers, rows } = historicalTrendToCsv(
      trendLines,
      lineConfigs,
      'Cost per Million Tokens ($)',
      50,
    );

    expect(headers).toContain('Cost per Million Tokens ($)');
    expect(headers).toContain('Target Interactivity (tok/s/user)');
    expect(rows).toHaveLength(2);
    expect(rows[0][headers.indexOf('Cost per Million Tokens ($)')]).toBe(800);
    expect(rows[0][headers.indexOf('Target Interactivity (tok/s/user)')]).toBe(50);
    expect(rows[1][headers.indexOf('Date')]).toBe('2025-01-15');
  });
});

describe('inferenceChartToCsv power comparison', () => {
  it.each([false, true])('exports plotted role values with overlay=%s', (overlay) => {
    const base = makePoint({
      hwKey: 'gb300_dynamo-trt',
      y: 708.1,
      measuredAvgPower: { y: 708.1, roof: false },
      measuredPrefillAvgPower: { y: 760.442, roof: false },
      measuredDecodeAvgPower: { y: 690.652, roof: false },
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/35532106109',
    });
    const points = expandPowerCompareSeries([base], 'y_measuredAvgPower', 'roles');
    const { headers, rows } = inferenceChartToCsv(
      overlay ? [] : points,
      'Kimi-K3',
      'agentic-traces',
      overlay ? points : [],
      {
        yHeader: 'Measured Power per Chip (W)',
        yPath: 'measuredAvgPower.y',
        xHeader: 'Interactivity (tok/s/user)',
      },
    );
    expect(
      rows.map((row) => [
        row[headers.indexOf('Power Series')],
        row[headers.indexOf('Measured Power per Chip (W)')],
      ]),
    ).toEqual([
      ['All GPUs', 708.1],
      ['Prefill GPUs', 760.442],
      ['Decode GPUs', 690.652],
    ]);
    expect(points.every((point) => point.measuredAvgPower?.y === 708.1)).toBe(true);
  });
});

describe('inferenceChartToCsv GPU role columns', () => {
  it('writes pool sizes under a GPU role, "aggregated" never 0, and leaves All GPUs unchanged', () => {
    const disagg = makePoint({ disagg: true, num_prefill_gpu: 8, num_decode_gpu: 32 });
    const aggregated = makePoint({ hwKey: 'mi355x_sglang', num_prefill_gpu: 8, num_decode_gpu: 0 });
    const csv = (role: 'prefill' | 'all') =>
      inferenceChartToCsv([disagg, aggregated], 'dsr1', '1k/1k', [], undefined, role);
    const { headers, rows } = csv('prefill');
    const prefill = headers.indexOf('Prefill GPUs');
    const decode = headers.indexOf('Decode GPUs');
    expect(rows.map((row) => [row[prefill], row[decode]])).toEqual([
      [8, 32],
      ['aggregated', 'aggregated'],
    ]);
    expect(rows[1][headers.indexOf('Num Decode Chips')]).toBe('aggregated');
    expect(csv('all').headers).not.toContain('Prefill GPUs');
  });
});

describe('inferenceChartToCsv P90 latencies and run metadata', () => {
  it('puts P90 interactivity, P90 TTFT and P90 E2E latency right after Date and P90 first in each family', () => {
    const { headers, rows } = inferenceChartToCsv(
      [
        makePoint({
          p90_ttft: 0.86211,
          p90_e2el: 9.68545,
          p90_tpot: 0.004,
          id: 449884,
          image: 'lmsysorg/sglang:v1',
          offload_mode: 'on',
          prefill_num_workers: 2,
          decode_num_workers: 0,
          run_url:
            'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/50182987012/attempts/2',
        }),
      ],
      'Qwen3.8-Flash-Next',
      'agentic-traces',
    );
    const date = headers.indexOf('Date');
    expect(headers.slice(date + 1, date + 4)).toEqual([
      'P90 Interactivity (tok/s/user)',
      'P90 TTFT (s)',
      'P90 E2E Latency (s)',
    ]);
    expect(headers.indexOf('Mean Interactivity (tok/s/user)')).toBeGreaterThan(date + 4);
    expect(headers.indexOf('P90 TPOT (s)')).toBe(headers.indexOf('Mean TPOT (s)') - 1);
    expect(headers.filter((header) => header === 'P90 TTFT (s)')).toHaveLength(1);
    const cell = (header: string) => rows[0][headers.indexOf(header)];
    expect(cell('P90 TTFT (s)')).toBe(0.86211);
    expect(cell('P90 E2E Latency (s)')).toBe(9.68545);
    expect(cell('Scenario')).toBe('agentic-traces');
    expect(cell('Benchmark ID')).toBe(449884);
    expect(cell('GitHub Run ID')).toBe('50182987012');
    expect(cell('Run Attempt')).toBe('2');
    expect(cell('Image')).toBe('lmsysorg/sglang:v1');
    expect(cell('Offload Mode')).toBe('on');
    expect(cell('Decode Workers')).toBe(0);
  });

  it('blanks a P90 the run did not report and does not repeat a plotted P90 axis', () => {
    const { headers, rows } = inferenceChartToCsv(
      [makePoint({ x: 9.7, p90_e2el: 9.7, rawMetricKeys: ['p90_e2el'] })],
      'llama-3.1-405b',
      '1k/1k',
      [],
      { yHeader: 'Throughput', yPath: 'tput_per_gpu', xHeader: 'P90 End-to-end Latency (s)' },
    );
    expect(headers).not.toContain('P90 End-to-end Latency (s)');
    expect(rows[0][headers.indexOf('P90 TTFT (s)')]).toBe('');
    expect(rows[0][headers.indexOf('P90 E2E Latency (s)')]).toBe(9.7);
  });
});

describe('inferenceChartToCsv pool hardware', () => {
  const pools = MIXED_POOLS;

  it('names each pool chip when an exported row runs its pools on different chips', () => {
    const single = makePoint();
    const mixed = makePoint({ hwKey: 'sn50_vllm', ...pools });
    const { headers, rows } = inferenceChartToCsv([single, mixed], 'kimi-k3.1', '1k/1k');
    expect(headers.slice(-2)).toEqual(['Prefill Hardware Key', 'Decode Hardware Key']);
    expect(rows.map((row) => row.slice(-2))).toEqual([
      ['', ''],
      ['b200', 'sn50'],
    ]);
    expect(rows.every((row) => row.length === headers.length)).toBe(true);
  });

  it('adds no column when every exported row is on one chip type', () => {
    const { headers } = inferenceChartToCsv([makePoint()], 'kimi-k3.1', '1k/1k');
    expect(headers).not.toContain('Prefill Hardware Key');
    expect(headers).not.toContain('Decode Hardware Key');
    // A hidden mixed row is not exported, so it adds nothing either.
    const hidden = makePoint({ hwKey: 'sn50_vllm', hidden: true, ...pools });
    expect(inferenceChartToCsv([makePoint(), hidden], 'kimi-k3.1', '1k/1k').headers).toEqual(
      headers,
    );
  });
});
