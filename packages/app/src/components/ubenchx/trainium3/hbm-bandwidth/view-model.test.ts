import { describe, expect, it } from 'bun:test';

import { trainium3Chart, type Trainium3Cell } from '../dataset';
import { HBM_BANDWIDTH_RESULT } from './result';
import {
  HBM_DIRECTIONS,
  HBM_METRICS,
  HBM_SCOPES,
  hbmCsvTable,
  hbmReferences,
  hbmSeries,
  mergeScopeTables,
  type HbmDirection,
  type HbmMetric,
} from './view-model';

const SIZES = [65536, 131072, 262144, 524288, 1048576, 2097152, 4194304];

const KEYS = {
  load: [
    'full-chip/load_static',
    'one-neuroncore/load_static',
    'full-chip/load_hwdge',
    'one-neuroncore/load_hwdge',
    'full-chip/load_swdge',
    'one-neuroncore/load_swdge',
  ],
  store: [
    'full-chip/store_static',
    'one-neuroncore/store_static',
    'full-chip/store_hwdge',
    'one-neuroncore/store_hwdge',
    'full-chip/store_swdge',
    'one-neuroncore/store_swdge',
  ],
} as const;

/** The row the read-only API serves as `charts[chart].series[series].rows[]` at one size. */
const apiRow = (chart: string, series: string, bytes: number) => {
  const row = trainium3Chart(HBM_BANDWIDTH_RESULT, chart)
    .series.find((candidate) => candidate.key === series)!
    .rows.find((candidate) => candidate.transfer_bytes === bytes);
  if (!row) throw new Error(`${chart}/${series} has no row at ${bytes}`);
  return row;
};

const CASES = HBM_DIRECTIONS.flatMap((direction) =>
  HBM_METRICS.map((metric) => ({ direction, metric })),
);

/** The plotted y values of one drawn series, by message size. */
const y = (direction: HbmDirection, metric: HbmMetric, key: string) =>
  hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric)
    .find((entry) => entry.key === key)!
    .points.map((point) => point.y);

/** Every ringed point of one direction: series, message size and the captured share. */
const flagged = (direction: HbmDirection) =>
  hbmSeries(HBM_BANDWIDTH_RESULT, direction, 'bandwidth_gbps').flatMap((entry) =>
    entry.points
      .filter((point) => point.flagged)
      .map((point) => [entry.key, point.x, point.row.captured_fraction]),
  );

