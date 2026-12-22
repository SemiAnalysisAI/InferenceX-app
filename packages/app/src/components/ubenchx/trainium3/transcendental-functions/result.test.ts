import { describe, expect, it } from 'bun:test';

import {
  trainium3Chart,
  trainium3Number,
  trainium3Table,
  type Trainium3Chart,
  type Trainium3Row,
} from '../dataset';
import { TRANSCENDENTAL_FUNCTIONS_RESULT, activationAgreement, transcendentalFit } from './result';

const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const RESULTS = 'ubenchX/trn3_exp_bw/results';
const FDIMS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];
const ACTIVATIONS = ['silu', 'sigmoid', 'rsqrt', 'softplus', 'sqrt', 'tanh'];
const CLOCK_GHZ = 1.2000000476837158;

const fp32 = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, 'softmax-fp32');
const bf16 = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, 'softmax-bf16');
const activations = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, 'activations');
const CHARTS = [fp32, bf16, activations];

const rowAt = (chart: Trainium3Chart, kernel: string, fdim: number): Trainium3Row => {
  const row = chart.series
    .find((series) => series.key === kernel)!
    .rows.find((candidate) => candidate.fdim === fdim);
  if (!row) throw new Error(`${chart.id} has no ${kernel} at fdim ${fdim}`);
  return row;
};
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const intervals = (chart: Trainium3Chart, kernel: string, fdims = FDIMS) =>
  fdims.map((fdim) => value(rowAt(chart, kernel, fdim), 'interval_cycles'));
const widths = (chart: Trainium3Chart) =>
  chart.references.map((reference) => [reference.key, reference.metric, reference.value]);
const average = (values: number[]) => values.reduce((sum, entry) => sum + entry, 0) / values.length;
/** A fit as the upstream report tables print it: overhead, slope, elements per cycle, GB/s. */
const printed = (chartId: string, kernel: string) => {
  const fit = transcendentalFit(chartId, kernel);
  return [
    value(fit, 'overhead_cycles').toFixed(1),
    value(fit, 'slope_cycles_per_element').toFixed(3),
    value(fit, 'lane_elements_per_cycle').toFixed(3),
    value(fit, 'streaming_input_gbps').toFixed(0),
  ];
};

