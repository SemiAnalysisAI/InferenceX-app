import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import { Scenario } from '@/lib/catalog/data-mappings';
import { applyQuickFilters } from '@/components/inference/utils/quickFilters';

import { buildInferenceSeries, type InferenceSeriesOptions } from './series';

let nextId = 1;

function makeRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextId++,
    hardware: 'h200',
    framework: 'trt',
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
    isl: 8192,
    osl: 1024,
    conc: 64,
    image: 'nvcr.io/nvidia/tritonserver:25.01',
    metrics: {
      tput_per_gpu: 450.5,
      output_tput_per_gpu: 400.2,
      input_tput_per_gpu: 50.3,
      median_ttft: 0.15,
      p90_ttft: 0.3,
      p99_ttft: 0.35,
      median_tpot: 0.012,
      p99_tpot: 0.018,
      median_intvty: 12.5,
      p99_intvty: 18.2,
      median_itl: 0.011,
      p99_itl: 0.016,
      median_e2el: 2.3,
      p99_e2el: 3.1,
    },
    date: '2026-03-01',
    run_url: 'https://github.com/org/repo/actions/runs/12345',
    ...overrides,
  } as BenchmarkRow;
}

function metrics(overrides: Record<string, number> = {}) {
  return { ...makeRow().metrics, ...overrides };
}

const BASE_OPTIONS: InferenceSeriesOptions = {
  sequence: Scenario.EightK_OneK,
  percentile: 'p90',
  precisions: ['fp8'],
  metricConfigKey: 'y_tpPerGpu',
  xmode: 'interactivity',
  xmetric: 'p90_ttft',
  gpus: [],
  quickFilters: { vendors: [], frameworks: [], deployment: [], spec: [], power: [] },
  optimal: false,
  best: false,
};

function fixtureRows(): BenchmarkRow[] {
  return [
    makeRow({ conc: 16, metrics: metrics({ median_intvty: 40, tput_per_gpu: 200 }) }),
    makeRow({ conc: 64, metrics: metrics({ median_intvty: 12.5, tput_per_gpu: 450.5 }) }),
    makeRow({
      hardware: 'mi300x',
      framework: 'vllm',
      conc: 32,
      metrics: metrics({ median_intvty: 25, tput_per_gpu: 300 }),
    }),
  ];
}

/** An AgentX row whose engine counted `totalPromptTokens` against a 500,000-token client total. */
const activeTokenRow = (conc: number, totalPromptTokens: number) =>
  makeRow({
    benchmark_type: 'agentic_traces',
    framework: 'vllm',
    conc,
    metrics: metrics({
      median_intvty: 100 / conc,
      power_valid: 1,
      power_metric_schema_version: 2,
      joules_per_total_token: 0.05,
      joules_per_output_token: 9,
      server_gpu_cache_hit_rate: 0.9,
      theoretical_cache_hit_rate: 0.95,
      total_prompt_tokens: totalPromptTokens,
      total_requests_completed: 100,
      mean_input_tokens: 5000,
    }),
  });

function powerSweepRows(): BenchmarkRow[] {
  return [
    [1, 172.49, 252.22],
    [2, 149.32, 291.38],
    [128, 25.69, 502.54],
    [64, 20.51, 344.95],
    [256, 4.65, 372.9],
  ].map(([conc, interactivity, watts]) =>
    makeRow({
      conc,
      metrics: metrics({
        median_intvty: interactivity,
        median_e2el: 1024 / interactivity,
        avg_power_w: watts,
        prefill_avg_power_w: watts * 0.9,
        decode_avg_power_w: watts * 1.1,
        p75_power_w: watts * 1.2,
        p90_power_w: watts * 1.3,
        power_valid: 1,
        power_metric_schema_version: 2,
        joules_per_output_token: watts / 100,
      }),
    }),
  );
}

