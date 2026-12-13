import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import {
  MATMUL_BURST_MATMULS,
  MATMUL_HIGHLIGHTS,
  MATMUL_MODELS,
  MATMUL_MODES,
  MATMUL_PAGE_MODES,
  MATMUL_PERFORMANCE_RESULT,
  matmulChartId,
  matmulModelCurve,
  matmulModelCycles,
  matmulPageChart,
  matmulPeakRatios,
} from './result';

const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const SOURCES = [
  [
    'ubenchX/trn3_matmul/results/trn3_48xlarge_rev2_2026-11-10_fixed.csv',
    '49ad0401f859598933ffe626f48e8872ee62cd797332787f1cb8936602adb95e',
  ],
  [
    'ubenchX/trn3_matmul/results/trn3_48xlarge_rev2_2026-11-10_bigN.csv',
    '04cc51c0730c1781f4a4902ad700b8aadb5f94c0f0423877bbbe98c41af1373f',
  ],
  [
    'ubenchX/trn3_matmul/results/trn3_48xlarge_rev2_2026-11-10_fixed_m_n128_n4096.csv',
    '70a7a54f4697a07bf44d79a60ef21ee5454288ba34a01e8ff3e9bc97c9ebc7b4',
  ],
  [
    'ubenchX/trn3_matmul/results/trn3_48xlarge_rev2_2026-11-10_ls_alt.csv',
    '9663dabb0db920b7b0b36b52b3796f6d01b53104385ed05d1e03ac5963fe9100',
  ],
  [
    'ubenchX/trn3_double_fp8_matmul/results/trn3_48xlarge_rev2_2026-11-10_alt_warmup.csv',
    'b899a1adf7380b5ce2d2b199ff5260b60d6d60c207f3f75344c16460e66ceef8',
  ],
  [
    'ubenchX/trn3_double_fp8_matmul/results/trn3_48xlarge_rev2_2026-11-10_fp8dr.csv',
    '5cfad2b44da1578e459289219d24274686019ac662feb9fbc90c6351dbd0ae57',
  ],
  [
    'ubenchX/trn3_double_fp8_matmul/results/trn3_48xlarge_rev2_2026-11-10_fp8dr_bigN.csv',
    '1e150a1f440ab2dd1bd5ea6587263fdfeb529b5ba7170d3650368e484a3eca1c',
  ],
  [
    'ubenchX/trn3_quad_mx_matmul/results/trn3_48xlarge_rev2_2026-11-10_mx.csv',
    '97da5f8e3edf6dcdf56b274f4f6e666facda70284234dcb2de93eed1d1c46ab8',
  ],
  [
    'ubenchX/trn3_quad_mx_matmul/results/trn3_48xlarge_rev2_2026-11-11_mx_rerun_serial.csv',
    'ccee124d57d0d45d504aa324ff3e032d3282882cf8b153c77dc4de289115af8a',
  ],
  [
    'ubenchX/trn3_quad_mx_tiling/results/trn3_48xlarge_rev2_2026-11-11_mx_small_k.csv',
    'a7dc1d5fbdaed862e519c5ab9a9d20643c37a8e553289074e4e7942d18d1f971',
  ],
];

const ALL_N = [8, 16, 32, 48, 64, 96, 128, 192, 256, 384, 512, 1024, 2048, 4096];
const BF16_N = [8, 32, 64, 128, 256, 512, 1024, 2048, 4096];
const without = (...dropped: number[]) => ALL_N.filter((n) => !dropped.includes(n));

const alternating = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('n', 'alternating'));
const backToBack = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('n', 'back-to-back'));
const mAlternating = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('m', 'alternating'));
const mBackToBack = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('m', 'back-to-back'));
const CHARTS = { alternating, backToBack, mAlternating, mBackToBack };

const seriesOf = (chart: typeof alternating, key: string) =>
  chart.series.find((series) => series.key === key)!;
const rowAt = (chart: typeof alternating, key: string, x: number): Trainium3Row => {
  const row = seriesOf(chart, key).rows.find((candidate) => candidate[chart.x.key] === x);
  if (!row) throw new Error(`${chart.id} has no ${key} at ${x}`);
  return row;
};
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const points = (chart: typeof alternating) =>
  chart.series.reduce((total, series) => total + series.rows.length, 0);

/** A range rounded to whole numbers, as the generator words it: "10% to 11%", or "272" when equal. */
const whole = ([low, high]: readonly [number, number], unit = '') =>
  Math.round(low) === Math.round(high)
    ? `${Math.round(low)}${unit}`
    : `${Math.round(low)}${unit} to ${Math.round(high)}${unit}`;

