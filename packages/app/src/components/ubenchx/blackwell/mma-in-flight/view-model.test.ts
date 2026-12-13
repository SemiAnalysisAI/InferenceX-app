import { describe, expect, it } from 'bun:test';

import { trainium3Chart, type Trainium3Row } from '../../trainium3/dataset';
import { MMA_IN_FLIGHT_RESULT } from './result';
import {
  IN_FLIGHT_DEFAULT,
  IN_FLIGHT_METRICS,
  IN_FLIGHT_MODES,
  IN_FLIGHT_PRECISIONS,
  inFlightChartId,
  inFlightConfiguration,
  inFlightCsvTable,
  inFlightDerivation,
  inFlightPeak,
  inFlightReference,
  inFlightSeries,
  inFlightTicks,
  inFlightYAxis,
  type InFlightMode,
  type InFlightPrecision,
} from './view-model';

const SIZES = [64, 80, 96, 112, 128, 256];
const DEPTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const CHART_IDS = ['4-bit-1sm', '4-bit-2sm', '8-bit-1sm', '8-bit-2sm', '16-bit-1sm', '16-bit-2sm'];

/** The utilization the page draws at one number of in-flight MMAs, per N, to one decimal. */
const utilizationAt = (precision: InFlightPrecision, mode: InFlightMode, depth: number) =>
  inFlightSeries(MMA_IN_FLIGHT_RESULT, { precision, mode, metric: 'flop_utilization_pct' }).map(
    (series) => Number(series.points.find((point) => point.x === depth)!.y.toFixed(1)),
  );

