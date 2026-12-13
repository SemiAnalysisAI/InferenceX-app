import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { TMA_MULTICAST_RESULT } from './result';
import {
  MULTICAST_CHART,
  MULTICAST_METRICS,
  MULTICAST_SHARINGS,
  multicastConfiguration,
  multicastCsvTable,
  multicastSeries,
  multicastTickLabel,
  multicastTicks,
  multicastYAxis,
} from './view-model';

const KIB = 1024;
const chart = trainium3Chart(TMA_MULTICAST_RESULT, MULTICAST_CHART);

describe('TMA multicast result', () => {
  it('names its source file and holds 45 box shapes per way of sharing', () => {
    expect(TMA_MULTICAST_RESULT.test).toBe('tma-multicast');
    expect(TMA_MULTICAST_RESULT.metadata.sources.map((source) => source.path)).toEqual([
      'tma2dmcast_throughput/tma2dmcast_sweep_full.csv',
    ]);
    expect(chart.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['baseline', 45],
      ['explicit', 45],
      ['implicit', 45],
    ]);
    expect(chart.x).toEqual({ key: 'bytes_in_flight', unit: 'B', scale: 'linear' });
    // As the repository's figure, the chart has no reference line.
    expect(chart.references).toEqual([]);
  });

  it('gives the configuration every point shares, read from the kernel source', () => {
    const configuration = multicastConfiguration(TMA_MULTICAST_RESULT);
    expect(configuration).toEqual({
      ctas_per_sm: 1,
      threads_per_cta: 128,
      load_warps_per_cta: 4,
      tiles_in_flight_per_warp: 1,
      tile_widths_float32: [32, 64, 128],
      cluster_sizes: [1, 2],
      kernel: 'tma2dmcast_throughput/tma2dmcast_tput.cu',
    });
    // The rows agree with it: a warp is 32 threads, and the points differ in the two lists.
    expect(configuration.threads_per_cta).toBe(configuration.load_warps_per_cta * 32);
    const rows = chart.series.flatMap((series) => series.rows);
    const values = (column: string) =>
      [...new Set(rows.map((row) => Number(row[column])))].toSorted((a, b) => a - b);
    expect(values('box_width')).toEqual([...configuration.tile_widths_float32]);
    expect(values('cluster_size')).toEqual([...configuration.cluster_sizes]);
    for (const row of rows)
      expect(row.bytes_in_flight).toBe(
        configuration.load_warps_per_cta *
          configuration.tiles_in_flight_per_warp *
          Number(row.tile_bytes),
      );
    expect(() => multicastConfiguration({ ...TMA_MULTICAST_RESULT, extras: undefined })).toThrow(
      'no configuration',
    );
  });

  it('computes both metrics from the counters of a row', () => {
    for (const series of chart.series)
      for (const row of series.rows) {
        expect(row.cluster_size).toBe(series.key === 'baseline' ? 1 : 2);
        // Four load warps, one tile each.
        expect(row.bytes_in_flight).toBe(4 * Number(row.tile_bytes));
        expect(row.tile_bytes).toBe(Number(row.box_width) * Number(row.box_height) * 4);
        expect(row.smem_fill_tbps).toBeCloseTo(
          Number(row.smem_bytes) / Number(row.gpu_time_ns) / 1000,
          12,
        );
        expect(row.l2_bytes_per_smem_byte).toBeCloseTo(
          (Number(row.l2_read_sectors) * 32) / Number(row.smem_bytes),
          12,
        );
      }
  });

  it('marks as best the box shape with the highest fill throughput at each bytes in flight', () => {
    for (const series of chart.series) {
      const sizes = new Set(series.rows.map((row) => Number(row.bytes_in_flight)));
      expect(sizes.size).toBe(20);
      for (const size of sizes) {
        const here = series.rows.filter((row) => row.bytes_in_flight === size);
        const best = here.filter((row) => row.best === true);
        expect(best).toHaveLength(1);
        expect(best[0].smem_fill_tbps).toBe(
          Math.max(...here.map((row) => Number(row.smem_fill_tbps))),
        );
      }
    }
  });
});