describe('Trainium3 matmul performance result', () => {
  it('pins the ten upstream result files by commit and sha256', () => {
    expect(MATMUL_PERFORMANCE_RESULT.test).toBe('matmul-performance');
    expect(
      MATMUL_PERFORMANCE_RESULT.metadata.sources.map((source) => [source.path, source.sha256]),
    ).toEqual(SOURCES);
    for (const source of MATMUL_PERFORMANCE_RESULT.metadata.sources) {
      expect(source.repository).toBe('SemiAnalysisAI/InferenceX');
      expect(source.commit).toBe(COMMIT);
      expect(source.url).toBe(
        `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${source.path}`,
      );
    }
  });

  it('holds one chart per x axis and workload, with measured and derived metrics', () => {
    expect(MATMUL_PERFORMANCE_RESULT.charts.map((chart) => chart.id)).toEqual([
      'n-sweep-alternating',
      'n-sweep-back-to-back',
      'm-sweep-alternating',
      'm-sweep-back-to-back',
    ]);
    const measured = [
      { key: 'throughput_tflops', unit: 'TFLOP/s' },
      { key: 'ii_cycles', unit: 'cycles' },
      { key: 'latency_cycles', unit: 'cycles' },
      { key: 'ii_ns', unit: 'ns' },
      { key: 'latency_ns', unit: 'ns' },
      { key: 'flop_utilization_pct', unit: '%', derived: true },
      { key: 'sustained_tflops', unit: 'TFLOP/s', derived: true },
    ];
    for (const chart of [alternating, backToBack]) {
      expect(chart.x).toEqual({ key: 'n_moving_columns', unit: 'columns', scale: 'log' });
      expect(chart.metrics).toEqual([
        ...measured,
        { key: 'speedup_over_bf16', unit: 'x', derived: true },
      ]);
    }
    for (const chart of [mAlternating, mBackToBack]) {
      expect(chart.x).toEqual({ key: 'm_stationary_columns', unit: 'columns', scale: 'linear' });
      expect(chart.metrics).toEqual(measured);
      expect(chart.references).toEqual([]);
    }
  });

  it('plots 87 alternating and 36 back-to-back points at the measured widths only', () => {
    expect(
      Object.fromEntries(
        alternating.series.map((series) => [
          series.key,
          series.rows.map((row) => row.n_moving_columns),
        ]),
      ),
    ).toEqual({
      bf16: BF16_N,
      // double_row needs N to be a multiple of 16, so there is no N = 8.
      fp8_double_row: without(8),
      mxfp8_full_array: ALL_N,
      mxfp8_kp64_tiled: without(4096),
      mxfp8_kp64_untiled: ALL_N,
      mxfp8_kp32_tiled: without(2048, 4096),
      mxfp8_kp32_untiled: without(2048, 4096),
    });
    expect(
      Object.fromEntries(
        backToBack.series.map((series) => [
          series.key,
          series.rows.map((row) => row.n_moving_columns),
        ]),
      ),
    ).toEqual({ bf16: BF16_N, fp8_double_row: without(8), mxfp8_full_array: ALL_N });
    expect(points(alternating)).toBe(87);
    expect(points(backToBack)).toBe(36);
    for (const chart of [alternating, backToBack])
      for (const series of chart.series) {
        expect(series.dimensions.mode).toBe(series.key);
        for (const row of series.rows) expect(row.m_stationary_columns).toBe(128);
      }
  });

  // Medians over the released executions of the winning result file, read from the upstream CSVs.
  it.each([
    ['backToBack', 'bf16', 8, 'throughput_tflops', 20.97152],
    ['backToBack', 'bf16', 8, 'ii_cycles', 30.000001192092896],
    ['backToBack', 'bf16', 8, 'latency_cycles', 398.40001583099365],
    ['backToBack', 'bf16', 8, 'ii_ns', 12.5],
    ['backToBack', 'bf16', 8, 'latency_ns', 166],
    ['backToBack', 'bf16', 128, 'throughput_tflops', 75.12152598633281],
    ['backToBack', 'bf16', 4096, 'throughput_tflops', 78.5282734012455],
    ['backToBack', 'fp8_double_row', 16, 'throughput_tflops', 74.01903490886623],
    ['backToBack', 'fp8_double_row', 4096, 'latency_cycles', 4490.400178432465],
    ['backToBack', 'mxfp8_full_array', 96, 'throughput_tflops', 296.065112838677],
    ['backToBack', 'mxfp8_full_array', 1024, 'ii_cycles', 1183.897994257954],
    ['backToBack', 'mxfp8_full_array', 4096, 'throughput_tflops', 272.1032643715062],
    ['alternating', 'bf16', 8, 'throughput_tflops', 13.740562861205763],
    ['alternating', 'bf16', 8, 'ii_cycles', 45.78750181943178],
    ['alternating', 'bf16', 64, 'throughput_tflops', 71.90214955165791],
    ['alternating', 'fp8_double_row', 16, 'throughput_tflops', 14.051309106417364],
    ['alternating', 'fp8_double_row', 128, 'throughput_tflops', 109.47106152491996],
    ['alternating', 'mxfp8_full_array', 16, 'throughput_tflops', 36.61815060021826],
    ['alternating', 'mxfp8_full_array', 4096, 'throughput_tflops', 302.7669501177804],
    ['alternating', 'mxfp8_kp64_tiled', 2048, 'throughput_tflops', 305.7698671049291],
    ['alternating', 'mxfp8_kp64_untiled', 4096, 'throughput_tflops', 152.15889531362666],
    ['alternating', 'mxfp8_kp32_tiled', 64, 'throughput_tflops', 124.0006855268968],
    ['alternating', 'mxfp8_kp32_tiled', 1024, 'ii_cycles', 265.1026498304201],
    ['alternating', 'mxfp8_kp32_untiled', 1024, 'throughput_tflops', 73.16979527035056],
    ['mBackToBack', 'bf16_n128', 16, 'throughput_tflops', 9.390302288067074],
    ['mBackToBack', 'bf16_n512', 96, 'ii_cycles', 517.9980567169148],
    ['mBackToBack', 'bf16_n4096', 64, 'latency_cycles', 4490.400178432465],
    ['mAlternating', 'bf16_n512', 16, 'throughput_tflops', 9.716545415002756],
  ] as const)('reproduces %s %s at %i: %s', (chart, series, x, column, expected) => {
    expect(rowAt(CHARTS[chart], series, x)[column]).toBe(expected);
  });

  it('keeps 2 or 3 of the 3 profiled executions and counts the ones it drops', () => {
    for (const chart of MATMUL_PERFORMANCE_RESULT.charts)
      for (const series of chart.series)
        for (const row of series.rows) {
          expect(row.executions_profiled).toBe(3);
          expect([2, 3]).toContain(value(row, 'executions_kept'));
          expect(row.executions_dropped).toBe(3 - value(row, 'executions_kept'));
          expect(value(row, 'throughput_min_tflops')).toBeLessThanOrEqual(
            value(row, 'throughput_tflops'),
          );
          expect(value(row, 'throughput_max_tflops')).toBeGreaterThanOrEqual(
            value(row, 'throughput_tflops'),
          );
        }
    expect(rowAt(backToBack, 'bf16', 8)).toMatchObject({
      executions_kept: 2,
      executions_dropped: 1,
    });
    expect(rowAt(backToBack, 'bf16', 32)).toMatchObject({
      executions_kept: 3,
      executions_dropped: 0,
    });
  });

  it('lets a later result file replace an earlier one for the same shape', () => {
    // BF16 alternating at N = 8: no cold execution left the throttle, so the warm-up re-run wins.
    expect(rowAt(alternating, 'bf16', 8)).toMatchObject({
      source_index: 4,
      source_file: 'trn3_48xlarge_rev2_2026-11-10_alt_warmup.csv',
      executions_superseded: 3,
      warmup_matmuls: 32,
      neuroncore: 0,
      chip: 0,
    });
    expect(rowAt(alternating, 'bf16', 32)).toMatchObject({
      source_file: 'trn3_48xlarge_rev2_2026-11-10_ls_alt.csv',
      executions_superseded: 0,
      warmup_matmuls: 0,
    });
    // FP8 alternating: the warm-up re-run covers N = 16 to 128, the cold sweep the rest.
    expect(seriesOf(alternating, 'fp8_double_row').rows.map((row) => row.source_index)).toEqual([
      4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6,
    ]);
    // MXFP8: the serial re-run replaces the 16-chip sweep at the widths it repeated.
    const rerun = (chart: typeof alternating) =>
      seriesOf(chart, 'mxfp8_full_array')
        .rows.filter((row) => row.source_index === 8)
        .map((row) => row.n_moving_columns);
    expect(rerun(backToBack)).toEqual([96, 384, 1024, 2048, 4096]);
    expect(rerun(alternating)).toEqual([384, 1024, 2048, 4096]);
    expect(rowAt(alternating, 'mxfp8_full_array', 8)).toMatchObject({ neuroncore: 112, chip: 14 });
  });

  it('flags exactly the points whose kept executions were re-throttled', () => {
    const flagged = (chart: typeof alternating) =>
      Object.fromEntries(
        chart.series
          .map(
            (series) =>
              [
                series.key,
                series.rows
                  .filter((row) => value(row, 'executions_rethrottled') > 0)
                  .map((row) => row[chart.x.key]),
              ] as const,
          )
          .filter(([, widths]) => widths.length > 0),
      );
    expect(flagged(alternating)).toEqual({
      bf16: [8],
      fp8_double_row: [16, 32],
      mxfp8_full_array: [8, 16, 32],
      mxfp8_kp64_tiled: [8, 16, 32],
      mxfp8_kp64_untiled: [8, 16, 32, 48, 64],
      mxfp8_kp32_tiled: [8, 16, 32, 48, 64],
      mxfp8_kp32_untiled: without(2048, 4096),
    });
    for (const chart of [backToBack, mAlternating, mBackToBack]) expect(flagged(chart)).toEqual({});
    for (const series of alternating.series)
      for (const row of series.rows) {
        const rethrottled = value(row, 'executions_rethrottled') > 0;
        expect(row.sustained_ii_cycles === null).toBe(!rethrottled);
        expect(row.sustained_tflops === null).toBe(!rethrottled);
        expect(row.full_rate_matmuls_min === null).toBe(!rethrottled);
        if (!rethrottled) continue;
        // The engine is slower once re-throttled, and the full-rate window is part of the burst.
        expect(value(row, 'sustained_ii_cycles')).toBeGreaterThan(value(row, 'ii_cycles'));
        expect(value(row, 'sustained_tflops')).toBeLessThan(value(row, 'throughput_tflops'));
        expect(value(row, 'full_rate_matmuls_max')).toBeLessThan(MATMUL_BURST_MATMULS);
      }
  });

  it('plots BF16 alternating at N = 8 at full rate and carries the rate it sustains', () => {
    const row = rowAt(alternating, 'bf16', 8);
    expect(row).toBe(MATMUL_HIGHLIGHTS.bf16AlternatingN8);
    expect(row).toMatchObject({
      executions_kept: 2,
      executions_rethrottled: 2,
      full_rate_matmuls_min: 113,
      full_rate_matmuls_max: 129,
      sustained_ii_cycles: 79.99956361845736,
    });
    expect(value(row, 'throughput_tflops')).toBeCloseTo(13.7406, 4);
    // 2 K M N FLOPs per sustained interval: 2 * 128 * 128 * 8 / (80.0 cycles / 2.4 GHz).
    expect(value(row, 'sustained_tflops')).toBeCloseTo(7.8644, 4);
    expect(value(row, 'flop_utilization_pct')).toBeCloseTo(17.472, 3);
  });

  it('measures every mode against its own peak', () => {
    expect(alternating.references.map((reference) => [reference.key, reference.value])).toEqual([
      ['peak_one_value_per_pe', 78.6432],
      ['peak_two_values_per_pe', 157.2864],
      ['peak_four_values_per_pe', 314.5728],
    ]);
    expect(backToBack.references).toEqual(alternating.references);
    expect(matmulPeakRatios(alternating).map((ratio) => ratio.value)).toEqual([1, 2, 4]);
    expect(MATMUL_MODES.map((mode) => [mode.key, mode.peak_tflops])).toEqual([
      ['bf16', 78.6432],
      ['fp8_double_row', 157.2864],
      ['mxfp8_full_array', 314.5728],
      ['mxfp8_kp64_tiled', 314.5728],
      // An untiled kernel keeps only Kp of the 128 PE rows busy.
      ['mxfp8_kp64_untiled', 157.2864],
      ['mxfp8_kp32_tiled', 314.5728],
      ['mxfp8_kp32_untiled', 78.6432],
    ]);
    for (const chart of [alternating, backToBack])
      for (const series of chart.series) {
        const mode = MATMUL_MODES.find((candidate) => candidate.key === series.key)!;
        for (const row of series.rows) {
          expect(row.peak_tflops).toBe(mode.peak_tflops);
          expect(row.k_contraction).toBe(mode.k_contraction);
          expect(value(row, 'flop_utilization_pct')).toBeCloseTo(
            (value(row, 'throughput_tflops') / mode.peak_tflops) * 100,
            10,
          );
          expect(value(row, 'flop_utilization_pct')).toBeLessThan(100);
        }
      }
    expect(value(rowAt(alternating, 'bf16', 64), 'flop_utilization_pct')).toBeCloseTo(91.4283, 4);
    expect(value(rowAt(alternating, 'fp8_double_row', 16), 'flop_utilization_pct')).toBeCloseTo(
      8.9336,
      4,
    );
    expect(value(rowAt(backToBack, 'mxfp8_full_array', 4096), 'flop_utilization_pct')).toBeCloseTo(
      86.4993,
      4,
    );
    expect(
      value(rowAt(alternating, 'mxfp8_kp32_untiled', 1024), 'flop_utilization_pct'),
    ).toBeCloseTo(93.0402, 4);
  });

  it('gives a speed-up over BF16 only where BF16 was measured at the same N', () => {
    const measured = (chart: typeof alternating, key: string) =>
      seriesOf(chart, key)
        .rows.filter((row) => row.speedup_over_bf16 !== null)
        .map((row) => row.n_moving_columns);
    for (const chart of [alternating, backToBack]) {
      for (const series of chart.series)
        expect(measured(chart, series.key)).toEqual(
          series.rows
            .map((row) => row.n_moving_columns)
            .filter((n) => BF16_N.includes(n as number)),
        );
      for (const row of seriesOf(chart, 'bf16').rows) expect(row.speedup_over_bf16).toBe(1);
    }
    expect(measured(alternating, 'fp8_double_row')).toHaveLength(8);
    expect(measured(alternating, 'mxfp8_kp32_tiled')).toHaveLength(7);
    for (const n of [16, 48, 96, 192, 384])
      expect(rowAt(alternating, 'fp8_double_row', n).speedup_over_bf16).toBeNull();
    const speedup = (chart: typeof alternating, key: string, n: number) =>
      value(rowAt(chart, key, n), 'speedup_over_bf16');
    expect(speedup(alternating, 'fp8_double_row', 32)).toBeCloseTo(0.5132, 4);
    expect(speedup(alternating, 'fp8_double_row', 128)).toBeCloseTo(1.4572, 4);
    expect(speedup(alternating, 'fp8_double_row', 256)).toBeCloseTo(2, 4);
    expect(speedup(alternating, 'mxfp8_full_array', 128)).toBeCloseTo(3.6404, 4);
    expect(speedup(alternating, 'mxfp8_kp32_untiled', 8)).toBeCloseTo(0.3266, 4);
    expect(speedup(backToBack, 'mxfp8_full_array', 64)).toBeCloseTo(4.0002, 4);
    expect(speedup(backToBack, 'mxfp8_full_array', 1024)).toBe(
      value(rowAt(backToBack, 'mxfp8_full_array', 1024), 'throughput_tflops') /
        value(rowAt(backToBack, 'bf16', 1024), 'throughput_tflops'),
    );
  });

  it('carries the cycle models and shows how BF16 sits on the fits', () => {
    expect(
      MATMUL_MODELS.map((model) => [model.key, model.metric, model.kind, model.offset_cycles]),
    ).toEqual([
      ['ii_model', 'ii_cycles', 'model', 0],
      ['ii_fit', 'ii_cycles', 'fit', 6],
      ['latency_model', 'latency_cycles', 'model', 254],
      ['latency_fit', 'latency_cycles', 'fit', 393],
    ]);
    const fit = MATMUL_MODELS.find((model) => model.key === 'latency_fit')!;
    expect(matmulModelCycles(fit, 512)).toBe(905);
    const curve = matmulModelCurve(fit, 8, 4096, 9);
    expect(curve).toHaveLength(10);
    expect(curve[0]).toEqual({ x: 8, y: 401 });
    expect(curve.at(-1)!.x).toBeCloseTo(4096, 9);
    expect(curve.at(-1)!.y).toBeCloseTo(4489, 9);
    // Sampled evenly in log N: each step multiplies N by the same factor.
    expect(curve[1].x / curve[0].x).toBeCloseTo(2, 9);
    expect(rowAt(alternating, 'mxfp8_full_array', 48)).toMatchObject({
      ii_model_cycles: 48,
      ii_fit_cycles: 54,
      latency_model_cycles: 302,
      latency_fit_cycles: 441,
    });
    for (const row of seriesOf(backToBack, 'bf16').rows) {
      const n = value(row, 'n_moving_columns');
      // Latency: within 6.2 cycles of N + 393, and 136 to 146 cycles above the N + 254 model.
      expect(
        Math.abs(value(row, 'latency_cycles') - value(row, 'latency_fit_cycles')),
      ).toBeLessThan(6.3);
      const excess = value(row, 'latency_cycles') - value(row, 'latency_model_cycles');
      expect(excess).toBeGreaterThan(136);
      expect(excess).toBeLessThan(146);
      // Interval: N + 6 from N = 64 up; smaller matmuls take longer (30 cycles at N = 8).
      const gap = value(row, 'ii_cycles') - value(row, 'ii_fit_cycles');
      expect(Math.abs(gap) < 0.01).toBe(n >= 64);
    }
    expect(value(rowAt(backToBack, 'bf16', 8), 'ii_cycles')).toBeCloseTo(30, 5);
    expect(value(rowAt(backToBack, 'bf16', 32), 'ii_cycles')).toBeCloseTo(42, 5);
  });

  it('lists the measured points it does not plot, with the reason', () => {
    expect(trainium3Table(MATMUL_PERFORMANCE_RESULT, 'omitted-points').rows).toEqual([
      {
        mode: 'mxfp8_kp64_tiled',
        n_moving_columns: 4096,
        reason: 'psum_limited',
        throughput_tflops: 130.33673348983493,
        ii_cycles: 4942.930401692992,
        latency_cycles: 4783.200190067291,
        sustained_ii_cycles: null,
        executions_profiled: 3,
        executions_kept: 2,
      },
      {
        mode: 'mxfp8_kp32_tiled',
        n_moving_columns: 2048,
        reason: 'psum_limited',
        throughput_tflops: 115.45411991678844,
        ii_cycles: 1395.0241023540964,
        latency_cycles: 2630.400104522705,
        sustained_ii_cycles: null,
        executions_profiled: 3,
        executions_kept: 2,
      },
      {
        mode: 'mxfp8_kp32_tiled',
        n_moving_columns: 4096,
        reason: 'psum_limited',
        throughput_tflops: null,
        ii_cycles: null,
        latency_cycles: null,
        sustained_ii_cycles: 8967.989386718256,
        executions_profiled: 3,
        executions_kept: 3,
      },
      {
        mode: 'mxfp8_kp32_untiled',
        n_moving_columns: 2048,
        reason: 'no_full_rate_window',
        throughput_tflops: null,
        ii_cycles: null,
        latency_cycles: null,
        sustained_ii_cycles: 4103.995457195768,
        executions_profiled: 3,
        executions_kept: 3,
      },
      {
        mode: 'mxfp8_kp32_untiled',
        n_moving_columns: 4096,
        reason: 'no_full_rate_window',
        throughput_tflops: null,
        ii_cycles: null,
        latency_cycles: null,
        sustained_ii_cycles: 8199.992882155764,
        executions_profiled: 3,
        executions_kept: 2,
      },
    ]);
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[1]).toContain('PSUM capacity');
  });

  it('reports the MXFP8 back-to-back slowdown at N >= 1024 as measured', () => {
    const slow = MATMUL_HIGHLIGHTS.mxfp8LargeN;
    expect(slow.widths).toEqual([1024, 2048, 4096]);
    expect(slow.backToBackTflops[0]).toBeCloseTo(272.0635, 4);
    expect(slow.backToBackTflops[1]).toBeCloseTo(272.1033, 4);
    expect(slow.alternatingTflops[0]).toBeCloseTo(302.767, 3);
    expect(slow.alternatingTflops[1]).toBeCloseTo(305.7859, 4);
    // 10% to 11% below the alternating kernel; the interval is about 15% above N + 6.
    expect(slow.throughputDeficitPct[0]).toBeCloseTo(10.1278, 4);
    expect(slow.throughputDeficitPct[1]).toBeCloseTo(11.0281, 4);
    expect(slow.intervalOverFitPct[0]).toBeCloseTo(14.9416, 4);
    expect(slow.intervalOverFitPct[1]).toBeCloseTo(15.4388, 4);
    for (const n of slow.widths)
      expect(rowAt(backToBack, 'mxfp8_full_array', n)).toMatchObject({
        executions_rethrottled: 0,
        source_index: 8,
      });
  });

  it('words the MXFP8 slowdown and the BF16 N = 8 limitation from the measured values', () => {
    const slow = MATMUL_HIGHLIGHTS.mxfp8LargeN;
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[2]).toBe(
      `MXFP8 back-to-back at N=1024, 2048 and 4096 runs at ${whole(slow.backToBackTflops)} TFLOP/s, ` +
        `${whole(slow.throughputDeficitPct, '%')} below the alternating kernel at the same N ` +
        `(${whole(slow.alternatingTflops)} TFLOP/s), with an initiation interval ` +
        `${whole(slow.intervalOverFitPct, '%')} above N + 6. The serial re-run reproduced the 16-chip ` +
        'sweep and no re-throttle was recorded; upstream does not explain it.',
    );
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[2]).toContain(
      'runs at 272 TFLOP/s, 10% to 11% below the alternating kernel at the same N (303 to 306 TFLOP/s), with an initiation interval 15% above N + 6',
    );
    const flagged = MATMUL_HIGHLIGHTS.bf16AlternatingN8;
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[0]).toContain(
      `BF16 alternating at N=8 plots ${value(flagged, 'throughput_tflops').toFixed(2)} TFLOP/s but ` +
        `sustains ${value(flagged, 'sustained_tflops').toFixed(2)} TFLOP/s`,
    );
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[0]).toContain('13.74 TFLOP/s');
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[0]).toContain('7.86 TFLOP/s');
    // The PSUM tiles a burst rotates through, as the kernels allocate them (8 banks, 2 KiB each).
    expect(MATMUL_PERFORMANCE_RESULT.metadata.run.burst).toContain(
      '8 up to N=512, 4 at N=1024, 2 at N=2048, 1 at N=4096',
    );
  });

  it('counts a row-tiled interval across its tiles: about 1/T of the untiled interval', () => {
    const [two, four] = MATMUL_HIGHLIGHTS.tiledIntervalRatio;
    expect(two).toMatchObject({ mode: 'mxfp8_kp64_tiled', rowTiles: 2 });
    expect(four).toMatchObject({ mode: 'mxfp8_kp32_tiled', rowTiles: 4 });
    // 2 row tiles: 1.99 to 2.09 over N = 8 to 2,048. 4 row tiles: 3.56 to 4.43 over N = 8 to 1,024.
    expect(two.ratio[0]).toBeCloseTo(1.9899, 4);
    expect(two.ratio[1]).toBeCloseTo(2.0889, 4);
    expect(four.ratio[0]).toBeCloseTo(3.5546, 4);
    expect(four.ratio[1]).toBeCloseTo(4.4328, 4);
    // Latency is still one instruction: tiled and untiled agree within 7%.
    for (const { mode } of MATMUL_HIGHLIGHTS.tiledIntervalRatio) {
      const untiled = mode.replace('_tiled', '_untiled');
      for (const row of seriesOf(alternating, mode).rows) {
        const twin = seriesOf(alternating, untiled).rows.find(
          (candidate) => candidate.n_moving_columns === row.n_moving_columns,
        );
        if (!twin) continue;
        const ratio = value(row, 'latency_cycles') / value(twin, 'latency_cycles');
        expect(Math.abs(ratio - 1)).toBeLessThan(0.07);
      }
    }
    // At large N the tiled interval is (N + 6) / T within 3%.
    expect(value(rowAt(alternating, 'mxfp8_kp64_tiled', 2048), 'ii_cycles') * 2).toBeCloseTo(
      2106.96,
      1,
    );
    expect(value(rowAt(alternating, 'mxfp8_kp32_tiled', 1024), 'ii_cycles') * 4).toBeCloseTo(
      1060.41,
      1,
    );
  });

  it('sweeps BF16 over M with a peak that scales with M and a flat interval', () => {
    expect(mBackToBack.series.map((series) => [series.key, series.dimensions])).toEqual([
      ['bf16_n128', { mode: 'bf16', n_moving_columns: '128' }],
      ['bf16_n512', { mode: 'bf16', n_moving_columns: '512' }],
      ['bf16_n4096', { mode: 'bf16', n_moving_columns: '4096' }],
    ]);
    expect(mAlternating.series.map((series) => series.key)).toEqual(['bf16_n512']);
    expect(points(mBackToBack)).toBe(15);
    expect(points(mAlternating)).toBe(5);
    for (const chart of [mAlternating, mBackToBack])
      for (const series of chart.series) {
        const n = Number(series.dimensions.n_moving_columns);
        expect(series.rows.map((row) => row.m_stationary_columns)).toEqual([16, 32, 64, 96, 128]);
        for (const row of series.rows) {
          const m = value(row, 'm_stationary_columns');
          expect(row.n_moving_columns).toBe(n);
          expect(value(row, 'peak_tflops')).toBeCloseTo(0.6144 * m, 10);
          expect(value(row, 'ii_cycles')).toBeCloseTo(n + 6, 1);
          expect(Math.abs(value(row, 'latency_cycles') - (n + 393))).toBeLessThan(2.5);
          expect(row.ii_fit_cycles).toBe(n + 6);
          expect(row.executions_rethrottled).toBe(0);
        }
        // Throughput follows M: the share of the M-scaled peak moves by under 0.01 points over M.
        const shares = series.rows.map((row) => value(row, 'flop_utilization_pct'));
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.01);
      }
    // The M = 128 point of each M sweep is the N-sweep point of the same shape.
    expect(rowAt(mBackToBack, 'bf16_n512', 128).throughput_tflops).toBe(
      rowAt(backToBack, 'bf16', 512).throughput_tflops,
    );
    expect(rowAt(mAlternating, 'bf16_n512', 128).throughput_tflops).toBe(
      rowAt(alternating, 'bf16', 512).throughput_tflops,
    );
  });

  it('records the clock, the burst length and the method for API consumers', () => {
    expect(MATMUL_PERFORMANCE_RESULT.extras).toMatchObject({
      tensor_clock_ghz: 2.4000000953674316,
      burst_matmuls: 1024,
    });
    expect(MATMUL_BURST_MATMULS).toBe(1024);
    expect(
      MATMUL_MODES.map((mode) => [mode.key, mode.partitions, mode.row_tiles, mode.values_per_pe]),
    ).toEqual([
      ['bf16', 128, 1, 1],
      ['fp8_double_row', 128, 1, 2],
      ['mxfp8_full_array', 128, 1, 4],
      ['mxfp8_kp64_tiled', 64, 2, 4],
      ['mxfp8_kp64_untiled', 64, 1, 4],
      ['mxfp8_kp32_tiled', 32, 4, 4],
      ['mxfp8_kp32_untiled', 32, 1, 4],
    ]);
    expect(
      MATMUL_MODES.filter((mode) => mode.kernel_back_to_back === null).map((mode) => mode.key),
    ).toEqual(['mxfp8_kp64_tiled', 'mxfp8_kp64_untiled', 'mxfp8_kp32_tiled', 'mxfp8_kp32_untiled']);
    expect(MATMUL_PERFORMANCE_RESULT.metadata.method).toContain(
      '2 K M N FLOPs per initiation interval',
    );
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations).toHaveLength(7);
    expect(MATMUL_PERFORMANCE_RESULT.metadata.limitations[3]).toContain('MXFP4 has no N sweep');
  });
});

