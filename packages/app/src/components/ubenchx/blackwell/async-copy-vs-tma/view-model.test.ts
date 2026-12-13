import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { ASYNC_COPY_RESULT } from '../async-copy/result';
import { blackwellLoadReference } from '../load';
import { TMA_RESULT } from '../tma/result';
import { ASYNC_COPY_VS_TMA_RESULT } from './result';
import {
  COMPARISON_CHARTS,
  COMPARISON_INSTRUCTIONS,
  comparisonChart,
  comparisonCsvTable,
  comparisonSeries,
} from './view-model';

const KIB = 1024;
const rowsOf = (result: typeof TMA_RESULT, chart: string) =>
  trainium3Chart(result, chart).series.flatMap((series) => series.rows);

const digest = (result: typeof TMA_RESULT, file: string) =>
  result.metadata.sources.find((source) => source.path.endsWith(file))!.sha256;

/** The highest (or lowest) value of a column at each bytes in flight, by rising bytes. */
function best(rows: readonly Record<string, unknown>[], column: string, highest: boolean) {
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

/** The rows the comparison holds for one instruction, as `[bytes in flight, value]`. */
const drawn = (chart: string, instruction: string, column: string) =>
  trainium3Chart(ASYNC_COPY_VS_TMA_RESULT, chart)
    .series.find((series) => series.key === instruction)!
    .rows.map((row) => [Number(row.bytes_in_flight), Number(row[column])]);

describe('async copy vs. TMA result', () => {
  it('names the four comparison copies of the per-instruction files', () => {
    expect(ASYNC_COPY_VS_TMA_RESULT.test).toBe('async-copy-vs-tma');
    expect(ASYNC_COPY_VS_TMA_RESULT.metadata.sources.map((source) => source.path)).toEqual([
      'compare_mem_throughput/ldgsts_tput.csv',
      'compare_mem_throughput/tma2d_tput_results.csv',
      'compare_mem_latency/ldgsts_lat_results.csv',
      'compare_mem_latency/tma2d_lat_results.csv',
    ]);
    expect(ASYNC_COPY_VS_TMA_RESULT.charts.map((chart) => chart.id)).toEqual([
      ...COMPARISON_CHARTS,
    ]);
    // The copies are the same files: the latency and TMA ones carry the digests of the originals.
    expect(digest(ASYNC_COPY_VS_TMA_RESULT, 'ldgsts_lat_results.csv')).toBe(
      digest(ASYNC_COPY_RESULT, 'ldgsts_lat_results.csv'),
    );
    for (const file of ['tma2d_tput_results.csv', 'tma2d_lat_results.csv'])
      expect(digest(ASYNC_COPY_VS_TMA_RESULT, file)).toBe(digest(TMA_RESULT, file));
  });

  it('holds, per instruction, the best row of its own result at each bytes in flight', () => {
    // Async copy throughput covers both of its sweeps, MHA and MLA.
    expect(drawn('throughput', 'ldgsts', 'throughput_tbps')).toEqual(
      best(
        [
          ...rowsOf(ASYNC_COPY_RESULT, 'mha-throughput'),
          ...rowsOf(ASYNC_COPY_RESULT, 'mla-throughput'),
        ],
        'throughput_tbps',
        true,
      ),
    );
    expect(drawn('throughput', 'tma', 'throughput_tbps')).toEqual(
      best(rowsOf(TMA_RESULT, 'throughput'), 'throughput_tbps', true),
    );
    expect(drawn('latency', 'ldgsts', 'latency_cycles')).toEqual(
      best(rowsOf(ASYNC_COPY_RESULT, 'latency'), 'latency_cycles', false),
    );
    expect(drawn('latency', 'tma', 'latency_cycles')).toEqual(
      best(rowsOf(TMA_RESULT, 'latency'), 'latency_cycles', false),
    );
  });
});

describe('async copy vs. TMA view model', () => {
  it('draws throughput and utilization from one chart and latency from the other', () => {
    expect(comparisonChart('throughput_tbps')).toBe('throughput');
    expect(comparisonChart('mbu_pct')).toBe('throughput');
    expect(comparisonChart('latency_ns')).toBe('latency');
    expect(COMPARISON_INSTRUCTIONS).toEqual(['ldgsts', 'tma']);
  });

  it('draws one line per instruction: TMA reaches further and higher', () => {
    const [ldgsts, tma] = comparisonSeries(ASYNC_COPY_VS_TMA_RESULT, 'throughput_tbps');
    expect([ldgsts.key, tma.key]).toEqual(['throughput/ldgsts', 'throughput/tma']);
    expect([ldgsts.points.length, tma.points.length]).toEqual([16, 9]);
    expect(ldgsts.points.at(-1)!.x).toBe(64 * KIB);
    expect(tma.points.at(-1)!.x).toBe(128 * KIB);
    const at = (points: typeof tma.points, kib: number) =>
      points.find((point) => point.x === kib * KIB)!;
    // At 32 KiB in flight async copy is ahead; at 64 KiB TMA is.
    expect(at(ldgsts.points, 32).y).toBeCloseTo(6.553, 3);
    expect(at(tma.points, 32).y).toBeCloseTo(5.868, 3);
    expect(at(ldgsts.points, 64).y).toBeCloseTo(6.69, 3);
    expect(at(tma.points, 64).y).toBeCloseTo(7.223, 3);
    expect(at(ldgsts.points, 32).row).toMatchObject({
      configurations: 6,
      configuration: '4 CTAs per SM, 2 stages, 8 warps, 16 B loads',
    });
    expect(blackwellLoadReference(ASYNC_COPY_VS_TMA_RESULT, 'throughput', 'mbu_pct')).toEqual({
      key: 'mbu_reference',
      value: 100,
    });
  });

  it('draws latency in nanoseconds: async copy stays near 600 ns where TMA keeps rising', () => {
    const [ldgsts, tma] = comparisonSeries(ASYNC_COPY_VS_TMA_RESULT, 'latency_ns');
    expect([ldgsts.key, tma.key]).toEqual(['latency/ldgsts', 'latency/tma']);
    expect([ldgsts.points.length, tma.points.length]).toEqual([14, 9]);
    const at = (points: typeof tma.points, kib: number) =>
      points.find((point) => point.x === kib * KIB)!;
    expect(at(ldgsts.points, 8).row).toMatchObject({ latency_cycles: 1229, configurations: 3 });
    expect(at(ldgsts.points, 8).y).toBeCloseTo(1229 / 1.965, 9);
    expect(at(tma.points, 8).row).toMatchObject({
      latency_cycles: 2088,
      configurations: 1,
      configuration: '1 CTA per SM, 128 x 16 box',
    });
    // The lowest of the three async copy configurations at 3 KiB, not their median (1,895).
    expect(at(ldgsts.points, 3).row.latency_cycles).toBe(1154);
    expect(blackwellLoadReference(ASYNC_COPY_VS_TMA_RESULT, 'latency', 'latency_ns')).toBeNull();
  });

  it('exports both instructions of the drawn chart', () => {
    const table = comparisonCsvTable(ASYNC_COPY_VS_TMA_RESULT, 'throughput_tbps');
    expect(table.headers.slice(0, 2)).toEqual(['series', 'instruction']);
    expect(table.rows).toHaveLength(25);
    expect(comparisonCsvTable(ASYNC_COPY_VS_TMA_RESULT, 'latency_ns').rows).toHaveLength(23);
  });
});