describe('in-flight MMA result', () => {
  it('names its source file and holds every row of it, one chart per precision and mode', () => {
    expect(MMA_IN_FLIGHT_RESULT.test).toBe('mma-in-flight');
    expect(MMA_IN_FLIGHT_RESULT.metadata.sources.map((source) => source.path)).toEqual([
      'umma_saturated_depth/tput_ts_small_depth.csv',
    ]);
    expect(MMA_IN_FLIGHT_RESULT.charts.map((chart) => chart.id)).toEqual(CHART_IDS);
    // Rows per N: 10 depths x the formats of the precision at the M values measured for the mode.
    expect(
      MMA_IN_FLIGHT_RESULT.charts.map((chart) => [
        ...new Set(chart.series.map((series) => series.rows.length)),
      ]),
    ).toEqual([[30], [40], [50], [60], [20], [20]]);
    const rows = MMA_IN_FLIGHT_RESULT.charts.flatMap((chart) =>
      chart.series.flatMap((series) => series.rows),
    );
    expect(rows).toHaveLength(1320);
    for (const chart of MMA_IN_FLIGHT_RESULT.charts) {
      expect(chart.x).toEqual({ key: 'in_flight_mmas', unit: 'MMAs', scale: 'linear' });
      expect(chart.series.map((series) => series.key)).toEqual(SIZES.map((n) => `n${n}`));
      expect(chart.metrics).toEqual([
        { key: 'throughput_flops_per_cycle', unit: 'FLOP/cycle' },
        { key: 'latency_cycles', unit: 'cycles', derived: true },
        { key: 'cycles_per_mma', unit: 'cycles', derived: true },
        { key: 'flop_utilization_pct', unit: '%', derived: true },
      ]);
    }
  });

  it('says which precision, mode and N each series is', () => {
    for (const precision of IN_FLIGHT_PRECISIONS)
      for (const mode of IN_FLIGHT_MODES) {
        const chart = trainium3Chart(MMA_IN_FLIGHT_RESULT, inFlightChartId(precision, mode));
        expect(chart.dimensions).toEqual([
          { key: 'precision', values: [precision] },
          { key: 'mma_mode', values: [mode.toUpperCase()] },
          { key: 'n', values: SIZES.map(String) },
        ]);
        for (const [index, series] of chart.series.entries())
          expect(series.dimensions).toEqual({
            precision,
            mma_mode: mode.toUpperCase(),
            n: String(SIZES[index]),
          });
      }
  });

  it('has the peak of the plot script as the reference: 512 x K for 1SM, 1024 x K for 2SM', () => {
    expect(CHART_IDS.map((id) => inFlightPeak(MMA_IN_FLIGHT_RESULT, id))).toEqual([
      32768, 65536, 16384, 32768, 8192, 16384,
    ]);
    for (const id of CHART_IDS) {
      const { cluster_ctas: ctas, k } = inFlightConfiguration(MMA_IN_FLIGHT_RESULT, id);
      expect(inFlightPeak(MMA_IN_FLIGHT_RESULT, id)).toBe(512 * ctas * k);
      expect(trainium3Chart(MMA_IN_FLIGHT_RESULT, id).references).toHaveLength(1);
    }
  });

  it('gives the configuration every drawn point of a chart shares', () => {
    expect(inFlightConfiguration(MMA_IN_FLIGHT_RESULT, '8-bit-1sm')).toEqual({
      ab_layout: 'TS',
      cluster_ctas: 1,
      threads_per_cta: 128,
      bursts_per_run: 1000,
      formats: ['E4M3', 'S8', 'MXF8'],
      format: 'S8',
      m: 128,
      k: 32,
      kernel: 'umma_throughput/umma_tput.cu',
    });
    expect(
      CHART_IDS.map((id) => {
        const { formats, format, m, k } = inFlightConfiguration(MMA_IN_FLIGHT_RESULT, id);
        return [formats.join('+'), format, m, k];
      }),
    ).toEqual([
      ['F4+MXF4', 'F4', 128, 64],
      ['F4+MXF4', 'F4', 256, 64],
      ['E4M3+S8+MXF8', 'S8', 128, 32],
      ['E4M3+S8+MXF8', 'S8', 256, 32],
      ['BF16', 'BF16', 128, 16],
      ['BF16', 'BF16', 256, 16],
    ]);
    // The rows agree with it: every drawn row is of that format and M, and no row of a chart is
    // of a format outside the precision.
    for (const id of CHART_IDS) {
      const configuration = inFlightConfiguration(MMA_IN_FLIGHT_RESULT, id);
      const rows = trainium3Chart(MMA_IN_FLIGHT_RESULT, id).series.flatMap((series) => series.rows);
      for (const row of rows) {
        expect(configuration.formats).toContain(String(row.format));
        if (row.best === true)
          expect([row.format, row.m]).toEqual([configuration.format, configuration.m]);
      }
    }
    expect(() => inFlightConfiguration(MMA_IN_FLIGHT_RESULT, 'no-such-chart')).toThrow(
      'no configuration of no-such-chart',
    );
    expect(() =>
      inFlightConfiguration({ ...MMA_IN_FLIGHT_RESULT, extras: undefined }, '8-bit-1sm'),
    ).toThrow('no configuration of 8-bit-1sm');
  });

  it('marks one best row per N and depth: the highest throughput measured there', () => {
    for (const chart of MMA_IN_FLIGHT_RESULT.charts)
      for (const series of chart.series)
        for (const depth of DEPTHS) {
          const rows = series.rows.filter((row) => row.in_flight_mmas === depth);
          const best = rows.filter((row) => row.best === true);
          expect(best).toHaveLength(1);
          expect(best[0].throughput_flops_per_cycle).toBe(
            Math.max(...rows.map((row) => Number(row.throughput_flops_per_cycle))),
          );
        }
  });

  it('pins rows of the upstream file', () => {
    const rows = trainium3Chart(MMA_IN_FLIGHT_RESULT, '16-bit-1sm').series[0].rows;
    // BF16,TS,1,64,64,16,1,151549,151.549,864.8819853644695
    expect(rows.find((row) => row.m === 64 && row.in_flight_mmas === 1)).toMatchObject({
      throughput_flops_per_cycle: 864.8819853644695,
      cycles: 151549,
      format: 'BF16',
      best: false,
      latency_cycles: 151.549,
      cycles_per_mma: 151.549,
    });
    // BF16,TS,1,64,64,16,10,437299,43.7299,2997.30847772348
    const deep = rows.find((row) => row.m === 64 && row.in_flight_mmas === 10)!;
    expect(deep).toMatchObject({ cycles: 437299, latency_cycles: 437.299 });
    expect(deep.cycles_per_mma).toBeCloseTo(43.7299, 10);
    expect(deep.flop_utilization_pct).toBeCloseTo((2997.30847772348 / 8192) * 100, 10);
  });
});

