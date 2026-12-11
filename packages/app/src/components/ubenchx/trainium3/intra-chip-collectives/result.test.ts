import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import { INTRA_CHIP_COLLECTIVES_RESULT as RESULT } from './result';

const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const DIRECTORY = 'ubenchX/trn3_intrachip_cc/results';
const SWEEP = 'trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv';
const EXT = 'trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv';
const SBUF_A2A = 'trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv';

const KIB = 1024;
const MIB = 1024 * KIB;
const GIB = 1024 * MIB;

const COLLECTIVES = ['all_gather', 'all_reduce', 'reduce_scatter', 'all_to_all'];
const SERIES = COLLECTIVES.flatMap((collective) => [`${collective}_hbm`, `${collective}_sbuf`]);

const chart = trainium3Chart(RESULT, 'one-chip');
const table = (id: string) => trainium3Table(RESULT, id).rows;
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const rowsOf = (key: string) => chart.series.find((series) => series.key === key)!.rows;
const rowAt = (key: string, bytes: number): Trainium3Row => {
  const row = rowsOf(key).find((candidate) => candidate.size_bytes === bytes);
  if (!row) throw new Error(`${key} has no row at ${bytes}`);
  return row;
};
/** The times of one series at sizes up to 64 KiB, where a collective is latency-bound. */
const smallSizeTimes = (key: string) =>
  rowsOf(key)
    .filter((row) => value(row, 'size_bytes') <= 64 * KIB)
    .map((row) => value(row, 'time_us'));
const summaryOf = (key: string) => table('series-summary').find((row) => row.series === key)!;
const rangesOf = (key: string) =>
  table('algorithm-ranges')
    .filter((row) => row.series === key)
    .map((row) => [row.algorithm, row.first_size_bytes, row.last_size_bytes, row.points]);

