import { describe, expect, it } from 'bun:test';

import { trainium3Chart, type Trainium3Cell } from '../dataset';
import { HBM_BANDWIDTH_RESULT } from './result';
import {
  HBM_DIRECTIONS,
  HBM_METRICS,
  HBM_SCOPES,
  hbmCsvTable,
  hbmMetric,
  hbmMetrics,
  hbmReferences,
  hbmSeries,
  type HbmDirection,
  type HbmMetric,
  type HbmScope,
} from './view-model';

const SIZES = [65536, 131072, 262144, 524288, 1048576, 2097152, 4194304];

const BOTH: HbmScope[] = ['one-neuroncore', 'full-chip'];
/** Every state of the Scope control. */
const SELECTIONS: HbmScope[][] = [['one-neuroncore'], ['full-chip'], BOTH];
const MODES = ['static', 'hwdge', 'swdge'] as const;

/** The drawn series of a scope selection: per descriptor mode, 1 NeuronCore before 1 chip. */
const keys = (direction: HbmDirection, scopes: readonly HbmScope[]) =>
  MODES.flatMap((mode) =>
    HBM_SCOPES.filter((scope) => scopes.includes(scope)).map(
      (scope) => `${scope}/${direction}_${mode}`,
    ),
  );

/** The row the read-only API serves as `charts[chart].series[series].rows[]` at one size. */
const apiRow = (chart: string, series: string, bytes: number) => {
  const row = trainium3Chart(HBM_BANDWIDTH_RESULT, chart)
    .series.find((candidate) => candidate.key === series)!
    .rows.find((candidate) => candidate.transfer_bytes === bytes);
  if (!row) throw new Error(`${chart}/${series} has no row at ${bytes}`);
  return row;
};

const CASES = HBM_DIRECTIONS.flatMap((direction) =>
  HBM_METRICS.flatMap((metric) =>
    SELECTIONS.map((scopes) => ({ direction, metric, scopes, selection: scopes.join(' + ') })),
  ),
);

/** The plotted y values of one drawn series, by message size. */
const y = (direction: HbmDirection, metric: HbmMetric, key: string) =>
  hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric, BOTH)
    .find((entry) => entry.key === key)!
    .points.map((point) => point.y);

/** Every ringed point of one direction: series, message size and the captured share. */
const flagged = (direction: HbmDirection) =>
  hbmSeries(HBM_BANDWIDTH_RESULT, direction, 'bandwidth_gbps', BOTH).flatMap((entry) =>
    entry.points
      .filter((point) => point.flagged)
      .map((point) => [entry.key, point.x, point.row.captured_fraction]),
  );