describe('in-flight MMA derivation', () => {
  const chart = {
    id: 'sample',
    x: { key: 'in_flight_mmas', unit: 'MMAs', scale: 'linear' as const },
    metrics: [{ key: 'throughput_flops_per_cycle', unit: 'FLOP/cycle' }],
    dimensions: [],
    references: [{ key: 'peak', metric: 'throughput_flops_per_cycle', value: 16384, source: '' }],
  };

  it('computes burst latency, cycles per MMA and FLOP utilization from the measured columns', () => {
    const derivation = inFlightDerivation(1000);
    expect(derivation.metrics.map((metric) => metric.key)).toEqual([
      'latency_cycles',
      'cycles_per_mma',
      'flop_utilization_pct',
    ]);
    const row: Trainium3Row = {
      in_flight_mmas: 4,
      throughput_flops_per_cycle: 8192,
      cycles: 256000,
    };
    expect(derivation.row(row, { key: 'n64' }, chart)).toEqual({
      latency_cycles: 256,
      cycles_per_mma: 64,
      flop_utilization_pct: 50,
    });
    // The number of bursts is the run's, not a constant of the function.
    expect(inFlightDerivation(500).row(row, { key: 'n64' }, chart).latency_cycles).toBe(512);
  });
});

describe('in-flight MMA series', () => {
  it('starts on the first choice of each control', () => {
    expect(IN_FLIGHT_DEFAULT).toEqual({
      precision: '4-bit',
      mode: '1sm',
      metric: 'throughput_flops_per_cycle',
    });
    expect(IN_FLIGHT_METRICS).toEqual([
      'throughput_flops_per_cycle',
      'latency_cycles',
      'flop_utilization_pct',
    ]);
  });

  it('draws one line per N through the best row at each of the 10 depths', () => {
    for (const precision of IN_FLIGHT_PRECISIONS)
      for (const mode of IN_FLIGHT_MODES)
        for (const metric of IN_FLIGHT_METRICS) {
          const series = inFlightSeries(MMA_IN_FLIGHT_RESULT, { precision, mode, metric });
          const chartId = inFlightChartId(precision, mode);
          expect(series.map((entry) => entry.key)).toEqual(SIZES.map((n) => `${chartId}/n${n}`));
          expect(series.map((entry) => entry.n)).toEqual(SIZES);
          for (const entry of series) {
            expect(entry.points.map((point) => point.x)).toEqual(DEPTHS);
            for (const point of entry.points) {
              expect(point.seriesKey).toBe(entry.key);
              expect(point.row.best).toBe(true);
              expect(point.y).toBe(Number(point.row[metric]));
              expect(Number.isFinite(point.y)).toBe(true);
            }
          }
        }
  });

  it('reproduces the labels the repository figures print at 4 in-flight MMAs', () => {
    // depth_scaling_8bit.png, 1SM and 2SM panels, N = 64 to 256.
    expect(utilizationAt('8-bit', '1sm', 4)).toEqual([52.7, 58.2, 62.6, 66.1, 69, 81.7]);
    expect(utilizationAt('8-bit', '2sm', 4)).toEqual([46.6, 52.2, 56.7, 60.4, 63.6, 77.7]);
    // depth_scaling_16bit.png and depth_scaling_4bit.png.
    expect(utilizationAt('16-bit', '1sm', 4)).toEqual([52.5, 58, 62.4, 65.9, 68.8, 81.6]);
    expect(utilizationAt('16-bit', '2sm', 4)).toEqual([46.1, 51.7, 56.2, 59.9, 63.1, 77.4]);
    expect(utilizationAt('4-bit', '1sm', 4)).toEqual([52.5, 58, 62.4, 65.9, 68.9, 81.6]);
    expect(utilizationAt('4-bit', '2sm', 4)).toEqual([46.1, 51.7, 56.2, 59.9, 63.1, 77.4]);
  });

  it('counts the configurations measured at a point and gives the latency of its burst', () => {
    const [n64] = inFlightSeries(MMA_IN_FLIGHT_RESULT, {
      precision: '8-bit',
      mode: '1sm',
      metric: 'latency_cycles',
    });
    // E4M3 and S8 at M 64 and 128, MXF8 at M 128.
    expect(n64.points.map((point) => point.measured)).toEqual(DEPTHS.map(() => 5));
    // S8,TS,1,128,64,32: 150,670 cycles for 1,000 single MMAs; 242,794 for bursts of 4.
    expect(n64.points[0].y).toBe(150.67);
    expect(n64.points[3].y).toBe(242.794);
    // A longer burst takes longer, and its MMAs take fewer cycles each.
    for (const [index, point] of n64.points.entries()) {
      if (index === 0) continue;
      const before = n64.points[index - 1];
      expect(point.y).toBeGreaterThan(before.y);
      expect(Number(point.row.cycles_per_mma)).toBeLessThan(Number(before.row.cycles_per_mma));
    }
    const [bf16] = inFlightSeries(MMA_IN_FLIGHT_RESULT, {
      precision: '16-bit',
      mode: '2sm',
      metric: 'throughput_flops_per_cycle',
    });
    expect(bf16.points.map((point) => point.measured)).toEqual(DEPTHS.map(() => 2));
  });
});

