import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { blackwellLoadReference } from '../load';
import { blackwellCyclesToNs } from '../units';
import { TMA_RESULT } from './result';
import {
  TMA_CHARTS,
  TMA_CONNECTIONS,
  TMA_ENVELOPE_KEY,
  tmaChart,
  tmaConfiguration,
  tmaConnections,
  tmaCsvTable,
  tmaSeries,
  tmaSizes,
} from './view-model';

const KIB = 1024;
const SIZES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128].map((kib) => kib * KIB);
const HEIGHTS = [1, 2, 4, 8, 16, 32, 64, 128, 256];
const rowsOf = (points: readonly { row: unknown }[]) => points.map((point) => point.row);

describe('TMA result', () => {
  it('names its two source files at the pinned commit', () => {
    expect(TMA_RESULT.test).toBe('tma');
    expect(TMA_RESULT.metadata.sources.map((source) => source.path)).toEqual([
      'tma2d_throughput/tma2d_tput_results.csv',
      'tma2d_latency/tma2d_lat_results.csv',
    ]);
    expect(TMA_RESULT.charts.map((chart) => chart.id)).toEqual([...TMA_CHARTS]);
  });

  it('counts bytes in flight as CTAs x stages x tile bytes, with tiles 128 float32 wide', () => {
    for (const series of trainium3Chart(TMA_RESULT, 'throughput').series)
      for (const row of series.rows) {
        expect(row.box_width).toBe(128);
        expect(row.tile_bytes).toBe(128 * Number(row.box_height) * 4);
        expect(row.bytes_in_flight).toBe(
          Number(row.ctas_per_sm) * Number(row.stages) * Number(row.tile_bytes),
        );
        expect(row.stages).toBe(Number(series.dimensions.stages));
      }
    // Latency has no pipeline: one tile in flight per CTA.
    for (const row of trainium3Chart(TMA_RESULT, 'latency').series[0].rows) {
      expect(row.bytes_in_flight).toBe(Number(row.ctas_per_sm) * Number(row.tile_bytes));
      expect(row.latency_ns).toBe(blackwellCyclesToNs(Number(row.latency_cycles)));
      expect(row.latency_min_ns).toBe(blackwellCyclesToNs(Number(row.latency_min_cycles)));
      expect(row.latency_max_ns).toBe(blackwellCyclesToNs(Number(row.latency_max_cycles)));
    }
  });

  it('marks as best the highest throughput of the configurations at each bytes in flight', () => {
    const rows = trainium3Chart(TMA_RESULT, 'throughput').series.flatMap((entry) => entry.rows);
    expect(rows).toHaveLength(24);
    for (const size of SIZES) {
      const here = rows.filter((row) => row.bytes_in_flight === size);
      const best = here.filter((row) => row.best === true);
      expect(best).toHaveLength(1);
      expect(best[0].throughput_tbps).toBe(
        Math.max(...here.map((row) => Number(row.throughput_tbps))),
      );
    }
    expect(rows.filter((row) => row.best === true).map((row) => row.stages)).toEqual([
      // In series order: 1 stage wins at 512 B, 1 KiB and 128 KiB, 2 stages at 2 to 8 KiB and
      // 4 stages at 16 to 64 KiB.
      1, 1, 1, 2, 2, 2, 4, 4, 4,
    ]);
  });

  it('carries the configuration every point of a sweep shares, from the rows and the kernels', () => {
    const throughput = tmaConfiguration(TMA_RESULT, 'throughput');
    expect(throughput).toEqual({
      ctas_per_sm: 1,
      threads_per_cta: 32,
      tile_width_float32: 128,
      tile_heights: HEIGHTS,
      kernel: 'tma2d_throughput/tma2d_tput.cu',
      pipeline_stages: [1, 2, 4],
    });
    expect(tmaConfiguration(TMA_RESULT, 'latency')).toEqual({
      ctas_per_sm: 1,
      threads_per_cta: 32,
      tile_width_float32: 128,
      tile_heights: HEIGHTS,
      kernel: 'tma2d_latency/tma2d_lat.cu',
      loads_per_cta: 1,
    });
    // The rows agree with what the page prints under its title.
    for (const chart of TMA_CHARTS) {
      const configuration = tmaConfiguration(TMA_RESULT, chart);
      for (const series of trainium3Chart(TMA_RESULT, chart).series)
        for (const row of series.rows) {
          expect(row.ctas_per_sm).toBe(configuration.ctas_per_sm);
          expect(row.box_width).toBe(configuration.tile_width_float32);
          expect(configuration.tile_heights).toContain(Number(row.box_height));
        }
    }
  });
});