describe('Trainium3 intra-chip collectives result', () => {
  it('pins the three upstream result files by commit and sha256, in replacement order', () => {
    expect(RESULT.test).toBe('intra-chip-collectives');
    expect(RESULT.metadata.sources).toEqual(
      [
        [SWEEP, '0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860'],
        [EXT, 'd50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e'],
        [SBUF_A2A, '3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e'],
      ].map(([file, sha256]) => ({
        repository: 'SemiAnalysisAI/InferenceX',
        commit: COMMIT,
        path: `${DIRECTORY}/${file}`,
        sha256,
        url: `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${DIRECTORY}/${file}`,
      })),
    );
  });

  it('names the build in words and keeps the exact package versions beside it', () => {
    expect(RESULT.metadata.run.build).toBe('pre-release build, Neuron runtime 2.35+');
    expect(RESULT.metadata.run.packages).toBe(
      'driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0',
    );
    expect(RESULT.metadata.run.tool).toContain('nccom-test -r 4 -d bf16 -n 50 -w 10');
    expect(RESULT.metadata.run.placement).toStartWith('lnc2_r4: 4 ranks');
    // Both measurement days, and that the second one is another node of the same UltraServer.
    expect(RESULT.metadata.run.dates).toBe(
      '2026-11-19 (sweeps and extension runs), 2026-11-20 (SBUF all-to-all, on another node of the same UltraServer)',
    );
  });

  it('holds 199 points in eight series, one per collective and memory', () => {
    expect(RESULT.charts).toHaveLength(1);
    expect(chart.x).toEqual({ key: 'size_bytes', unit: 'B', scale: 'log' });
    expect(chart.metrics).toEqual([
      { key: 'bus_bandwidth_gbps', unit: 'GB/s' },
      { key: 'algorithm_bandwidth_gbps', unit: 'GB/s' },
      { key: 'time_us', unit: 'µs' },
    ]);
    expect(chart.dimensions).toEqual([
      { key: 'collective', values: COLLECTIVES },
      { key: 'memory', values: ['hbm', 'sbuf'] },
    ]);
    // No specification or model line exists for this benchmark.
    expect(chart.references).toEqual([]);
    expect(chart.series.map((series) => series.key)).toEqual(SERIES);
    expect(chart.series.map((series) => series.rows.length)).toEqual([
      32, 17, 32, 18, 32, 18, 32, 18,
    ]);
    for (const series of chart.series) {
      expect(series.key).toBe(`${series.dimensions.collective}_${series.dimensions.memory}`);
      const sizes = series.rows.map((row) => value(row, 'size_bytes'));
      expect(sizes).toEqual([...new Set(sizes)].toSorted((a, b) => a - b));
    }
    const files = chart.series.flatMap((series) => series.rows.map((row) => row.source_file));
    expect(files).toHaveLength(199);
    expect(files.filter((file) => file === SWEEP)).toHaveLength(141);
    expect(files.filter((file) => file === EXT)).toHaveLength(40);
    expect(files.filter((file) => file === SBUF_A2A)).toHaveLength(18);
  });

  // Rows of the three CSVs at placement lnc2_r4: bytes, time_us, algbw_GBps, busbw_GBps, algorithm.
  it.each([
    ['all_gather_hbm', 8, 4.42, 0.0018095862833359727, 0.0013571897125019795, 'Mesh', SWEEP],
    ['all_gather_hbm', 512 * KIB, 5.52, 95.02309025134663, 71.26731768850998, 'Mesh', SWEEP],
    ['all_gather_sbuf', 24 * MIB, 72.41, 347.5332438186611, 260.64993286399584, 'Mesh', EXT],
    ['all_reduce_hbm', 64 * MIB, 199.26, 336.78602481453936, 505.17903722180904, 'Mesh', SWEEP],
    ['all_reduce_hbm', 384 * MIB, 1892.02, 212.81602311804846, 319.2240346770727, 'Ring', EXT],
    ['all_reduce_sbuf', 512, 4.5, 0.11390357795164884, 0.17085536692747325, 'Mesh', SWEEP],
    ['reduce_scatter_hbm', 256 * MIB, 379.8, 706.7792331613035, 530.0844248709776, 'Mesh', SWEEP],
    ['reduce_scatter_sbuf', 16 * MIB, 88.9, 188.71007073640186, 141.5325530523014, 'Mesh', EXT],
    ['all_to_all_sbuf', 16 * MIB, 45.38, 369.7086529706326, 277.2814897279745, 'Mesh', SBUF_A2A],
  ])(
    'copies the %s row at %i bytes unchanged',
    (key, bytes, time, algbw, busbw, algorithm, file) => {
      expect(rowAt(key, bytes)).toEqual({
        size_bytes: bytes,
        bus_bandwidth_gbps: busbw,
        algorithm_bandwidth_gbps: algbw,
        time_us: time,
        algorithm,
        timed_iterations: 50,
        source_index: RESULT.metadata.sources.findIndex((source) => source.path.endsWith(file)),
        source_file: file,
      });
    },
  );

  it('derives the source file of every point from its position in the source list', () => {
    for (const series of chart.series)
      for (const row of series.rows) {
        const source = RESULT.metadata.sources[value(row, 'source_index')];
        expect(source.path).toBe(`${DIRECTORY}/${String(row.source_file)}`);
        expect(row.timed_iterations).toBe(50);
        // SBUF all-to-all ran on its own, a day later; the other series never read that file.
        expect(row.source_file === SBUF_A2A).toBe(series.key === 'all_to_all_sbuf');
      }
  });

  it('keeps nccom-test’s bandwidth definitions on every row', () => {
    for (const series of chart.series) {
      // (n-1)/n for all-gather, reduce-scatter and all-to-all, 2(n-1)/n for all-reduce, n = 4.
      const factor = series.dimensions.collective === 'all_reduce' ? 1.5 : 0.75;
      for (const row of series.rows) {
        const algorithm = value(row, 'algorithm_bandwidth_gbps');
        expect(value(row, 'bus_bandwidth_gbps') / algorithm).toBeCloseTo(factor, 12);
        // time_us is rounded to 0.01 µs in the CSV, so size / time agrees to a fraction of 1%.
        const fromTime = value(row, 'size_bytes') / (value(row, 'time_us') * 1e-6) / 1e9;
        expect(Math.abs(fromTime / algorithm - 1)).toBeLessThan(0.005);
      }
    }
    // The methodology's worked example: all-reduce peaks at 505 GB/s on the bus, 337 GB/s algorithm.
    const peak = rowAt('all_reduce_hbm', 64 * MIB);
    expect(value(peak, 'bus_bandwidth_gbps').toFixed(0)).toBe('505');
    expect(value(peak, 'algorithm_bandwidth_gbps').toFixed(0)).toBe('337');
  });

  it('summarizes each series by its peak, as the published figure labels it', () => {
    const summary = table('series-summary');
    expect(summary.map((row) => row.series)).toEqual(SERIES);
    for (const row of summary) {
      const rows = rowsOf(String(row.series));
      const peak = rows.reduce((best, candidate) =>
        value(candidate, 'bus_bandwidth_gbps') > value(best, 'bus_bandwidth_gbps')
          ? candidate
          : best,
      );
      const ring = rows.find((candidate) => candidate.algorithm === 'Ring');
      expect(row).toEqual({
        series: row.series,
        collective: String(row.series).replace(/_(?:hbm|sbuf)$/u, ''),
        memory: String(row.series).endsWith('_hbm') ? 'hbm' : 'sbuf',
        points: rows.length,
        smallest_size_bytes: rows[0].size_bytes,
        largest_size_bytes: rows.at(-1)!.size_bytes,
        peak_bus_bandwidth_gbps: peak.bus_bandwidth_gbps,
        peak_size_bytes: peak.size_bytes,
        peak_algorithm: peak.algorithm,
        first_ring_size_bytes: ring?.size_bytes ?? null,
        first_ring_bus_bandwidth_gbps: ring?.bus_bandwidth_gbps ?? null,
      });
    }
    // The eleven numbers printed on the published figure: a peak per line, and the first Ring point.
    expect(
      summary.map((row) => [
        value(row, 'peak_bus_bandwidth_gbps').toFixed(0),
        row.peak_size_bytes,
        row.first_ring_bus_bandwidth_gbps === null
          ? null
          : value(row, 'first_ring_bus_bandwidth_gbps').toFixed(0),
      ]),
    ).toEqual([
      ['423', 512 * MIB, '321'],
      ['261', 24 * MIB, null],
      ['505', 64 * MIB, '319'],
      ['222', 6 * MIB, null],
      ['530', 256 * MIB, '255'],
      ['181', 2 * MIB, null],
      ['294', 2 * GIB, null],
      ['277', 16 * MIB, null],
    ]);
  });

  it('records the algorithm the library chose at each size, and where it changes', () => {
    for (const key of SERIES) {
      const ranges: (string | number)[][] = [];
      for (const row of rowsOf(key)) {
        const last = ranges.at(-1);
        if (last?.[0] === row.algorithm) {
          last[2] = value(row, 'size_bytes');
          last[3] = Number(last[3]) + 1;
        } else {
          ranges.push([
            String(row.algorithm),
            value(row, 'size_bytes'),
            value(row, 'size_bytes'),
            1,
          ]);
        }
      }
      expect(rangesOf(key)).toEqual(ranges);
    }
    expect(rangesOf('all_gather_hbm')).toEqual([
      ['Mesh', 8, 512 * KIB, 17],
      ['RDH', MIB, 2 * GIB, 14],
      ['Ring', 4 * GIB, 4 * GIB, 1],
    ]);
    expect(rangesOf('all_reduce_hbm')).toEqual([
      ['Mesh', 8, 64 * MIB, 24],
      ['RDH', 128 * MIB, 256 * MIB, 2],
      ['Ring', 384 * MIB, 4 * GIB, 6],
    ]);
    expect(rangesOf('reduce_scatter_hbm')).toEqual([
      ['Mesh', 8, 256 * MIB, 26],
      ['Ring', 384 * MIB, 4 * GIB, 6],
    ]);
    expect(rangesOf('all_to_all_hbm')).toEqual([['Mesh', 8, 4 * GIB, 32]]);
    // In SBUF every collective stays on Mesh.
    for (const collective of COLLECTIVES)
      expect(rangesOf(`${collective}_sbuf`).map((range) => range[0])).toEqual(['Mesh']);
  });

  it('drops where the library reports Ring, and nowhere fills the gap', () => {
    // The figures the notes and the docs quote: bus bandwidth before and at the first Ring size.
    expect(value(rowAt('reduce_scatter_hbm', 384 * MIB), 'bus_bandwidth_gbps')).toBeCloseTo(
      254.956,
      3,
    );
    expect(value(rowAt('all_reduce_hbm', 128 * MIB), 'bus_bandwidth_gbps')).toBeCloseTo(386.58, 3);
    expect(value(rowAt('all_gather_hbm', 2 * GIB), 'bus_bandwidth_gbps')).toBeCloseTo(422.112, 3);
    expect(value(rowAt('all_gather_hbm', 4 * GIB), 'bus_bandwidth_gbps')).toBeCloseTo(320.744, 3);
    // All-to-all holds its plateau from 64 MiB to 4 GiB.
    const plateau = rowsOf('all_to_all_hbm')
      .filter((row) => value(row, 'size_bytes') >= 64 * MIB)
      .map((row) => value(row, 'bus_bandwidth_gbps'));
    expect(Math.min(...plateau)).toBeGreaterThan(289);
    expect(Math.max(...plateau)).toBeLessThan(294);
  });

  it('ends each SBUF series at its largest result and lists the sizes that left none', () => {
    expect(
      SERIES.filter((key) => key.endsWith('_sbuf')).map((key) => [
        key,
        summaryOf(key).smallest_size_bytes,
        summaryOf(key).largest_size_bytes,
      ]),
    ).toEqual([
      ['all_gather_sbuf', 2 * KIB, 24 * MIB],
      ['all_reduce_sbuf', 512, 16 * MIB],
      ['reduce_scatter_sbuf', 512, 16 * MIB],
      ['all_to_all_sbuf', 512, 16 * MIB],
    ]);
    for (const key of SERIES.filter((candidate) => candidate.endsWith('_hbm')))
      expect([summaryOf(key).smallest_size_bytes, summaryOf(key).largest_size_bytes]).toEqual([
        8,
        4 * GIB,
      ]);
    // The run script requests 24 MiB for all four collectives; three have no row and stay missing.
    expect(table('sizes-without-result')).toEqual(
      ['all_reduce', 'reduce_scatter', 'all_to_all'].map((collective) => ({
        series: `${collective}_sbuf`,
        collective,
        memory: 'sbuf',
        size_bytes: 24 * MIB,
        requested_by: 'ubenchX/trn3_intrachip_cc/run_ext.sh:38',
      })),
    );
    for (const missing of table('sizes-without-result'))
      expect(
        rowsOf(String(missing.series)).some((row) => row.size_bytes === missing.size_bytes),
      ).toBe(false);
    expect(RESULT.metadata.limitations.join(' ')).toContain(
      'those three have none at 24 MiB (table sizes-without-result)',
    );
  });

  it('keeps the 22 values a later file replaced, which agree within 0.30%', () => {
    const replaced = table('replaced-points');
    expect(replaced).toHaveLength(22);
    let largest = 0;
    for (const row of replaced) {
      const kept = rowAt(String(row.series), value(row, 'size_bytes'));
      expect(kept.bus_bandwidth_gbps).toBe(row.bus_bandwidth_gbps);
      expect(kept.source_index).toBe(row.source_index);
      // The extension runs replace the sweep's value at the same size, never the reverse.
      expect([row.replaced_source_index, row.source_index]).toEqual([0, 1]);
      largest = Math.max(
        largest,
        Math.abs(value(row, 'replaced_bus_bandwidth_gbps') / value(row, 'bus_bandwidth_gbps') - 1),
      );
    }
    expect(largest).toBeGreaterThan(0.0029);
    expect(largest).toBeLessThan(0.003);
    expect(replaced.filter((row) => row.memory === 'hbm')).toHaveLength(16);
    expect(
      replaced.find((row) => row.series === 'all_reduce_sbuf' && row.size_bytes === 8 * MIB),
    ).toMatchObject({
      bus_bandwidth_gbps: 217.12157892648048,
      replaced_bus_bandwidth_gbps: 217.7608085951656,
    });
  });

  it('is latency-bound up to 64 KiB, as the methodology states', () => {
    const others = SERIES.filter((key) => key !== 'reduce_scatter_sbuf').flatMap(smallSizeTimes);
    expect([Math.min(...others), Math.max(...others)]).toEqual([3.96, 6.5]);
    const slow = smallSizeTimes('reduce_scatter_sbuf');
    expect([Math.min(...slow), Math.max(...slow)]).toEqual([11.3, 13.46]);
  });
});
