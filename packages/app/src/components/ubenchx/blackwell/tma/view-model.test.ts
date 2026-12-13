import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { blackwellLoadReference } from '../load';
import { blackwellCyclesToNs } from '../units';
import { TMA_RESULT } from './result';
import { TMA_CHARTS, tmaChart, tmaCsvTable, tmaSeries } from './view-model';

const KIB = 1024;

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
        expect(row.mbu_pct).toBe((Number(row.throughput_tbps) / 8) * 100);
      }
    // Latency has no pipeline: one tile in flight per CTA.
    for (const row of trainium3Chart(TMA_RESULT, 'latency').series[0].rows) {
      expect(row.bytes_in_flight).toBe(Number(row.ctas_per_sm) * Number(row.tile_bytes));
      expect(row.latency_ns).toBe(blackwellCyclesToNs(Number(row.latency_cycles)));
      expect(row.latency_min_ns).toBe(blackwellCyclesToNs(Number(row.latency_min_cycles)));
      expect(row.latency_max_ns).toBe(blackwellCyclesToNs(Number(row.latency_max_cycles)));
    }
  });
});

describe('TMA view model', () => {
  it('draws throughput and utilization from one chart and latency from the other', () => {
    expect(tmaChart('throughput_tbps')).toBe('throughput');
    expect(tmaChart('mbu_pct')).toBe('throughput');
    expect(tmaChart('latency_ns')).toBe('latency');
  });

  it('draws every throughput row as one line per number of pipeline stages', () => {
    const drawn = tmaSeries(TMA_RESULT, 'throughput_tbps');
    expect(drawn.map((entry) => [entry.key, entry.stages, entry.points.length])).toEqual([
      ['throughput/stages_1', 1, 9],
      ['throughput/stages_2', 2, 8],
      ['throughput/stages_4', 4, 7],
    ]);
    for (const entry of drawn) {
      const sizes = entry.points.map((point) => point.x);
      expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
      for (const point of entry.points) expect(point.seriesKey).toBe(entry.key);
    }
    // One stage of a 128 x 256 box: 128 KiB in flight, the highest row of the sweep.
    const peak = drawn[0].points.at(-1)!;
    expect(peak.x).toBe(128 * KIB);
    expect(peak.y).toBeCloseTo(7.26, 2);
    expect(peak.row).toMatchObject({ box_height: 256, tile_bytes: 128 * KIB, stages: 1 });
    // Four stages reach about the same with 64 KiB in flight.
    const four = drawn[2].points.find((point) => point.x === 64 * KIB)!;
    expect(four.y).toBeCloseTo(7.223, 3);
  });

  it('draws utilization as the same rows over 8 TB/s', () => {
    const tbps = tmaSeries(TMA_RESULT, 'throughput_tbps');
    const mbu = tmaSeries(TMA_RESULT, 'mbu_pct');
    for (const [index, entry] of mbu.entries())
      expect(entry.points.map((point) => point.y)).toEqual(
        tbps[index].points.map((point) => (point.y / 8) * 100),
      );
    expect(blackwellLoadReference(TMA_RESULT, 'throughput', 'mbu_pct')).toEqual({
      key: 'mbu_reference',
      value: 100,
    });
    expect(blackwellLoadReference(TMA_RESULT, 'throughput', 'throughput_tbps')).toEqual({
      key: 'hbm_peak',
      value: 8,
    });
  });

  it('draws latency as one line of nine box heights, in nanoseconds', () => {
    const drawn = tmaSeries(TMA_RESULT, 'latency_ns');
    expect(drawn.map((entry) => [entry.key, entry.stages])).toEqual([['latency/tma', null]]);
    const [{ points }] = drawn;
    expect(points.map((point) => point.x)).toEqual(
      [0.5, 1, 2, 4, 8, 16, 32, 64, 128].map((kib) => kib * KIB),
    );
    expect(points[1].row).toMatchObject({ latency_cycles: 1413, box_height: 2 });
    expect(points[1].y).toBeCloseTo(1413 / 1.965, 9);
    expect(points.at(-1)!.row.latency_cycles).toBe(9559);
    expect(blackwellLoadReference(TMA_RESULT, 'latency', 'latency_ns')).toBeNull();
  });

  it('exports every row of the drawn chart', () => {
    const throughput = tmaCsvTable(TMA_RESULT, 'mbu_pct');
    expect(throughput.rows).toHaveLength(24);
    expect(throughput.headers.slice(0, 2)).toEqual(['series', 'stages']);
    expect(throughput.headers).toContain('mbu_pct');
    const latency = tmaCsvTable(TMA_RESULT, 'latency_ns');
    expect(latency.rows).toHaveLength(9);
    expect(latency.headers).toContain('latency_min_ns');
  });
});