describe('TMA view model', () => {
  it('draws throughput from one chart and latency from the other', () => {
    expect(tmaChart('throughput_tbps')).toBe('throughput');
    expect(tmaChart('latency_ns')).toBe('latency');
  });

  it('offers two ways to join the throughput dots and none for latency', () => {
    expect(TMA_CONNECTIONS).toEqual(['envelope', 'stages']);
    expect(tmaConnections('throughput_tbps')).toEqual(['envelope', 'stages']);
    // One load per CTA, no pipeline: one configuration per bytes in flight.
    expect(tmaConnections('latency_ns')).toEqual([]);
  });

  it('joins the highest throughput at each bytes in flight and leaves the rest as dots', () => {
    const drawn = tmaSeries(TMA_RESULT, 'throughput_tbps', 'envelope');
    expect(drawn.map((entry) => [entry.key, entry.stages])).toEqual([[TMA_ENVELOPE_KEY, null]]);
    const [{ points, scatter }] = drawn;
    expect(points.map((point) => point.x)).toEqual(SIZES);
    expect(points.length + scatter.length).toBe(24);
    for (const point of points) {
      expect(point.row.best).toBe(true);
      expect(point.id).toBeUndefined();
      expect(point.seriesKey).toBe(TMA_ENVELOPE_KEY);
      // No dot off the line lies above the line.
      for (const dot of scatter.filter((other) => other.x === point.x))
        expect(dot.y).toBeLessThan(point.y);
    }
    // The envelope rises to its last point: one stage of a 128 x 256 tile.
    const peak = points.at(-1)!;
    expect(peak.y).toBeCloseTo(7.26, 2);
    expect(peak.row).toMatchObject({ box_height: 256, tile_bytes: 128 * KIB, stages: 1 });
    expect(points.find((point) => point.x === 64 * KIB)!.row).toMatchObject({
      stages: 4,
      box_height: 32,
    });
    // Each dot off the line is told apart, also where several share a bytes in flight.
    expect(scatter).toHaveLength(15);
    expect(new Set(scatter.map((dot) => dot.id)).size).toBe(15);
    expect(scatter.every((dot) => dot.row.best === false)).toBe(true);
    expect(scatter.every((dot) => dot.seriesKey === TMA_ENVELOPE_KEY)).toBe(true);
    expect(scatter.filter((dot) => dot.x === 8 * KIB).map((dot) => dot.id)).toEqual([
      'stages_1/8192',
      'stages_4/8192',
    ]);
    const sizes = scatter.map((dot) => dot.x);
    expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
  });

  it('joins every throughput row by number of pipeline stages, with no dot off a line', () => {
    const drawn = tmaSeries(TMA_RESULT, 'throughput_tbps', 'stages');
    expect(drawn.map((entry) => [entry.key, entry.stages, entry.points.length])).toEqual([
      ['throughput/stages_1', 1, 9],
      ['throughput/stages_2', 2, 8],
      ['throughput/stages_4', 4, 7],
    ]);
    for (const entry of drawn) {
      expect(entry.scatter).toEqual([]);
      const sizes = entry.points.map((point) => point.x);
      expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
      for (const point of entry.points) expect(point.seriesKey).toBe(entry.key);
    }
    // Four stages reach about the same as the peak with 64 KiB in flight.
    const four = drawn[2].points.find((point) => point.x === 64 * KIB)!;
    expect(four.y).toBeCloseTo(7.223, 3);
    // Both ways of joining draw the same 24 rows.
    const [envelope] = tmaSeries(TMA_RESULT, 'throughput_tbps', 'envelope');
    expect(new Set(drawn.flatMap((entry) => rowsOf(entry.points)))).toEqual(
      new Set([...rowsOf(envelope.points), ...rowsOf(envelope.scatter)]),
    );
  });

  it('keeps the 8 TB/s reference for throughput and none for latency', () => {
    expect(blackwellLoadReference(TMA_RESULT, 'throughput', 'throughput_tbps')).toEqual({
      key: 'hbm_peak',
      value: 8,
    });
    expect(blackwellLoadReference(TMA_RESULT, 'latency', 'latency_ns')).toBeNull();
  });

  it('draws latency as one line of nine medians, each with its fastest and slowest CTA', () => {
    // The way of joining does not apply to latency.
    for (const connection of TMA_CONNECTIONS) {
      const drawn = tmaSeries(TMA_RESULT, 'latency_ns', connection);
      expect(drawn.map((entry) => [entry.key, entry.stages])).toEqual([['latency/tma', null]]);
      const [{ points, scatter }] = drawn;
      expect(scatter).toEqual([]);
      expect(points.map((point) => point.x)).toEqual(SIZES);
      expect(points.map((point) => point.row.box_height)).toEqual(HEIGHTS);
      expect(points[1].row).toMatchObject({ latency_cycles: 1413, box_height: 2 });
      expect(points[1].y).toBeCloseTo(1413 / 1.965, 9);
      expect(points.at(-1)!.row.latency_cycles).toBe(9559);
      for (const point of points) {
        const [low, high] = point.spread!;
        expect(low).toBeLessThanOrEqual(point.y);
        expect(high).toBeGreaterThanOrEqual(point.y);
        expect(high).toBe(Number(point.row.latency_max_ns));
      }
      // 128 x 4: the whisker runs from the fastest to the slowest CTA.
      expect(points[2].spread![0]).toBeCloseTo(927 / 1.965, 9);
      expect(points[2].spread![1]).toBeCloseTo(2474 / 1.965, 9);
      // 128 x 2: the fastest CTA of the further launch (1,521 cycles) is slower than the median,
      // so the whisker starts at the median.
      expect(points[1].row.latency_min_cycles).toBe(1521);
      expect(points[1].spread![0]).toBe(points[1].y);
    }
  });

  it('ticks the x axis at every measured bytes in flight', () => {
    expect(tmaSizes(TMA_RESULT, 'throughput_tbps')).toEqual(SIZES);
    expect(tmaSizes(TMA_RESULT, 'latency_ns')).toEqual(SIZES);
  });

  it('exports every row of the drawn chart', () => {
    const throughput = tmaCsvTable(TMA_RESULT, 'throughput_tbps');
    expect(throughput.rows).toHaveLength(24);
    expect(throughput.headers.slice(0, 2)).toEqual(['series', 'stages']);
    expect(throughput.headers).toContain('best');
    expect(throughput.headers).not.toContain('mbu_pct');
    const latency = tmaCsvTable(TMA_RESULT, 'latency_ns');
    expect(latency.rows).toHaveLength(9);
    expect(latency.headers).toContain('latency_min_ns');
  });
});
