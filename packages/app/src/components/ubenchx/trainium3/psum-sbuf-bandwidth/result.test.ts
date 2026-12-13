import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import { PSUM_SBUF_BANDWIDTH_RESULT } from './result';

const KIB = 1024;
const MIB = 1024 ** 2;
const SIZES = [32 * KIB, 64 * KIB, 128 * KIB, 256 * KIB, 512 * KIB, MIB, 2 * MIB];
/** The both-engines sweep stops at 1 MiB per engine: there is no 2 MiB point. */
const BOTH_SIZES = SIZES.slice(0, 6);
const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const RESULTS = 'ubenchX/trn3_psum_bw/results';
const BLOB = `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${RESULTS}`;

const alone = trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, 'each-engine-alone');
const both = trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, 'both-engines');
const combined = trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, 'both-engines-combined');

const rowAt = (chart: typeof alone, series: string, bytes: number): Trainium3Row => {
  const row = chart.series
    .find((entry) => entry.key === series)
    ?.rows.find((candidate) => candidate.copy_bytes === bytes);
  if (!row) throw new Error(`${chart.id} has no ${series} at ${bytes}`);
  return row;
};
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const at = (chart: typeof alone, series: string, bytes: number, column: string) =>
  value(rowAt(chart, series, bytes), column);
const referenceList = (chart: typeof alone) =>
  chart.references.map(({ key, metric, value: ceiling }) => [key, metric, ceiling]);