describe('in-flight MMA axes', () => {
  it('draws the peak on the throughput axis, 100% on the utilization axis, nothing for latency', () => {
    const selection = { precision: '8-bit', mode: '2sm' } as const;
    expect(
      inFlightReference(MMA_IN_FLIGHT_RESULT, {
        ...selection,
        metric: 'throughput_flops_per_cycle',
      }),
    ).toEqual({ key: 'peak', value: 32768, peak: 32768 });
    expect(
      inFlightReference(MMA_IN_FLIGHT_RESULT, { ...selection, metric: 'flop_utilization_pct' }),
    ).toEqual({ key: 'full_utilization', value: 100, peak: 32768 });
    expect(
      inFlightReference(MMA_IN_FLIGHT_RESULT, { ...selection, metric: 'latency_cycles' }),
    ).toBeNull();
  });

  it('ranges both throughput axes over 0 to 105% of the peak, as the figure', () => {
    const selection = { precision: '16-bit', mode: '1sm' } as const;
    expect(
      inFlightYAxis(MMA_IN_FLIGHT_RESULT, { ...selection, metric: 'throughput_flops_per_cycle' }),
    ).toEqual({ domain: [0, 8192 * 1.05], tickValues: [0, 2048, 4096, 6144, 8192] });
    expect(
      inFlightYAxis(MMA_IN_FLIGHT_RESULT, { ...selection, metric: 'flop_utilization_pct' }),
    ).toEqual({ domain: [0, 105], tickValues: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] });
    expect(
      inFlightYAxis(MMA_IN_FLIGHT_RESULT, { ...selection, metric: 'latency_cycles' }),
    ).toBeUndefined();
    // No drawn point leaves the range: nothing reaches the peak with 10 MMAs in flight.
    for (const precision of IN_FLIGHT_PRECISIONS)
      for (const mode of IN_FLIGHT_MODES)
        for (const series of inFlightSeries(MMA_IN_FLIGHT_RESULT, {
          precision,
          mode,
          metric: 'flop_utilization_pct',
        }))
          for (const point of series.points) expect(point.y).toBeLessThan(100);
  });

  it('ticks the x axis at each measured number of in-flight MMAs', () => {
    for (const id of CHART_IDS) expect(inFlightTicks(MMA_IN_FLIGHT_RESULT, id)).toEqual(DEPTHS);
  });

  it('exports every measured configuration of the chart, the drawn ones marked', () => {
    const table = inFlightCsvTable(MMA_IN_FLIGHT_RESULT, '8-bit-1sm');
    expect(table.headers).toEqual([
      'series',
      'precision',
      'mma_mode',
      'n',
      'in_flight_mmas',
      'throughput_flops_per_cycle',
      'cycles',
      'format',
      'm',
      'best',
      'latency_cycles',
      'cycles_per_mma',
      'flop_utilization_pct',
    ]);
    expect(table.rows).toHaveLength(300);
    expect(table.rows[0]).toEqual([
      'n64',
      '8-bit',
      '1SM',
      '64',
      1,
      3479.710625871109,
      150670,
      'S8',
      128,
      true,
      150.67,
      150.67,
      (3479.710625871109 / 16384) * 100,
    ]);
    expect(table.rows.filter((row) => row[9] === true)).toHaveLength(60);
  });
});
