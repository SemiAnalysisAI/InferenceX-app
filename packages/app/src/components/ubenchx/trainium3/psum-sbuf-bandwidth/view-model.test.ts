import { describe, expect, it } from 'bun:test';

import { trainium3Chart, type Trainium3Cell } from '../dataset';
import { PSUM_SBUF_BANDWIDTH_RESULT } from './result';
import {
  PSUM_CHARTS,
  PSUM_METRICS,
  psumCsvTable,
  psumReferences,
  psumSeries,
  type PsumMetric,
} from './view-model';

const KIB = 1024;
const MIB = 1024 ** 2;
const SIZES = [32 * KIB, 64 * KIB, 128 * KIB, 256 * KIB, 512 * KIB, MIB, 2 * MIB];
const PER_ENGINE = [
  'each-engine-alone/scalar',
  'both-engines/scalar',
  'each-engine-alone/vector',
  'both-engines/vector',
];
const COMBINED = 'both-engines-combined/combined';

/** The row the read-only API serves as `charts[chart].series[series].rows[]` at one size. */
const apiRow = (key: string, bytes: number) => {
  const [chart, series] = key.split('/');
  const row = trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, chart)
    .series.find((candidate) => candidate.key === series)!
    .rows.find((candidate) => candidate.copy_bytes === bytes);
  if (!row) throw new Error(`${key} has no row at ${bytes}`);
  return row;
};

const drawn = (metric: PsumMetric) => psumSeries(PSUM_SBUF_BANDWIDTH_RESULT, metric);

/** The plotted y value of one drawn series at one copy size. */
const y = (metric: PsumMetric, key: string, bytes: number) =>
  drawn(metric)
    .find((entry) => entry.key === key)!
    .points.find((point) => point.x === bytes)!.y;

