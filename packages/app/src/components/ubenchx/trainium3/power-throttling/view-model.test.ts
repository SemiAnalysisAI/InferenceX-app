import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../dataset';
import {
  POWER_CLOCKS,
  POWER_LEVEL_SETTLED_FROM_S,
  POWER_PRECISIONS,
  POWER_SCOPES,
  type PowerClock,
  type PowerScope,
} from './result';
import { POWER_THROTTLING_FULL_RESULT } from './timelines';
import {
  POWER_LINES,
  POWER_METRIC_COLUMNS,
  POWER_METRICS,
  POWER_VIEW_PROFILES,
  POWER_VIEW_SCOPES,
  powerCsvTable,
  powerFigure,
  powerMetricIsPercent,
  powerSampleDrawn,
  powerSeriesKey,
  powerXTicks,
  powerYTicks,
  type PowerLine,
  type PowerMetric,
} from './view-model';

/** The chart the read-only API serves as `charts[id = timeline]`. */
const timeline = trainium3Chart(POWER_THROTTLING_FULL_RESULT, 'timeline');

const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const figure = (scope: PowerScope, clock: PowerClock, metric: PowerMetric) =>
  powerFigure(timeline, scope, clock, metric);
const apiRows = (key: string) => timeline.series.find((series) => series.key === key)!.rows;

const CHIP = 'eight-neuroncores';
const CORE = 'one-neuroncore';
const DEFAULT = '2400mhz';
const LIMITED = '2000mhz';
const THROUGHPUT = 'throughput';
const UTILIZATION = 'flop-utilization';
const NORMALIZED = 'normalized-flop-utilization';

/** Every figure the three selectors can put on the graph. */
const FIGURES = POWER_VIEW_SCOPES.flatMap((scope) =>
  POWER_VIEW_PROFILES.flatMap((clock) =>
    POWER_METRICS.map((metric) => figure(scope, clock, metric)),
  ),
);

/** One line's mean over the settled samples, to one decimal. */
const mean = (
  scope: PowerScope,
  clock: PowerClock,
  metric: PowerMetric,
  precision: string,
  line: PowerLine,
) =>
  figure(scope, clock, metric)
    .series.find((series) => series.run.precision === precision && series.line === line)!
    .mean.toFixed(1);

/** The same for the whole chip. */
const chipMean = (clock: PowerClock, metric: PowerMetric, precision: string, line: PowerLine) =>
  mean(CHIP, clock, metric, precision, line);

