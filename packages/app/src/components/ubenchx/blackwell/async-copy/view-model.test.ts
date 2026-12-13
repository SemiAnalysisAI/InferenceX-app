import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number } from '../../trainium3/dataset';
import { blackwellLoadReference } from '../load';
import { ASYNC_COPY_RESULT } from './result';
import {
  ASYNC_COPY_CHARTS,
  ASYNC_COPY_CONFIGS,
  ASYNC_COPY_GROUPINGS,
  MHA_THROUGHPUT_TICKS,
  asyncCopyChart,
  asyncCopyConfiguration,
  asyncCopyControls,
  asyncCopyCsvTable,
  asyncCopyDimension,
  asyncCopySeries,
  asyncCopyXAxis,
  type AsyncCopySelection,
  type AsyncCopySeries,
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
const sizes = (entry: AsyncCopySeries) => entry.points.map((point) => point.x / KIB);
const drawnRows = (drawn: AsyncCopySeries[]) =>
  drawn.flatMap((entry) => [...entry.points, ...entry.scatter].map((point) => point.row));
const apiRows = (chart: string) =>
  trainium3Chart(ASYNC_COPY_RESULT, chart).series.flatMap((entry) => entry.rows);

describe('asynchronous copy view model', () => {
  it('maps a chart option and a Y-axis to one chart of the result', () => {
    expect(ASYNC_COPY_RESULT.charts.map((chart) => chart.id)).toEqual([...ASYNC_COPY_CHARTS]);
    expect(ASYNC_COPY_CONFIGS).toEqual(['mha', 'mla']);
    expect(asyncCopyChart(selection())).toBe('mha-throughput');
    expect(asyncCopyChart(selection({ config: 'mla' }))).toBe('mla-throughput');
    expect(asyncCopyChart(selection({ metric: 'latency_ns' }))).toBe('mha-latency');
    expect(asyncCopyChart(selection({ metric: 'latency_ns', config: 'mla' }))).toBe('mla-latency');
  });

  it('offers Connect points by for the throughput of the MLA sweep only', () => {
    expect(ASYNC_COPY_GROUPINGS).toEqual(['stages', 'load_warps', 'envelope']);
    expect(asyncCopyControls(selection())).toEqual({ grouping: false });
    expect(asyncCopyControls(selection({ config: 'mla' }))).toEqual({ grouping: true });
    for (const config of ASYNC_COPY_CONFIGS)
      expect(asyncCopyControls(selection({ metric: 'latency_ns', config }))).toEqual({
        grouping: false,
      });
    // The latency rows of the MLA option have no stages and one configuration at each size.
    const rows = apiRows('mla-latency');
    expect(rows.every((row) => !('stages' in row))).toBe(true);
    expect(new Set(rows.map((row) => row.bytes_in_flight)).size).toBe(rows.length);
  });

  it('draws the MHA sweep as one envelope per load type over the faint dots of the rest', () => {
    const drawn = series();
    expect(drawn.map((entry) => [entry.key, entry.dimension, entry.value, entry.loadType])).toEqual(
      [
        ['mha-throughput/load_bytes_4', 'load_bytes', 4, 'float'],
        ['mha-throughput/load_bytes_8', 'load_bytes', 8, 'float2'],
        ['mha-throughput/load_bytes_16', 'load_bytes', 16, 'float4'],
      ],
    );
    const wide = drawn[2];
    expect(sizes(wide)).toEqual([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64]);
    // The line is the `best` rows; every other configuration of the load type is a dot.
    for (const entry of drawn) {
      expect(entry.points).toHaveLength(12);
      expect(entry.scatter).toHaveLength(24);
      expect(entry.points.every((point) => point.row.best === true)).toBe(true);
      expect(entry.scatter.every((point) => point.row.best === false)).toBe(true);
      expect(entry.points.every((point) => point.id === undefined)).toBe(true);
      // The dots of a series at one size are told apart by their configuration.
      const ids = entry.scatter.map((point) => `${point.x}/${point.id}`);
      expect(new Set(ids).size).toBe(ids.length);
      // A dot never lies above the line at its size.
      for (const dot of entry.scatter) {
        const top = entry.points.find((point) => point.x === dot.x)!;
        expect(dot.y).toBeLessThanOrEqual(top.y);
        expect(dot.configurations).toBe(top.configurations);
      }
    }
    expect(drawnRows(drawn)).toHaveLength(108);
    // 32 KiB in flight with 16 B loads: 4 CTAs x 2 stages x 256 threads beats the other two.
    const peak = wide.points.find((point) => point.x === 32 * KIB)!;
    expect(peak.row).toMatchObject({ ctas_per_sm: 4, stages: 2, threads_per_cta: 256 });
    expect(peak.y).toBeCloseTo(6.553, 3);
    expect(peak.configurations).toBe(3);
    expect(wide.scatter.filter((point) => point.x === 32 * KIB)).toHaveLength(2);
    expect(wide.scatter.find((point) => point.x === 32 * KIB)!.id).toMatch(/^\d+x\d+x\d+x16$/u);
    // A size only one configuration reaches has no dot.
    expect(wide.points.at(-1)).toMatchObject({ x: 64 * KIB, configurations: 1 });
    expect(drawn.flatMap((entry) => entry.points).some((point) => point.flagged)).toBe(false);
  });

  it('joins the MLA sweep by pipeline stages, by load warps, or along its envelope', () => {
    const byStages = series({ config: 'mla' });
    expect(byStages.map((entry) => [entry.key, sizes(entry)])).toEqual([
      ['mla-throughput/stages_4', [4, 8, 16]],
      ['mla-throughput/stages_8', [8, 16, 32]],
      ['mla-throughput/stages_12', [12, 24, 48]],
      ['mla-throughput/stages_16', [16, 32]],
    ]);
    const byWarps = series({ config: 'mla', grouping: 'load_warps' });
    expect(byWarps.map((entry) => [entry.key, entry.threads, sizes(entry)])).toEqual([
      ['mla-throughput/load_warps_2', 64, [4, 8, 12, 16]],
      ['mla-throughput/load_warps_4', 128, [8, 16, 24, 32]],
      ['mla-throughput/load_warps_8', 256, [16, 32, 48]],
    ]);
    // Every configuration is on a line: a stage or warp count has one at each size.
    for (const drawn of [byStages, byWarps]) {
      expect(drawn.every((entry) => entry.scatter.length === 0)).toBe(true);
      expect(drawn.flatMap((entry) => entry.points)).toHaveLength(11);
      for (const entry of drawn) expect(new Set(sizes(entry)).size).toBe(entry.points.length);
    }

    const [envelope, ...others] = series({ config: 'mla', grouping: 'envelope' });
    expect(others).toEqual([]);
    expect(envelope).toMatchObject({ key: 'mla-throughput/ldgsts', dimension: null, value: null });
    expect(sizes(envelope)).toEqual([4, 8, 12, 16, 24, 32, 48]);
    expect(envelope.points.map((point) => point.row.stages)).toEqual([4, 4, 12, 4, 12, 8, 12]);
    // The four configurations under the envelope stay as dots.
    expect(
      envelope.scatter.map((point) => [point.x / KIB, point.row.stages, point.row.load_warps]),
    ).toEqual([
      [8, 8, 2],
      [16, 8, 4],
      [16, 16, 2],
      [32, 16, 4],
    ]);
    // All three choices draw the same eleven rows.
    for (const drawn of [byStages, byWarps, [envelope]])
      expect(new Set(drawnRows(drawn))).toEqual(new Set(apiRows('mla-throughput')));
  });

  it('flags the MLA kernel’s own configuration whichever way the points are joined', () => {
    expect(ASYNC_COPY_RESULT.extras?.mla_kernel).toEqual({ stages: 12, threads_per_cta: 64 });
    for (const grouping of ASYNC_COPY_GROUPINGS) {
      const drawn = series({ config: 'mla', grouping });
      const flagged = drawn.flatMap((entry) => entry.points).filter((point) => point.flagged);
      expect(flagged).toHaveLength(1);
      expect(flagged[0]).toMatchObject({ x: 12 * KIB });
      expect(flagged[0].row).toMatchObject({ stages: 12, load_warps: 2, threads_per_cta: 64 });
      expect(flagged[0].y).toBeCloseTo(2.258, 3);
      // A ring is drawn on a line's point, never on a faint dot.
      expect(drawn.flatMap((entry) => entry.scatter).some((point) => point.flagged)).toBe(false);
    }
  });

  it('draws the latency of the whole sweep as its lowest-median envelope over the other dots', () => {
    const [line, ...others] = series({ metric: 'latency_ns' });
    expect(others).toEqual([]);
    expect(asyncCopyDimension(selection({ metric: 'latency_ns' }))).toBeNull();
    expect(line).toMatchObject({ key: 'mha-latency/ldgsts', dimension: null, value: null });
    expect(sizes(line)).toEqual([0.125, 0.25, 0.375, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16]);
    expect(line.points).toHaveLength(14);
    expect(line.scatter).toHaveLength(34);
    // The lowest median of each size: 611 ns for the one configuration at 128 B, 509 ns at 768 B.
    expect(line.points[0]).toMatchObject({ x: 128, configurations: 1 });
    expect(line.points[0].y).toBeCloseTo(1200 / 1.965, 9);
    expect(Math.min(...line.points.map((point) => point.y))).toBeCloseTo(1001 / 1.965, 9);
    for (const dot of line.scatter)
      expect(dot.y).toBeGreaterThanOrEqual(line.points.find((point) => point.x === dot.x)!.y);
    // 16 B loads at 3 KiB take 1,895 cycles; 4 B loads there take 1,154 and are the line.
    const at3 = line.points.find((point) => point.x === 3 * KIB)!;
    expect(at3.row).toMatchObject({ load_bytes: 4, latency_cycles: 1154 });
    expect(at3.configurations).toBe(3);
    expect(
      line.scatter.filter((point) => point.x === 3 * KIB).map((point) => point.row.latency_cycles),
    ).toEqual([1958, 1895]);
  });

  it('draws the latency of the MLA option as the four rows at its fixed configuration', () => {
    const [line, ...others] = series({ metric: 'latency_ns', config: 'mla', grouping: 'envelope' });
    expect(others).toEqual([]);
    expect(line.key).toBe('mla-latency/ldgsts');
    expect(line.scatter).toEqual([]);
    expect(line.points.map((point) => [point.x, point.row.load_warps])).toEqual([
      [512, 1],
      [1024, 2],
      [2048, 4],
      [4096, 8],
    ]);
    expect(line.points.every((point) => point.row.ctas_per_sm === 1)).toBe(true);
    expect(line.points.every((point) => point.row.load_bytes === 16)).toBe(true);
    expect(line.points.every((point) => !point.flagged)).toBe(true);
    // The same line whatever Connect points by was left at.
    for (const grouping of ASYNC_COPY_GROUPINGS)
      expect(series({ metric: 'latency_ns', config: 'mla', grouping })).toEqual([line]);
    // These four rows are rows of the whole sweep too.
    const whole = apiRows('mha-latency');
    for (const point of line.points)
      expect(
        whole.some(
          (row) =>
            row.bytes_in_flight === point.x &&
            row.ctas_per_sm === 1 &&
            row.load_bytes === 16 &&
            row.latency_cycles === point.row.latency_cycles,
        ),
      ).toBe(true);
  });

  it('ticks the bytes axis as the source figures do', () => {
    expect(asyncCopyXAxis(ASYNC_COPY_RESULT, selection())).toEqual({
      scale: 'linear',
      ticks: [1, 4, 8, 12, 16, 24, 32, 48, 64].map((kib) => kib * KIB),
    });
    // Every tick of the MHA figure is a size the sweep measured.
    const measured = new Set(apiRows('mha-throughput').map((row) => row.bytes_in_flight));
    for (const tick of MHA_THROUGHPUT_TICKS) expect(measured.has(tick)).toBe(true);
    // The other charts tick every measured size.
    expect(asyncCopyXAxis(ASYNC_COPY_RESULT, selection({ config: 'mla' }))).toEqual({
      scale: 'linear',
      ticks: [4, 8, 12, 16, 24, 32, 48].map((kib) => kib * KIB),
    });
    expect(asyncCopyXAxis(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns' }))).toEqual({
      scale: 'log',
      ticks: [128, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096, 6144, 8192, 12288, 16384],
    });
    expect(
      asyncCopyXAxis(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns', config: 'mla' })),
    ).toEqual({ scale: 'log', ticks: [512, 1024, 2048, 4096] });
  });

  it('gives the configuration the plotted points have in common, as their rows have it', () => {
    expect(asyncCopyConfiguration(ASYNC_COPY_RESULT, selection())).toEqual({
      ctas_per_sm: [1, 2, 3, 4],
      threads_per_cta: [64, 128, 256],
      stages: [1, 2, 4],
      load_bytes: [4, 8, 16],
    });
    expect(asyncCopyConfiguration(ASYNC_COPY_RESULT, selection({ config: 'mla' }))).toEqual({
      ctas_per_sm: [1],
      threads_per_cta: [64, 128, 256],
      stages: [4, 8, 12, 16],
      load_bytes: [16],
    });
    expect(asyncCopyConfiguration(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns' }))).toEqual({
      ctas_per_sm: [1, 2, 3, 4],
      threads_per_cta: [32, 64, 128, 256],
      load_bytes: [4, 8, 16],
    });
    expect(
      asyncCopyConfiguration(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns', config: 'mla' })),
    ).toEqual({ ctas_per_sm: [1], threads_per_cta: [32, 64, 128, 256], load_bytes: [16] });
    // The extras agree with the rows of each chart.
    for (const config of ASYNC_COPY_CONFIGS)
      for (const metric of ['throughput_tbps', 'latency_ns'] as const) {
        const chosen = selection({ config, metric });
        const rows = apiRows(asyncCopyChart(chosen));
        for (const [parameter, values] of Object.entries(
          asyncCopyConfiguration(ASYNC_COPY_RESULT, chosen),
        ))
          expect(values).toEqual(
            [...new Set(rows.map((row) => trainium3Number(row, parameter)!))].toSorted(
              (a, b) => a - b,
            ),
          );
      }
  });

  it('keeps the 8 TB/s reference for throughput and none for latency', () => {
    for (const config of ASYNC_COPY_CONFIGS) {
      expect(
        blackwellLoadReference(
          ASYNC_COPY_RESULT,
          asyncCopyChart(selection({ config })),
          'throughput_tbps',
        ),
      ).toEqual({ key: 'hbm_peak', value: 8 });
      expect(
        blackwellLoadReference(
          ASYNC_COPY_RESULT,
          asyncCopyChart(selection({ config, metric: 'latency_ns' })),
          'latency_ns',
        ),
      ).toBeNull();
    }
  });

  it('exports every row of the drawn chart, the envelope rows marked', () => {
    const mha = asyncCopyCsvTable(ASYNC_COPY_RESULT, selection());
    expect(mha.headers.slice(0, 4)).toEqual([
      'series',
      'load_type',
      'load_bytes',
      'bytes_in_flight',
    ]);
    expect(mha.headers).toContain('best');
    expect(mha.rows).toHaveLength(108);
    expect(asyncCopyCsvTable(ASYNC_COPY_RESULT, selection({ config: 'mla' })).rows).toHaveLength(
      11,
    );
    const latency = asyncCopyCsvTable(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns' }));
    expect(latency.rows).toHaveLength(48);
    expect(latency.headers).toContain('latency_ns');
    expect(
      asyncCopyCsvTable(ASYNC_COPY_RESULT, selection({ metric: 'latency_ns', config: 'mla' })).rows,
    ).toHaveLength(4);
  });
});
