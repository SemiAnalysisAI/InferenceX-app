import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import {
  POWER_CLOCK_CEILING_REF_PCT,
  POWER_CLOCK_GHZ,
  POWER_CLOCKS,
  POWER_COLUMNS,
  POWER_PRECISIONS,
  POWER_REFERENCE_CLOCK_GHZ,
  POWER_RUNS,
  POWER_SCOPES,
  POWER_THROTTLING_RESULT,
  powerPercentages,
  powerRun,
  powerRunKey,
  type PowerClock,
  type PowerPrecision,
  type PowerScope,
} from './result';
import {
  POWER_LEVEL_SETTLED_FROM_S,
  POWER_SAMPLE_INTERVAL_S,
  POWER_THROTTLING_FULL_RESULT,
  POWER_THROTTLING_TIMELINES,
} from './timelines';

const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const DIRECTORY = 'ubenchX/full_chip_matmul/results';
const PREFIX = 'trn3n_48xlarge_rev2_2026-11-24_full_chip';
const SOURCES = [
  ['_cores.csv', 'c7a32e4642e3a8e7c4df6a38baf341966257fbc259e257d06a7a60d3ca59bd07'],
  ['_probes.csv', '20c263968693ea0cc4ec4d4a817e4af20f56a5d5ad02bbe9042503c8c2369c84'],
  ['_throttle.csv.gz', 'b0b6040840a196ddec3d3054d048379ec5b32e7cb9148d6a83ed8ca97bdd623f'],
  ['_mxfp4_cores.csv', '4b0df7c23a1f4f78da155c82ef97ba696e654df111f58505f59d17ce5ec0f435'],
  ['_mxfp4_probes.csv', '30de5233da9eccc94c64b36964fd363bf3b77f171eeab9a84511838d3ecd5d8c'],
  ['_mxfp4_throttle.csv.gz', '952558b0a8e2184aea35ad4aa5a8b24136abead1f6ec82ca6f327731decad5e5'],
].map(([suffix, sha256]) => {
  const path = `${DIRECTORY}/${PREFIX}${suffix}`;
  return {
    repository: 'SemiAnalysisAI/InferenceX',
    commit: COMMIT,
    path,
    sha256,
    url: `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${path}`,
  };
});

const overview = trainium3Chart(POWER_THROTTLING_RESULT, 'overview');
const timeline = trainium3Chart(POWER_THROTTLING_TIMELINES, 'timeline');

const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const run = (precision: PowerPrecision, scope: PowerScope, clock: PowerClock) =>
  powerRun(powerRunKey(precision, scope, clock));
const samples = (key: string): readonly Trainium3Row[] =>
  timeline.series.find((series) => series.key === key)!.rows;
const mean = (rows: readonly Trainium3Row[], column: string) =>
  rows.reduce((sum, row) => sum + value(row, column), 0) / rows.length;

const scaling = (precision: PowerPrecision, clock: PowerClock) =>
  value(run(precision, 'eight-neuroncores', clock).row, 'scaling_vs_one_neuroncore_pct');

const ONE = 'one-neuroncore';
const EIGHT = 'eight-neuroncores';

/**
 * Every bar, recomputed from the six source files by a script that shares no code with the
 * generator: utilization of the peak at the run's clock and at 2.4 GHz, the allowed rate, the
 * host-timed TFLOP/s and its utilization (report.py:52-57).
 */