describe('Trainium3 HBM bandwidth view model', () => {
  it('lists the scopes in the order of the Scope control: 1 NeuronCore, then 1 chip', () => {
    expect([...HBM_SCOPES]).toEqual(['one-neuroncore', 'full-chip']);
  });

  it('offers GB/s for one scope only, and draws MBU when both are selected', () => {
    expect(hbmMetrics(['one-neuroncore'])).toEqual(['bandwidth_gbps', 'mbu_pct']);
    expect(hbmMetrics(['full-chip'])).toEqual(['bandwidth_gbps', 'mbu_pct']);
    expect(hbmMetrics(BOTH)).toEqual(['mbu_pct']);
    expect(hbmMetrics(['full-chip', 'one-neuroncore'])).toEqual(['mbu_pct']);
    // A scope picked twice is still one scope.
    expect(hbmMetrics(['full-chip', 'full-chip'])).toEqual(['bandwidth_gbps', 'mbu_pct']);

    for (const scopes of SELECTIONS) {
      // The reader's choice stands wherever it is offered.
      expect(hbmMetric(scopes, 'mbu_pct')).toBe('mbu_pct');
      expect(hbmMetric(scopes, 'bandwidth_gbps')).toBe(
        scopes.length > 1 ? 'mbu_pct' : 'bandwidth_gbps',
      );
      expect(hbmMetrics(scopes)).toContain(hbmMetric(scopes, 'bandwidth_gbps'));
    }
  });

  it.each(CASES)(
    'draws three series of seven points per selected scope for $direction in $metric: $selection',
    ({ direction, metric, scopes }) => {
      const series = hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric, scopes);
      expect(series).toHaveLength(3 * scopes.length);
      expect(series.map((entry) => entry.key)).toEqual(keys(direction, scopes));
      expect(series.map((entry) => `${entry.scope}/${direction}_${entry.mode}`)).toEqual(
        keys(direction, scopes),
      );
      for (const entry of series) {
        expect(scopes).toContain(entry.scope);
        expect(entry.direction).toBe(direction);
        expect(entry.points.map((point) => point.x)).toEqual(SIZES);
        expect(entry.points.every((point) => point.seriesKey === entry.key)).toBe(true);
      }
    },
  );

  it('draws the scopes in the control’s order whatever order they were ticked in', () => {
    const picked = hbmSeries(HBM_BANDWIDTH_RESULT, 'load', 'mbu_pct', [
      'full-chip',
      'one-neuroncore',
    ]);
    expect(picked.map((entry) => entry.key)).toEqual([
      'one-neuroncore/load_static',
      'full-chip/load_static',
      'one-neuroncore/load_hwdge',
      'full-chip/load_hwdge',
      'one-neuroncore/load_swdge',
      'full-chip/load_swdge',
    ]);
    expect(picked).toEqual(hbmSeries(HBM_BANDWIDTH_RESULT, 'load', 'mbu_pct', BOTH));
    expect(hbmCsvTable(HBM_BANDWIDTH_RESULT, 'load', ['full-chip', 'one-neuroncore'])).toEqual(
      hbmCsvTable(HBM_BANDWIDTH_RESULT, 'load', BOTH),
    );
  });

  it('keeps a scope’s series unchanged when the other scope is added or removed', () => {
    for (const direction of HBM_DIRECTIONS)
      for (const metric of HBM_METRICS) {
        const both = hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric, BOTH);
        for (const scope of HBM_SCOPES)
          expect(hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric, [scope])).toEqual(
            both.filter((entry) => entry.scope === scope),
          );
      }
  });

  it.each(CASES)(
    'plots the result module’s own $metric values for $direction: $selection',
    ({ direction, metric, scopes }) => {
      for (const entry of hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric, scopes)) {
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

  it('carries the measured values of both scopes', () => {
    expect(y('load', 'bandwidth_gbps', 'full-chip/load_static')[5]).toBe(4805.787685254275);
    expect(y('load', 'bandwidth_gbps', 'one-neuroncore/load_static')[0]).toBe(492.22059718789194);
    expect(y('store', 'bandwidth_gbps', 'one-neuroncore/store_static')[6]).toBe(611.1820986459687);
    expect(y('store', 'bandwidth_gbps', 'full-chip/store_swdge')[0]).toBe(741.3358281003246);
    expect(y('load', 'mbu_pct', 'full-chip/load_static')[5]).toBeCloseTo(98.0773, 4);
    expect(y('store', 'mbu_pct', 'one-neuroncore/store_static')[0]).toBeCloseTo(88.89767, 4);
  });

  it('flags the half-captured static stores of both scopes and no load point', () => {
    expect(flagged('load')).toEqual([]);
    expect(flagged('store')).toEqual([
      ['one-neuroncore/store_static', 131072, 0.5],
      ['full-chip/store_static', 131072, 0.5],
    ]);
  });

  it.each(HBM_DIRECTIONS)(
    'gives each selected scope its own GB/s reference for %s',
    (direction) => {
      const neuroncore = {
        key: 'neuroncore_share',
        value: 612.5,
        scope: 'one-neuroncore',
        series: keys(direction, ['one-neuroncore']),
      };
      const chip = {
        key: 'chip_hbm',
        value: 4900,
        scope: 'full-chip',
        series: keys(direction, ['full-chip']),
      };
      const references = (scopes: HbmScope[]) =>
        hbmReferences(HBM_BANDWIDTH_RESULT, direction, 'bandwidth_gbps', scopes);
      // The page draws GB/s for one scope: one line, the selected scope's.
      expect(references(['one-neuroncore'])).toEqual([neuroncore]);
      expect(references(['full-chip'])).toEqual([chip]);
      expect(references(BOTH)).toEqual([neuroncore, chip]);
      // A reference tops the y range of its own series: every point sits below it.
      for (const entry of hbmSeries(HBM_BANDWIDTH_RESULT, direction, 'bandwidth_gbps', BOTH)) {
        const reference = references(BOTH).find((candidate) =>
          candidate.series!.includes(entry.key),
        )!;
        expect(reference.scope).toBe(entry.scope);
        expect(Math.max(...entry.points.map((point) => point.y))).toBeLessThan(reference.value);
      }
    },
  );

  it.each(HBM_DIRECTIONS)('draws one 100% line for every series of %s as MBU', (direction) => {
    for (const scopes of SELECTIONS) {
      const references = hbmReferences(HBM_BANDWIDTH_RESULT, direction, 'mbu_pct', scopes);
      expect(references).toEqual([{ key: 'mbu_reference', value: 100 }]);
      // No `series` list and no scope: the line stays whichever series are hidden.
      expect(Object.keys(references[0])).toEqual(['key', 'value']);
      for (const entry of hbmSeries(HBM_BANDWIDTH_RESULT, direction, 'mbu_pct', scopes))
        for (const point of entry.points) expect(point.y).toBeLessThan(100);
    }
  });

  it('exports both scopes of a direction in one table with the union of their columns', () => {
    const table = hbmCsvTable(HBM_BANDWIDTH_RESULT, 'load', BOTH);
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
      'mbu_pct',
      'bandwidth_min_gbps',
      'bandwidth_max_gbps',
      'executions',
      'packet_bytes',
      'dma_engines',
      'burst_us',
      'whole_kernel_gbps',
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
    ]);
    expect(table.rows).toHaveLength(42);
    expect(table.rows.every((row) => row.length === table.headers.length)).toBe(true);
    expect(table.rows.map((row) => `${row[1]}/${row[0]}`).filter((key, i) => i % 7 === 0)).toEqual([
      'one-neuroncore/load_static',
      'one-neuroncore/load_hwdge',
      'one-neuroncore/load_swdge',
      'full-chip/load_static',
      'full-chip/load_hwdge',
      'full-chip/load_swdge',
    ]);

    const cell = (row: Trainium3Cell[], header: string) => row[table.headers.indexOf(header)];
    const [core] = table.rows;
    expect(core.slice(0, 5)).toEqual(['load_static', 'one-neuroncore', 'load', 'static', 65536]);
    expect(cell(core, 'bandwidth_gbps')).toBe(492.22059718789194);
    expect(cell(core, 'bandwidth_min_gbps')).toBe(491.2621353537572);
    expect(cell(core, 'dma_engines')).toBe(16);
    expect(cell(core, 'burst_us')).toBe(136.339);
    expect(cell(core, 'core_0_gbps')).toBeNull();
    expect(cell(core, 'change_from_alone_pct')).toBeNull();

    const chip = table.rows[21];
    expect(chip.slice(0, 5)).toEqual(['load_static', 'full-chip', 'load', 'static', 65536]);
    expect(cell(chip, 'bandwidth_gbps')).toBe(3851.769210875938);
    expect(cell(chip, 'core_3_gbps')).toBe(460.98642334380065);
    expect(cell(chip, 'alone_gbps')).toBe(491.77518465734875);
    expect(cell(chip, 'bandwidth_min_gbps')).toBeNull();
    expect(cell(chip, 'dma_engines')).toBeNull();
  });

  it('exports one scope with that scope’s own columns only', () => {
    const core = hbmCsvTable(HBM_BANDWIDTH_RESULT, 'load', ['one-neuroncore']);
    expect(core.rows).toHaveLength(21);
    expect(new Set(core.rows.map((row) => row[1]))).toEqual(new Set(['one-neuroncore']));
    expect(core.headers).toContain('dma_engines');
    expect(core.headers).not.toContain('core_0_gbps');
    expect(core.headers.slice(0, 2)).toEqual(['series', 'scope']);

    const chip = hbmCsvTable(HBM_BANDWIDTH_RESULT, 'store', ['full-chip']);
    expect(chip.rows).toHaveLength(21);
    expect(new Set(chip.rows.map((row) => row[1]))).toEqual(new Set(['full-chip']));
    expect(chip.headers).toContain('change_from_alone_pct');
    expect(chip.headers).not.toContain('dma_engines');
    // No cell is empty: every column is one the scope measures.
    for (const table of [core, chip])
      expect(table.rows.every((row) => row.every((value) => value !== null))).toBe(true);
  });

  it.each(HBM_DIRECTIONS)(
    'exports every %s cell exactly as the read-only API serves it',
    (direction) => {
      const table = hbmCsvTable(HBM_BANDWIDTH_RESULT, direction, BOTH);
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
              ['one-neuroncore', 'store_static', 131072],
              ['full-chip', 'store_static', 131072],
            ]
          : [],
      );
    },
  );
});
