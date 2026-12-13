import { describe, expect, it } from 'bun:test';

import { trainium3Chart, type Trainium3Row } from '../../trainium3/dataset';
import { blackwellLoadReference } from '../load';
import { ASYNC_COPY_VS_TMA_RESULT } from './result';
import {
  COMPARISON_CHARTS,
  COMPARISON_INSTRUCTIONS,
  COMPARISON_PARAMETERS,
  comparisonChart,
  comparisonConfiguration,
  comparisonConfigurations,
  comparisonCsvTable,
  comparisonSeries,
  comparisonSizes,
} from './view-model';

const KIB = 1024;
const RESULT = ASYNC_COPY_VS_TMA_RESULT;

const rowsOf = (chart: string, instruction: string): readonly Trainium3Row[] =>
  trainium3Chart(RESULT, chart).series.find((series) => series.key === instruction)!.rows;

/** The highest (or lowest) value of a column at each bytes in flight, by rising bytes. */
function envelope(rows: readonly Trainium3Row[], column: string, highest: boolean) {
  const map = new Map<number, number>();
  for (const row of rows) {
    const size = Number(row.bytes_in_flight);
    const value = Number(row[column]);
    const current = map.get(size);
    if (current === undefined || (highest ? value > current : value < current))
      map.set(size, value);
  }
  return [...map.entries()].toSorted(([a], [b]) => a - b);
}

const marked = (rows: readonly Trainium3Row[], column: string) =>
  rows
    .filter((row) => row.best === true)
    .map((row) => [Number(row.bytes_in_flight), Number(row[column])]);

/** How many configurations of a drawn series put that many KiB in flight. */
const count = (seriesKey: string, kib: number) =>
  comparisonConfigurations(
    RESULT,
    seriesKey.startsWith('latency') ? 'latency_ns' : 'throughput_tbps',
    { seriesKey, x: kib * KIB },
  );

