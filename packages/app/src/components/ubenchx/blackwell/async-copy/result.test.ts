import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../../trainium3/dataset';
import { BLACKWELL_CLOCK_MHZ } from '../units';
import { ASYNC_COPY_RESULT } from './result';

const COMMIT = '9a068d853d5c3676939eb46fe21ff6d6a2a4133b';
const mha = trainium3Chart(ASYNC_COPY_RESULT, 'mha-throughput');
const mla = trainium3Chart(ASYNC_COPY_RESULT, 'mla-throughput');
const latency = trainium3Chart(ASYNC_COPY_RESULT, 'latency');
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const rowsOf = (chart: typeof mha) => chart.series.flatMap((series) => series.rows);

describe('Blackwell async copy result', () => {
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
    expect(mha.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['load_4b', 36],
      ['load_8b', 36],
      ['load_16b', 36],
    ]);
    // 16 stages with 256 threads was not run.
    expect(mla.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['stages_4', 3],
      ['stages_8', 3],
      ['stages_12', 3],
      ['stages_16', 2],
    ]);
    // One series of every latency row: the envelope is taken over all load sizes.
    expect(latency.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['ldgsts', 48],
    ]);
    expect(latency.dimensions).toEqual([]);
    for (const size of [4, 8, 16])
      expect(latency.series[0].rows.filter((row) => row.load_bytes === size)).toHaveLength(16);
    for (const chart of [mha, mla, latency])
      expect(chart.x).toEqual({ key: 'bytes_in_flight', unit: 'B', scale: 'log' });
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

  it('derives memory bandwidth utilization from the 8 TB/s HBM reference', () => {
    for (const chart of [mha, mla]) {
      expect(chart.references).toEqual([
        expect.objectContaining({ key: 'hbm_peak', metric: 'throughput_tbps', value: 8 }),
      ]);
      expect(chart.metrics).toEqual([
        { key: 'throughput_tbps', unit: 'TB/s' },
        { key: 'mbu_pct', unit: '%', derived: true },
      ]);
      for (const row of rowsOf(chart))
        expect(value(row, 'mbu_pct')).toBeCloseTo((value(row, 'throughput_tbps') / 8) * 100, 12);
    }
  });

  it('derives nanoseconds from cycles at the fixed clock', () => {
    expect(latency.references).toEqual([]);
    expect(latency.metrics).toEqual([
      { key: 'latency_cycles', unit: 'cycles' },
      { key: 'latency_ns', unit: 'ns', derived: true },
    ]);
    for (const row of rowsOf(latency))
      for (const column of ['latency', 'latency_min', 'latency_max'])
        expect(value(row, `${column}_ns`)).toBeCloseTo(
          (value(row, `${column}_cycles`) * 1000) / BLACKWELL_CLOCK_MHZ,
          9,
        );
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
    // The MLA sweep has one configuration at each point of a stages series.
    for (const row of rowsOf(mla)) expect(row.best).toBe(true);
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
    const kernel = mla.series[2].rows[0];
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
      load_bytes: 4,
    });
  });
});
