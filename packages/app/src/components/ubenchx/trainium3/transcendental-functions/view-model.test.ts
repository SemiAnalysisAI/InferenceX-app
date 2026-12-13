import { describe, expect, it } from 'bun:test';

import { trainium3Chart, type Trainium3Cell } from '../dataset';
import { TRANSCENDENTAL_FUNCTIONS_RESULT } from './result';
import {
  TRANSCENDENTAL_CHARTS,
  TRANSCENDENTAL_METRICS,
  transcendentalCsvTable,
  transcendentalReferences,
  transcendentalSeries,
} from './view-model';

const FDIMS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

/** The four drawn curves in legend order: API chart, API series, curve name. */
const DRAWN = [
  ['softmax-bf16', 'exp_vector_softmax', 'vector_fp32'],
  ['softmax-bf16', 'exp_vector_softmax_bf16', 'vector_bf16'],
  ['softmax-bf16', 'exp_scalar_softmax', 'scalar_fp32'],
  ['activations-mean', 'act_mean', 'activations'],
] as const;
const KEYS = DRAWN.map(([chart, series]) => `${chart}/${series}`);

/** The row the read-only API serves as `charts[chart].series[series].rows[]` at one fdim. */
const apiRow = (chart: string, series: string, fdim: number) => {
  const row = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, chart)
    .series.find((candidate) => candidate.key === series)!
    .rows.find((candidate) => candidate.fdim === fdim);
  if (!row) throw new Error(`${chart}/${series} has no row at fdim ${fdim}`);
  return row;
};

/** The plotted values of the four curves at the smallest and the largest fdim. */
const y = (metric: (typeof TRANSCENDENTAL_METRICS)[number]) =>
  transcendentalSeries(TRANSCENDENTAL_FUNCTIONS_RESULT, metric).map((entry) => [
    entry.points[0].y,
    entry.points[9].y,
  ]);