describe('async copy vs. TMA result', () => {
  it('holds every configuration of the four comparison files', () => {
    expect(RESULT.test).toBe('async-copy-vs-tma');
    expect(RESULT.metadata.sources.map((source) => source.path)).toEqual([
      'compare_mem_throughput/ldgsts_tput.csv',
      'compare_mem_throughput/tma2d_tput_results.csv',
      'compare_mem_latency/ldgsts_lat_results.csv',
      'compare_mem_latency/tma2d_lat_results.csv',
    ]);
    expect(RESULT.charts.map((chart) => chart.id)).toEqual([...COMPARISON_CHARTS]);
    // One row per line of each result file.
    expect(rowsOf('throughput', 'ldgsts')).toHaveLength(116);
    expect(rowsOf('throughput', 'tma')).toHaveLength(24);
    expect(rowsOf('latency', 'ldgsts')).toHaveLength(48);
    expect(rowsOf('latency', 'tma')).toHaveLength(9);
  });

  it('marks as best the highest throughput and the lowest latency at each bytes in flight', () => {
    for (const instruction of COMPARISON_INSTRUCTIONS) {
      const throughput = rowsOf('throughput', instruction);
      expect(marked(throughput, 'throughput_tbps')).toEqual(
        envelope(throughput, 'throughput_tbps', true),
      );
      const latency = rowsOf('latency', instruction);
      expect(marked(latency, 'latency_cycles')).toEqual(envelope(latency, 'latency_cycles', false));
    }
  });

  it('names the configuration of a row, and leaves what does not apply to it empty', () => {
    const copy = rowsOf('throughput', 'ldgsts').find(
      (row) => row.bytes_in_flight === 32 * KIB && row.best === true,
    )!;
    expect(copy).toMatchObject({
      ctas_per_sm: 4,
      stages: 2,
      threads_per_cta: 256,
      load_bytes: 16,
      box_width: null,
      box_height: null,
    });
    const box = rowsOf('throughput', 'tma').find(
      (row) => row.bytes_in_flight === 64 * KIB && row.best === true,
    )!;
    expect(box).toMatchObject({
      ctas_per_sm: 1,
      stages: 4,
      // One warp per CTA, a constant of the TMA kernels; a TMA load has no per-thread size.
      threads_per_cta: 32,
      load_bytes: null,
      box_width: 128,
      box_height: 32,
    });
    // Bytes in flight is the product of what a configuration keeps in flight.
    for (const row of rowsOf('throughput', 'ldgsts'))
      expect(row.bytes_in_flight).toBe(
        Number(row.ctas_per_sm) *
          Number(row.stages) *
          Number(row.threads_per_cta) *
          Number(row.load_bytes),
      );
    for (const row of rowsOf('throughput', 'tma'))
      expect(row.bytes_in_flight).toBe(
        Number(row.ctas_per_sm) *
          Number(row.stages) *
          Number(row.box_width) *
          Number(row.box_height) *
          4,
      );
    for (const row of rowsOf('latency', 'ldgsts'))
      expect(row.bytes_in_flight).toBe(
        Number(row.ctas_per_sm) * Number(row.threads_per_cta) * Number(row.load_bytes),
      );
  });

  it('lists in extras the values each sweep takes, as its rows have them', () => {
    for (const metric of ['throughput_tbps', 'latency_ns'] as const) {
      const chart = comparisonChart(metric);
      const sweeps = comparisonConfiguration(RESULT, metric);
      for (const instruction of COMPARISON_INSTRUCTIONS) {
        const rows = rowsOf(chart, instruction);
        for (const parameter of COMPARISON_PARAMETERS) {
          const values = [...new Set(rows.map((row) => row[parameter] ?? null))];
          const applies = values.some((value) => value !== null);
          expect(sweeps[instruction][parameter] ?? null).toEqual(
            applies ? (values as number[]).toSorted((a, b) => a - b) : null,
          );
        }
      }
    }
    expect(comparisonConfiguration(RESULT, 'throughput_tbps')).toEqual({
      ldgsts: {
        ctas_per_sm: [1, 2, 3, 4],
        threads_per_cta: [64, 128, 256],
        stages: [1, 2, 4, 8, 12, 16],
        load_bytes: [4, 8, 16],
      },
      tma: {
        ctas_per_sm: [1],
        threads_per_cta: [32],
        stages: [1, 2, 4],
        box_width: [128],
        box_height: [1, 2, 4, 8, 16, 32, 64, 128, 256],
      },
    });
    // One load at a time: the latency benchmarks have no pipeline.
    expect(comparisonConfiguration(RESULT, 'latency_ns')).toEqual({
      ldgsts: {
        ctas_per_sm: [1, 2, 3, 4],
        threads_per_cta: [32, 64, 128, 256],
        load_bytes: [4, 8, 16],
      },
      tma: {
        ctas_per_sm: [1],
        threads_per_cta: [32],
        box_width: [128],
        box_height: [1, 2, 4, 8, 16, 32, 64, 128, 256],
      },
    });
  });
});