/** The points a chart draws for a metric: its rows that hold a value. */
const drawnPointCount = (chart: ReturnType<typeof matmulPageChart>, column = 'throughput_tflops') =>
  chart.series.reduce(
    (total, series) => total + series.rows.filter((row) => row[column] !== null).length,
    0,
  );

describe('the modes the page draws', () => {
  it('are every measured mode but the two untiled kernels', () => {
    expect(MATMUL_PAGE_MODES).toEqual([
      'bf16',
      'fp8_double_row',
      'mxfp8_full_array',
      'mxfp8_kp64_tiled',
      'mxfp8_kp32_tiled',
    ]);
    expect(
      MATMUL_MODES.map((mode) => mode.key).filter(
        (key) => !(MATMUL_PAGE_MODES as readonly string[]).includes(key),
      ),
    ).toEqual(['mxfp8_kp64_untiled', 'mxfp8_kp32_untiled']);
  });

  it('leave the untiled series out of the alternating chart and keep its other rows as they are', () => {
    const full = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('n', 'alternating'));
    const page = matmulPageChart(full);
    expect(page.series.map((series) => series.key)).toEqual([...MATMUL_PAGE_MODES]);
    expect(drawnPointCount(full)).toBe(87);
    expect(drawnPointCount(page)).toBe(61);
    for (const series of page.series)
      expect(series).toBe(full.series.find((entry) => entry.key === series.key)!);
    // Everything but the series is the chart's own: axes, metrics and the three peaks.
    expect({ ...page, series: full.series }).toEqual(full);
    expect(page.references.map((reference) => reference.value)).toEqual([
      78.6432, 157.2864, 314.5728,
    ]);
  });

  it('change nothing in the back-to-back chart, which has no row-tiling kernels', () => {
    const full = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('n', 'back-to-back'));
    const page = matmulPageChart(full);
    expect(page.series).toEqual(full.series);
    expect(drawnPointCount(page)).toBe(36);
  });

  it('keep the untiled series in the result the API serves', () => {
    const served = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('n', 'alternating'));
    expect(served.series.map((series) => series.key)).toEqual(MATMUL_MODES.map((mode) => mode.key));
    expect(MATMUL_HIGHLIGHTS.tiledIntervalRatio).toHaveLength(2);
  });
});
