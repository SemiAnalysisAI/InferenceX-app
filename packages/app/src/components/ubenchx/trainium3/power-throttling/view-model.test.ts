import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../dataset';
import {
  POWER_CLOCKS,
  POWER_LEVEL_SETTLED_FROM_S,
  POWER_PRECISIONS,
  POWER_SCOPES,
  type PowerScope,
} from './result';
import { POWER_THROTTLING_FULL_RESULT } from './timelines';
import {
  POWER_PLOTTED,
  POWER_VIEW_SCOPES,
  powerCsvTable,
  powerFigure,
  powerPanelTime,
  powerSampleDrawn,
  powerXTicks,
  powerYTicks,
} from './view-model';

/** The chart the read-only API serves as `charts[id = timeline]`. */
const timeline = trainium3Chart(POWER_THROTTLING_FULL_RESULT, 'timeline');

const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const figure = (scope: PowerScope) => powerFigure(timeline, scope);
const apiRows = (key: string) => timeline.series.find((series) => series.key === key)!.rows;
/** How many samples the figure of a scope draws, over its eight series. */
/** The mean per-NeuronCore throughput of one run over the samples its label averages. */
const meanThroughput = (key: string) => {
  const rows = apiRows(key)
    .filter(powerSampleDrawn)
    .filter((row) => row.in_average === true);
  return rows.reduce((sum, row) => sum + value(row, 'tflops_per_neuroncore'), 0) / rows.length;
};
const drawnSamples = (scope: PowerScope) =>
  figure(scope).series.reduce((sum, series) => sum + series.points.length, 0);
const entry = (key: string) => {
  const scope = POWER_SCOPES.find((candidate) => key.includes(candidate))!;
  return figure(scope).series.find((candidate) => candidate.key === key)!;
};
/** A run's means as the figure labels them, to one decimal. */
const means = (key: string) => {
  const { row } = entry(key).run;
  return {
    mfu: value(row, 'utilization_ref_pct').toFixed(1),
    allowed: value(row, 'allowed_ref_pct').toFixed(1),
    ownMfu: value(row, 'utilization_pct').toFixed(1),
    ownAllowed: value(row, 'allowed_pct').toFixed(1),
  };
};

const CHIP = 'eight-neuroncores';
const CORE = 'one-neuroncore';
const CHIP_MXFP8 = 'mxfp8_eight-neuroncores_2400mhz';
const CORE_MXFP8 = 'mxfp8_one-neuroncore_2400mhz';