describe('TMA multicast view model', () => {
  it('draws one line per way of sharing through the best shapes', () => {
    expect(MULTICAST_METRICS).toEqual(['smem_fill_tbps', 'l2_bytes_per_smem_byte']);
    const drawn = multicastSeries(TMA_MULTICAST_RESULT, 'smem_fill_tbps');
    expect(drawn.map((entry) => [entry.key, entry.sharing, entry.clusterSize])).toEqual([
      ['multicast/baseline', 'baseline', 1],
      ['multicast/explicit', 'explicit', 2],
      ['multicast/implicit', 'implicit', 2],
    ]);
    expect(drawn.map((entry) => entry.sharing)).toEqual([...MULTICAST_SHARINGS]);
    for (const entry of drawn) {
      expect(entry.points).toHaveLength(20);
      expect(entry.points[0]).toMatchObject({ x: 4 * KIB, shapes: 2 });
      expect(entry.points[1]).toMatchObject({ x: 8 * KIB, shapes: 3 });
      expect(entry.points.at(-1)!.x).toBe(224 * KIB);
      for (const point of entry.points) {
        expect(point.row.best).toBe(true);
        expect(point).toMatchObject({
          seriesKey: entry.key,
          sharing: entry.sharing,
          clusterSize: entry.clusterSize,
        });
      }
    }
  });

  it('shows a cluster of 2 filling shared memory faster than HBM is read', () => {
    const [baseline, explicit, implicit] = multicastSeries(TMA_MULTICAST_RESULT, 'smem_fill_tbps');
    const last = (points: typeof baseline.points) => points.at(-1)!.y;
    // Without sharing the fill rate is the HBM read rate; a cluster of 2 gets each read twice.
    expect(Math.max(...baseline.points.map((point) => point.y))).toBeCloseTo(7.226, 3);
    expect(last(baseline.points)).toBeCloseTo(7.007, 3);
    expect(last(explicit.points)).toBeCloseTo(13.118, 3);
    expect(last(implicit.points)).toBeCloseTo(13.3, 3);
    // The fill axis starts at zero and has no range of its own.
    expect(multicastYAxis('smem_fill_tbps')).toBeUndefined();
  });

  it('shows explicit multicast halving the L2 traffic and implicit losing ground above 64 KiB', () => {
    const [baseline, explicit, implicit] = multicastSeries(
      TMA_MULTICAST_RESULT,
      'l2_bytes_per_smem_byte',
    );
    for (const point of baseline.points) expect(point.y).toBe(1);
    for (const point of explicit.points) expect(point.y).toBe(0.5);
    expect(implicit.points[0].y).toBe(0.5);
    const at = (kib: number) => implicit.points.find((point) => point.x === kib * KIB)!.y;
    expect(at(64)).toBeCloseTo(0.5102, 4);
    // The dip of the figure's dashed line at 120 KiB.
    expect(at(112)).toBeCloseTo(0.5691, 4);
    expect(at(120)).toBeCloseTo(0.5483, 4);
    expect(at(128)).toBeCloseTo(0.5771, 4);
    expect(implicit.points.at(-1)!.y).toBeCloseTo(0.628, 3);
  });

  it('gives the L2 axis the range of the figure, which holds every point', () => {
    const axis = multicastYAxis('l2_bytes_per_smem_byte')!;
    expect(axis.domain).toEqual([0.45, 1.05]);
    expect(axis.tickValues).toEqual([0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    expect(axis.tickValues.map(axis.tickFormat)).toEqual([
      '0.5',
      '0.6',
      '0.7',
      '0.8',
      '0.9',
      '1.0',
    ]);
    for (const entry of multicastSeries(TMA_MULTICAST_RESULT, 'l2_bytes_per_smem_byte'))
      for (const point of entry.points) {
        expect(point.y).toBeGreaterThanOrEqual(0.5);
        expect(point.y).toBeLessThanOrEqual(1);
      }
  });

  it('ticks the linear axis at every measured size, in KiB', () => {
    const ticks = multicastTicks(TMA_MULTICAST_RESULT);
    expect(ticks.map(multicastTickLabel)).toEqual(
      [4, 8, 16, 24, 32, 40, 48, 56, 64, 80, 88, 96, 104, 112, 120, 128, 144, 160, 192, 224].map(
        String,
      ),
    );
    // The ticks are the x values of every drawn line.
    for (const entry of multicastSeries(TMA_MULTICAST_RESULT, 'smem_fill_tbps'))
      expect(entry.points.map((point) => point.x)).toEqual(ticks);
  });

  it('exports every measured box shape', () => {
    const table = multicastCsvTable(TMA_MULTICAST_RESULT);
    expect(table.headers.slice(0, 2)).toEqual(['series', 'sharing']);
    expect(table.rows).toHaveLength(135);
    expect(table.headers).toContain('best');
  });
});