describe('Trainium3 PSUM to SBUF view model', () => {
  it('offers bytes per cycle, memory bandwidth utilization and cycles per copy', () => {
    expect(PSUM_METRICS).toEqual(['bytes_per_cycle', 'mbu_pct', 'copy_time_cycles']);
    expect(PSUM_CHARTS).toEqual(
      PSUM_SBUF_BANDWIDTH_RESULT.charts.map((chart) => chart.id) as string[],
    );
  });

  it.each(['bytes_per_cycle', 'mbu_pct'] as const)(
    'draws the five series of the three API charts on one graph for %s',
    (metric) => {
      const series = drawn(metric);
      // Per engine: alone, then with both engines running; the sum of the two engines last.
      expect(series.map((entry) => entry.key)).toEqual([...PER_ENGINE, COMBINED]);
      expect(series.map((entry) => [entry.chart, entry.engine])).toEqual([
        ['each-engine-alone', 'scalar'],
        ['both-engines', 'scalar'],
        ['each-engine-alone', 'vector'],
        ['both-engines', 'vector'],
        ['both-engines-combined', 'combined'],
      ]);
      // Alone is measured to 2 MiB; with both engines the sweep stops at 1 MiB per engine.
      expect(series.map((entry) => entry.points.map((point) => point.x))).toEqual([
        SIZES,
        SIZES.slice(0, 6),
        SIZES,
        SIZES.slice(0, 6),
        SIZES.slice(0, 6),
      ]);
      expect(series.flatMap((entry) => entry.points)).toHaveLength(32);
    },
  );

  it('leaves the sum of the two engines off the cycles-per-copy axis', () => {
    const series = drawn('copy_time_cycles');
    expect(series.map((entry) => entry.key)).toEqual(PER_ENGINE);
    expect(series.flatMap((entry) => entry.points)).toHaveLength(26);
  });

  it.each(PSUM_METRICS)('plots the API column %s of the API row, unchanged', (metric) => {
    for (const entry of drawn(metric))
      for (const point of entry.points) {
        const row = apiRow(entry.key, point.x);
        expect(point.row).toBe(row);
        expect(point.y).toBe(row[metric] as number);
        expect(point.seriesKey).toBe(entry.key);
      }
  });

  it('plots the values the page quotes', () => {
    expect(y('bytes_per_cycle', 'each-engine-alone/scalar', 32 * KIB).toFixed(1)).toBe('453.9');
    expect(y('bytes_per_cycle', 'each-engine-alone/vector', 32 * KIB).toFixed(1)).toBe('413.9');
    expect(y('bytes_per_cycle', COMBINED, MIB).toFixed(1)).toBe('1018.2');
    expect(y('mbu_pct', 'each-engine-alone/scalar', 32 * KIB).toFixed(1)).toBe('88.7');
    expect(y('mbu_pct', 'each-engine-alone/scalar', 2 * MIB).toFixed(1)).toBe('99.8');
    // The sum is a share of the two-engine ceiling, so it stays on the same 0 to 100% scale.
    expect(y('mbu_pct', COMBINED, 32 * KIB).toFixed(1)).toBe('84.7');
    expect(y('mbu_pct', COMBINED, MIB).toFixed(1)).toBe('99.4');
    expect(y('copy_time_cycles', 'each-engine-alone/vector', 32 * KIB).toFixed(1)).toBe('79.2');
  });

  it('ties the one-engine ceiling to the per-engine series and the two-engine ceiling to the sum', () => {
    expect(psumReferences(PSUM_SBUF_BANDWIDTH_RESULT, 'bytes_per_cycle')).toEqual([
      { key: 'engine_ceiling', value: 512, series: PER_ENGINE },
      { key: 'both_engines_ceiling', value: 1024, series: [COMBINED] },
    ]);
  });

  it('draws one 100% line for memory bandwidth utilization and none for cycles per copy', () => {
    expect(psumReferences(PSUM_SBUF_BANDWIDTH_RESULT, 'mbu_pct')).toEqual([
      { key: 'mbu_reference', value: 100 },
    ]);
    expect(psumReferences(PSUM_SBUF_BANDWIDTH_RESULT, 'copy_time_cycles')).toEqual([]);
    // 100% is each series' own ceiling: the API's mbu_pct is the rate over that ceiling.
    for (const entry of drawn('mbu_pct')) {
      const ceiling = trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, entry.chart).references.find(
        (reference) => reference.metric === 'bytes_per_cycle',
      )!.value;
      for (const point of entry.points)
        expect(point.y).toBe(((point.row.bytes_per_cycle as number) / ceiling) * 100);
    }
  });

  it('exports every point of the three charts in one table', () => {
    const table = psumCsvTable(PSUM_SBUF_BANDWIDTH_RESULT);
    expect(table.headers.slice(0, 2)).toEqual(['series', 'chart']);
    expect(table.rows).toHaveLength(32);
    const cell = (row: Trainium3Cell[], header: string) => row[table.headers.indexOf(header)];
    expect(table.rows.map((row) => `${cell(row, 'chart')}/${cell(row, 'series')}`)).toEqual([
      ...SIZES.map(() => 'each-engine-alone/scalar'),
      ...SIZES.map(() => 'each-engine-alone/vector'),
      ...SIZES.slice(0, 6).map(() => 'both-engines/scalar'),
      ...SIZES.slice(0, 6).map(() => 'both-engines/vector'),
      ...SIZES.slice(0, 6).map(() => COMBINED),
    ]);
    for (const row of table.rows) {
      const api = apiRow(
        `${cell(row, 'chart')}/${cell(row, 'series')}`,
        cell(row, 'copy_bytes') as number,
      );
      for (const header of table.headers.slice(2)) {
        // The engine dimension is a column of the series, not of its rows.
        if (header === 'engine') continue;
        expect(cell(row, header)).toBe(api[header] ?? null);
      }
    }
    // Columns only one chart has are empty elsewhere.
    const combined = table.rows.at(-1)!;
    expect(cell(combined, 'copy_time_cycles')).toBeNull();
    expect(cell(combined, 'window_overlap_pct')).not.toBeNull();
    expect(cell(table.rows[0], 'window_overlap_pct')).toBeNull();
  });
});