describe('Trainium3 transcendental-functions result', () => {
  it('pins both upstream result files by commit and sha256', () => {
    expect(TRANSCENDENTAL_FUNCTIONS_RESULT.test).toBe('transcendental-functions');
    expect(TRANSCENDENTAL_FUNCTIONS_RESULT.metadata.sources).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX',
        commit: COMMIT,
        path: `${RESULTS}/trn3_48xlarge_rev2_2026-11-06_act.csv`,
        sha256: '35bb283c708dab252e360d8f858516ccf0b1074d880d99e3e386058ceacd4ab6',
        url: `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${RESULTS}/trn3_48xlarge_rev2_2026-11-06_act.csv`,
      },
      {
        repository: 'SemiAnalysisAI/InferenceX',
        commit: COMMIT,
        path: `${RESULTS}/trn3n_48xlarge_rev2_2026-11-24_exp.csv`,
        sha256: 'f0d035251fc5d71245dd9b906ba17e105902b3cffb2d5e855ea37ab41d210674',
        url: `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${RESULTS}/trn3n_48xlarge_rev2_2026-11-24_exp.csv`,
      },
    ]);
  });

  it('holds three measured charts of two, three and six kernels at the ten fdim values', () => {
    expect(TRANSCENDENTAL_FUNCTIONS_RESULT.charts.map((chart) => chart.id)).toEqual([
      'softmax-fp32',
      'softmax-bf16',
      'activations',
      // Derived: the six activation functions as the one curve the page draws.
      'activations-mean',
    ]);
    expect(fp32.series.map((series) => series.key)).toEqual([
      'exp_vector_softmax',
      'exp_scalar_softmax',
    ]);
    expect(bf16.series.map((series) => series.key)).toEqual([
      'exp_vector_softmax',
      'exp_vector_softmax_bf16',
      'exp_scalar_softmax',
    ]);
    expect(activations.series.map((series) => series.key)).toEqual(
      ACTIVATIONS.map((name) => `act_${name}`),
    );
    for (const chart of CHARTS) {
      expect(chart.x).toEqual({ key: 'fdim', unit: 'elements per partition', scale: 'log' });
      expect(chart.metrics).toEqual([
        { key: 'throughput_elements_per_cycle', unit: 'elements/cycle' },
        { key: 'interval_cycles', unit: 'cycles' },
        { key: 'datapath_utilization_pct', unit: '%', derived: true },
      ]);
      for (const series of chart.series) expect(series.rows.map((row) => row.fdim)).toEqual(FDIMS);
    }
    expect(CHARTS.map((chart) => chart.series.flatMap((series) => series.rows).length)).toEqual([
      20, 30, 60,
    ]);
  });

  it('labels every series with its function, engine, NKI call, precisions and run', () => {
    expect(fp32.series.map((series) => series.dimensions)).toEqual([
      {
        function: 'softmax_exp',
        engine: 'vector',
        nki_call: 'nisa.exponential',
        input_dtype: 'fp32',
        output_dtype: 'bf16',
        instance: 'trn3.48xlarge',
        run_date: '2026-11-06',
      },
      {
        function: 'softmax_exp',
        engine: 'scalar',
        nki_call: 'nisa.activation(nl.exp)',
        input_dtype: 'fp32',
        output_dtype: 'bf16',
        instance: 'trn3.48xlarge',
        run_date: '2026-11-06',
      },
    ]);
    expect(bf16.series[1].dimensions).toEqual({
      function: 'softmax_exp',
      engine: 'vector',
      nki_call: 'nisa.exponential',
      input_dtype: 'bf16',
      output_dtype: 'bf16',
      instance: 'trn3n.48xlarge',
      run_date: '2026-11-24',
    });
    for (const series of bf16.series)
      expect(series.dimensions).toMatchObject({
        instance: 'trn3n.48xlarge',
        run_date: '2026-11-24',
      });
    // silu writes bf16; the other five activation functions write fp32 (kernels.py:159-164).
    expect(
      activations.series.map((series) => [
        series.dimensions.function,
        series.dimensions.nki_call,
        series.dimensions.engine,
        series.dimensions.input_dtype,
        series.dimensions.output_dtype,
      ]),
    ).toEqual(
      ACTIVATIONS.map((name) => [
        name,
        `nisa.activation(nl.${name})`,
        'scalar',
        'fp32',
        name === 'silu' ? 'bf16' : 'fp32',
      ]),
    );
  });

  // 128 x median(elem_per_cycle) and median(II_cycles) over the three profiled executions of each
  // (kernel, fdim) in the upstream CSVs (plot.py:45, 47).
  it.each([
    [fp32, 'exp_vector_softmax', 8, 18.26276078057924, 56.070383459708324],
    [fp32, 'exp_vector_softmax', 256, 214.027987419257, 153.1014723593655],
    [fp32, 'exp_vector_softmax', 4096, 252.9005844676332, 2073.0992026121617],
    [fp32, 'exp_scalar_softmax', 8, 32.917042432567406, 31.10850563496788],
    [fp32, 'exp_scalar_softmax', 256, 117.4018722707478, 279.10968851017697],
    [fp32, 'exp_scalar_softmax', 4096, 127.28205043023452, 4119.1039759951955],
    [bf16, 'exp_vector_softmax_bf16', 8, 18.261996680299728, 56.072729500857264],
    [bf16, 'exp_vector_softmax_bf16', 256, 399.1187279789401, 82.10088302779175],
    [bf16, 'exp_vector_softmax_bf16', 4096, 499.27447441336, 1050.0997484720815],
    [bf16, 'exp_vector_softmax', 256, 215.43595769109868, 152.10088580934183],
    [bf16, 'exp_vector_softmax', 4096, 253.02284975093397, 2072.0974430415636],
    [bf16, 'exp_scalar_softmax', 256, 117.40236568031438, 279.1085154896025],
    [bf16, 'exp_scalar_softmax', 4096, 127.28208667707544, 4119.10280297462],
    [activations, 'act_silu', 8, 34.009660484326304, 30.109092105518688],
    [activations, 'act_silu', 256, 117.82426310051122, 278.1091019601533],
    [activations, 'act_sigmoid', 64, 95.13642735016417, 86.10792131018428],
    [activations, 'act_sigmoid', 4096, 127.31297648907179, 4118.103389445172],
    [activations, 'act_tanh', 4096, 127.31301275352882, 4118.102216424597],
  ] as const)(
    'reproduces the medians of $0.id %s at fdim %i',
    (chart, kernel, fdim, rate, cycles) => {
      const row = rowAt(chart, kernel, fdim);
      expect(row.throughput_elements_per_cycle).toBe(rate);
      expect(row.interval_cycles).toBe(cycles);
    },
  );

  it('carries the supporting columns of a point', () => {
    expect(rowAt(fp32, 'exp_vector_softmax', 256)).toMatchObject({
      fdim: 256,
      partitions: 128,
      tile_elements: 32768,
      input_bytes: 131072,
      output_bytes: 65536,
      interval_ns: 127.58455522971651,
      interval_min_cycles: 153.1014723593655,
      interval_max_cycles: 153.1014723593655,
      datapath_width_elements_per_cycle: 256,
      input_gbps: 1027.3343804350325,
      duration_ns: 228,
      clock_ghz: CLOCK_GHZ,
      executions: 3,
      extra_instructions: 0,
    });
    // A bf16 source tile holds the same elements in half the bytes.
    expect(rowAt(bf16, 'exp_vector_softmax_bf16', 256)).toMatchObject({
      tile_elements: 32768,
      input_bytes: 65536,
      output_bytes: 65536,
      datapath_width_elements_per_cycle: 512,
      input_gbps: 957.8849852123844,
      duration_ns: 177.5,
    });
    // silu writes bf16, sigmoid fp32, from the same fp32 tile.
    expect(rowAt(activations, 'act_silu', 4096)).toMatchObject({
      input_bytes: 2097152,
      output_bytes: 1048576,
    });
    expect(rowAt(activations, 'act_sigmoid', 4096)).toMatchObject({
      input_bytes: 2097152,
      output_bytes: 2097152,
    });
    expect(rowAt(fp32, 'exp_scalar_softmax', 64)).toMatchObject({
      interval_min_cycles: 87.10850786020795,
      interval_max_cycles: 87.10968088078242,
    });
  });

  it('has a complete, unflagged measurement at every point', () => {
    for (const chart of CHARTS)
      for (const series of chart.series)
        for (const row of series.rows) {
          for (const cell of Object.values(row)) {
            expect(cell).not.toBeNull();
            if (typeof cell === 'number') expect(Number.isFinite(cell)).toBe(true);
          }
          expect(row).toMatchObject({ partitions: 128, executions: 3, clock_ghz: CLOCK_GHZ });
          // The three executions differ by at most 0.023 cycles, and the median lies between them.
          const spread = value(row, 'interval_max_cycles') - value(row, 'interval_min_cycles');
          expect(spread).toBeGreaterThanOrEqual(0);
          expect(spread).toBeLessThan(0.023);
          expect(value(row, 'interval_cycles')).toBeGreaterThanOrEqual(
            value(row, 'interval_min_cycles'),
          );
          expect(value(row, 'interval_cycles')).toBeLessThanOrEqual(
            value(row, 'interval_max_cycles'),
          );
          // The ScalarE bursts hold one extra ScalarE instruction, the VectorE bursts none.
          expect(row.extra_instructions).toBe(series.dimensions.engine === 'scalar' ? 1 : 0);
        }
  });

  it('converts time to cycles at the 1.2 GHz engine clock and counts all 128 partitions', () => {
    for (const chart of CHARTS)
      for (const series of chart.series)
        for (const row of series.rows) {
          const cycles = value(row, 'interval_ns') * value(row, 'clock_ghz');
          expect(value(row, 'interval_cycles')).toBeCloseTo(cycles, 9);
          expect(value(row, 'throughput_elements_per_cycle')).toBeCloseTo(
            value(row, 'tile_elements') / cycles,
            9,
          );
          expect(value(row, 'tile_elements')).toBe(128 * value(row, 'fdim'));
          expect(value(row, 'input_gbps')).toBeCloseTo(
            value(row, 'input_bytes') / value(row, 'interval_ns'),
            9,
          );
        }
  });

  it('references each engine’s data-path width as a model, largest first', () => {
    expect(widths(fp32)).toEqual([
      ['vector_fp32_width', 'throughput_elements_per_cycle', 256],
      ['scalar_fp32_width', 'throughput_elements_per_cycle', 128],
    ]);
    expect(widths(bf16)).toEqual([
      ['vector_bf16_width', 'throughput_elements_per_cycle', 512],
      ['vector_fp32_width', 'throughput_elements_per_cycle', 256],
      ['scalar_fp32_width', 'throughput_elements_per_cycle', 128],
    ]);
    expect(widths(activations)).toEqual([
      ['scalar_fp32_width', 'throughput_elements_per_cycle', 128],
    ]);
    for (const chart of CHARTS) {
      for (const reference of chart.references)
        expect(reference.source).toStartWith('Model, not a measurement');
      for (const series of chart.series) {
        const key = `${series.dimensions.engine}_${series.dimensions.input_dtype}_width`;
        const width = chart.references.find((reference) => reference.key === key)!.value;
        for (const row of series.rows) {
          expect(row.datapath_width_elements_per_cycle).toBe(width);
          expect(value(row, 'throughput_elements_per_cycle')).toBeLessThan(width);
        }
      }
    }
  });

  it('derives the share of the data-path width and the per-partition rate', () => {
    expect(value(rowAt(fp32, 'exp_vector_softmax', 256), 'datapath_utilization_pct')).toBeCloseTo(
      83.6047,
      4,
    );
    expect(value(rowAt(fp32, 'exp_scalar_softmax', 256), 'datapath_utilization_pct')).toBeCloseTo(
      91.7202,
      4,
    );
    expect(value(rowAt(bf16, 'exp_vector_softmax', 512), 'datapath_utilization_pct')).toBeCloseTo(
      91.396,
      4,
    );
    expect(
      value(rowAt(bf16, 'exp_vector_softmax_bf16', 256), 'datapath_utilization_pct'),
    ).toBeCloseTo(77.9529, 4);
    expect(
      value(rowAt(bf16, 'exp_vector_softmax_bf16', 1024), 'datapath_utilization_pct'),
    ).toBeCloseTo(90.7477, 4);
    expect(value(rowAt(activations, 'act_silu', 256), 'datapath_utilization_pct')).toBeCloseTo(
      92.0502,
      4,
    );
    // The upstream CSV's median elem_per_cycle, which is per partition (parse.py:53).
    expect(rowAt(fp32, 'exp_vector_softmax', 256).lane_elements_per_cycle).toBe(1.6720936517129452);
    expect(rowAt(bf16, 'exp_vector_softmax_bf16', 4096).lane_elements_per_cycle).toBe(
      3.900581831354375,
    );
    expect(rowAt(activations, 'act_sigmoid', 4096).lane_elements_per_cycle).toBe(
      0.9946326288208733,
    );
    for (const chart of CHARTS)
      for (const series of chart.series)
        for (const row of series.rows) {
          expect(value(row, 'datapath_utilization_pct')).toBeCloseTo(
            (value(row, 'throughput_elements_per_cycle') /
              value(row, 'datapath_width_elements_per_cycle')) *
              100,
            12,
          );
          expect(value(row, 'datapath_utilization_pct')).toBeLessThan(100);
        }
  });

  it('fits interval = overhead + fdim x slope over the sizes the upstream reports use', () => {
    const fits = trainium3Table(TRANSCENDENTAL_FUNCTIONS_RESULT, 'linear-fits').rows;
    expect(fits.map((fit) => [fit.chart, fit.series, fit.fit_min_fdim, fit.fit_points])).toEqual([
      ['softmax-fp32', 'exp_vector_softmax', 256, 5],
      ['softmax-fp32', 'exp_scalar_softmax', 256, 5],
      ['softmax-bf16', 'exp_vector_softmax', 512, 4],
      ['softmax-bf16', 'exp_vector_softmax_bf16', 512, 4],
      ['softmax-bf16', 'exp_scalar_softmax', 512, 4],
      ...ACTIVATIONS.map((name) => ['activations', `act_${name}`, 256, 5]),
    ]);
    // An independent least-squares fit of the result's own medians.
    for (const fit of fits) {
      const chart = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, fit.chart as string);
      const x = FDIMS.filter((fdim) => fdim >= value(fit, 'fit_min_fdim'));
      const y = intervals(chart, fit.series as string, x);
      const meanX = x.reduce((sum, entry) => sum + entry, 0) / x.length;
      const meanY = y.reduce((sum, entry) => sum + entry, 0) / y.length;
      const slope =
        x.reduce((sum, entry, index) => sum + (entry - meanX) * (y[index] - meanY), 0) /
        x.reduce((sum, entry) => sum + (entry - meanX) ** 2, 0);
      expect(value(fit, 'slope_cycles_per_element')).toBeCloseTo(slope, 12);
      expect(value(fit, 'overhead_cycles')).toBeCloseTo(meanY - slope * meanX, 9);
      expect(value(fit, 'lane_elements_per_cycle')).toBeCloseTo(1 / slope, 9);
      expect(value(fit, 'max_abs_error_cycles')).toBeLessThan(0.001);
    }
    // The fit tables of the two upstream reports, at their printed precision.
    expect(printed('softmax-fp32', 'exp_vector_softmax')).toEqual([
      '25.1',
      '0.500',
      '2.000',
      '1229',
    ]);
    expect(printed('softmax-fp32', 'exp_scalar_softmax')).toEqual([
      '23.1',
      '1.000',
      '1.000',
      '614',
    ]);
    expect(printed('softmax-bf16', 'exp_vector_softmax')).toEqual([
      '24.1',
      '0.500',
      '2.000',
      '1229',
    ]);
    expect(printed('softmax-bf16', 'exp_vector_softmax_bf16')).toEqual([
      '26.1',
      '0.250',
      '4.000',
      '1229',
    ]);
    expect(printed('softmax-bf16', 'exp_scalar_softmax')).toEqual([
      '23.1',
      '1.000',
      '1.000',
      '614',
    ]);
    for (const name of ACTIVATIONS)
      expect(printed('activations', `act_${name}`)).toEqual(['22.1', '1.000', '1.000', '614']);
    expect(() => transcendentalFit('softmax-fp32', 'exp_vector_softmax_bf16')).toThrow(
      'No linear fit',
    );
  });

  it('derives the fitted interval, the residual and the extrapolation flag of every point', () => {
    for (const chart of CHARTS)
      for (const series of chart.series) {
        const fit = transcendentalFit(chart.id, series.key);
        for (const row of series.rows) {
          const fitted =
            value(fit, 'overhead_cycles') +
            value(fit, 'slope_cycles_per_element') * value(row, 'fdim');
          expect(row.fit_interval_cycles).toBe(fitted);
          expect(row.fit_residual_cycles).toBe(value(row, 'interval_cycles') - fitted);
          expect(row.fit_extrapolated).toBe(value(row, 'fdim') < value(fit, 'fit_min_fdim'));
        }
      }
    expect(value(rowAt(fp32, 'exp_vector_softmax', 256), 'fit_interval_cycles')).toBeCloseTo(
      153.1022,
      4,
    );
    expect(rowAt(fp32, 'exp_vector_softmax', 256).fit_extrapolated).toBe(false);
    expect(rowAt(fp32, 'exp_vector_softmax', 128).fit_extrapolated).toBe(true);
    expect(rowAt(bf16, 'exp_vector_softmax', 256).fit_extrapolated).toBe(true);
    expect(rowAt(bf16, 'exp_vector_softmax', 512).fit_extrapolated).toBe(false);
  });

  it('shows a floor of about 56 cycles on VectorE and no floor on ScalarE', () => {
    // VectorE: flat up to fdim 64 with fp32 input and up to fdim 128 with bf16 input, then rising.
    for (const cycles of [
      ...intervals(fp32, 'exp_vector_softmax', [8, 16, 32, 64]),
      ...intervals(bf16, 'exp_vector_softmax', [8, 16, 32, 64]),
      ...intervals(bf16, 'exp_vector_softmax_bf16', [8, 16, 32, 64, 128]),
    ]) {
      expect(cycles).toBeGreaterThan(55.8);
      expect(cycles).toBeLessThan(56.1);
    }
    expect(value(rowAt(fp32, 'exp_vector_softmax', 128), 'interval_cycles')).toBeCloseTo(
      80.1021,
      4,
    );
    expect(value(rowAt(bf16, 'exp_vector_softmax_bf16', 256), 'interval_cycles')).toBeCloseTo(
      82.1009,
      4,
    );
    // Against the linear model the floor is 27 cycles of excess at fdim 8.
    expect(value(rowAt(fp32, 'exp_vector_softmax', 8), 'fit_residual_cycles')).toBeCloseTo(
      26.968,
      3,
    );
    expect(value(rowAt(bf16, 'exp_vector_softmax_bf16', 8), 'fit_residual_cycles')).toBeCloseTo(
      27.9717,
      3,
    );
    // ScalarE: every size sits on the line fdim + overhead, down to fdim 8, and each doubling of
    // fdim from 8 to 16 to 32 adds 8 and 16 cycles, so nothing saturates at fdim 16.
    const scalar = [
      [fp32, 'exp_scalar_softmax'],
      [bf16, 'exp_scalar_softmax'],
      ...ACTIVATIONS.map((name) => [activations, `act_${name}`] as const),
    ] as const;
    for (const [chart, kernel] of scalar) {
      for (const fdim of FDIMS)
        expect(Math.abs(value(rowAt(chart, kernel, fdim), 'fit_residual_cycles'))).toBeLessThan(
          0.002,
        );
      const [at8, at16, at32] = intervals(chart, kernel, [8, 16, 32]);
      expect(at16 - at8).toBeCloseTo(8, 2);
      expect(at32 - at16).toBeCloseTo(16, 2);
    }
    expect(
      intervals(fp32, 'exp_scalar_softmax', [8, 16, 32]).map((cycles) => cycles.toFixed(1)),
    ).toEqual(['31.1', '39.1', '55.1']);
  });

  it('repeats the fp32 kernels on the second instance within one cycle', () => {
    for (const fdim of FDIMS) {
      const scalar =
        value(rowAt(bf16, 'exp_scalar_softmax', fdim), 'interval_cycles') -
        value(rowAt(fp32, 'exp_scalar_softmax', fdim), 'interval_cycles');
      expect(Math.abs(scalar)).toBeLessThan(0.003);
      const vector =
        value(rowAt(bf16, 'exp_vector_softmax', fdim), 'interval_cycles') -
        value(rowAt(fp32, 'exp_vector_softmax', fdim), 'interval_cycles');
      // One cycle faster on the trn3n.48xlarge from fdim 256, the same below.
      if (fdim >= 256) expect(vector).toBeCloseTo(-1, 2);
      else expect(Math.abs(vector)).toBeLessThan(0.02);
    }
  });

  it('finds the six activation functions within 0.002 cycles of one another', () => {
    const agreement = trainium3Table(TRANSCENDENTAL_FUNCTIONS_RESULT, 'activation-agreement').rows;
    expect(agreement.map((row) => row.fdim)).toEqual(FDIMS);
    for (const row of agreement) {
      const fdim = value(row, 'fdim');
      const rates = activations.series.map((series) =>
        value(rowAt(activations, series.key, fdim), 'throughput_elements_per_cycle'),
      );
      const cycles = activations.series.map((series) =>
        value(rowAt(activations, series.key, fdim), 'interval_cycles'),
      );
      expect(row.functions).toBe(6);
      expect(row.throughput_lowest_elements_per_cycle).toBe(Math.min(...rates));
      expect(row.throughput_highest_elements_per_cycle).toBe(Math.max(...rates));
      expect(value(row, 'throughput_mean_elements_per_cycle')).toBeCloseTo(
        rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
        12,
      );
      expect(row.throughput_relative_spread).toBe(Math.max(...rates) / Math.min(...rates) - 1);
      expect(row.interval_spread_cycles).toBe(Math.max(...cycles) - Math.min(...cycles));
      expect(value(row, 'interval_spread_cycles')).toBeLessThan(0.002);
      // Upstream refuses to draw one line above a relative spread of 1e-3 (plot_act.py:31).
      expect(value(row, 'throughput_relative_spread')).toBeLessThan(1e-3);
    }
    // The single line upstream draws: the mean of the six at each fdim (plot_act.py:33).
    expect(activationAgreement(16)).toMatchObject({
      throughput_mean_elements_per_cycle: 53.741007284538085,
      throughput_lowest_elements_per_cycle: 53.740455879813325,
      throughput_highest_elements_per_cycle: 53.7421100939876,
    });
    expect(value(activationAgreement(16), 'throughput_relative_spread')).toBeCloseTo(3.078e-5, 8);
    expect(activationAgreement(256).interval_spread_cycles).toBe(0);
    expect(() => activationAgreement(24)).toThrow('No activation agreement at fdim 24');
  });

  it('derives one activation curve as the mean of the six functions at every fdim', () => {
    const mean = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, 'activations-mean');
    expect(mean.x).toEqual(activations.x);
    expect(mean.metrics).toEqual([
      { key: 'throughput_elements_per_cycle', unit: 'elements/cycle', derived: true },
      { key: 'interval_cycles', unit: 'cycles', derived: true },
      { key: 'datapath_utilization_pct', unit: '%', derived: true },
    ]);
    expect(widths(mean)).toEqual(widths(activations));
    expect(mean.series).toHaveLength(1);
    const [series] = mean.series;
    expect(series.key).toBe('act_mean');
    expect(series.dimensions).toEqual({
      function: 'activation_mean',
      engine: 'scalar',
      input_dtype: 'fp32',
      instance: 'trn3.48xlarge',
      run_date: '2026-11-06',
    });
    expect(mean.dimensions).toEqual(
      Object.entries(series.dimensions).map(([key, entry]) => ({ key, values: [entry] })),
    );
    expect(series.rows.map((row) => row.fdim)).toEqual(FDIMS);

    for (const row of series.rows) {
      const fdim = row.fdim as number;
      const six = ACTIVATIONS.map((name) => rowAt(activations, `act_${name}`, fdim));
      const column = (key: string) => six.map((entry) => value(entry, key));
      expect(row.functions).toBe(6);
      // The mean of the six medians, as upstream's activation plot draws it.
      expect(row.throughput_elements_per_cycle).toBe(
        average(column('throughput_elements_per_cycle')),
      );
      expect(row.interval_cycles).toBe(average(column('interval_cycles')));
      expect(row.interval_ns).toBe(average(column('interval_ns')));
      expect(row.input_gbps).toBe(average(column('input_gbps')));
      // The spread over the six stays on the row.
      expect(row.interval_lowest_cycles).toBe(Math.min(...column('interval_cycles')));
      expect(row.interval_highest_cycles).toBe(Math.max(...column('interval_cycles')));
      expect(row.throughput_lowest_elements_per_cycle).toBe(
        Math.min(...column('throughput_elements_per_cycle')),
      );
      expect(row.throughput_highest_elements_per_cycle).toBe(
        Math.max(...column('throughput_elements_per_cycle')),
      );
      expect(value(row, 'interval_highest_cycles') - value(row, 'interval_lowest_cycles')).toBe(
        value(activationAgreement(fdim), 'interval_spread_cycles'),
      );
      // What the six share is carried unchanged.
      for (const key of [
        'partitions',
        'tile_elements',
        'input_bytes',
        'datapath_width_elements_per_cycle',
        'clock_ghz',
        'executions',
      ])
        expect(new Set([...column(key), value(row, key)]).size).toBe(1);
      expect(row.datapath_utilization_pct).toBe(
        (value(row, 'throughput_elements_per_cycle') / 128) * 100,
      );
      expect(row.lane_elements_per_cycle).toBe(value(row, 'throughput_elements_per_cycle') / 128);
    }

    const first = series.rows[0];
    expect(first.interval_cycles).toBe(30.109092105518688);
    expect(first.throughput_elements_per_cycle).toBe(34.009660484326304);
    expect(first.datapath_utilization_pct).toBe(26.570047253379926);
    const last = series.rows[9];
    expect(last.interval_cycles).toBe(4118.1028029348845);
    expect(last.interval_lowest_cycles).toBe(4118.102216424597);
    expect(last.interval_highest_cycles).toBe(4118.103389445172);
    expect(last.throughput_elements_per_cycle).toBe(127.31299462130029);
    expect(last.datapath_utilization_pct).toBe(99.46327704789086);
  });

  it('says what was not measured and that the references are a model', () => {
    const limitations = TRANSCENDENTAL_FUNCTIONS_RESULT.metadata.limitations.join(' ');
    expect(limitations).toContain('not measurements');
    expect(limitations).toContain('gelu');
    expect(limitations).toContain('GpSimd');
    expect(limitations).toContain('ScalarE shows no latency floor');
    expect(TRANSCENDENTAL_FUNCTIONS_RESULT.metadata.run.clock).toContain('1.2 GHz');
    expect(TRANSCENDENTAL_FUNCTIONS_RESULT.metadata.method).toContain(
      'interval_ns times clock_ghz',
    );
    // No series is a gelu or a GpSimd measurement.
    for (const chart of CHARTS)
      for (const series of chart.series) {
        expect(series.dimensions.function).not.toBe('gelu');
        expect(['vector', 'scalar']).toContain(series.dimensions.engine);
      }
  });
});
