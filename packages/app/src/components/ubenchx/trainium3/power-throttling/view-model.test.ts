import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../dataset';
import { POWER_CLOCKS, POWER_PRECISIONS, powerRun, type PowerClock } from './result';
import { POWER_THROTTLING_FULL_RESULT } from './timelines';
import {
  POWER_METRICS,
  powerCsvTable,
  powerPeakPerNeuronCore,
  powerReferences,
  powerSampleDrawn,
  powerSeries,
  type PowerMetric,
} from './view-model';

/** The chart the read-only API serves as `charts[id = timeline]`. */
const timeline = trainium3Chart(POWER_THROTTLING_FULL_RESULT, 'timeline');

const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const drawn = (metric: PowerMetric, clock: PowerClock) => powerSeries(timeline, metric, clock);
const apiRows = (key: string) => timeline.series.find((series) => series.key === key)!.rows;
const entry = (metric: PowerMetric, key: string) =>
  drawn(metric, key.endsWith('2400mhz') ? '2400mhz' : '2000mhz').find(
    (candidate) => candidate.key === key,
  )!;

const CHIP_MXFP8 = 'mxfp8_eight-neuroncores_2400mhz';
const CORE_MXFP8 = 'mxfp8_one-neuroncore_2400mhz';

describe('Trainium3 power throttling view model', () => {
  it('offers utilization, the allowed rate and throughput per NeuronCore', () => {
    expect(POWER_METRICS).toEqual(['utilization_pct', 'allowed_pct', 'tflops_per_neuroncore']);
    const columns = timeline.metrics.map((metric) => metric.key);
    for (const metric of POWER_METRICS) expect(columns).toContain(metric);
  });

  it('draws 1 chip and then 1 NeuronCore for each precision, at the chosen clock', () => {
    for (const clock of POWER_CLOCKS)
      for (const metric of POWER_METRICS) {
        const series = drawn(metric, clock);
        expect(series.map((candidate) => candidate.key)).toEqual(
          POWER_PRECISIONS.flatMap((precision) => [
            `${precision}_eight-neuroncores_${clock}`,
            `${precision}_one-neuroncore_${clock}`,
          ]),
        );
        for (const candidate of series) {
          expect(candidate.run).toBe(powerRun(candidate.key));
          expect(candidate.run.clock).toBe(clock);
        }
      }
  });

  it('plots a column of the API rows, one point per drawn sample', () => {
    for (const clock of POWER_CLOCKS)
      for (const metric of POWER_METRICS)
        for (const series of drawn(metric, clock)) {
          const rows = apiRows(series.key).filter(powerSampleDrawn);
          expect(series.points).toHaveLength(rows.length);
          for (const [index, point] of series.points.entries()) {
            expect(point.row).toBe(rows[index]);
            expect(point.seriesKey).toBe(series.key);
            expect(point.x).toBe(value(rows[index], 'time_s'));
            expect(point.y).toBe(value(rows[index], metric));
          }
        }
  });

  it('stops a line at its probe and leaves out the partial first sample', () => {
    for (const clock of POWER_CLOCKS)
      for (const series of drawn('utilization_pct', clock)) {
        const windowTo = value(series.run.row, 'window_to_s');
        const chip = series.run.scope === 'eight-neuroncores';
        const all = apiRows(series.key);
        // 1 chip: 335 sweeps before the probe at 168 s. 1 NeuronCore: every sample up to 48 s
        // but the first, which is partly idle time.
        const kept = all.filter((row) =>
          chip
            ? value(row, 'time_s') < windowTo
            : value(row, 'time_s') <= windowTo && row !== all[0],
        );
        expect(series.points.map((point) => point.row)).toEqual(kept);
        expect(series.points.at(-1)!.x).toBeLessThanOrEqual(windowTo);
        expect(series.points.some((point) => point.row.probe_active === true)).toBe(false);
        expect(series.points.some((point) => point.row.partial_interval === true)).toBe(false);
      }
    expect(entry('utilization_pct', CHIP_MXFP8).points).toHaveLength(335);
    expect(entry('utilization_pct', CHIP_MXFP8).points[0].x).toBe(0.5);
    expect(entry('utilization_pct', CHIP_MXFP8).points.at(-1)!.x).toBe(167.521);
    expect(entry('utilization_pct', CORE_MXFP8).points).toHaveLength(95);
    expect(entry('utilization_pct', CORE_MXFP8).points[0].x).toBe(0.886);
    // All eight series of one clock: 4 x 335 + 4 x 95 samples, less one where a run is short.
    expect(
      drawn('utilization_pct', '2400mhz').reduce((sum, series) => sum + series.points.length, 0),
    ).toBe(1719);
    expect(
      drawn('utilization_pct', '2000mhz').reduce((sum, series) => sum + series.points.length, 0),
    ).toBe(1720);
  });

  it('puts the mean of the settled samples in the legend: the overview value of the run', () => {
    for (const clock of POWER_CLOCKS) {
      for (const series of drawn('utilization_pct', clock)) {
        expect(series.samples).toBe(value(series.run.row, 'samples'));
        expect(series.mean).toBeCloseTo(value(series.run.row, 'utilization_pct'), 9);
      }
      for (const series of drawn('allowed_pct', clock))
        expect(series.mean).toBeCloseTo(value(series.run.row, 'allowed_pct'), 9);
      for (const series of drawn('tflops_per_neuroncore', clock)) {
        const rows = apiRows(series.key).filter((row) => row.in_average === true);
        expect(series.mean).toBeCloseTo(
          rows.reduce((sum, row) => sum + value(row, 'tflops_per_neuroncore'), 0) / rows.length,
          9,
        );
      }
    }
    // The article's two MXFP8 values, and MXFP4 where the article says around 90%.
    expect(entry('utilization_pct', CHIP_MXFP8).mean.toFixed(1)).toBe('68.6');
    expect(entry('utilization_pct', 'mxfp8_eight-neuroncores_2000mhz').mean.toFixed(1)).toBe(
      '84.5',
    );
    expect(entry('utilization_pct', 'mxfp4_eight-neuroncores_2400mhz').mean.toFixed(1)).toBe(
      '86.1',
    );
    expect(entry('utilization_pct', CORE_MXFP8).mean.toFixed(1)).toBe('94.4');
    expect(entry('allowed_pct', CHIP_MXFP8).mean.toFixed(1)).toBe('73.9');
    expect(entry('allowed_pct', CORE_MXFP8).mean.toFixed(1)).toBe('99.2');
    // The lower clock delivers more MXFP8 throughput on the whole chip.
    expect(entry('tflops_per_neuroncore', CHIP_MXFP8).mean.toFixed(1)).toBe('215.9');
    expect(entry('tflops_per_neuroncore', 'mxfp8_eight-neuroncores_2000mhz').mean.toFixed(1)).toBe(
      '221.6',
    );
  });

  it('draws 100% on the percentage axes and each precision’s peak on the throughput axis', () => {
    for (const clock of POWER_CLOCKS) {
      const chip = POWER_PRECISIONS.map((precision) => `${precision}_eight-neuroncores_${clock}`);
      const window = { key: 'window', value: 90, axis: 'x', kind: 'window', series: chip };
      for (const metric of ['utilization_pct', 'allowed_pct'] as const)
        expect(powerReferences(drawn(metric, clock), metric)).toEqual([
          { key: 'full', value: 100, kind: 'full' },
          window,
        ]);
      const ghz = clock === '2400mhz' ? 2.4 : 2;
      const both = (precision: string) => [
        `${precision}_eight-neuroncores_${clock}`,
        `${precision}_one-neuroncore_${clock}`,
      ];
      expect(
        powerReferences(drawn('tflops_per_neuroncore', clock), 'tflops_per_neuroncore'),
      ).toEqual([
        {
          key: 'peak-bf16',
          value: (2 * 128 * 128 * ghz) / 1e3,
          kind: 'peak',
          precisions: ['bf16'],
          series: both('bf16'),
        },
        {
          key: 'peak-fp8-double-row',
          value: (2 * 256 * 128 * ghz) / 1e3,
          kind: 'peak',
          precisions: ['fp8-double-row'],
          series: both('fp8-double-row'),
        },
        {
          // MXFP8 and MXFP4 both have K = 512, so they share one peak.
          key: 'peak-mxfp8',
          value: (2 * 512 * 128 * ghz) / 1e3,
          kind: 'peak',
          precisions: ['mxfp8', 'mxfp4'],
          series: [...both('mxfp8'), ...both('mxfp4')],
        },
        window,
      ]);
    }
    expect(powerPeakPerNeuronCore(powerRun(CHIP_MXFP8))).toBeCloseTo(314.5728, 9);
    expect(powerPeakPerNeuronCore(powerRun(CORE_MXFP8))).toBeCloseTo(314.5728, 9);
    expect(powerPeakPerNeuronCore(powerRun('bf16_one-neuroncore_2000mhz'))).toBeCloseTo(65.536, 9);
  });

  it('keeps every sample below its model peak', () => {
    for (const clock of POWER_CLOCKS)
      for (const series of drawn('tflops_per_neuroncore', clock)) {
        const peak = powerPeakPerNeuronCore(series.run);
        for (const point of series.points) expect(point.y).toBeLessThan(peak);
      }
  });

  it('exports every sample of the sixteen runs, whatever is on the graph', () => {
    const table = powerCsvTable(timeline);
    expect(table.headers.slice(0, 5)).toEqual(['series', 'precision', 'scope', 'clock', 'time_s']);
    for (const column of [...POWER_METRICS, 'in_average', 'probe_active', 'partial_interval'])
      expect(table.headers).toContain(column);
    expect(table.rows).toHaveLength(3830);
    expect(new Set(table.rows.map((row) => row[0])).size).toBe(16);
    const index = table.headers.indexOf('utilization_pct');
    const first = table.rows.find((row) => row[0] === CHIP_MXFP8)!;
    expect(first[index]).toBe(value(apiRows(CHIP_MXFP8)[0], 'utilization_pct'));
  });
});
