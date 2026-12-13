import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { ASYNC_COPY_RESULT } from './result';
import {
  ASYNC_COPY_CHARTS,
  ASYNC_COPY_CONFIGS,
  ASYNC_COPY_GROUPINGS,
  ASYNC_COPY_METRICS,
  asyncCopyChart,
  asyncCopyControls,
  asyncCopyCsvTable,
  asyncCopyDimension,
  asyncCopyReference,
  asyncCopySeries,
  type AsyncCopySelection,
} from './view-model';

const selection = (overrides: Partial<AsyncCopySelection> = {}): AsyncCopySelection => ({
  metric: 'throughput_tbps',
  config: 'mha',
  grouping: 'stages',
  ...overrides,
});
const series = (overrides: Partial<AsyncCopySelection> = {}) =>
  asyncCopySeries(ASYNC_COPY_RESULT, selection(overrides));
const KIB = 1024;

describe('async copy view model', () => {
  it('maps a selection to one chart of the result', () => {
    expect(ASYNC_COPY_RESULT.charts.map((chart) => chart.id)).toEqual([...ASYNC_COPY_CHARTS]);
    expect(asyncCopyChart(selection())).toBe('mha-throughput');
    expect(asyncCopyChart(selection({ metric: 'mbu_pct', config: 'mla' }))).toBe('mla-throughput');
    // Latency is one sweep, whatever the kernel config was left at.
    for (const config of ASYNC_COPY_CONFIGS)
      expect(asyncCopyChart(selection({ metric: 'latency_ns', config }))).toBe('latency');
    expect(ASYNC_COPY_METRICS).toEqual(['throughput_tbps', 'mbu_pct', 'latency_ns']);
  });

  it('offers Kernel config for throughput and Group by for the MLA sweep only', () => {
    expect(asyncCopyControls(selection())).toEqual({ config: true, grouping: false });
    expect(asyncCopyControls(selection({ config: 'mla' }))).toEqual({
      config: true,
      grouping: true,
    });
    expect(asyncCopyControls(selection({ metric: 'latency_ns', config: 'mla' }))).toEqual({
      config: false,
      grouping: false,
    });
  });

  it('draws the MHA sweep as one line per load size through the best configurations', () => {
    const drawn = series();
    expect(drawn.map((entry) => [entry.key, entry.dimension, entry.value])).toEqual([
      ['mha-throughput/load_bytes_4', 'load_bytes', 4],
      ['mha-throughput/load_bytes_8', 'load_bytes', 8],
      ['mha-throughput/load_bytes_16', 'load_bytes', 16],
    ]);
    const wide = drawn[2];
    expect(wide.points.map((point) => point.x / KIB)).toEqual([
      1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64,
    ]);
    // 16 B loads saturate near 6.6 TB/s from 32 KiB in flight.
    expect(wide.points.at(-3)!.y).toBeCloseTo(6.553, 3);
    expect(wide.points.at(-1)!.y).toBeCloseTo(6.69, 2);
    // 4 B loads stop at 16 KiB: 4 CTAs x 4 stages x 256 threads x 4 B.
    expect(drawn[0].points.at(-1)).toMatchObject({ x: 16 * KIB });
    expect(drawn[0].points.at(-1)!.y).toBeCloseTo(4.248, 3);
    for (const entry of drawn)
      for (const point of entry.points) {
        expect(point.seriesKey).toBe(entry.key);
        expect(point.row.best).toBe(true);
        expect(point.flagged).toBe(false);
      }
  });

  it('counts the configurations measured at a point', () => {
    const chart = trainium3Chart(ASYNC_COPY_RESULT, 'mha-throughput');
    const drawn = series();
    for (const [index, entry] of drawn.entries()) {
      const rows = chart.series[index].rows;
      expect(entry.points.reduce((sum, point) => sum + point.configurations, 0)).toBe(rows.length);
      for (const point of entry.points)
        expect(point.configurations).toBe(
          rows.filter((row) => row.bytes_in_flight === point.x).length,
        );
    }
    // 16 KiB of 16 B loads: 4x1x256, 2x2x256, 1x4x256, 4x2x128, 2x4x128 and 4x4x64.
    expect(drawn[2].points.find((point) => point.x === 16 * KIB)!.configurations).toBe(6);
  });

  it('plots the same points as memory bandwidth utilization of 8 TB/s', () => {
    const tbps = series();
    const mbu = series({ metric: 'mbu_pct' });
    expect(mbu.map((entry) => entry.key)).toEqual(tbps.map((entry) => entry.key));
    for (const [index, entry] of mbu.entries())
      for (const [at, point] of entry.points.entries())
        expect(point.y).toBeCloseTo((tbps[index].points[at].y / 8) * 100, 12);
  });

  it('joins the MLA sweep by stages or by load warps, and marks the kernel’s own configuration', () => {
    const byStages = series({ config: 'mla' });
    expect(asyncCopyDimension(selection({ config: 'mla' }))).toBe('stages');
    expect(
      byStages.map((entry) => [entry.value, entry.points.map((point) => point.x / KIB)]),
    ).toEqual([
      [4, [4, 8, 16]],
      [8, [8, 16, 32]],
      [12, [12, 24, 48]],
      [16, [16, 32]],
    ]);
    const byWarps = series({ config: 'mla', grouping: 'load_warps' });
    expect(byWarps.map((entry) => [entry.key, entry.points.map((point) => point.x / KIB)])).toEqual(
      [
        ['mla-throughput/load_warps_2', [4, 8, 12, 16]],
        ['mla-throughput/load_warps_4', [8, 16, 24, 32]],
        ['mla-throughput/load_warps_8', [16, 32, 48]],
      ],
    );
    for (const drawn of [byStages, byWarps]) {
      const points = drawn.flatMap((entry) => entry.points);
      expect(points).toHaveLength(11);
      const flagged = points.filter((point) => point.flagged);
      expect(flagged).toHaveLength(1);
      expect(flagged[0].row).toMatchObject({ stages: 12, load_warps: 2 });
      expect(flagged[0].y).toBeCloseTo(2.258, 3);
    }
    expect(ASYNC_COPY_GROUPINGS).toEqual(['stages', 'load_warps']);
  });

  it('draws latency as one line: the lowest median over every load size, in nanoseconds', () => {
    const drawn = series({ metric: 'latency_ns', config: 'mla', grouping: 'load_warps' });
    expect(drawn.map((entry) => [entry.key, entry.dimension, entry.value])).toEqual([
      ['latency/ldgsts', null, null],
    ]);
    expect(asyncCopyDimension(selection({ metric: 'latency_ns' }))).toBeNull();
    const [{ points }] = drawn;
    expect(points).toHaveLength(14);
    expect(points[0]).toMatchObject({ x: 128, configurations: 1 });
    expect(points[0].y).toBeCloseTo(1200 / 1.965, 9);
    // 2 KiB in flight was measured in eight configurations; 4 CTAs of 128 threads with 4 B loads
    // has the lowest median.
    const twoKib = points.find((point) => point.x === 2 * KIB)!;
    expect(twoKib.configurations).toBe(8);
    expect(twoKib.row).toMatchObject({ latency_cycles: 1141, load_bytes: 4, ctas_per_sm: 4 });
    // 16 KiB: 4 CTAs of 256 threads with 16 B loads, the only configuration that large.
    const last = points.at(-1)!;
    expect(last).toMatchObject({ x: 16 * KIB, configurations: 1 });
    expect(last.row.latency_cycles).toBe(2177);
    for (const point of points) expect(point.flagged).toBe(false);
  });

  it('gives the HBM reference in the unit of the Y-axis, and none for latency', () => {
    expect(asyncCopyReference(ASYNC_COPY_RESULT, selection())).toEqual({
      key: 'hbm_peak',
      value: 8,
    });
    expect(asyncCopyReference(ASYNC_COPY_RESULT, selection({ metric: 'mbu_pct' }))).toEqual({
      key: 'mbu_reference',
      value: 100,
    });
    expect(asyncCopyReference(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns' }))).toBeNull();
  });

  it('exports every measured configuration of the drawn chart, not only the best ones', () => {
    const table = asyncCopyCsvTable(ASYNC_COPY_RESULT, selection());
    expect(table.headers.slice(0, 4)).toEqual([
      'series',
      'load_bytes',
      'bytes_in_flight',
      'throughput_tbps',
    ]);
    expect(table.headers).toContain('best');
    expect(table.headers).toContain('mbu_pct');
    expect(table.rows).toHaveLength(108);
    expect(asyncCopyCsvTable(ASYNC_COPY_RESULT, selection({ config: 'mla' })).rows).toHaveLength(
      11,
    );
    const latency = asyncCopyCsvTable(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns' }));
    expect(latency.rows).toHaveLength(48);
    expect(latency.headers).toContain('latency_ns');
  });
});