const EXPECTED: readonly [
  PowerPrecision,
  PowerClock,
  PowerScope,
  number,
  number,
  number,
  number,
  number,
][] = [
  ['bf16', '2400mhz', ONE, 97.7272, 97.7271, 99.2157, 76.856, 97.727],
  ['bf16', '2400mhz', EIGHT, 97.7243, 97.7241, 99.2157, 613.969, 97.588],
  ['fp8-double-row', '2400mhz', ONE, 97.7325, 97.7322, 99.2157, 153.72, 97.733],
  ['fp8-double-row', '2400mhz', EIGHT, 90.0348, 90.0346, 91.4118, 1127.541, 89.609],
  ['mxfp8', '2400mhz', ONE, 94.4418, 94.4416, 99.2157, 297.084, 94.44],
  ['mxfp8', '2400mhz', EIGHT, 68.6347, 68.6345, 73.9395, 1727.754, 68.655],
  ['mxfp4', '2400mhz', ONE, 97.6839, 97.6835, 99.2157, 307.287, 97.684],
  ['mxfp4', '2400mhz', EIGHT, 86.1485, 86.1482, 87.5006, 2159.109, 85.795],
  ['bf16', '2000mhz', ONE, 97.7484, 81.457, 99.2157, 64.06, 97.748],
  ['bf16', '2000mhz', EIGHT, 97.7437, 81.4528, 99.2157, 512.448, 97.742],
  ['fp8-double-row', '2000mhz', ONE, 97.7676, 81.4726, 99.2157, 128.146, 97.768],
  ['fp8-double-row', '2000mhz', EIGHT, 97.7589, 81.4655, 99.2157, 1025.051, 97.756],
  ['mxfp8', '2000mhz', ONE, 94.7401, 78.9498, 99.2157, 248.353, 94.739],
  ['mxfp8', '2000mhz', EIGHT, 84.5455, 70.4544, 91.2843, 1766.924, 84.254],
  ['mxfp4', '2000mhz', ONE, 97.6873, 81.4058, 99.2157, 256.081, 97.687],
  ['mxfp4', '2000mhz', EIGHT, 97.6874, 81.4059, 99.2157, 2048.616, 97.686],
];