describe('Trainium3 HBM bandwidth view model', () => {
  it.each(CASES)(
    'draws six series of seven points for $direction in $metric, the chip before one NeuronCore',
    ({ direction, metric }) => {
      const series = hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric);
      expect(series.map((entry) => entry.key)).toEqual([...KEYS[direction]]);
      expect(series.map((entry) => [entry.mode, entry.scope])).toEqual([
        ['static', 'full-chip'],
        ['static', 'one-neuroncore'],
        ['hwdge', 'full-chip'],
        ['hwdge', 'one-neuroncore'],
        ['swdge', 'full-chip'],
        ['swdge', 'one-neuroncore'],
      ]);
      for (const entry of series) {
        expect(entry.direction).toBe(direction);
        expect(entry.points.map((point) => point.x)).toEqual(SIZES);
        expect(entry.points.every((point) => point.seriesKey === entry.key)).toBe(true);
      }
    },
  );

  it.each(CASES)(
    'plots the result module’s own $metric values for $direction',
    ({ direction, metric }) => {
      for (const entry of hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric)) {
        const [chart, key] = entry.key.split('/');
        expect(chart).toBe(entry.scope);
        expect(key).toBe(`${direction}_${entry.mode}`);
        for (const point of entry.points) {
          const row = apiRow(chart, key, point.x);
          expect(point.row).toBe(row);
          expect(point.y).toBe(row[metric] as number);
        }
      }
    },
  );

  it('carries the measured values of both scopes on one scale', () => {
    expect(y('load', 'bandwidth_gbps', 'full-chip/load_static')[5]).toBe(4805.787685254275);
    expect(y('load', 'bandwidth_gbps', 'one-neuroncore/load_static')[0]).toBe(492.22059718789194);
    expect(y('store', 'bandwidth_gbps', 'one-neuroncore/store_static')[6]).toBe(611.1820986459687);
    expect(y('store', 'bandwidth_gbps', 'full-chip/store_swdge')[0]).toBe(741.3358281003246);
    expect(y('load', 'reference_share_pct', 'full-chip/load_static')[5]).toBeCloseTo(98.0773, 4);
    expect(y('store', 'reference_share_pct', 'one-neuroncore/store_static')[0]).toBeCloseTo(
      88.89767,
      4,
    );
  });

  it('flags the half-captured static stores of both scopes and no load point', () => {
    expect(flagged('load')).toEqual([]);
    expect(flagged('store')).toEqual([
      ['full-chip/store_static', 131072, 0.5],
      ['one-neuroncore/store_static', 131072, 0.5],
    ]);
  });

  it.each(HBM_DIRECTIONS)('gives each scope its own GB/s reference for %s', (direction) => {
    const keys = KEYS[direction];
    const references = hbmReferences(HBM_BANDWIDTH_RESULT, direction, 'bandwidth_gbps');
    expect(references).toEqual([
      { key: 'chip_hbm', value: 4900, scope: 'full-chip', series: [keys[0], keys[2], keys[4]] },
      {
        key: 'neuroncore_share',
        value: 612.5,
        scope: 'one-neuroncore',
        series: [keys[1], keys[3], keys[5]],
      },
    ]);
    // A reference tops the y range of its own series: every point sits below it.
    for (const entry of hbmSeries(HBM_BANDWIDTH_RESULT, direction, 'bandwidth_gbps')) {
      const reference = references.find((candidate) => candidate.series!.includes(entry.key))!;
      expect(reference.scope).toBe(entry.scope);
      expect(Math.max(...entry.points.map((point) => point.y))).toBeLessThan(reference.value);
    }
  });

  it.each(HBM_DIRECTIONS)('draws one 100% line for every series of %s as a share', (direction) => {
    const references = hbmReferences(HBM_BANDWIDTH_RESULT, direction, 'reference_share_pct');
    expect(references).toEqual([{ key: 'reference_share', value: 100 }]);
    // No `series` list and no scope: the line stays whichever series are hidden.
    expect(Object.keys(references[0])).toEqual(['key', 'value']);
    for (const entry of hbmSeries(HBM_BANDWIDTH_RESULT, direction, 'reference_share_pct'))
      for (const point of entry.points) expect(point.y).toBeLessThan(100);
  });

  it('exports one table per direction with both scopes and the union of their columns', () => {
    const table = hbmCsvTable(HBM_BANDWIDTH_RESULT, 'load');
    expect(table.headers).toEqual([
      'series',
      'scope',
      'direction',
      'descriptor_mode',
      'transfer_bytes',
      'fdim',
      'copies',
      'total_bytes',
      'bandwidth_gbps',
      'captured_fraction',
      'reference_share_pct',
      'core_0_gbps',
      'core_1_gbps',
      'core_2_gbps',
      'core_3_gbps',
      'core_4_gbps',
      'core_5_gbps',
      'core_6_gbps',
      'core_7_gbps',
      'alone_gbps',
      'cores',
      'executions_per_core',
      'per_neuroncore_gbps',
      'slowest_neuroncore_gbps',
      'fastest_neuroncore_gbps',
      'change_from_alone_pct',
      'bandwidth_min_gbps',
      'bandwidth_max_gbps',
      'executions',
      'packet_bytes',
      'dma_engines',
      'burst_us',
      'whole_kernel_gbps',
    ]);
    expect(table.rows).toHaveLength(42);
    expect(table.rows.every((row) => row.length === table.headers.length)).toBe(true);
    expect(table.rows.map((row) => `${row[1]}/${row[0]}`).filter((key, i) => i % 7 === 0)).toEqual([
      'full-chip/load_static',
      'full-chip/load_hwdge',
      'full-chip/load_swdge',
      'one-neuroncore/load_static',
      'one-neuroncore/load_hwdge',
      'one-neuroncore/load_swdge',
    ]);

    const cell = (row: Trainium3Cell[], header: string) => row[table.headers.indexOf(header)];
    const [chip] = table.rows;
    expect(chip.slice(0, 5)).toEqual(['load_static', 'full-chip', 'load', 'static', 65536]);
    expect(cell(chip, 'bandwidth_gbps')).toBe(3851.769210875938);
    expect(cell(chip, 'core_3_gbps')).toBe(460.98642334380065);
    expect(cell(chip, 'alone_gbps')).toBe(491.77518465734875);
    expect(cell(chip, 'bandwidth_min_gbps')).toBeNull();
    expect(cell(chip, 'dma_engines')).toBeNull();

    const core = table.rows[21];
    expect(core.slice(0, 5)).toEqual(['load_static', 'one-neuroncore', 'load', 'static', 65536]);
    expect(cell(core, 'bandwidth_gbps')).toBe(492.22059718789194);
    expect(cell(core, 'bandwidth_min_gbps')).toBe(491.2621353537572);
    expect(cell(core, 'dma_engines')).toBe(16);
    expect(cell(core, 'burst_us')).toBe(136.339);
    expect(cell(core, 'core_0_gbps')).toBeNull();
    expect(cell(core, 'change_from_alone_pct')).toBeNull();
  });

  it.each(HBM_DIRECTIONS)(
    'exports every %s cell exactly as the read-only API serves it',
    (direction) => {
      const table = hbmCsvTable(HBM_BANDWIDTH_RESULT, direction);
      expect(table.rows).toHaveLength(42);
      const columns = table.headers.slice(4);
      for (const row of table.rows) {
        const [series, scope, rowDirection, mode, bytes] = row;
        expect(rowDirection).toBe(direction);
        expect(series).toBe(`${direction}_${mode}`);
        expect(HBM_SCOPES).toContain(scope as (typeof HBM_SCOPES)[number]);
        const source = apiRow(scope as string, series as string, bytes as number);
        for (const [index, column] of columns.entries())
          expect(row[index + 4]).toBe(source[column] ?? null);
        // Nothing the API serves for the row is left out of the export.
        for (const column of Object.keys(source)) expect(columns).toContain(column);
      }
      const partial = table.rows.filter(
        (row) => row[table.headers.indexOf('captured_fraction')] !== 1,
      );
      expect(partial.map((row) => [row[1], row[0], row[4]])).toEqual(
        direction === 'store'
          ? [
              ['full-chip', 'store_static', 131072],
              ['one-neuroncore', 'store_static', 131072],
            ]
          : [],
      );
    },
  );

  it('merges tables by putting shared columns first and leaving absent cells empty', () => {
    expect(
      mergeScopeTables([
        { scope: 'a', headers: ['series', 'x', 'only_a', 'y'], rows: [['s1', 1, 'A', 2]] },
        {
          scope: 'b',
          headers: ['series', 'only_b', 'y', 'x'],
          rows: [
            ['s1', 'B', 4, 3],
            ['s2', null, 6, 5],
          ],
        },
      ]),
    ).toEqual({
      headers: ['series', 'scope', 'x', 'y', 'only_a', 'only_b'],
      rows: [
        ['s1', 'a', 1, 2, 'A', null],
        ['s1', 'b', 3, 4, null, 'B'],
        ['s2', 'b', 5, 6, null, null],
      ],
    });
  });
});