describe('Trainium3 power throttling view model', () => {
  it('offers 1 chip first, as the article’s figure, and then 1 NeuronCore', () => {
    expect(POWER_VIEW_SCOPES).toEqual([CHIP, CORE]);
    expect([...POWER_VIEW_SCOPES].toSorted()).toEqual([...POWER_SCOPES].toSorted());
  });

  it('offers the default profile first, then the clock-limited one', () => {
    expect(POWER_VIEW_PROFILES).toEqual([DEFAULT, LIMITED]);
    expect(POWER_VIEW_PROFILES).toBe(POWER_CLOCKS);
  });

  it('offers three y axes, and each line of each is a column of the API rows', () => {
    expect(POWER_METRICS).toEqual([THROUGHPUT, UTILIZATION, NORMALIZED]);
    expect(POWER_LINES).toEqual(['achieved', 'allowed']);
    expect(POWER_METRIC_COLUMNS).toEqual({
      throughput: { achieved: 'tflops', allowed: 'allowed_tflops' },
      'flop-utilization': { achieved: 'utilization_ref_pct', allowed: 'allowed_ref_pct' },
      'normalized-flop-utilization': { achieved: 'utilization_pct', allowed: 'allowed_pct' },
    });
    expect(POWER_METRICS.map(powerMetricIsPercent)).toEqual([false, true, true]);
    const served = new Set(timeline.metrics.map((metric) => metric.key));
    for (const metric of POWER_METRICS)
      for (const line of POWER_LINES) {
        const column = POWER_METRIC_COLUMNS[metric][line];
        expect(served.has(column)).toBe(true);
        for (const series of timeline.series)
          for (const row of [series.rows[0], series.rows.at(-1)!])
            expect(typeof row[column]).toBe('number');
      }
  });

  it('draws the four precisions of one scope and profile: achieved first, then allowed', () => {
    expect(FIGURES).toHaveLength(12);
    for (const drawn of FIGURES) {
      expect(drawn.series.map((series) => series.key)).toEqual(
        POWER_LINES.flatMap((line) =>
          POWER_PRECISIONS.map((precision) =>
            powerSeriesKey(`${precision}_${drawn.scope}_${drawn.clock}`, line),
          ),
        ),
      );
      expect(new Set(drawn.series.map((series) => series.key)).size).toBe(8);
      for (const series of drawn.series) {
        expect(series.run.scope).toBe(drawn.scope);
        expect(series.run.clock).toBe(drawn.clock);
        expect(series.column).toBe(POWER_METRIC_COLUMNS[drawn.metric][series.line]);
      }
    }
    expect(powerSeriesKey('mxfp8_eight-neuroncores_2400mhz', 'allowed')).toBe(
      'mxfp8_eight-neuroncores_2400mhz_allowed',
    );
  });

  it('plots columns of the API rows, one point per drawn sample, at its time', () => {
    for (const drawn of FIGURES)
      for (const series of drawn.series) {
        const rows = apiRows(series.run.key).filter(powerSampleDrawn);
        expect(series.points).toHaveLength(rows.length);
        for (const [index, point] of series.points.entries()) {
          expect(point.row).toBe(rows[index]);
          expect(point.seriesKey).toBe(series.key);
          expect(point.x).toBe(value(rows[index], 'time_s'));
          expect(point.y).toBe(value(rows[index], series.column));
        }
      }
  });

  it('stops a line at its probe and leaves out the partial first sample', () => {
    for (const drawn of FIGURES)
      for (const series of drawn.series) {
        const windowTo = value(series.run.row, 'window_to_s');
        const all = apiRows(series.run.key);
        // 1 chip: 335 sweeps before the probe at 168 s. 1 NeuronCore: every sample up to 48 s
        // but the first, which is partly idle time.
        const kept = all.filter((row) =>
          drawn.scope === CHIP
            ? value(row, 'time_s') < windowTo
            : value(row, 'time_s') <= windowTo && row !== all[0],
        );
        expect(series.points.map((point) => point.row)).toEqual(kept);
        expect(series.points.some((point) => point.row.probe_active === true)).toBe(false);
        expect(series.points.some((point) => point.row.partial_interval === true)).toBe(false);
      }
    const chip = figure(CHIP, DEFAULT, THROUGHPUT);
    expect(chip.span).toBe(168);
    for (const series of chip.series) expect(series.points).toHaveLength(335);
    // MXFP8, the third precision.
    expect(chip.series[2].points[0].x).toBe(0.5);
    expect(chip.series[2].points.at(-1)!.x).toBe(167.521);
    const core = figure(CORE, DEFAULT, THROUGHPUT);
    expect(core.span).toBe(48);
    // One run of 1 NeuronCore is a sample short.
    expect(core.series.map((series) => series.points.length)).toEqual([
      95, 95, 95, 94, 95, 95, 95, 94,
    ]);
    expect(core.series[2].points[0].x).toBe(0.886);
  });

  it('keeps an achieved line at or under its allowed line once the throttle has settled', () => {
    for (const drawn of FIGURES) {
      const allowed = new Map(
        drawn.series
          .filter((series) => series.line === 'allowed')
          .map((series) => [series.run.key, series]),
      );
      for (const series of drawn.series.filter((entry) => entry.line === 'achieved')) {
        const limit = allowed.get(series.run.key)!;
        expect(series.mean).toBeLessThan(limit.mean);
        for (const [index, point] of series.points.entries())
          if (point.row.in_average === true)
            expect(point.y).toBeLessThanOrEqual(limit.points[index].y * 1.001);
      }
    }
  });

  it('takes a line’s mean over the settled samples: the overview values of the run', () => {
    for (const drawn of FIGURES)
      for (const series of drawn.series) {
        const rows = apiRows(series.run.key)
          .filter(powerSampleDrawn)
          .filter((row) => row.in_average === true);
        expect(series.samples).toBe(value(series.run.row, 'samples'));
        expect(rows).toHaveLength(series.samples);
        expect(series.mean).toBeCloseTo(
          rows.reduce((sum, row) => sum + value(row, series.column), 0) / rows.length,
          9,
        );
        // A percentage's mean is the run's overview value of the same column.
        if (powerMetricIsPercent(drawn.metric))
          expect(series.mean).toBeCloseTo(value(series.run.row, series.column), 9);
      }
  });

  it('gives the article’s numbers for the whole chip', () => {
    // Default profile: BF16 near the peak, FP8 double-row and MXFP4 around 90%, MXFP8 at 68.6%.
    expect(chipMean(DEFAULT, UTILIZATION, 'bf16', 'achieved')).toBe('97.7');
    expect(chipMean(DEFAULT, UTILIZATION, 'bf16', 'allowed')).toBe('99.2');
    expect(chipMean(DEFAULT, UTILIZATION, 'fp8-double-row', 'achieved')).toBe('90.0');
    expect(chipMean(DEFAULT, UTILIZATION, 'fp8-double-row', 'allowed')).toBe('91.4');
    expect(chipMean(DEFAULT, UTILIZATION, 'mxfp4', 'achieved')).toBe('86.1');
    expect(chipMean(DEFAULT, UTILIZATION, 'mxfp4', 'allowed')).toBe('87.5');
    expect(chipMean(DEFAULT, UTILIZATION, 'mxfp8', 'achieved')).toBe('68.6');
    expect(chipMean(DEFAULT, UTILIZATION, 'mxfp8', 'allowed')).toBe('73.9');
    // At the reference clock the two utilizations are one number.
    for (const precision of POWER_PRECISIONS)
      for (const line of POWER_LINES)
        expect(chipMean(DEFAULT, NORMALIZED, precision, line)).toBe(
          chipMean(DEFAULT, UTILIZATION, precision, line),
        );

    // Clock-limited profile: all but MXFP8 near the 2.0 GHz rate, at about 81.5% of the 2.4 GHz
    // peak.
    expect(chipMean(LIMITED, UTILIZATION, 'bf16', 'achieved')).toBe('81.5');
    expect(chipMean(LIMITED, UTILIZATION, 'bf16', 'allowed')).toBe('82.7');
    expect(chipMean(LIMITED, NORMALIZED, 'bf16', 'achieved')).toBe('97.7');
    expect(chipMean(LIMITED, NORMALIZED, 'bf16', 'allowed')).toBe('99.2');
    expect(chipMean(LIMITED, UTILIZATION, 'fp8-double-row', 'achieved')).toBe('81.5');
    expect(chipMean(LIMITED, NORMALIZED, 'fp8-double-row', 'achieved')).toBe('97.8');
    expect(chipMean(LIMITED, UTILIZATION, 'mxfp4', 'achieved')).toBe('81.4');
    expect(chipMean(LIMITED, NORMALIZED, 'mxfp4', 'achieved')).toBe('97.7');
    // MXFP8 reaches 84.5% of the 2.0 GHz rate: 70.5% of the peak, above its 68.6% at 2.4 GHz.
    expect(chipMean(LIMITED, UTILIZATION, 'mxfp8', 'achieved')).toBe('70.5');
    expect(chipMean(LIMITED, UTILIZATION, 'mxfp8', 'allowed')).toBe('76.1');
    expect(chipMean(LIMITED, NORMALIZED, 'mxfp8', 'achieved')).toBe('84.5');
    expect(chipMean(LIMITED, NORMALIZED, 'mxfp8', 'allowed')).toBe('91.3');
  });

  it('plots throughput in TFLOP/s: the lower clock delivers more MXFP8 on the whole chip', () => {
    expect(mean(CHIP, DEFAULT, THROUGHPUT, 'mxfp8', 'achieved')).toBe('1727.2');
    expect(mean(CHIP, DEFAULT, THROUGHPUT, 'mxfp8', 'allowed')).toBe('1860.7');
    expect(mean(CHIP, LIMITED, THROUGHPUT, 'mxfp8', 'achieved')).toBe('1773.0');
    expect(mean(CHIP, LIMITED, THROUGHPUT, 'mxfp8', 'allowed')).toBe('1914.4');
    // The other three precisions lose the share of the clock they give up.
    expect(mean(CHIP, DEFAULT, THROUGHPUT, 'bf16', 'achieved')).toBe('614.8');
    expect(mean(CHIP, LIMITED, THROUGHPUT, 'bf16', 'achieved')).toBe('512.5');
    // Throughput is the utilization times the peak of the run, to within the counters' rounding.
    for (const scope of POWER_VIEW_SCOPES)
      for (const clock of POWER_VIEW_PROFILES)
        for (const series of figure(scope, clock, THROUGHPUT).series) {
          if (series.line !== 'achieved') continue;
          const expected =
            (value(series.run.row, 'utilization_pct') / 100) * value(series.run.row, 'peak_tflops');
          expect(Math.abs(series.mean / expected - 1)).toBeLessThan(0.002);
        }
  });

  it('shows that 1 NeuronCore alone is not throttled', () => {
    for (const clock of POWER_VIEW_PROFILES)
      for (const precision of POWER_PRECISIONS)
        expect(mean(CORE, clock, NORMALIZED, precision, 'allowed')).toBe('99.2');
    expect(mean(CORE, DEFAULT, UTILIZATION, 'mxfp8', 'achieved')).toBe('94.4');
    expect(mean(CORE, DEFAULT, THROUGHPUT, 'mxfp8', 'achieved')).toBe('297.1');
    expect(mean(CORE, DEFAULT, THROUGHPUT, 'mxfp8', 'allowed')).toBe('312.1');
  });

  it('keeps one y axis under both profiles, so switching the profile does not move it', () => {
    for (const scope of POWER_VIEW_SCOPES)
      for (const metric of POWER_METRICS)
        expect(figure(scope, DEFAULT, metric).yDomain).toEqual(
          figure(scope, LIMITED, metric).yDomain,
        );
    // A percentage axis starts under the lowest settled utilization of either profile and ends
    // a little above 100%.
    expect(figure(CHIP, DEFAULT, UTILIZATION).yDomain).toEqual([55, 102]);
    expect(figure(CHIP, DEFAULT, NORMALIZED).yDomain).toEqual([55, 102]);
    expect(figure(CORE, DEFAULT, UTILIZATION).yDomain).toEqual([65, 102]);
    expect(figure(CORE, DEFAULT, NORMALIZED).yDomain).toEqual([85, 102]);
    // A throughput axis starts at zero and ends above the highest allowed rate.
    expect(figure(CHIP, DEFAULT, THROUGHPUT).yDomain[0]).toBe(0);
    expect(figure(CHIP, DEFAULT, THROUGHPUT).yDomain[1]).toBeCloseTo(2578.94, 2);
    expect(figure(CORE, DEFAULT, THROUGHPUT).yDomain[1]).toBeCloseTo(327.71, 2);
    for (const drawn of FIGURES) {
      const settled = drawn.series.flatMap((series) =>
        series.points.filter((point) => value(point.row, 'time_s') >= POWER_LEVEL_SETTLED_FROM_S),
      );
      // Every settled sample of every line is inside the axis.
      for (const point of settled) {
        expect(point.y).toBeGreaterThan(drawn.yDomain[0]);
        expect(point.y).toBeLessThan(drawn.yDomain[1]);
      }
    }
  });

  it('ticks a percentage axis every 10%, or every 5% where it is short', () => {
    expect(powerYTicks(figure(CHIP, DEFAULT, UTILIZATION))).toEqual([60, 70, 80, 90, 100]);
    expect(powerYTicks(figure(CORE, LIMITED, UTILIZATION))).toEqual([70, 80, 90, 100]);
    expect(powerYTicks(figure(CORE, DEFAULT, NORMALIZED))).toEqual([85, 90, 95, 100]);
    // A throughput axis leaves its ticks to the chart.
    expect(powerYTicks(figure(CHIP, DEFAULT, THROUGHPUT))).toBeUndefined();
  });

  it('starts the x axis just before the runs start and ticks it from zero', () => {
    const chip = figure(CHIP, DEFAULT, THROUGHPUT);
    expect(chip.xDomain[0]).toBeLessThan(0);
    expect(chip.xDomain[1]).toBeGreaterThan(168);
    expect(chip.xDomain[1] - 168).toBeCloseTo(-chip.xDomain[0], 9);
    expect(powerXTicks(chip, 20)).toEqual([0, 20, 40, 60, 80, 100, 120, 140, 160]);
    expect(powerXTicks(figure(CORE, LIMITED, NORMALIZED), 10)).toEqual([0, 10, 20, 30, 40]);
    for (const drawn of FIGURES)
      for (const series of drawn.series) {
        const xs = series.points.map((point) => point.x);
        expect(Math.min(...xs)).toBeGreaterThan(0);
        expect(Math.max(...xs)).toBeLessThanOrEqual(drawn.span);
      }
  });

  it('exports every sample of the sixteen runs, whatever is on the graph', () => {
    const table = powerCsvTable(timeline);
    expect(table.headers.slice(0, 5)).toEqual(['series', 'precision', 'scope', 'clock', 'time_s']);
    for (const column of [
      'tflops',
      'allowed_tflops',
      'utilization_ref_pct',
      'allowed_ref_pct',
      'utilization_pct',
      'allowed_pct',
      'tflops_per_neuroncore',
      'in_average',
      'probe_active',
      'partial_interval',
    ])
      expect(table.headers).toContain(column);
    expect(table.rows).toHaveLength(3830);
    expect(new Set(table.rows.map((row) => row[0])).size).toBe(16);
  });
});