describe('Trainium3 power throttling result', () => {
  it('pins the six upstream result files by commit and sha256', () => {
    expect(POWER_THROTTLING_RESULT.test).toBe('power-throttling');
    expect(POWER_THROTTLING_RESULT.metadata.sources).toEqual(SOURCES);
    // The timelines read the four sample and window files, not the two probe summaries.
    expect(POWER_THROTTLING_TIMELINES.test).toBe('power-throttling');
    expect(POWER_THROTTLING_TIMELINES.metadata.sources).toEqual(
      SOURCES.filter((source) => !source.path.endsWith('_probes.csv')),
    );
  });

  it('holds sixteen runs: four precisions for each scope and clock', () => {
    expect(overview.series.map((series) => series.key)).toEqual([
      'one-neuroncore_2400mhz',
      'one-neuroncore_2000mhz',
      'eight-neuroncores_2400mhz',
      'eight-neuroncores_2000mhz',
    ]);
    for (const series of overview.series) {
      expect(series.key).toBe(`${series.dimensions.scope}_${series.dimensions.clock}`);
      expect(series.rows.map((row) => row.precision)).toEqual([...POWER_PRECISIONS]);
      expect(series.rows.map((row) => row.precision_index)).toEqual([0, 1, 2, 3]);
      for (const row of series.rows) expect(row.run).toBe(`${String(row.precision)}_${series.key}`);
    }
    expect(overview.x).toEqual({ key: 'precision_index', unit: '', scale: 'linear' });
    expect(overview.dimensions).toEqual([
      { key: 'scope', values: [...POWER_SCOPES] },
      { key: 'clock', values: [...POWER_CLOCKS] },
    ]);
    expect(overview.metrics).toEqual([
      { key: 'duty', unit: 'fraction' },
      { key: 'level_255', unit: 'of 255' },
      { key: 'te_clock_ghz', unit: 'GHz' },
      { key: 'host_tflops', unit: 'TFLOP/s' },
      { key: 'utilization_pct', unit: '%', derived: true },
      { key: 'allowed_pct', unit: '%', derived: true },
      { key: 'utilization_ref_pct', unit: '%', derived: true },
      { key: 'allowed_ref_pct', unit: '%', derived: true },
      { key: 'host_utilization_pct', unit: '%', derived: true },
    ]);
    expect(POWER_RUNS).toHaveLength(16);
    expect(new Set(POWER_RUNS.map((entry) => entry.key)).size).toBe(16);
    // Bar order: precision, then clock, then scope.
    expect(POWER_RUNS.slice(0, 5).map((entry) => entry.key)).toEqual([
      'bf16_one-neuroncore_2400mhz',
      'bf16_eight-neuroncores_2400mhz',
      'bf16_one-neuroncore_2000mhz',
      'bf16_eight-neuroncores_2000mhz',
      'fp8-double-row_one-neuroncore_2400mhz',
    ]);
    expect(() => powerRun('mxfp8_eight-neuroncores_2200mhz')).toThrow('no run');
  });

  it('keeps the measured values of the article’s MXFP8 run exactly', () => {
    expect(run('mxfp8', EIGHT, '2400mhz').row).toMatchObject({
      run: 'mxfp8_eight-neuroncores_2400mhz',
      kernel: 'mm_mx',
      profile: 'as_found',
      k: 512,
      m: 128,
      n: 512,
      neuroncores: 8,
      duty: 0.6863465753205128,
      level_255: 188.54567307692307,
      samples: 156,
      window_from_s: 90,
      window_to_s: 168,
      run_s: 180,
      te_clock_ghz: 2.399993263888889,
      host_tflops: 1727.754,
      one_neuroncore_host_tflops: 297.084,
    });
    expect(run('mxfp8', ONE, '2400mhz').row).toMatchObject({
      neuroncores: 1,
      duty: 0.9444176333333333,
      level_255: 253,
      samples: 90,
      window_from_s: 3,
      window_to_s: 48,
      run_s: 60,
      te_clock_ghz: 2.3999966875,
      host_tflops: 297.084,
    });
    expect(run('mxfp4', EIGHT, '2400mhz').row.profile).toBe('2.4ghz_tpb_1.2ghz_soc');
    expect(run('mxfp8', EIGHT, '2000mhz').row.profile).toBe('2.0ghz_tpb_1.2ghz_soc');
    expect(run('bf16', EIGHT, '2400mhz').row).toMatchObject({ kernel: 'mm_bf16', k: 128 });
    expect(run('fp8-double-row', EIGHT, '2400mhz').row).toMatchObject({
      kernel: 'mm_fp8dr',
      k: 256,
    });
    expect(run('mxfp4', EIGHT, '2000mhz').row).toMatchObject({ kernel: 'mm_mxfp4', k: 512 });
  });

  it.each(EXPECTED)(
    'reproduces %s at %s with %s',
    (precision, clock, scope, own, reference, allowed, hostTflops, hostUtilization) => {
      const { row } = run(precision, scope, clock);
      expect(value(row, 'utilization_pct')).toBeCloseTo(own, 4);
      expect(value(row, 'utilization_ref_pct')).toBeCloseTo(reference, 4);
      expect(value(row, 'allowed_pct')).toBeCloseTo(allowed, 4);
      expect(value(row, 'host_tflops')).toBeCloseTo(hostTflops, 3);
      expect(value(row, 'host_utilization_pct')).toBeCloseTo(hostUtilization, 3);
    },
  );

  it('derives every percentage from the duty, the level and the measured clock', () => {
    expect(overview.references).toEqual([
      {
        key: 'tensor_engine_peak',
        metric: 'duty',
        value: 1,
        source:
          'TensorE peak: 2 K M FLOPs in every clock cycle on every NeuronCore (modes.py:11-13); a model, not a measurement',
      },
      {
        key: 'full_rate',
        metric: 'level_255',
        value: 255,
        source: 'sysfs ham_throttle level at full rate (README.md:350-351)',
      },
      {
        key: 'reference_clock',
        metric: 'te_clock_ghz',
        value: 2.4,
        source:
          'the TensorE clock whose peak is 100% in the published figure (plot_mfu.py --ref-clock-ghz 2.4)',
      },
    ]);
    expect(POWER_REFERENCE_CLOCK_GHZ).toBe(2.4);
    expect(powerPercentages(0.5, 127.5, 2)).toEqual({
      utilization_pct: 50,
      allowed_pct: 50,
      utilization_ref_pct: (50 * 2) / 2.4,
      allowed_ref_pct: (50 * 2) / 2.4,
    });
    for (const { row } of POWER_RUNS) {
      const share = value(row, 'te_clock_ghz') / 2.4;
      expect(value(row, 'utilization_pct')).toBe(value(row, 'duty') * 100);
      expect(value(row, 'allowed_pct')).toBe((value(row, 'level_255') / 255) * 100);
      expect(value(row, 'utilization_ref_pct')).toBe(value(row, 'utilization_pct') * share);
      expect(value(row, 'allowed_ref_pct')).toBe(value(row, 'allowed_pct') * share);
      // The peak of modes.py:11-13 at the clock to 0.01 GHz, as report.py prints it.
      expect(value(row, 'clock_ghz')).toBe(Math.round(value(row, 'te_clock_ghz') * 100) / 100);
      expect(value(row, 'peak_tflops')).toBe(
        (value(row, 'neuroncores') * 2 * value(row, 'k') * 128 * value(row, 'clock_ghz')) / 1e3,
      );
      expect(value(row, 'host_utilization_pct')).toBe(
        (value(row, 'host_tflops') / value(row, 'peak_tflops')) * 100,
      );
    }
    expect(run('mxfp8', EIGHT, '2400mhz').row).toMatchObject({
      clock_ghz: 2.4,
      peak_tflops: 2516.5824,
      utilization_pct: 68.63465753205128,
      allowed_pct: 73.93947963800905,
      utilization_ref_pct: 68.63446489426828,
      allowed_ref_pct: 73.93927211111307,
      host_utilization_pct: 68.65477561950684,
    });
    expect(run('bf16', ONE, '2000mhz').row).toMatchObject({ clock_ghz: 2, peak_tflops: 65.536 });
    expect(POWER_COLUMNS).toEqual({
      'own-clock': { utilization: 'utilization_pct', allowed: 'allowed_pct' },
      'reference-clock': { utilization: 'utilization_ref_pct', allowed: 'allowed_ref_pct' },
    });
  });

  it('puts the 2.0 GHz ceiling at five sixths of the 2.4 GHz peak', () => {
    expect(POWER_CLOCK_GHZ).toEqual({ '2400mhz': 2.4, '2000mhz': 2 });
    expect(POWER_CLOCK_CEILING_REF_PCT).toBeCloseTo(83.3333, 4);
    // No 2.0 GHz run passes its ceiling, and the unthrottled ones sit within 2 points of it.
    for (const entry of POWER_RUNS.filter((candidate) => candidate.clock === '2000mhz')) {
      const reference = value(entry.row, 'utilization_ref_pct');
      expect(reference).toBeLessThan(POWER_CLOCK_CEILING_REF_PCT);
      if (entry.precision !== 'mxfp8')
        expect(POWER_CLOCK_CEILING_REF_PCT - reference).toBeLessThan(2);
    }
  });

  it('compares eight NeuronCores with eight times one NeuronCore, host-timed', () => {
    expect(scaling('bf16', '2400mhz')).toBeCloseTo(99.86, 2);
    expect(scaling('fp8-double-row', '2400mhz')).toBeCloseTo(91.69, 2);
    expect(scaling('mxfp8', '2400mhz')).toBeCloseTo(72.7, 2);
    expect(scaling('mxfp4', '2400mhz')).toBeCloseTo(87.83, 2);
    expect(scaling('mxfp8', '2000mhz')).toBeCloseTo(88.93, 2);
    expect(scaling('mxfp4', '2000mhz')).toBeCloseTo(100, 2);
    for (const entry of POWER_RUNS) {
      const expected =
        (value(entry.row, 'host_tflops') /
          (value(entry.row, 'neuroncores') * value(entry.row, 'one_neuroncore_host_tflops'))) *
        100;
      expect(value(entry.row, 'scaling_vs_one_neuroncore_pct')).toBe(expected);
      if (entry.scope === ONE) expect(expected).toBe(100);
    }
  });

  it('prints the published labels, and 86.1% for MXFP4 where the article says around 90%', () => {
    const label = (precision: PowerPrecision, clock: PowerClock, column: string) =>
      value(run(precision, EIGHT, clock).row, column).toFixed(1);
    // Left panel of the published figure: MFU and allowed rate at 2.4 GHz.
    expect(
      POWER_PRECISIONS.map((precision) => [
        label(precision, '2400mhz', 'utilization_ref_pct'),
        label(precision, '2400mhz', 'allowed_pct'),
      ]),
    ).toEqual([
      ['97.7', '99.2'],
      ['90.0', '91.4'],
      ['68.6', '73.9'],
      ['86.1', '87.5'],
    ]);
    // Right panel: of the 2 GHz rate, allowed, and of the 2.4 GHz peak.
    expect(
      POWER_PRECISIONS.map((precision) => [
        label(precision, '2000mhz', 'utilization_pct'),
        label(precision, '2000mhz', 'allowed_pct'),
        label(precision, '2000mhz', 'utilization_ref_pct'),
      ]),
    ).toEqual([
      ['97.7', '99.2', '81.5'],
      ['97.8', '99.2', '81.5'],
      ['84.5', '91.3', '70.5'],
      ['97.7', '99.2', '81.4'],
    ]);
    // "Boosting the true MFU at 1.9%" is the difference of the rounded labels; unrounded, 1.82.
    const gain =
      value(run('mxfp8', EIGHT, '2000mhz').row, 'utilization_ref_pct') -
      value(run('mxfp8', EIGHT, '2400mhz').row, 'utilization_ref_pct');
    expect(gain).toBeCloseTo(1.82, 2);
    // Host wall-clock timing gives the README's 68.7% and 84.3% instead.
    expect(label('mxfp8', '2400mhz', 'host_utilization_pct')).toBe('68.7');
    expect(label('mxfp8', '2000mhz', 'host_utilization_pct')).toBe('84.3');
  });

  it('keeps one profiler probe per run with the sources it named', () => {
    const probes = trainium3Table(POWER_THROTTLING_RESULT, 'probes');
    const sources = trainium3Table(POWER_THROTTLING_RESULT, 'probe_sources');
    expect(probes.rows).toHaveLength(16);
    expect(sources.rows).toHaveLength(37);
    expect(probes.rows.map((row) => row.run).toSorted()).toEqual(
      POWER_RUNS.map((entry) => entry.key).toSorted(),
    );
    for (const row of probes.rows) expect(row).toMatchObject({ runtime_core: 0, sysfs_core: 4 });
    expect(probes.rows.find((row) => row.run === 'mxfp8_eight-neuroncores_2400mhz')).toEqual({
      run: 'mxfp8_eight-neuroncores_2400mhz',
      runtime_core: 0,
      sysfs_core: 4,
      start_s: 168.535,
      duration_ms: 2583.7,
      level_mean: 0.743425,
      level_first_200ms: 0.832034,
      level_last_1s: 0.739073,
      sources: 'power_3 184-214/254 99.1% x1039; activity_1 4-4/8 0.9% x1024',
    });
    expect(run('mxfp8', EIGHT, '2400mhz').probe).toEqual({
      startS: 168.535,
      durationS: 2.5837,
      levelMeanPct: 74.3425,
      sources: [
        { source: 'power_3', kMin: 184, kMax: 214, n: 254, sharePct: 99.1, events: 1039 },
        { source: 'activity_1', kMin: 4, kMax: 4, n: 8, sharePct: 0.9, events: 1024 },
      ],
    });
    expect(run('mxfp8', EIGHT, '2000mhz').probe.sources.map((source) => source.source)).toEqual([
      'power_3',
      'activity_0',
      'activity_1',
      'temp_0',
    ]);
    // A power source appears only in the four eight-NeuronCore runs that were throttled.
    expect(
      POWER_RUNS.filter((entry) =>
        entry.probe.sources.some((source) => source.source === 'power_3'),
      ).map((entry) => entry.key),
    ).toEqual([
      'fp8-double-row_eight-neuroncores_2400mhz',
      'mxfp8_eight-neuroncores_2400mhz',
      'mxfp8_eight-neuroncores_2000mhz',
      'mxfp4_eight-neuroncores_2400mhz',
    ]);
    for (const entry of POWER_RUNS) {
      const total = entry.probe.sources.reduce((sum, source) => sum + source.sharePct, 0);
      expect(Math.abs(total - 100)).toBeLessThan(0.25);
      // The probe starts where the averaging window ends.
      expect(entry.probe.startS).toBeGreaterThan(value(entry.row, 'window_to_s'));
      expect(entry.probe.startS - value(entry.row, 'window_to_s')).toBeLessThan(1);
    }
  });

  it('says that the sysfs record does not attribute the throttle', () => {
    expect(POWER_THROTTLING_RESULT.metadata.limitations).toHaveLength(9);
    expect(POWER_THROTTLING_RESULT.metadata.limitations[0]).toContain(
      'Source attribution unavailable',
    );
    expect(POWER_THROTTLING_RESULT.metadata.run).toMatchObject({
      instance: 'trn3n.48xlarge',
      silicon: 'Trainium3 revision v2',
      logical_neuroncore_config: 'LNC=1',
      date: '2026-11-24',
    });
  });
});