describe('async copy vs. TMA view model', () => {
  it('draws throughput from one chart and latency from the other', () => {
    expect(comparisonChart('throughput_tbps')).toBe('throughput');
    expect(comparisonChart('latency_ns')).toBe('latency');
    expect(COMPARISON_INSTRUCTIONS).toEqual(['ldgsts', 'tma']);
    expect(blackwellLoadReference(RESULT, 'throughput', 'throughput_tbps')).toEqual({
      key: 'hbm_peak',
      value: 8,
    });
    expect(blackwellLoadReference(RESULT, 'latency', 'latency_ns')).toBeNull();
  });

  it('joins the highest throughput of each instruction and leaves the rest as dots', () => {
    const [ldgsts, tma] = comparisonSeries(RESULT, 'throughput_tbps');
    expect([ldgsts.key, tma.key]).toEqual(['throughput/ldgsts', 'throughput/tma']);
    // 16 bytes-in-flight values for async copy and 9 for TMA; every other row is a dot.
    expect([ldgsts.points.length, ldgsts.scatter.length]).toEqual([16, 100]);
    expect([tma.points.length, tma.scatter.length]).toEqual([9, 15]);
    for (const entry of [ldgsts, tma]) {
      expect(entry.points.map((point) => point.x)).toEqual(
        entry.points.map((point) => point.x).toSorted((a, b) => a - b),
      );
      expect(entry.points.every((point) => point.row.best === true)).toBe(true);
      expect(entry.scatter.every((point) => point.row.best === false)).toBe(true);
      // A dot shares its x with the envelope, so each carries an id of its own.
      expect(new Set(entry.scatter.map((point) => point.id)).size).toBe(entry.scatter.length);
      expect(entry.points.every((point) => point.id === undefined)).toBe(true);
      // No dot lies above the line at its bytes in flight.
      for (const dot of entry.scatter)
        expect(dot.y).toBeLessThanOrEqual(entry.points.find((point) => point.x === dot.x)!.y);
    }
    expect(ldgsts.points.at(-1)!.x).toBe(64 * KIB);
    expect(tma.points.at(-1)!.x).toBe(128 * KIB);
    const at = (points: typeof tma.points, kib: number) =>
      points.find((point) => point.x === kib * KIB)!;
    // At 32 KiB in flight async copy is ahead; at 64 KiB TMA is.
    expect(at(ldgsts.points, 32).y).toBeCloseTo(6.553, 3);
    expect(at(tma.points, 32).y).toBeCloseTo(5.868, 3);
    expect(at(ldgsts.points, 64).y).toBeCloseTo(6.69, 3);
    expect(at(tma.points, 64).y).toBeCloseTo(7.223, 3);
    expect(at(tma.points, 128).y).toBeCloseTo(7.26, 3);
  });

  it('joins the lowest latency in nanoseconds: async copy stays near 600 ns, TMA keeps rising', () => {
    const [ldgsts, tma] = comparisonSeries(RESULT, 'latency_ns');
    expect([ldgsts.key, tma.key]).toEqual(['latency/ldgsts', 'latency/tma']);
    expect([ldgsts.points.length, ldgsts.scatter.length]).toEqual([14, 34]);
    // TMA was measured in one configuration per bytes in flight: its line is all of it.
    expect([tma.points.length, tma.scatter.length]).toEqual([9, 0]);
    const at = (points: typeof tma.points, kib: number) =>
      points.find((point) => point.x === kib * KIB)!;
    expect(at(ldgsts.points, 8).row).toMatchObject({
      latency_cycles: 1229,
      ctas_per_sm: 2,
      threads_per_cta: 256,
      load_bytes: 16,
    });
    expect(at(ldgsts.points, 8).y).toBeCloseTo(1229 / 1.965, 9);
    expect(at(tma.points, 8).row).toMatchObject({
      latency_cycles: 2088,
      box_width: 128,
      box_height: 16,
    });
    // The lowest of the three async copy configurations at 3 KiB, not their median (1,895).
    expect(at(ldgsts.points, 3).row.latency_cycles).toBe(1154);
    expect(
      ldgsts.scatter
        .filter((point) => point.x === 3 * KIB)
        .map((point) => point.row.latency_cycles)
        .toSorted(),
    ).toEqual([1895, 1958]);
    // The fastest and slowest load of a configuration come in nanoseconds too.
    const first = ldgsts.points[0];
    expect(first.row).toMatchObject({ latency_min_cycles: 658, latency_max_cycles: 2162 });
    expect(first.row.latency_min_ns).toBeCloseTo(658 / 1.965, 9);
    expect(first.row.latency_max_ns).toBeCloseTo(2162 / 1.965, 9);
    for (const dot of ldgsts.scatter)
      expect(dot.y).toBeGreaterThanOrEqual(ldgsts.points.find((point) => point.x === dot.x)!.y);
  });

  it('ticks the axis at every size either instruction was measured at', () => {
    expect(comparisonSizes(RESULT, 'throughput_tbps').map((size) => size / KIB)).toEqual([
      0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 128,
    ]);
    expect(comparisonSizes(RESULT, 'latency_ns').map((size) => size / KIB)).toEqual([
      0.125, 0.25, 0.375, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 32, 64, 128,
    ]);
  });

  it('counts the configurations of an instruction at a bytes in flight', () => {
    expect(count('throughput/ldgsts', 32)).toBe(6);
    expect(count('throughput/tma', 64)).toBe(3);
    expect(count('latency/ldgsts', 3)).toBe(3);
    expect(count('latency/tma', 8)).toBe(1);
  });

  it('exports every configuration of the drawn chart', () => {
    const table = comparisonCsvTable(RESULT, 'throughput_tbps');
    expect(table.headers.slice(0, 2)).toEqual(['series', 'instruction']);
    expect(table.headers).toContain('best');
    expect(table.rows).toHaveLength(140);
    expect(comparisonCsvTable(RESULT, 'latency_ns').rows).toHaveLength(57);
  });
});
