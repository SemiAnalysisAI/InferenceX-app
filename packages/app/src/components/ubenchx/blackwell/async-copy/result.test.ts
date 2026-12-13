import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../../trainium3/dataset';
import { BLACKWELL_CLOCK_MHZ } from '../units';
import { ASYNC_COPY_RESULT } from './result';

const COMMIT = '9a068d853d5c3676939eb46fe21ff6d6a2a4133b';
const mha = trainium3Chart(ASYNC_COPY_RESULT, 'mha-throughput');
const mla = trainium3Chart(ASYNC_COPY_RESULT, 'mla-throughput');
const latency = trainium3Chart(ASYNC_COPY_RESULT, 'mha-latency');
const mlaLatency = trainium3Chart(ASYNC_COPY_RESULT, 'mla-latency');
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const rowsOf = (chart: typeof mha) => chart.series.flatMap((series) => series.rows);

describe('Blackwell asynchronous copy result', () => {
  it('pins the three upstream result files by commit and sha256', () => {
    expect(ASYNC_COPY_RESULT.test).toBe('async-copy');
    expect(
      ASYNC_COPY_RESULT.metadata.sources.map(({ repository, commit, path, sha256 }) => ({
        repository,
        commit,
        path,
        sha256,
      })),
    ).toEqual([
      {
        repository: 'SemiAnalysisAI/microbench-blackwell',
        commit: COMMIT,
        path: 'ldgsts_throughput/ldgsts_tput_mha_results.csv',
        sha256: '11b10c6eeb49cb825464c1d327ad648e9ff82696aafec44bade1660072d6843b',
      },
      {
        repository: 'SemiAnalysisAI/microbench-blackwell',
        commit: COMMIT,
        path: 'ldgsts_throughput/ldgsts_tput_mla_results.csv',
        sha256: '4fc5592b04adff9187ee1c39356a597e75e99452c98956dce86015c259d6d2ba',
      },
      {
        repository: 'SemiAnalysisAI/microbench-blackwell',
        commit: COMMIT,
        path: 'ldgsts_latency/ldgsts_lat_results.csv',
        sha256: '18392f2af89a8aa722579b5fd9aad9a6d444a64d4e176dbea1463d48c6d001ea',
      },
    ]);
    expect(ASYNC_COPY_RESULT.metadata.sources[0].url).toBe(
      `https://github.com/SemiAnalysisAI/microbench-blackwell/blob/${COMMIT}/ldgsts_throughput/ldgsts_tput_mha_results.csv`,
    );
    expect(ASYNC_COPY_RESULT.metadata.run.clock).toContain(`${BLACKWELL_CLOCK_MHZ} MHz`);
  });

  it('keeps every configuration of the three sweeps', () => {
    expect(ASYNC_COPY_RESULT.charts.map((chart) => chart.id)).toEqual([
      'mha-throughput',
      'mla-throughput',
      'mha-latency',
      'mla-latency',
    ]);
    expect(mha.series.map((series) => [series.key, series.dimensions, series.rows.length])).toEqual(
      [
        ['load_4b', { load_type: 'float', load_bytes: '4' }, 36],
        ['load_8b', { load_type: 'float2', load_bytes: '8' }, 36],
        ['load_16b', { load_type: 'float4', load_bytes: '16' }, 36],
      ],
    );
    expect(mha.dimensions).toEqual([
      { key: 'load_type', values: ['float', 'float2', 'float4'] },
      { key: 'load_bytes', values: ['4', '8', '16'] },
    ]);
    // One series of the whole MLA sweep; 16 stages with 256 threads was not run.
    expect(mla.series.map((series) => [series.key, series.rows.length])).toEqual([['ldgsts', 11]]);
    expect(mla.dimensions).toEqual([]);
    expect(
      [4, 8, 12, 16].map((stages) => rowsOf(mla).filter((row) => row.stages === stages).length),
    ).toEqual([3, 3, 3, 2]);
    // One series of every latency row: the envelope is taken over all load sizes.
    expect(latency.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['ldgsts', 48],
    ]);
    expect(latency.dimensions).toEqual([]);
    for (const size of [4, 8, 16])
      expect(latency.series[0].rows.filter((row) => row.load_bytes === size)).toHaveLength(16);
    // The repository's throughput figures have a linear bytes axis, its latency figure a tick per size.
    for (const chart of [mha, mla])
      expect(chart.x).toEqual({ key: 'bytes_in_flight', unit: 'B', scale: 'linear' });
    for (const chart of [latency, mlaLatency])
      expect(chart.x).toEqual({ key: 'bytes_in_flight', unit: 'B', scale: 'log' });
    // A load type is a size: float 4 B, float2 8 B, float4 16 B.
    for (const row of [...rowsOf(mha), ...rowsOf(mla), ...rowsOf(latency)])
      expect({ float: 4, float2: 8, float4: 16 }[String(row.load_type)]).toBe(
        value(row, 'load_bytes'),
      );
  });

  it('takes the latency of the MLA option from the latency sweep, at the MLA sweep’s fixed values', () => {
    // The MLA sweep holds 1 CTA per SM and float4 loads; the latency sweep has four such rows.
    expect(mlaLatency.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['ldgsts', 4],
    ]);
    const expected = rowsOf(latency)
      .filter((row) => row.ctas_per_sm === 1 && row.load_type === 'float4')
      .toSorted((a, b) => value(a, 'bytes_in_flight') - value(b, 'bytes_in_flight'));
    expect(expected).toHaveLength(4);
    // The same measurements; only `best` differs, since each is alone at its size here.
    expect(rowsOf(mlaLatency).map(({ best: _best, ...row }) => row)).toEqual(
      expected.map(({ best: _best, ...row }) => row),
    );
    expect(rowsOf(mlaLatency).every((row) => row.best === true)).toBe(true);
    expect(rowsOf(mlaLatency).map((row) => [row.threads_per_cta, row.latency_cycles])).toEqual([
      [32, 1085],
      [64, 1190],
      [128, 2063],
      [256, 1209],
    ]);
    // The latency kernel issues one load per thread: no row has a number of stages.
    for (const row of [...rowsOf(latency), ...rowsOf(mlaLatency)])
      expect(row).not.toHaveProperty('stages');
  });

  it('lists the values each parameter takes in a chart, and the MLA kernel’s own row', () => {
    expect(ASYNC_COPY_RESULT.extras).toEqual({
      configuration: {
        'mha-throughput': {
          ctas_per_sm: [1, 2, 3, 4],
          threads_per_cta: [64, 128, 256],
          stages: [1, 2, 4],
          load_bytes: [4, 8, 16],
        },
        'mla-throughput': {
          ctas_per_sm: [1],
          threads_per_cta: [64, 128, 256],
          stages: [4, 8, 12, 16],
          load_bytes: [16],
        },
        'mha-latency': {
          ctas_per_sm: [1, 2, 3, 4],
          threads_per_cta: [32, 64, 128, 256],
          load_bytes: [4, 8, 16],
        },
        'mla-latency': { ctas_per_sm: [1], threads_per_cta: [32, 64, 128, 256], load_bytes: [16] },
      },
      mla_kernel: { stages: 12, threads_per_cta: 64 },
    });
    expect(
      rowsOf(mla).filter((row) => row.stages === 12 && row.threads_per_cta === 64),
    ).toHaveLength(1);
  });

  it('counts bytes in flight as CTAs x stages x threads x load bytes, and without stages for latency', () => {
    for (const row of [...rowsOf(mha), ...rowsOf(mla)]) {
      expect(value(row, 'bytes_in_flight')).toBe(
        value(row, 'ctas_per_sm') *
          value(row, 'stages') *
          value(row, 'threads_per_cta') *
          value(row, 'load_bytes'),
      );
      expect(value(row, 'load_warps')).toBe(value(row, 'threads_per_cta') / 32);
    }
    for (const row of rowsOf(latency))
      expect(value(row, 'bytes_in_flight')).toBe(
        value(row, 'ctas_per_sm') * value(row, 'threads_per_cta') * value(row, 'load_bytes'),
      );
  });

  it('gives throughput in TB/s against the 8 TB/s HBM reference', () => {
    for (const chart of [mha, mla]) {
      expect(chart.references).toEqual([
        expect.objectContaining({ key: 'hbm_peak', metric: 'throughput_tbps', value: 8 }),
      ]);
      expect(chart.metrics).toEqual([{ key: 'throughput_tbps', unit: 'TB/s' }]);
      for (const row of rowsOf(chart)) {
        expect(value(row, 'throughput_tbps')).toBeGreaterThan(0);
        expect(value(row, 'throughput_tbps')).toBeLessThan(8);
      }
    }
  });

  it('derives nanoseconds from cycles at the fixed clock', () => {
    for (const chart of [latency, mlaLatency]) {
      expect(chart.references).toEqual([]);
      expect(chart.metrics).toEqual([
        { key: 'latency_cycles', unit: 'cycles' },
        { key: 'latency_ns', unit: 'ns', derived: true },
      ]);
      for (const row of rowsOf(chart))
        for (const column of ['latency', 'latency_min', 'latency_max'])
          expect(value(row, `${column}_ns`)).toBeCloseTo(
            (value(row, `${column}_cycles`) * 1000) / BLACKWELL_CLOCK_MHZ,
            9,
          );
    }
  });

  it('marks as best exactly one configuration per series and bytes in flight: the highest throughput', () => {
    for (const series of mha.series) {
      const sizes = new Set(series.rows.map((row) => value(row, 'bytes_in_flight')));
      for (const size of sizes) {
        const here = series.rows.filter((row) => row.bytes_in_flight === size);
        const best = here.filter((row) => row.best === true);
        expect(best).toHaveLength(1);
        expect(value(best[0], 'throughput_tbps')).toBe(
          Math.max(...here.map((row) => value(row, 'throughput_tbps'))),
        );
      }
    }
  });

  it('marks as best the highest throughput of the MLA sweep at each bytes in flight', () => {
    const [series] = mla.series;
    const sizes = [...new Set(series.rows.map((row) => value(row, 'bytes_in_flight')))];
    expect(sizes.map((size) => size / 1024)).toEqual([4, 8, 12, 16, 24, 32, 48]);
    for (const size of sizes) {
      const here = series.rows.filter((row) => row.bytes_in_flight === size);
      const best = here.filter((row) => row.best === true);
      expect(best).toHaveLength(1);
      expect(value(best[0], 'throughput_tbps')).toBe(
        Math.max(...here.map((row) => value(row, 'throughput_tbps'))),
      );
    }
    // Fewer stages with more warps win wherever two configurations meet.
    expect(
      series.rows
        .filter((row) => row.best === true)
        .map((row) => [value(row, 'bytes_in_flight') / 1024, row.stages, row.load_warps]),
    ).toEqual([
      [4, 4, 2],
      [8, 4, 4],
      [12, 12, 2],
      [16, 4, 8],
      [24, 12, 4],
      [32, 8, 8],
      [48, 12, 8],
    ]);
  });

  it('marks as best the lowest median latency at each bytes in flight, over every load size', () => {
    const [series] = latency.series;
    const sizes = [...new Set(series.rows.map((row) => value(row, 'bytes_in_flight')))];
    expect(sizes).toHaveLength(14);
    for (const size of sizes) {
      const here = series.rows.filter((row) => row.bytes_in_flight === size);
      const best = here.filter((row) => row.best === true);
      expect(best).toHaveLength(1);
      expect(value(best[0], 'latency_cycles')).toBe(
        Math.min(...here.map((row) => value(row, 'latency_cycles'))),
      );
    }
    // The envelope of the repository's plot: about 1,000 to 1,230 cycles up to 8 KiB in flight,
    // and about 2,150 cycles at 12 and 16 KiB, which only 16 B loads reach.
    const envelope = series.rows
      .filter((row) => row.best === true)
      .map((row) => [value(row, 'bytes_in_flight'), value(row, 'latency_cycles')]);
    expect(envelope).toEqual([
      [128, 1200],
      [256, 1171],
      [384, 1159],
      [512, 1065],
      [768, 1001],
      [1024, 1127],
      [1536, 1131],
      [2048, 1141],
      [3072, 1154],
      [4096, 1158],
      [6144, 1190],
      [8192, 1229],
      [12288, 2144],
      [16384, 2177],
    ]);
  });

  it('holds the values of the result files', () => {
    // ldgsts_tput_mha_results.csv: 4 CTAs, 2 stages, 256 threads, float4.
    const saturated = mha.series[2].rows.find(
      (row) => row.bytes_in_flight === 32768 && row.best === true,
    )!;
    expect(saturated).toMatchObject({ ctas_per_sm: 4, stages: 2, threads_per_cta: 256 });
    expect(value(saturated, 'throughput_tbps')).toBeCloseTo(6.553, 3);
    // ldgsts_tput_mla_results.csv: 12 stages, 64 threads, the MLA kernel's own configuration.
    const kernel = mla.series[0].rows.find((row) => row.stages === 12 && row.load_warps === 2)!;
    expect(kernel).toMatchObject({
      stages: 12,
      threads_per_cta: 64,
      load_warps: 2,
      bytes_in_flight: 12288,
      sm_cycles: 155235.69,
      ldgsts_instructions: 348988,
      ldgsts_warp_instructions_per_cycle: 2.25,
    });
    expect(value(kernel, 'throughput_tbps')).toBe(2258364739183.18 / 1e12);
    // ldgsts_lat_results.csv, first row: 1 CTA, 32 threads, float.
    expect(latency.series[0].rows[0]).toMatchObject({
      bytes_in_flight: 128,
      latency_cycles: 1200,
      latency_min_cycles: 658,
      latency_max_cycles: 2162,
      ctas_per_sm: 1,
      threads_per_cta: 32,
      load_warps: 1,
      load_type: 'float',
      load_bytes: 4,
    });
  });
});