describe('Trainium3 power throttling view model', () => {
  it('offers 1 chip first, as the article’s figure, and then 1 NeuronCore', () => {
    expect(POWER_VIEW_SCOPES).toEqual([CHIP, CORE]);
    expect([...POWER_VIEW_SCOPES].toSorted()).toEqual([...POWER_SCOPES].toSorted());
  });

  it('plots utilization with a band up to the allowed rate, both against the 2.4 GHz peak', () => {
    expect(POWER_PLOTTED).toEqual({
      utilization: 'utilization_ref_pct',
      allowed: 'allowed_ref_pct',
    });
    // Both are columns of every row of the API's `timeline` chart.
    for (const series of timeline.series)
      for (const row of [series.rows[0], series.rows.at(-1)!]) {
        expect(typeof row[POWER_PLOTTED.utilization]).toBe('number');
        expect(typeof row[POWER_PLOTTED.allowed]).toBe('number');
      }
  });

  it('draws the four precisions of a scope under each profile: the default one first', () => {
    for (const scope of POWER_VIEW_SCOPES) {
      const drawn = figure(scope);
      expect(drawn.scope).toBe(scope);
      expect(drawn.panels.map((panel) => panel.clock)).toEqual([...POWER_CLOCKS]);
      expect(drawn.series.map((series) => series.key)).toEqual(
        POWER_CLOCKS.flatMap((clock) =>
          POWER_PRECISIONS.map((precision) => `${precision}_${scope}_${clock}`),
        ),
      );
      for (const series of drawn.series) {
        expect(series.run.scope).toBe(scope);
        expect(series.panel.clock).toBe(series.run.clock);
      }
    }
  });

  it('sets the two panels side by side on one x axis, with a gap between them', () => {
    const chip = figure(CHIP);
    // A panel is as long as its runs are drawn: to the probe at 168 s.
    expect(chip.span).toBe(168);
    expect(chip.panels[0].offset).toBe(0);
    expect(chip.panels[1].offset).toBeCloseTo(168 * 1.07, 9);
    expect(chip.xDomain[0]).toBeLessThan(0);
    expect(chip.xDomain[1]).toBeGreaterThan(chip.panels[1].offset + 168);
    expect(chip.xDomain[1] - (chip.panels[1].offset + 168)).toBeCloseTo(-chip.xDomain[0], 9);
    for (const series of chip.series) {
      const xs = series.points.map((point) => point.x);
      expect(Math.min(...xs)).toBeGreaterThan(series.panel.offset);
      expect(Math.max(...xs)).toBeLessThan(series.panel.offset + chip.span);
    }
    // No sample of the first panel reaches into the gap.
    const firstPanelEnd = Math.max(
      ...chip.series
        .filter((series) => series.panel.offset === 0)
        .flatMap((series) => series.points.map((point) => point.x)),
    );
    expect(firstPanelEnd).toBeLessThan(168);

    const core = figure(CORE);
    expect(core.span).toBe(48);
    expect(core.panels[1].offset).toBeCloseTo(48 * 1.07, 9);
  });

  it('plots columns of the API rows, one point per drawn sample, at its time in its panel', () => {
    for (const scope of POWER_VIEW_SCOPES)
      for (const series of figure(scope).series) {
        const rows = apiRows(series.key).filter(powerSampleDrawn);
        expect(series.points).toHaveLength(rows.length);
        for (const [index, point] of series.points.entries()) {
          expect(point.row).toBe(rows[index]);
          expect(point.seriesKey).toBe(series.key);
          expect(point.x).toBe(series.panel.offset + value(rows[index], 'time_s'));
          expect(point.y).toBe(value(rows[index], 'utilization_ref_pct'));
          expect(point.bandTo).toBe(value(rows[index], 'allowed_ref_pct'));
        }
      }
  });

  it('stops a line at its probe and leaves out the partial first sample', () => {
    for (const scope of POWER_VIEW_SCOPES)
      for (const series of figure(scope).series) {
        const windowTo = value(series.run.row, 'window_to_s');
        const all = apiRows(series.key);
        // 1 chip: 335 sweeps before the probe at 168 s. 1 NeuronCore: every sample up to 48 s
        // but the first, which is partly idle time.
        const kept = all.filter((row) =>
          scope === CHIP
            ? value(row, 'time_s') < windowTo
            : value(row, 'time_s') <= windowTo && row !== all[0],
        );
        expect(series.points.map((point) => point.row)).toEqual(kept);
        expect(series.points.some((point) => point.row.probe_active === true)).toBe(false);
        expect(series.points.some((point) => point.row.partial_interval === true)).toBe(false);
      }
    expect(entry(CHIP_MXFP8).points).toHaveLength(335);
    expect(entry(CHIP_MXFP8).points[0].x).toBe(0.5);
    expect(entry(CHIP_MXFP8).points.at(-1)!.x).toBe(167.521);
    expect(entry(CORE_MXFP8).points).toHaveLength(95);
    expect(entry(CORE_MXFP8).points[0].x).toBe(0.886);
    // Eight series of 335 samples for 1 chip, and of 95 for 1 NeuronCore, less one where a run
    // is short.
    expect(drawnSamples(CHIP)).toBe(8 * 335);
    expect(drawnSamples(CORE)).toBe(8 * 95 - 1);
  });

  it('labels a run with the means of its settled samples: the overview values of the run', () => {
    for (const scope of POWER_VIEW_SCOPES)
      for (const series of figure(scope).series) {
        const rows = apiRows(series.key)
          .filter(powerSampleDrawn)
          .filter((row) => row.in_average === true);
        expect(series.samples).toBe(value(series.run.row, 'samples'));
        expect(rows).toHaveLength(series.samples);
        const mean = (column: string) =>
          rows.reduce((sum, row) => sum + value(row, column), 0) / rows.length;
        // The label quotes the run's overview row, which is the mean of what the line plots.
        for (const column of ['utilization_ref_pct', 'allowed_ref_pct'])
          expect(mean(column)).toBeCloseTo(value(series.run.row, column), 9);
        // The label sits above the highest point of the band in that window.
        expect(series.labelY).toBe(Math.max(...rows.map((row) => value(row, 'allowed_ref_pct'))));
        expect(series.labelY).toBeGreaterThanOrEqual(value(series.run.row, 'allowed_ref_pct'));
      }
  });

  it('gives the article’s numbers for the whole chip', () => {
    // Default profile: BF16 near the peak, FP8 double-row and MXFP4 around 90%, MXFP8 at 68.6%.
    expect(means('bf16_eight-neuroncores_2400mhz')).toMatchObject({ mfu: '97.7', allowed: '99.2' });
    expect(means('fp8-double-row_eight-neuroncores_2400mhz')).toMatchObject({
      mfu: '90.0',
      allowed: '91.4',
    });
    expect(means('mxfp4_eight-neuroncores_2400mhz')).toMatchObject({
      mfu: '86.1',
      allowed: '87.5',
    });
    expect(means(CHIP_MXFP8)).toMatchObject({ mfu: '68.6', allowed: '73.9' });
    // At the reference clock a run's own scale is the axis' scale.
    expect(means(CHIP_MXFP8).ownMfu).toBe(means(CHIP_MXFP8).mfu);
    expect(means(CHIP_MXFP8).ownAllowed).toBe(means(CHIP_MXFP8).allowed);

    // Clock-limited profile: all but MXFP8 near the 2.0 GHz rate, at about 81.5% of the peak.
    expect(means('bf16_eight-neuroncores_2000mhz')).toEqual({
      mfu: '81.5',
      allowed: '82.7',
      ownMfu: '97.7',
      ownAllowed: '99.2',
    });
    expect(means('fp8-double-row_eight-neuroncores_2000mhz')).toMatchObject({
      mfu: '81.5',
      ownMfu: '97.8',
      ownAllowed: '99.2',
    });
    expect(means('mxfp4_eight-neuroncores_2000mhz')).toMatchObject({
      mfu: '81.4',
      ownMfu: '97.7',
      ownAllowed: '99.2',
    });
    // MXFP8 reaches 84.5% of the 2.0 GHz rate: 70.5% of the peak, above its 68.6% at 2.4 GHz.
    expect(means('mxfp8_eight-neuroncores_2000mhz')).toEqual({
      mfu: '70.5',
      allowed: '76.1',
      ownMfu: '84.5',
      ownAllowed: '91.3',
    });
  });

  it('keeps throughput for the tooltip: the lower clock delivers more MXFP8 on the whole chip', () => {
    expect(meanThroughput(CHIP_MXFP8).toFixed(1)).toBe('215.9');
    expect(meanThroughput('mxfp8_eight-neuroncores_2000mhz').toFixed(1)).toBe('221.6');
  });

  it('shows that 1 NeuronCore alone is not throttled', () => {
    for (const series of figure(CORE).series)
      expect(value(series.run.row, 'allowed_pct').toFixed(1)).toBe('99.2');
    expect(means(CORE_MXFP8)).toMatchObject({ mfu: '94.4', allowed: '99.2' });
  });

  it('starts the y axis under the lowest settled utilization and ends it above 100%', () => {
    // As the published figure: 55 for the whole chip, with ticks every 10 from 60 to 100.
    expect(figure(CHIP).yDomain).toEqual([55, 104]);
    // 1 NeuronCore: four labels stack above one allowed rate, so the axis leaves more room.
    expect(figure(CORE).yDomain).toEqual([65, 108]);
    expect(powerYTicks(figure(CHIP))).toEqual([60, 70, 80, 90, 100]);
    for (const scope of POWER_VIEW_SCOPES) {
      const drawn = figure(scope);
      const settled = drawn.series.flatMap((series) =>
        series.points.filter((point) => value(point.row, 'time_s') >= POWER_LEVEL_SETTLED_FROM_S),
      );
      const lowest = Math.min(...settled.map((point) => point.y));
      expect(drawn.yDomain[0]).toBeLessThanOrEqual(lowest - 5);
      expect(drawn.yDomain[0]).toBeGreaterThan(lowest - 15);
      // Every band and every label is inside the axis.
      for (const point of settled) expect(point.bandTo).toBeLessThan(drawn.yDomain[1]);
      for (const series of drawn.series) expect(series.labelY).toBeLessThan(drawn.yDomain[1]);
      expect(powerYTicks(drawn).at(-1)).toBe(100);
      expect(powerYTicks(drawn)[0]).toBeGreaterThanOrEqual(drawn.yDomain[0]);
    }
  });

  it('ticks each panel from the start of its runs, and labels a tick with its own time', () => {
    const chip = figure(CHIP);
    const ticks = powerXTicks(chip, 20);
    expect(ticks).toHaveLength(18);
    expect(ticks.slice(0, 9)).toEqual([0, 20, 40, 60, 80, 100, 120, 140, 160]);
    expect(ticks.map((tick) => Math.round(powerPanelTime(chip, tick) * 1e9) / 1e9)).toEqual([
      0, 20, 40, 60, 80, 100, 120, 140, 160, 0, 20, 40, 60, 80, 100, 120, 140, 160,
    ]);
    // A sample of the second panel reads its own seconds.
    const second = chip.series.find((series) => series.panel.offset > 0)!;
    const point = second.points[10];
    expect(powerPanelTime(chip, point.x)).toBeCloseTo(value(point.row, 'time_s'), 9);

    const core = figure(CORE);
    expect(powerXTicks(core, 10).map((tick) => Math.round(powerPanelTime(core, tick)))).toEqual([
      0, 10, 20, 30, 40, 0, 10, 20, 30, 40,
    ]);
  });

  it('exports every sample of the sixteen runs, whatever is on the graph', () => {
    const table = powerCsvTable(timeline);
    expect(table.headers.slice(0, 5)).toEqual(['series', 'precision', 'scope', 'clock', 'time_s']);
    for (const column of [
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