describe('Trainium3 PSUM to SBUF bandwidth result', () => {
  it('pins both upstream result files by commit and sha256', () => {
    expect(PSUM_SBUF_BANDWIDTH_RESULT.test).toBe('psum-sbuf-bandwidth');
    expect(PSUM_SBUF_BANDWIDTH_RESULT.metadata.sources).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX',
        commit: COMMIT,
        path: `${RESULTS}/trn3_48xlarge_rev2_2026-11-05_psum.csv`,
        sha256: 'ee2548b434c2fe8598ab20655afe6fbcc159acb2e054cea045bb7e7017fb9292',
        url: `${BLOB}/trn3_48xlarge_rev2_2026-11-05_psum.csv`,
      },
      {
        repository: 'SemiAnalysisAI/InferenceX',
        commit: COMMIT,
        path: `${RESULTS}/trn3_48xlarge_rev2_2026-11-06_dual.csv`,
        sha256: 'b63db37ec9d7102caed661a982d04fe5be04b9f4a2238036ff4c9320fefb7667',
        url: `${BLOB}/trn3_48xlarge_rev2_2026-11-06_dual.csv`,
      },
    ]);
  });

  it('holds two engines at seven sizes alone and at six sizes together, and one combined series', () => {
    expect(PSUM_SBUF_BANDWIDTH_RESULT.charts.map((chart) => chart.id)).toEqual([
      'each-engine-alone',
      'both-engines',
      'both-engines-combined',
    ]);
    expect(alone.series.map((series) => series.key)).toEqual(['scalar', 'vector']);
    expect(both.series.map((series) => series.key)).toEqual(['scalar', 'vector']);
    expect(combined.series.map((series) => series.key)).toEqual(['combined']);
    for (const series of alone.series)
      expect(series.rows.map((row) => row.copy_bytes)).toEqual(SIZES);
    for (const series of [...both.series, ...combined.series])
      expect(series.rows.map((row) => row.copy_bytes)).toEqual(BOTH_SIZES);
    for (const chart of [alone, both]) {
      expect(chart.dimensions).toEqual([{ key: 'engine', values: ['scalar', 'vector'] }]);
      for (const series of chart.series) expect(series.dimensions).toEqual({ engine: series.key });
    }
    expect(combined.series[0].dimensions).toEqual({ engine: 'vector+scalar' });
    for (const chart of [alone, both, combined])
      expect(chart.x).toEqual({ key: 'copy_bytes', unit: 'B', scale: 'log' });
  });

  it('declares the measured metrics in the units of the CSV and the cycle metrics as derived', () => {
    for (const chart of [alone, both])
      expect(chart.metrics).toEqual([
        { key: 'bandwidth_gbps', unit: 'GB/s' },
        { key: 'copy_time_ns', unit: 'ns' },
        { key: 'bytes_per_cycle', unit: 'B/cycle', derived: true },
        { key: 'copy_time_cycles', unit: 'cycles', derived: true },
        { key: 'mbu_pct', unit: '%', derived: true },
      ]);
    expect(combined.metrics).toEqual([
      { key: 'scalar_bandwidth_gbps', unit: 'GB/s' },
      { key: 'vector_bandwidth_gbps', unit: 'GB/s' },
      { key: 'window_bandwidth_gbps', unit: 'GB/s' },
      { key: 'bytes_per_cycle', unit: 'B/cycle', derived: true },
      { key: 'mbu_pct', unit: '%', derived: true },
      { key: 'bandwidth_gbps', unit: 'GB/s', derived: true },
      { key: 'scalar_bytes_per_cycle', unit: 'B/cycle', derived: true },
      { key: 'vector_bytes_per_cycle', unit: 'B/cycle', derived: true },
      { key: 'window_bytes_per_cycle', unit: 'B/cycle', derived: true },
    ]);
  });

  // Medians of GBps and ns_per_copy over the six pdim=128 traces of each point in psum.csv
  // (plot_bpc.py:30-33, plot.py:27).
  it.each([
    ['scalar', 32 * KIB, 544.6794364002337, 60.16015625],
    ['vector', 32 * KIB, 496.69430322976064, 65.97216796875],
    ['scalar', 256 * KIB, 604.7246455821959, 433.4931640625],
    ['vector', 512 * KIB, 605.4666507275241, 865.923828125],
    ['scalar', 2 * MIB, 613.1746751648517, 3420.154296875],
    ['vector', 2 * MIB, 612.1429121577496, 3425.9189453125],
  ])('reproduces the single-engine medians of %s at %i bytes', (engine, bytes, gbps, ns) => {
    const row = rowAt(alone, engine, bytes);
    expect(row.bandwidth_gbps).toBe(gbps);
    expect(row.copy_time_ns).toBe(ns);
    expect(row).toMatchObject({ copies: 1024, traces: 6, partition_bytes: bytes / 128 });
    expect(value(row, 'fdim') * 4).toBe(bytes / 128);
    expect(value(row, 'bandwidth_min_gbps')).toBeLessThanOrEqual(gbps);
    expect(value(row, 'bandwidth_max_gbps')).toBeGreaterThanOrEqual(gbps);
  });

  // Bytes per cycle is GB/s over the 1.2 GHz engine clock, and cycles are ns times it
  // (plot_bpc.py:21, 37). The article quotes 453.9 and 413.9 at 32 KiB.
  it.each([
    ['scalar', 32 * KIB, 453.8995303335281, 72.1921875, 88.652, 8.192],
    ['vector', 32 * KIB, 413.9119193581339, 79.16660156249999, 80.842, 15.167],
    ['scalar', 128 * KIB, 496.124779233896, 264.1916015625, 96.899, 8.192],
    ['vector', 256 * KIB, 497.32483472247236, 527.1082031249999, 97.134, 15.108],
    ['scalar', 2 * MIB, 510.97889597070974, 4104.18515625, 99.801, 8.185],
    ['vector', 2 * MIB, 510.1190934647914, 4111.102734375, 99.633, 15.103],
  ])(
    'converts %s alone at %i bytes into cycle units',
    (engine, bytes, bytesPerCycle, copyCycles, share, overhead) => {
      const row = rowAt(alone, engine, bytes);
      expect(row.bytes_per_cycle).toBe(bytesPerCycle);
      expect(row.copy_time_cycles).toBe(copyCycles);
      expect(value(row, 'mbu_pct')).toBeCloseTo(share, 3);
      // Cycles beyond streaming the copy at 512 bytes per cycle.
      expect(value(row, 'overhead_cycles')).toBeCloseTo(overhead, 3);
      expect(value(row, 'overhead_cycles')).toBe(copyCycles - bytes / 512);
    },
  );

  it('applies one clock to every rate and time, so their product is the copy size', () => {
    expect(PSUM_SBUF_BANDWIDTH_RESULT.extras).toEqual({
      engine_clock_ghz: 1.2,
      partitions: 128,
      bytes_per_partition_per_cycle: 4,
      engine_ceiling_bytes_per_cycle: 512,
    });
    for (const chart of [alone, both])
      for (const series of chart.series)
        for (const row of series.rows) {
          expect(row.bytes_per_cycle).toBe(value(row, 'bandwidth_gbps') / 1.2);
          expect(row.copy_time_cycles).toBe(value(row, 'copy_time_ns') * 1.2);
          const bytes = value(row, 'bytes_per_cycle') * value(row, 'copy_time_cycles');
          expect(Math.abs(bytes / value(row, 'copy_bytes') - 1)).toBeLessThan(1e-5);
        }
  });

  // Medians of Scalar_GBps and Vector_GBps over the three traces of each point in dual.csv
  // (plot_bpc.py:35-36): each engine's bytes over its own busy window.
  it.each([
    ['scalar', 32 * KIB, 544.688278168271, 453.90689847355924, 0.0016],
    ['vector', 32 * KIB, 496.6979794241729, 413.91498285347745, 0.0007],
    ['scalar', 256 * KIB, 603.4494947564827, 502.87457896373564, -0.2109],
    ['scalar', 512 * KIB, 608.9284614904755, 507.44038457539625, -0.0979],
    ['vector', MIB, 609.9014232750948, 508.251186062579, 0],
  ])(
    'reproduces %s with both engines running at %i bytes',
    (engine, bytes, gbps, bytesPerCycle, change) => {
      const row = rowAt(both, engine, bytes);
      expect(row.bandwidth_gbps).toBe(gbps);
      expect(row.bytes_per_cycle).toBe(bytesPerCycle);
      expect(row).toMatchObject({ copies: 1024, traces: 3 });
      expect(row.alone_bandwidth_gbps).toBe(at(alone, engine, bytes, 'bandwidth_gbps'));
      expect(row.alone_bytes_per_cycle).toBe(at(alone, engine, bytes, 'bytes_per_cycle'));
      expect(value(row, 'change_from_alone_pct')).toBeCloseTo(change, 4);
    },
  );

  it('changes an engine’s rate by at most 0.21% when the other engine runs too', () => {
    const changes = both.series.flatMap((series) =>
      series.rows.map((row) => ({
        engine: series.key,
        bytes: row.copy_bytes,
        change: value(row, 'change_from_alone_pct'),
      })),
    );
    const [largest, second, ...rest] = changes.toSorted(
      (a, b) => Math.abs(b.change) - Math.abs(a.change),
    );
    expect(largest).toMatchObject({ engine: 'scalar', bytes: 256 * KIB });
    expect(largest.change).toBeCloseTo(-0.21086, 4);
    expect(second).toMatchObject({ engine: 'scalar', bytes: 512 * KIB });
    for (const other of rest) expect(Math.abs(other.change)).toBeLessThan(0.002);
  });

  // No upstream script draws the combined figure: it is the two per-engine rates added.
  it.each([
    [32 * KIB, 867.8218813270366, 84.748, 827.8299657069549, 0.9118953164781811],
    [64 * KIB, 939.1430282959259, 91.713, 915.8868872147615, 0.9516626951957485],
    [128 * KIB, 979.5882625009921, 95.663, 964.4655611988261, 0.9694487319887212],
    [256 * KIB, 1000.1983080285052, 97.676, 989.3553527964394, 0.9783793226980624],
    [512 * KIB, 1011.995926848333, 98.828, 1006.7234392691045, 0.989595064856454],
    [MIB, 1018.2116864417693, 99.435, 1016.0354793301561, 0.995731057169428],
  ])(
    'adds the two engines into the combined rate at %i bytes per engine',
    (bytes, sum, share, window, overlap) => {
      const row = rowAt(combined, 'combined', bytes);
      expect(row.bytes_per_cycle).toBe(sum);
      expect(row.bytes_per_cycle).toBe(
        at(both, 'vector', bytes, 'bytes_per_cycle') + at(both, 'scalar', bytes, 'bytes_per_cycle'),
      );
      expect(row.scalar_bytes_per_cycle).toBe(at(both, 'scalar', bytes, 'bytes_per_cycle'));
      expect(row.vector_bytes_per_cycle).toBe(at(both, 'vector', bytes, 'bytes_per_cycle'));
      expect(row.bandwidth_gbps).toBe(
        at(both, 'vector', bytes, 'bandwidth_gbps') + at(both, 'scalar', bytes, 'bandwidth_gbps'),
      );
      expect(value(row, 'mbu_pct')).toBeCloseTo(share, 3);
      // All bytes of both engines over the combined window: the figure the upstream README quotes.
      expect(row.window_bytes_per_cycle).toBe(window);
      expect(row.window_bytes_per_cycle).toBe(value(row, 'window_bandwidth_gbps') / 1.2);
      expect(window).toBeLessThan(sum);
      expect(row.window_overlap_fraction).toBe(overlap);
      expect(row.window_overlap_pct).toBe(overlap * 100);
      expect(row).toMatchObject({ copies: 2048, traces: 3 });
    },
  );

  it('draws model ceilings of 512 bytes per cycle per engine and 1,024 for both', () => {
    for (const chart of [alone, both])
      expect(referenceList(chart)).toEqual([
        ['engine_ceiling', 'bytes_per_cycle', 512],
        ['engine_ceiling_gbps', 'bandwidth_gbps', 614.4],
      ]);
    expect(referenceList(combined)).toEqual([
      ['both_engines_ceiling', 'bytes_per_cycle', 1024],
      ['both_engines_ceiling_gbps', 'bandwidth_gbps', 1228.8],
    ]);
    for (const chart of [alone, both, combined])
      for (const reference of chart.references) {
        expect(reference.source).toContain('Model ceiling, not a measurement');
        expect(chart.metrics.map((metric) => metric.key)).toContain(reference.metric);
      }
  });

  it('stays below its ceiling at every point, highest at the largest copy', () => {
    for (const chart of [alone, both, combined]) {
      const ceiling = chart.references[0].value;
      for (const series of chart.series) {
        const rates = series.rows.map((row) => value(row, 'bytes_per_cycle'));
        // The rate rises with the copy size, so the last point is the series' highest.
        expect(rates).toEqual(rates.toSorted((a, b) => a - b));
        for (const row of series.rows) {
          expect(value(row, 'bytes_per_cycle')).toBeLessThan(ceiling);
          expect(value(row, 'mbu_pct')).toBeLessThan(100);
          expect(value(row, 'mbu_pct')).toBe((value(row, 'bytes_per_cycle') / ceiling) * 100);
        }
      }
    }
    // The values the page quotes as the highest measured points.
    expect(at(alone, 'scalar', 2 * MIB, 'bytes_per_cycle')).toBeGreaterThan(
      at(alone, 'vector', 2 * MIB, 'bytes_per_cycle'),
    );
    expect(at(alone, 'scalar', 2 * MIB, 'bytes_per_cycle').toFixed(1)).toBe('511.0');
    expect(at(combined, 'combined', MIB, 'bytes_per_cycle').toFixed(1)).toBe('1018.2');
  });

  it('carries no flagged point: every trace is complete and executions agree within 0.003%', () => {
    for (const chart of [alone, both, combined])
      for (const series of chart.series)
        for (const row of series.rows) {
          expect(row.traces).toBe(chart === alone ? 6 : 3);
          expect(value(row, 'trace_spread_pct')).toBeGreaterThanOrEqual(0);
          expect(value(row, 'trace_spread_pct')).toBeLessThan(0.003);
        }
    expect(at(alone, 'vector', 32 * KIB, 'trace_spread_pct')).toBeCloseTo(0.00296, 5);
    const { limitations } = PSUM_SBUF_BANDWIDTH_RESULT.metadata;
    expect(limitations.some((text) => text.includes('no 2097152-byte point'))).toBe(true);
    expect(limitations.some((text) => text.includes('holds every copy of its burst'))).toBe(true);
    expect(limitations[0]).toContain('model ceilings');
  });

  // report.py:55-58 and plot.py:36: ns per copy = fixed + bytes / streaming rate.
  it('fits a fixed cost of 8.2 cycles per copy on ScalarE and 15.1 on VectorE', () => {
    const { rows } = trainium3Table(PSUM_SBUF_BANDWIDTH_RESULT, 'per-copy-fit');
    expect(rows.map((row) => row.engine)).toEqual(['scalar', 'vector']);
    const [scalar, vector] = rows;
    expect(scalar).toMatchObject({
      fixed_ns: 6.827061444863506,
      streaming_gbps: 614.4010815760283,
      points: 7,
    });
    expect(vector).toMatchObject({
      fixed_ns: 12.60303014996408,
      streaming_gbps: 614.4040618480585,
      points: 7,
    });
    expect(scalar.fixed_cycles).toBe(6.827061444863506 * 1.2);
    expect(vector.fixed_cycles).toBe(12.60303014996408 * 1.2);
    expect(value(scalar, 'fixed_cycles')).toBeCloseTo(8.19247, 5);
    expect(value(vector, 'fixed_cycles')).toBeCloseTo(15.12364, 5);
    expect(value(scalar, 'streaming_bytes_per_cycle')).toBeCloseTo(512.0009, 4);
    expect(value(vector, 'streaming_bytes_per_cycle')).toBeCloseTo(512.00338, 4);
    // The line passes within 0.04 ns of all seven medians of an engine.
    expect(value(scalar, 'max_abs_error_ns')).toBeLessThan(0.001);
    expect(value(vector, 'max_abs_error_ns')).toBeLessThan(0.04);
    for (const [engine, row] of [
      ['scalar', scalar],
      ['vector', vector],
    ] as const)
      for (const point of alone.series.find((series) => series.key === engine)!.rows) {
        const fitted =
          value(row, 'fixed_ns') + value(point, 'copy_bytes') / value(row, 'streaming_gbps');
        expect(Math.abs(fitted - value(point, 'copy_time_ns'))).toBeLessThanOrEqual(
          value(row, 'max_abs_error_ns') + 1e-9,
        );
      }
  });
});