describe('Trainium3 transcendental-functions view model', () => {
  it('offers elements per cycle, data-path utilization and cycles per instruction', () => {
    expect([...TRANSCENDENTAL_METRICS]).toEqual([
      'throughput_elements_per_cycle',
      'datapath_utilization_pct',
      'interval_cycles',
    ]);
    expect([...TRANSCENDENTAL_CHARTS]).toEqual(
      TRANSCENDENTAL_FUNCTIONS_RESULT.charts.map((chart) => chart.id),
    );
  });

  it.each(TRANSCENDENTAL_METRICS)('draws four curves of ten points for %s', (metric) => {
    const series = transcendentalSeries(TRANSCENDENTAL_FUNCTIONS_RESULT, metric);
    expect(series.map((entry) => entry.key)).toEqual(KEYS);
    expect(series.map((entry) => [entry.chart, entry.series, entry.curve])).toEqual(
      DRAWN.map((entry) => [...entry]),
    );
    for (const entry of series) {
      expect(entry.points.map((point) => point.x)).toEqual(FDIMS);
      for (const point of entry.points) {
        // Every plotted value is the API's own row, value for value.
        const row = apiRow(entry.chart, entry.series, point.x);
        expect(point.row).toBe(row);
        expect(point.y).toBe(row[metric] as number);
        expect(point.seriesKey).toBe(entry.key);
      }
    }
  });

  it('takes the three softmax exp curves from the one run that has BF16 input', () => {
    const series = transcendentalSeries(
      TRANSCENDENTAL_FUNCTIONS_RESULT,
      'throughput_elements_per_cycle',
    );
    expect(
      series.map((entry) => [
        entry.curve,
        entry.dimensions.engine,
        entry.dimensions.input_dtype,
        entry.dimensions.instance,
        entry.dimensions.run_date,
      ]),
    ).toEqual([
      ['vector_fp32', 'vector', 'fp32', 'trn3n.48xlarge', '2026-11-24'],
      ['vector_bf16', 'vector', 'bf16', 'trn3n.48xlarge', '2026-11-24'],
      ['scalar_fp32', 'scalar', 'fp32', 'trn3n.48xlarge', '2026-11-24'],
      ['activations', 'scalar', 'fp32', 'trn3.48xlarge', '2026-11-06'],
    ]);
    // The earlier FP32-only run of softmax exp is not drawn: BF16 is compared within one run.
    expect(KEYS.filter((key) => key.startsWith('softmax-fp32/'))).toEqual([]);
    // Nor are the six activation functions one by one: their mean stands for them.
    expect(KEYS.filter((key) => key.startsWith('activations/'))).toEqual([]);
  });

  it('carries the measured values', () => {
    expect(y('throughput_elements_per_cycle')).toEqual([
      [18.26276078057924, 253.02284975093397],
      [18.261996680299728, 499.27447441336],
      [32.917042432567406, 127.28208667707544],
      [34.009660484326304, 127.31299462130029],
    ]);
    expect(y('datapath_utilization_pct')).toEqual([
      [7.133890929913765, 98.83705068395858],
      [3.5667962266210407, 97.51454578385938],
      [25.716439400443285, 99.43913021646519],
      [26.570047253379926, 99.46327704789086],
    ]);
    expect(y('interval_cycles')).toEqual([
      [56.070383459708324, 2072.0974430415636],
      [56.072729500857264, 1050.0997484720815],
      [31.10850563496788, 4119.10280297462],
      [30.109092105518688, 4118.1028029348845],
    ]);
  });

  it('draws each modelled data-path width for the curves that have it, largest first', () => {
    const references = transcendentalReferences(
      TRANSCENDENTAL_FUNCTIONS_RESULT,
      'throughput_elements_per_cycle',
    );
    expect(references).toEqual([
      { key: 'vector_bf16_width', value: 512, series: [KEYS[1]] },
      { key: 'vector_fp32_width', value: 256, series: [KEYS[0]] },
      { key: 'scalar_fp32_width', value: 128, series: [KEYS[2], KEYS[3]] },
    ]);
    // Every drawn curve belongs to exactly one width and stays below it.
    for (const entry of transcendentalSeries(
      TRANSCENDENTAL_FUNCTIONS_RESULT,
      'throughput_elements_per_cycle',
    )) {
      const own = references.filter((reference) => reference.series!.includes(entry.key));
      expect(own).toHaveLength(1);
      expect(Math.max(...entry.points.map((point) => point.y))).toBeLessThan(own[0].value);
      expect(entry.points[0].row.datapath_width_elements_per_cycle).toBe(own[0].value);
    }
  });

  it('draws one 100% line for data-path utilization and none for cycles', () => {
    const references = transcendentalReferences(
      TRANSCENDENTAL_FUNCTIONS_RESULT,
      'datapath_utilization_pct',
    );
    expect(references).toEqual([{ key: 'datapath_width', value: 100 }]);
    // No `series` list: the line stays whichever curves are hidden.
    expect(Object.keys(references[0])).toEqual(['key', 'value']);
    for (const entry of transcendentalSeries(
      TRANSCENDENTAL_FUNCTIONS_RESULT,
      'datapath_utilization_pct',
    ))
      for (const point of entry.points) expect(point.y).toBeLessThan(100);
    expect(transcendentalReferences(TRANSCENDENTAL_FUNCTIONS_RESULT, 'interval_cycles')).toEqual(
      [],
    );
  });

  it('exports every point of the four API charts, drawn or not, in one table', () => {
    const table = transcendentalCsvTable(TRANSCENDENTAL_FUNCTIONS_RESULT);
    expect(table.headers.slice(0, 8)).toEqual([
      'series',
      'chart',
      'function',
      'engine',
      'input_dtype',
      'instance',
      'run_date',
      'fdim',
    ]);
    expect(table.rows).toHaveLength(120);
    expect(table.rows.every((row) => row.length === table.headers.length)).toBe(true);
    const perChart: Record<string, number> = {};
    for (const row of table.rows)
      perChart[row[1] as string] = (perChart[row[1] as string] ?? 0) + 1;
    expect(perChart).toEqual({
      'softmax-fp32': 20,
      'softmax-bf16': 30,
      activations: 60,
      'activations-mean': 10,
    });

    // Every cell is the API's own value, and nothing the API serves for a row is left out.
    const fdim = table.headers.indexOf('fdim');
    const columns = table.headers.filter((header) => header !== 'series' && header !== 'chart');
    for (const row of table.rows) {
      const chart = trainium3Chart(TRANSCENDENTAL_FUNCTIONS_RESULT, row[1] as string);
      const series = chart.series.find((candidate) => candidate.key === row[0])!;
      const source = apiRow(chart.id, series.key, row[fdim] as number);
      const served: Record<string, Trainium3Cell> = { ...series.dimensions, ...source };
      for (const column of columns)
        expect(row[table.headers.indexOf(column)]).toBe(served[column] ?? null);
      for (const column of Object.keys(served)) expect(columns).toContain(column);
    }

    const cell = (row: Trainium3Cell[], header: string) => row[table.headers.indexOf(header)];
    // The table starts with the earlier FP32-only run, which the graph does not draw.
    const [first] = table.rows;
    expect(first.slice(0, 8)).toEqual([
      'exp_vector_softmax',
      'softmax-fp32',
      'softmax_exp',
      'vector',
      'fp32',
      'trn3.48xlarge',
      '2026-11-06',
      8,
    ]);
    expect(cell(first, 'interval_cycles')).toBe(56.070383459708324);
    expect(cell(first, 'fit_extrapolated')).toBe(true);
    expect(cell(first, 'functions')).toBeNull();
    const last = table.rows.at(-1)!;
    expect(last.slice(0, 2)).toEqual(['act_mean', 'activations-mean']);
    expect(cell(last, 'fdim')).toBe(4096);
    expect(cell(last, 'functions')).toBe(6);
    expect(cell(last, 'interval_highest_cycles')).toBe(4118.103389445172);
    expect(cell(last, 'nki_call')).toBeNull();
  });
});