describe('buildInferenceSeries', () => {
  it('matches dashboard TokenSpeed filtering and labels in the read-only projection', () => {
    const rows = [
      makeRow({ hardware: 'gb300', framework: 'tokenspeed' }),
      makeRow({ hardware: 'gb300', framework: 'sglang' }),
    ];
    const quickFilters = { ...BASE_OPTIONS.quickFilters, frameworks: ['tokenspeed'] };
    const result = buildInferenceSeries(rows, { ...BASE_OPTIONS, quickFilters });
    const { chartData } = transformBenchmarkRows(rows, 'p90');
    const visible = applyQuickFilters(chartData[0], quickFilters);

    expect(result.series).toHaveLength(1);
    expect(result.series[0]).toMatchObject({
      hwKey: 'gb300_tokenspeed',
      framework: 'tokenspeed',
      label: 'GB300 NVL72 (TokenSpeed)',
    });
    expect(visible.map((point) => point.hwKey)).toEqual(['gb300_tokenspeed']);
    expect(result.count).toBe(visible.length);
    expect(result.series[0].points[0].y).toBe(450.5);
  });

  it('reads only the interchangeable release that ran last on a line, as the chart does', () => {
    const sweep = (model: string, date: string, tput: number) =>
      [16, 64].map((conc) =>
        makeRow({
          model,
          conc,
          date,
          metrics: metrics({ median_intvty: 80 - conc, tput_per_gpu: tput + conc }),
        }),
      );
    // The older release ran last, so it holds the line.
    const older = sweep('glm5.2', '2026-03-05', 500);
    const newer = sweep('glm5.3', '2026-03-01', 300);
    const elsewhere = makeRow({ model: 'glm5.2', hardware: 'mi300x', framework: 'vllm' });

    const result = buildInferenceSeries([...older, ...newer, elsewhere], BASE_OPTIONS);
    const ys = (hwKey: string) =>
      result.series
        .find((series) => series.hwKey === hwKey)!
        .points.map((point) => point.y)
        .toSorted((a, b) => a - b);

    expect(ys('h200_trt')).toEqual([516, 564]);
    expect(ys('mi300x_vllm')).toEqual([450.5]);
    expect(result.count).toBe(3);
  });

  it('keeps aggregate and SMG P/D TokenSpeed points in one AgentX series', () => {
    const common: Partial<BenchmarkRow> = {
      hardware: 'gb200',
      framework: 'tokenspeed',
      model: 'dsv41flash',
      precision: 'fp4',
      spec_method: 'mtp',
      benchmark_type: 'agentic_traces',
      is_multinode: true,
      metrics: { ...metrics(), router_name: 'smg' } as unknown as BenchmarkRow['metrics'],
    };
    const agg = makeRow({ ...common, conc: 4, num_prefill_gpu: 4, num_decode_gpu: 0 });
    const pd = makeRow({
      ...common,
      conc: 3456,
      disagg: true,
      prefill_num_workers: 3,
      prefill_tp: 4,
      num_prefill_gpu: 12,
      decode_num_workers: 1,
      decode_tp: 16,
      num_decode_gpu: 16,
    });
    const key = 'gb200_tokenspeed';
    const options = { ...BASE_OPTIONS, sequence: Scenario.AgenticTraces, precisions: ['fp4'] };

    for (const [rows, label] of [
      [[agg], 'TokenSpeed'],
      [[agg, pd], 'SMG TokenSpeed'],
      [[pd, agg], 'SMG TokenSpeed'],
    ] as const) {
      const { series } = buildInferenceSeries([...rows], options);
      const { hardwareConfig } = transformBenchmarkRows([...rows]);
      expect(Object.keys(hardwareConfig)).toEqual([key]);
      expect(hardwareConfig[key].suffix).toBe(`(${label})`);
      expect(series).toHaveLength(1);
      expect(series[0]).toMatchObject({
        hwKey: key,
        framework: 'tokenspeed',
        label: `GB200 NVL72 (${label})`,
      });
      expect(series[0].points.map((point) => point.concurrency).sort((a, b) => a - b)).toEqual(
        rows.length === 1 ? [4] : [4, 3456],
      );
    }
  });

  it.each(['sglang', 'vllm'])(
    'matches the %s SMG dashboard label without changing API identities',
    (framework) => {
      const label = framework === 'sglang' ? 'SGLang' : 'vLLM';
      const smg = makeRow({
        hardware: 'mi355x',
        framework,
        metrics: { ...metrics(), router_name: 'smg' } as unknown as BenchmarkRow['metrics'],
      });
      const rows = [smg, makeRow({ hardware: 'mi355x', framework })];
      for (const input of [[smg], rows, rows.toReversed()]) {
        const result = buildInferenceSeries(input, BASE_OPTIONS);
        const key = `mi355x_${framework}`;
        const dashboard = transformBenchmarkRows(input);
        expect(result.series[0]).toMatchObject({
          hwKey: key,
          framework,
          label: `MI355X ${dashboard.hardwareConfig[key].suffix}`,
        });
        expect(result.series[0].label).toBe(`MI355X (SMG ${label})`);
        expect(result.series[0].points).toHaveLength(input.length);
      }
    },
  );

  it('uses the MoRI vLLM display label while preserving API framework and hardware keys', () => {
    const result = buildInferenceSeries(
      [makeRow({ hardware: 'mi355x', framework: 'vllm-disagg', disagg: true })],
      BASE_OPTIONS,
    );

    expect(result.series).toHaveLength(1);
    expect(result.series[0]).toMatchObject({
      hwKey: 'mi355x_vllm-disagg',
      framework: 'vllm-disagg',
      label: 'MI355X (MoRI vLLM)',
    });
  });

  it('keeps the FP8 SKU winner when a faster FP4 configuration exists', () => {
    const rows = [
      makeRow({ hardware: 'gb300', framework: 'dynamo-sglang' }),
      makeRow({
        hardware: 'gb300',
        framework: 'dynamo-trt',
        precision: 'fp4',
        metrics: metrics({ tput_per_gpu: 10000 }),
      }),
    ];
    const result = buildInferenceSeries(rows, { ...BASE_OPTIONS, best: true });

    expect(result.series.map((series) => series.hwKey)).toEqual(['gb300_dynamo-sglang']);
    expect(result.series[0].bestPerSku).toBe(true);
    expect(result.series[0].points.every((point) => point.precision === 'fp8')).toBe(true);
  });

  it('retains GPU-valid all-in table rows without adding unavailable estimates to chart series', () => {
    const measured = metrics({
      avg_power_w: 500,
      avg_total_gpu_power_w: 4000,
      pp: 1,
      pcp_size: 1,
      power_valid: 1,
      power_metric_schema_version: 2,
      joules_per_output_token: 2,
    });
    const supported = makeRow({ metrics: measured });
    const untiled = makeRow({ hardware: 'gb200', metrics: measured });
    const invalid = makeRow({ hardware: 'b200', metrics: { ...measured, power_valid: 0 } });
    const otherPrecision = makeRow({ hardware: 'gb300', precision: 'fp4', metrics: measured });
    const result = buildInferenceSeries([supported, untiled, invalid, otherPrecision], {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_utilityModeledWatts',
      optimal: true,
    });

    expect(result.count).toBe(1);
    expect(result.series.flatMap((series) => series.points.map((point) => point.id))).toEqual([
      supported.id,
    ]);
    expect(result.tableRows).toHaveLength(2);
    expect(result.tableRows?.find((point) => point.id === supported.id)).toMatchObject({
      y: result.series[0].points[0].y,
      measuredGpuWatts: 500,
      status: 'available',
      unavailableReason: null,
    });
    expect(result.tableRows?.find((point) => point.id === untiled.id)).toMatchObject({
      hwKey: 'gb200_trt',
      y: null,
      measuredGpuWatts: 500,
      status: 'unavailable',
      unavailableReason: 'topology',
      frontier: false,
    });
  });

  it('keeps table-only all-in SKUs under best=true like the dashboard', () => {
    const measured = metrics({
      avg_power_w: 500,
      avg_total_gpu_power_w: 4000,
      pp: 1,
      pcp_size: 1,
      power_valid: 1,
      power_metric_schema_version: 2,
      joules_per_output_token: 2,
    });
    const rankedWinner = makeRow({ metrics: measured });
    const rankedLoser = makeRow({
      framework: 'vllm',
      metrics: { ...measured, tput_per_gpu: 100, output_tput_per_gpu: 90 },
    });
    const tableOnly = makeRow({ hardware: 'gb200', metrics: measured });
    const result = buildInferenceSeries([rankedWinner, rankedLoser, tableOnly], {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_utilityModeledWatts',
      best: true,
    });

    expect(result.series.map((series) => series.hwKey)).toEqual(['h200_trt']);
    expect(result.tableRows?.map((row) => row.hwKey).toSorted()).toEqual(['gb200_trt', 'h200_trt']);
  });

  it('keeps all-in energy missing, honors selected hardware, and leaves ordinary views unchanged', () => {
    const row = makeRow({
      metrics: metrics({
        avg_power_w: 500,
        avg_total_gpu_power_w: 4000,
        pp: 1,
        pcp_size: 1,
        power_valid: 1,
        power_metric_schema_version: 2,
      }),
    });
    const result = buildInferenceSeries([row], {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_utilityModeledJPerOutputToken',
    });
    expect(result.series).toEqual([]);
    expect(result.tableRows).toMatchObject([
      { id: row.id, y: null, status: 'unavailable', unavailableReason: 'energy' },
    ]);
    expect(
      buildInferenceSeries([row], {
        ...BASE_OPTIONS,
        metricConfigKey: 'y_utilityModeledJPerTotalToken',
      }).tableRows,
    ).toMatchObject([{ id: row.id, y: null, status: 'unavailable', unavailableReason: 'energy' }]);
    expect(
      buildInferenceSeries([row], {
        ...BASE_OPTIONS,
        metricConfigKey: 'y_utilityModeledWatts',
        gpus: ['gb200'],
      }).tableRows,
    ).toEqual([]);
    expect(buildInferenceSeries([row], BASE_OPTIONS)).not.toHaveProperty('tableRows');
  });

  it('keeps non-frontier transient rows in the table without assigning them frontier flags', () => {
    const rows = [
      [1, 10, 400],
      [2, 20, 500],
    ].map(([conc, x, watts]) => {
      const row = makeRow({
        conc,
        metrics: metrics({
          median_intvty: x,
          avg_power_w: watts,
          avg_total_gpu_power_w: watts * 8,
          power_valid: 1,
          power_metric_schema_version: 2,
          pp: 1,
          pcp_size: 1,
        }),
      });
      Reflect.deleteProperty(row, 'id');
      return row;
    });
    const result = buildInferenceSeries(rows, {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_utilityModeledWatts',
      optimal: true,
    });
    expect(result.count).toBe(1);
    expect(result.tableRows).toHaveLength(2);
    expect(result.tableRows?.map((point) => [point.concurrency, point.frontier])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it('returns null for missing or invalid normalized axes without dropping table rows', () => {
    const row = makeRow({
      benchmark_type: 'agentic_traces',
      metrics: metrics({
        avg_power_w: 500,
        power_valid: 1,
        power_metric_schema_version: 2,
        p90_e2e_norm_intvty: 0,
      }),
    });
    const result = buildInferenceSeries([row], {
      ...BASE_OPTIONS,
      sequence: Scenario.AgenticTraces,
      metricConfigKey: 'y_utilityModeledWatts',
      xmode: 'e2e-normalized-interactivity',
    });
    expect(result.series).toEqual([]);
    expect(result.tableRows).toMatchObject([{ id: row.id, x: null, y: null }]);
  });

  it('plots unofficial overlay rows at their run-reported normalized interactivity', () => {
    const row = makeRow({
      benchmark_type: 'agentic_traces',
      metrics: metrics({ p75_e2e_norm_intvty: 40, p90_e2e_norm_intvty: 30 }),
    });
    Reflect.deleteProperty(row, 'id');
    const result = buildInferenceSeries([row], {
      ...BASE_OPTIONS,
      sequence: Scenario.AgenticTraces,
      xmode: 'e2e-normalized-interactivity',
    });
    expect(result.series.flatMap((entry) => entry.points.map((point) => point.x))).toEqual([30]);
  });

  it('ships J per total token and the labelled cached share beside J per active token', () => {
    // The second row's engine prompt counter is double the client total.
    const rows = [activeTokenRow(1, 500_000), activeTokenRow(2, 1_000_000)];
    const result = buildInferenceSeries(rows, {
      ...BASE_OPTIONS,
      sequence: Scenario.AgenticTraces,
      metricConfigKey: 'y_measuredJPerActiveToken',
    });
    const points = result.series.flatMap((entry) => entry.points);
    const dashboard = transformBenchmarkRows(rows, 'p90').chartData[0];
    expect(points.map((point) => point.y)).toEqual(
      dashboard.map((point) => point.measuredJPerActiveToken!.y),
    );
    expect(points.map((point) => point.metrics)).toEqual([
      {
        measuredJPerActiveToken: points[0].y,
        measuredJPerTotalToken: 0.05,
        cachedShareMeasured: 0.9,
        tpPerGpu: 450.5,
        outputTputPerGpu: 400.2,
        inputTputPerGpu: 50.3,
      },
      {
        measuredJPerActiveToken: points[1].y,
        measuredJPerTotalToken: 0.05,
        cachedShareAssumed: 0.95,
        tpPerGpu: 450.5,
        outputTputPerGpu: 400.2,
        inputTputPerGpu: 50.3,
      },
    ]);
  });

  it('draws the per-query P90 only where the request split exists, with its source and count', () => {
    const power = {
      avg_power_w: 500,
      power_valid: 1,
      power_metric_schema_version: 2,
    };
    const split = makeRow({
      conc: 32,
      active_token_weight_source: 'uniform_share',
      metrics: metrics({
        ...power,
        joules_per_successful_query: 3600,
        active_token_joules_per_query_p50: 1800,
        active_token_joules_per_query_p90: 7200,
        active_token_request_count: 40,
      }),
    });
    const meanOnly = makeRow({
      conc: 64,
      metrics: metrics({ ...power, joules_per_successful_query: 3600 }),
    });
    // Output-only throughput fails the total-token gate, so the mean chart leaves it out too.
    const { tput_per_gpu: _total, ...outputOnly } = metrics({
      ...power,
      joules_per_successful_query: 3600,
    });
    const notDrawnByMean = makeRow({ conc: 128, metrics: outputOnly });
    const result = buildInferenceSeries([split, meanOnly, notDrawnByMean], {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_measuredP90WhPerSuccessfulQuery',
    });
    const points = result.series.flatMap((entry) => entry.points);
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({
      y: 2,
      queryWeightSource: 'uniform_share',
      metrics: { measuredP90WhPerSuccessfulQuery: 2, queryRequestCount: 40 },
    });
    expect(result.queryEnergyOmitted).toBe(1);

    // optimal=true, the dashboard default: Mean returns only its frontier, so a mean-only
    // point behind the split one is not omitted, and one ahead of it is.
    const at = (conc: number, median_intvty: number, joules: number, withSplit: boolean) =>
      makeRow({
        conc,
        ...(withSplit ? { active_token_weight_source: 'per_request' } : {}),
        metrics: metrics({
          ...power,
          median_intvty,
          joules_per_successful_query: joules,
          ...(withSplit
            ? {
                active_token_joules_per_query_p50: joules / 2,
                active_token_joules_per_query_p90: joules * 2,
                active_token_request_count: 40,
              }
            : {}),
        }),
      });
    const lead = at(16, 15, 3600, true);
    const behind = at(8, 10, 7200, false);
    const ahead = at(4, 20, 10800, false);
    const optimal = {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_measuredP90WhPerSuccessfulQuery',
      optimal: true,
    } as const;
    expect(buildInferenceSeries([lead, behind, ahead], optimal).queryEnergyOmitted).toBe(1);
    expect(buildInferenceSeries([lead, behind], optimal)).not.toHaveProperty('queryEnergyOmitted');

    // The mean does not depend on the split, so its points carry neither field.
    const mean = buildInferenceSeries([split], {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_measuredWhPerSuccessfulQuery',
    }).series.flatMap((entry) => entry.points);
    expect(mean).toHaveLength(1);
    expect(mean[0]).not.toHaveProperty('queryWeightSource');
    expect(mean[0].metrics).not.toHaveProperty('queryRequestCount');
  });

  it('assembles one series per hardware config with x-sorted points', () => {
    const result = buildInferenceSeries(fixtureRows(), BASE_OPTIONS);

    expect(result.series).toHaveLength(2);
    expect(result.count).toBe(3);
    const gpus = result.series.map((entry) => entry.gpu).toSorted();
    expect(gpus).toEqual(['h200', 'mi300x']);

    const h200 = result.series.find((entry) => entry.gpu === 'h200')!;
    expect(h200.points).toHaveLength(2);
    expect(h200.points[0].x).toBeLessThan(h200.points[1].x);
    expect(h200.points.map((point) => point.concurrency).toSorted((a, b) => a - b)).toEqual([
      16, 64,
    ]);
    expect(h200.framework).toBe('trt');
    expect(h200.vendor).toBe('NVIDIA');
    expect(h200.deployment).toBe('single-node');
    expect(h200.points[0].runId).toBe(12345);
  });

  it('matches the dashboard transform for the selected metric (no duplicated math)', () => {
    const rows = fixtureRows();
    const result = buildInferenceSeries(rows, BASE_OPTIONS);

    const { chartData } = transformBenchmarkRows(rows, 'p90');
    const expected = new Map(
      chartData[0].map((d) => [
        `${String(d.hwKey)}|${d.conc}`,
        (d as unknown as { tpPerGpu?: { y: number } }).tpPerGpu?.y,
      ]),
    );

    for (const entry of result.series) {
      for (const point of entry.points) {
        expect(point.y).toBe(expected.get(`${entry.hwKey}|${point.concurrency}`));
        expect(point.metrics.tpPerGpu).toBe(point.y);
      }
    }
  });

  it('filters by sequence, precision and vendor quick-filter', () => {
    const rows = [
      ...fixtureRows(),
      makeRow({ isl: 1024, osl: 1024, conc: 8 }),
      makeRow({ precision: 'bf16', conc: 128 }),
    ];

    const all = buildInferenceSeries(rows, BASE_OPTIONS);
    expect(all.count).toBe(3);

    const amdOnly = buildInferenceSeries(rows, {
      ...BASE_OPTIONS,
      quickFilters: { ...BASE_OPTIONS.quickFilters, vendors: ['AMD'] },
    });
    expect(amdOnly.series).toHaveLength(1);
    expect(amdOnly.series[0].gpu).toBe('mi300x');

    const bf16 = buildInferenceSeries(rows, { ...BASE_OPTIONS, precisions: ['bf16'] });
    expect(bf16.count).toBe(1);
    expect(bf16.series[0].points[0].concurrency).toBe(128);
  });

  it('accepts base registry keys and full hardware keys in the gpus filter', () => {
    const rows = fixtureRows();

    const baseKey = buildInferenceSeries(rows, { ...BASE_OPTIONS, gpus: ['h200'] });
    expect(baseKey.series.map((s) => s.gpu)).toEqual(['h200']);

    const fullKey = buildInferenceSeries(rows, { ...BASE_OPTIONS, gpus: ['mi300x_vllm'] });
    expect(fullKey.series.map((s) => s.hwKey)).toEqual(['mi300x_vllm']);

    const unknown = buildInferenceSeries(rows, { ...BASE_OPTIONS, gpus: ['tpu-v7'] });
    expect(unknown.series).toHaveLength(0);
  });

  it('keeps only Pareto-frontier points when optimal=true', () => {
    const rows = [
      makeRow({ conc: 16, metrics: metrics({ median_intvty: 40, tput_per_gpu: 200 }) }),
      makeRow({ conc: 8, metrics: metrics({ median_intvty: 30, tput_per_gpu: 100 }) }),
    ];
    const all = buildInferenceSeries(rows, BASE_OPTIONS);
    const frontierFlags = all.series[0].points.map((point) => point.frontier);
    expect(frontierFlags).toContain(false);

    const optimal = buildInferenceSeries(rows, { ...BASE_OPTIONS, optimal: true });
    expect(optimal.count).toBe(all.series[0].points.filter((point) => point.frontier).length);
    expect(optimal.series.flatMap((entry) => entry.points).every((point) => point.frontier)).toBe(
      true,
    );
  });

  it('orders observed points by each GPU first row, before precision scoping', () => {
    const rows = [
      makeRow({ precision: 'bf16', conc: 4 }),
      makeRow({ hardware: 'mi300x', framework: 'vllm', conc: 32 }),
      makeRow({ conc: 16 }),
    ];
    const result = buildInferenceSeries(rows, BASE_OPTIONS);
    expect(result.observedPoints.map((point) => point.hwKey)).toEqual(['h200_trt', 'mi300x_vllm']);
  });

  it('builds one frontier per run date for configs of one GPU', () => {
    const rows = [
      makeRow({ conc: 16, metrics: metrics({ median_intvty: 40, tput_per_gpu: 200 }) }),
      makeRow({
        conc: 8,
        offload_mode: 'cpu',
        date: '2026-02-01',
        metrics: metrics({ median_intvty: 30, tput_per_gpu: 100 }),
      }),
    ];
    const result = buildInferenceSeries(rows, BASE_OPTIONS);
    expect(result.series.flatMap((entry) => entry.points.map((point) => point.frontier))).toEqual([
      true,
      true,
    ]);

    // An explicit as-of date draws the two configurations on a single snapshot.
    const curveDate = '2026-03-02';
    const pinned = buildInferenceSeries(rows, { ...BASE_OPTIONS, curveDate });
    expect(pinned.series[0].points).toMatchObject([
      { date: '2026-02-01', curveDate, frontier: false },
      { date: '2026-03-01', curveDate, frontier: true },
    ]);
    expect(pinned.curves).toHaveLength(1);
    expect(pinned.curves[0].date).toBe(curveDate);
  });

  it('builds one frontier per precision for configs of one GPU', () => {
    const rows = [
      makeRow({ conc: 16, metrics: metrics({ median_intvty: 40, tput_per_gpu: 200 }) }),
      makeRow({
        conc: 8,
        precision: 'fp4',
        metrics: metrics({ median_intvty: 30, tput_per_gpu: 100 }),
      }),
    ];
    const result = buildInferenceSeries(rows, { ...BASE_OPTIONS, precisions: ['fp4', 'fp8'] });
    expect(result.series.flatMap((entry) => entry.points.map((point) => point.frontier))).toEqual([
      true,
      true,
    ]);
  });

  it('ships the selected metric first, then the throughput bases', () => {
    const result = buildInferenceSeries(fixtureRows(), {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_costh',
    });
    expect(Object.keys(result.series[0].points[0].metrics)).toEqual([
      'costh',
      'tpPerGpu',
      'outputTputPerGpu',
      'inputTputPerGpu',
    ]);
  });

  describe.each(['interactivity', 'e2e'] as const)('measured power on %s', (xmode) => {
    it.each([
      'y_measuredAvgPower',
      'y_measuredPrefillAvgPower',
      'y_measuredDecodeAvgPower',
      'y_measuredP75Power',
      'y_measuredP90Power',
      'y_measuredPowerPercentTdp',
    ] as const)('keeps the upper power boundary for %s', (metricConfigKey) => {
      const rows = powerSweepRows();
      const options = { ...BASE_OPTIONS, metricConfigKey, xmode };
      const all = buildInferenceSeries(rows, options);
      const optimal = buildInferenceSeries(rows, { ...options, optimal: true });
      const expectedConcurrencies = xmode === 'interactivity' ? [128, 2, 1] : [1, 2, 128];

      expect(all.count).toBe(5);
      expect(
        all.series[0].points.filter((point) => point.frontier).map((point) => point.concurrency),
      ).toEqual(expectedConcurrencies);
      expect(optimal.series[0].points.map((point) => point.concurrency)).toEqual(
        expectedConcurrencies,
      );
      expect(optimal.series[0].points).toEqual(
        all.series[0].points.filter((point) => point.frontier),
      );
      expect(optimal.frontier.points).toBe(3);
      expect(optimal.frontier.direction).toBe(
        xmode === 'interactivity' ? 'upper_right' : 'upper_left',
      );
      expect(optimal.metric.polarity).toBe('lower');
      expect(optimal.metric.direction).toBe(
        xmode === 'interactivity' ? 'lower_right' : 'lower_left',
      );
    });

    it('preserves the minimum-energy Pareto frontier', () => {
      const optimal = buildInferenceSeries(powerSweepRows(), {
        ...BASE_OPTIONS,
        xmode,
        metricConfigKey: 'y_measuredJPerOutputToken',
        optimal: true,
      });

      expect(optimal.series[0].points.map((point) => point.concurrency)).toEqual([1]);
      expect(optimal.series[0].points[0].y).toBe(252.22 / 100);
      expect(optimal.frontier.direction).toBe(
        xmode === 'interactivity' ? 'lower_right' : 'lower_left',
      );
    });
  });

  it('keeps only the best series per GPU SKU when best=true', () => {
    const rows = [
      makeRow({ conc: 16, metrics: metrics({ median_intvty: 20, tput_per_gpu: 200 }) }),
      makeRow({
        framework: 'vllm',
        conc: 16,
        metrics: metrics({ median_intvty: 25, tput_per_gpu: 400 }),
      }),
    ];
    const all = buildInferenceSeries(rows, BASE_OPTIONS);
    expect(all.series).toHaveLength(2);

    const best = buildInferenceSeries(rows, { ...BASE_OPTIONS, best: true });
    expect(best.series).toHaveLength(1);
    expect(best.series[0].framework).toBe('vllm');
    expect(best.series[0].bestPerSku).toBe(true);
  });

  it('switches x axis per xmode', () => {
    const rows = fixtureRows();

    const interactivity = buildInferenceSeries(rows, BASE_OPTIONS);
    expect(interactivity.xAxis.mode).toBe('interactivity');
    expect(interactivity.xAxis.field).toBe('median_intvty');
    const h200 = interactivity.series.find((entry) => entry.gpu === 'h200')!;
    expect(h200.points.map((point) => point.x).toSorted((a, b) => a - b)).toEqual([12.5, 40]);

    const e2e = buildInferenceSeries(rows, { ...BASE_OPTIONS, xmode: 'e2e' });
    expect(e2e.xAxis.mode).toBe('e2e');
    expect(e2e.xAxis.field).toBe('median_e2el');
    expect(
      e2e.series.find((entry) => entry.gpu === 'h200')!.points.every((point) => point.x === 2.3),
    ).toBe(true);

    const ttft = buildInferenceSeries(rows, { ...BASE_OPTIONS, xmode: 'ttft' });
    expect(ttft.xAxis.field).toBe('median_ttft');
    expect(ttft.series.find((entry) => entry.gpu === 'h200')!.points[0].x).toBe(0.15);
  });

  it('dedupes to the latest run per config and reports metric metadata', () => {
    const rows = [
      makeRow({ conc: 64, date: '2026-02-01', metrics: metrics({ tput_per_gpu: 100 }) }),
      makeRow({ conc: 64, date: '2026-03-01', metrics: metrics({ tput_per_gpu: 450.5 }) }),
    ];
    const result = buildInferenceSeries(rows, BASE_OPTIONS);
    expect(result.count).toBe(1);
    expect(result.series[0].points[0].y).toBe(450.5);

    expect(result.metric.key).toBe('tpPerGpu');
    expect(result.metric.configKey).toBe('y_tpPerGpu');
    expect(result.metric.label.length).toBeGreaterThan(0);
    expect(result.metric.labelZh.length).toBeGreaterThan(0);
    expect(result.metric.polarity).toBe('higher');
  });
});

function isDisagg(entry: { hwKey: string }): boolean {
  return entry.hwKey.includes('dynamo');
}

function disaggRows(): BenchmarkRow[] {
  return [16, 64].map((conc) =>
    makeRow({
      hardware: 'gb300',
      framework: 'dynamo-sglang',
      disagg: true,
      is_multinode: true,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      num_prefill_gpu: 4,
      num_decode_gpu: 12,
      conc,
      metrics: metrics({
        median_intvty: conc === 16 ? 40 : 12.5,
        tput_per_gpu: 1000,
        input_tput_per_gpu: 3600,
        output_tput_per_gpu: 133,
      }),
    }),
  );
}

const combinedRows = () => [...disaggRows(), ...fixtureRows()];

const chipBasisSeries = (chipBasis: 'pool' | 'total') =>
  buildInferenceSeries(combinedRows(), {
    ...BASE_OPTIONS,
    metricConfigKey: 'y_outputTputPerGpu',
    chipBasis,
  }).series;

describe('buildInferenceSeries — chip basis', () => {
  it.each(['y_outputTputPerGpu', 'y_inputTputPerGpu', 'y_costhOutput'] as const)(
    'matches the dashboard transform for %s under both bases',
    (metricConfigKey) => {
      const field = metricConfigKey.slice(2);
      for (const chipBasis of ['pool', 'total'] as const) {
        const result = buildInferenceSeries(combinedRows(), {
          ...BASE_OPTIONS,
          metricConfigKey,
          chipBasis,
        });
        const { chartData } = transformBenchmarkRows(
          combinedRows(),
          'p90',
          undefined,
          undefined,
          chipBasis,
        );
        const expected = new Map(
          chartData[0].map((d) => [
            `${String(d.hwKey)}|${d.conc}`,
            (d as unknown as Record<string, { y: number } | undefined>)[field]?.y,
          ]),
        );
        expect(result.series.length).toBeGreaterThan(1);
        for (const entry of result.series) {
          for (const point of entry.points) {
            expect(point.y).toBe(expected.get(`${entry.hwKey}|${point.concurrency}`));
          }
        }
      }
    },
  );

  it('rescales only disaggregated series', () => {
    const pool = chipBasisSeries('pool');
    const total = chipBasisSeries('total');
    expect(pool.find(isDisagg)!.points.map((p) => p.y)).toEqual([133, 133]);
    for (const point of total.find(isDisagg)!.points) {
      expect(point.y).toBeCloseTo((133 * 12) / 16, 9);
    }
    const aggregatedY = (entries: typeof pool) =>
      entries.filter((entry) => !isDisagg(entry)).flatMap((entry) => entry.points.map((p) => p.y));
    expect(aggregatedY(total)).toEqual(aggregatedY(pool));
  });
});

describe('buildInferenceSeries — facility PUE', () => {
  const measured = metrics({
    avg_power_w: 500,
    avg_total_gpu_power_w: 4000,
    pp: 1,
    pcp_size: 1,
    power_valid: 1,
    power_metric_schema_version: 2,
    joules_per_output_token: 2,
  });
  const rows = () => [makeRow({ id: 1, metrics: measured })];
  const ys = (metricConfigKey: InferenceSeriesOptions['metricConfigKey'], pue?: number) =>
    buildInferenceSeries(rows(), {
      ...BASE_OPTIONS,
      metricConfigKey,
      ...(pue === undefined ? {} : { pue }),
    }).series.flatMap((series) => series.points.map((point) => point.y));

  it('returns the same series when pue is omitted or undefined', () => {
    const options: InferenceSeriesOptions = {
      ...BASE_OPTIONS,
      metricConfigKey: 'y_utilityModeledWatts',
    };
    expect(JSON.stringify(buildInferenceSeries(rows(), { ...options, pue: undefined }))).toBe(
      JSON.stringify(buildInferenceSeries(rows(), options)),
    );
  });

  it('scales utility-modeled values by the PUE ratio and leaves IT-modeled values unchanged', () => {
    for (const key of ['y_utilityModeledWatts', 'y_utilityModeledJPerOutputToken'] as const) {
      const [plain] = ys(key);
      const [override] = ys(key, 1.5);
      expect(plain).toBeGreaterThan(0);
      expect(override / plain).toBeCloseTo(1.5 / 1.3, 9);
    }
    expect(ys('y_itModeledWatts', 1.5)).toEqual(ys('y_itModeledWatts'));
  });
});