describe('Trainium3 power throttling timelines', () => {
  it('holds every sysfs sample of the sixteen runs', () => {
    expect(timeline.series.map((series) => series.key)).toEqual(
      POWER_RUNS.map((entry) => entry.key),
    );
    for (const series of timeline.series) {
      const entry = powerRun(series.key);
      expect(series.dimensions).toEqual({
        precision: entry.precision,
        scope: entry.scope,
        clock: entry.clock,
      });
    }
    expect(timeline.x).toEqual({ key: 'time_s', unit: 's', scale: 'linear' });
    expect(timeline.metrics).toEqual([
      { key: 'duty', unit: 'fraction' },
      { key: 'level_255', unit: 'of 255' },
      { key: 'utilization_pct', unit: '%', derived: true },
      { key: 'allowed_pct', unit: '%', derived: true },
      { key: 'utilization_ref_pct', unit: '%', derived: true },
      { key: 'allowed_ref_pct', unit: '%', derived: true },
      { key: 'tflops', unit: 'TFLOP/s', derived: true },
      { key: 'allowed_tflops', unit: 'TFLOP/s', derived: true },
      { key: 'tflops_per_neuroncore', unit: 'TFLOP/s', derived: true },
    ]);
    const lengths = Object.fromEntries(
      timeline.series.map((series) => [series.key, series.rows.length]),
    );
    // 120 samples in 60 s and 359 in 180 s (the first eight-NeuronCore sweep is left out); two
    // runs are one sample short in the source.
    for (const entry of POWER_RUNS) {
      const short =
        entry.key === 'mxfp4_one-neuroncore_2400mhz' ||
        entry.key === 'mxfp8_eight-neuroncores_2000mhz';
      expect(lengths[entry.key]).toBe((entry.scope === ONE ? 120 : 359) - (short ? 1 : 0));
    }
    expect(timeline.series.reduce((sum, series) => sum + series.rows.length, 0)).toBe(3830);
    for (const series of timeline.series) {
      const times = series.rows.map((row) => value(row, 'time_s'));
      expect(times).toEqual(times.toSorted((a, b) => a - b));
      expect(times.at(-1)!).toBeLessThan(value(powerRun(series.key).row, 'run_s'));
    }
  });

  it('averages to each bar over the samples flagged in_average', () => {
    for (const entry of POWER_RUNS) {
      const rows = samples(entry.key).filter((row) => row.in_average === true);
      expect(rows).toHaveLength(value(entry.row, 'samples'));
      expect(mean(rows, 'duty')).toBeCloseTo(value(entry.row, 'duty'), 12);
      expect(mean(rows, 'level_255')).toBeCloseTo(value(entry.row, 'level_255'), 9);
      expect(mean(rows, 'utilization_pct')).toBeCloseTo(value(entry.row, 'utilization_pct'), 9);
      for (const row of rows) {
        expect(value(row, 'time_s')).toBeGreaterThanOrEqual(value(entry.row, 'window_from_s'));
        expect(value(row, 'time_s')).toBeLessThanOrEqual(value(entry.row, 'window_to_s'));
        expect(row.probe_active).toBe(false);
      }
    }
  });

  it('means the eight NeuronCores of a sweep, and reads one NeuronCore alone', () => {
    const cores = [0, 1, 2, 3, 4, 5, 6, 7];
    for (const entry of POWER_RUNS)
      for (const row of samples(entry.key)) {
        const running = entry.scope === ONE ? [0] : cores;
        const duties = running.map((core) => value(row, `core_${core}_duty`));
        const levels = running.map((core) => value(row, `core_${core}_level_255`));
        expect(value(row, 'duty')).toBeCloseTo(
          duties.reduce((sum, duty) => sum + duty, 0) / running.length,
          12,
        );
        expect(value(row, 'level_255')).toBeCloseTo(
          levels.reduce((sum, level) => sum + level, 0) / running.length,
          9,
        );
        expect(value(row, 'utilization_min_pct')).toBe(Math.min(...duties) * 100);
        expect(value(row, 'utilization_max_pct')).toBe(Math.max(...duties) * 100);
        expect(value(row, 'level_min_255')).toBe(Math.min(...levels));
        expect(value(row, 'level_max_255')).toBe(Math.max(...levels));
        expect(value(row, 'tflops')).toBeCloseTo(
          running.reduce((sum, core) => sum + value(row, `core_${core}_tflops`), 0),
          9,
        );
        // One NeuronCore and the chip share an axis as throughput per running NeuronCore.
        expect(value(row, 'tflops_per_neuroncore')).toBe(value(row, 'tflops') / running.length);
        expect(value(row, 'utilization_pct')).toBe(value(row, 'duty') * 100);
        expect(value(row, 'allowed_pct')).toBe((value(row, 'level_255') / 255) * 100);
        const share = value(entry.row, 'te_clock_ghz') / 2.4;
        expect(value(row, 'utilization_ref_pct')).toBe(value(row, 'utilization_pct') * share);
        expect(value(row, 'allowed_ref_pct')).toBe(value(row, 'allowed_pct') * share);
        // The allowed throughput is the allowed share of the run's Tensor Engine peak.
        expect(value(row, 'allowed_tflops')).toBe(
          (value(row, 'allowed_pct') / 100) * value(entry.row, 'peak_tflops'),
        );
      }
    expect(samples('mxfp8_eight-neuroncores_2400mhz')[40]).toMatchObject({
      time_s: 20.503,
      level_255: 184.5,
      core_0_duty: 0.672441,
      core_0_level_255: 184,
      core_0_tflops: 211.213,
      core_7_duty: 0.672531,
      core_7_level_255: 185,
      core_7_tflops: 211.657,
      utilization_min_pct: 67.1546,
      level_min_255: 184,
      level_max_255: 185,
      in_average: false,
      probe_active: false,
      partial_interval: false,
      level_settling: false,
    });
    const row = samples('mxfp8_eight-neuroncores_2400mhz')[40];
    expect(value(row, 'duty')).toBeCloseTo(0.672324, 9);
    expect(value(row, 'utilization_pct')).toBeCloseTo(67.2324, 9);
    expect(value(row, 'tflops')).toBeCloseTo(1691.945, 9);
    expect(value(row, 'tflops_per_neuroncore')).toBeCloseTo(1691.945 / 8, 9);
    // 184.5 of 255 of the chip's 2,516.6 TFLOP/s peak.
    expect(value(row, 'allowed_tflops')).toBeCloseTo((184.5 / 255) * 2516.5824, 9);
    expect(value(row, 'allowed_tflops')).toBeGreaterThan(value(row, 'tflops'));
  });

  it('flags the partial first sample, the settling level and the probe', () => {
    expect(POWER_SAMPLE_INTERVAL_S).toBe(0.5);
    expect(POWER_LEVEL_SETTLED_FROM_S).toBe(2);
    for (const entry of POWER_RUNS) {
      const rows = samples(entry.key);
      const eight = entry.scope === EIGHT;
      const windowTo = value(entry.row, 'window_to_s');
      // Only a one-NeuronCore run starts inside its first sampling interval.
      expect(rows.filter((row) => row.partial_interval === true)).toEqual(eight ? [] : [rows[0]]);
      if (eight) expect(rows[0].time_s).toBe(0.5);
      else expect(value(rows[0], 'time_s')).toBeLessThan(0.5);
      for (const row of rows) {
        const time = value(row, 'time_s');
        expect(row.level_settling).toBe(time < 2);
        expect(row.probe_active).toBe(eight ? time >= windowTo : time > windowTo);
        expect(row.in_average === true && row.probe_active === true).toBe(false);
      }
      // The last twelve seconds: 24 samples, 23 in the run that is one sample short.
      expect(rows.filter((row) => row.probe_active === true)).toHaveLength(
        entry.key === 'mxfp8_eight-neuroncores_2000mhz' ? 23 : 24,
      );
    }
    expect(samples('mxfp8_one-neuroncore_2400mhz')[0]).toMatchObject({
      time_s: 0.386,
      duty: 0.727265,
      level_255: 128,
      core_0_tflops: 228.792,
      core_1_duty: 0,
      core_1_tflops: 0,
      utilization_pct: 72.7265,
      tflops: 228.792,
      in_average: false,
      partial_interval: true,
      level_settling: true,
    });
  });

  it('shows the throttle engaging: MXFP8 falls from 86.9% to its floor in the first minute', () => {
    const rows = samples('mxfp8_eight-neuroncores_2400mhz');
    expect(value(rows[0], 'utilization_pct')).toBeCloseTo(86.8645, 4);
    expect(value(rows[0], 'allowed_pct')).toBeCloseTo(74.6569, 4);
    const early = rows.filter((row) => value(row, 'time_s') < 60);
    const lowest = Math.min(...early.map((row) => value(row, 'utilization_pct')));
    expect(lowest).toBeLessThan(value(run('mxfp8', EIGHT, '2400mhz').row, 'utilization_pct'));
    expect(lowest).toBeGreaterThan(66);
  });

  it('joins the summary and the timelines into the result the API returns', () => {
    expect(POWER_THROTTLING_FULL_RESULT.test).toBe('power-throttling');
    expect(POWER_THROTTLING_FULL_RESULT.metadata).toBe(POWER_THROTTLING_RESULT.metadata);
    expect(POWER_THROTTLING_FULL_RESULT.charts.map((chart) => chart.id)).toEqual([
      'overview',
      'timeline',
    ]);
    expect(POWER_THROTTLING_FULL_RESULT.charts[0]).toBe(overview);
    expect(POWER_THROTTLING_FULL_RESULT.charts[1]).toBe(timeline);
    expect(POWER_THROTTLING_FULL_RESULT.tables?.map((table) => table.id)).toEqual([
      'probes',
      'probe_sources',
    ]);
    expect(POWER_THROTTLING_TIMELINES.tables).toBeUndefined();
  });
});
