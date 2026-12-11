import { describe, expect, it } from 'bun:test';

import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  trainium3SourceUrl,
  trainium3Table,
  type Trainium3CompactDataset,
} from './dataset';

const COMMIT = 'a'.repeat(40);
const SHA = 'b'.repeat(64);

const dataset = (): Trainium3CompactDataset => ({
  test: 'example',
  sources: [{ repository: 'Org/Repo', commit: COMMIT, path: 'dir/result.csv', sha256: SHA }],
  run: { instance: 'trn3.48xlarge' },
  method: 'median of three',
  limitations: ['one device'],
  charts: [
    {
      id: 'main',
      x: { key: 'bytes', unit: 'B', scale: 'log' },
      metrics: [{ key: 'gbps', unit: 'GB/s' }],
      dimensions: [{ key: 'mode', values: ['a', 'b'] }],
      references: [{ key: 'peak', metric: 'gbps', value: 200, source: 'spec' }],
      columns: ['bytes', 'gbps', 'ok'],
      series: [
        {
          key: 'first',
          dimensions: { mode: 'a' },
          rows: [
            [1024, 50, true],
            [2048, 100, false],
          ],
        },
        { key: 'second', dimensions: { mode: 'b' }, rows: [[1024, null, true]] },
      ],
    },
  ],
});

/** A copy of the valid dataset with one change applied to its only chart. */
const withChart = (change: (chart: Record<string, unknown>) => void) => {
  const copy = structuredClone(dataset()) as unknown as { charts: Record<string, unknown>[] };
  change(copy.charts[0]);
  return copy;
};

describe('parseTrainium3Dataset', () => {
  it('returns a well-formed dataset unchanged', () => {
    const input = dataset();
    expect(parseTrainium3Dataset(input)).toBe(input);
  });

  it.each([
    ['a short commit', { ...dataset(), sources: [{ ...dataset().sources[0], commit: 'abc' }] }],
    ['a short sha256', { ...dataset(), sources: [{ ...dataset().sources[0], sha256: 'abc' }] }],
    ['no sources', { ...dataset(), sources: [] }],
    ['no charts, tables or extras', { ...dataset(), charts: [] }],
    [
      'a duplicate table id',
      {
        ...dataset(),
        tables: [
          { id: 'classes', columns: ['key'], rows: [] },
          { id: 'classes', columns: ['key'], rows: [] },
        ],
      },
    ],
    [
      'a table row of the wrong length',
      { ...dataset(), tables: [{ id: 'classes', columns: ['key', 'cycles'], rows: [['ring']] }] },
    ],
    ['a duplicate chart id', { ...dataset(), charts: [dataset().charts[0], dataset().charts[0]] }],
    [
      'an unknown x scale',
      withChart((chart) => (chart.x = { key: 'bytes', unit: 'B', scale: 'log2' })),
    ],
    ['a metric with no column', withChart((chart) => (chart.columns = ['bytes', 'other', 'ok']))],
    [
      'a reference to an unknown metric',
      withChart(
        (chart) => (chart.references = [{ key: 'peak', metric: 'tflops', value: 1, source: '' }]),
      ),
    ],
    [
      'a duplicate series key',
      withChart((chart) => {
        const [first] = chart.series as unknown[];
        chart.series = [first, first];
      }),
    ],
    [
      'a dimension value outside its list',
      withChart((chart) => (chart.dimensions = [{ key: 'mode', values: ['a'] }])),
    ],
    [
      'a row of the wrong length',
      withChart((chart) => {
        (chart.series as { rows: unknown[][] }[])[0].rows[0] = [1024, 50];
      }),
    ],
  ])('rejects %s', (_name, input) => {
    expect(() => parseTrainium3Dataset(input)).toThrow(/Trainium3 dataset example/u);
  });
});

describe('buildTrainium3Result', () => {
  it('expands row tuples into named cells and keeps a missing measurement as null', () => {
    const result = buildTrainium3Result(dataset());
    const chart = trainium3Chart(result, 'main');
    expect(chart.series[0].rows).toEqual([
      { bytes: 1024, gbps: 50, ok: true },
      { bytes: 2048, gbps: 100, ok: false },
    ]);
    expect(chart.series[1].rows).toEqual([{ bytes: 1024, gbps: null, ok: true }]);
    expect(trainium3Number(chart.series[1].rows[0], 'gbps')).toBeNull();
    expect(trainium3Number(chart.series[0].rows[0], 'ok')).toBeNull();
    expect(trainium3Number(chart.series[0].rows[1], 'gbps')).toBe(100);
    expect(chart).not.toHaveProperty('columns');
  });

  it('links every source to its file at the pinned commit', () => {
    const [source] = buildTrainium3Result(dataset()).metadata.sources;
    expect(source.url).toBe(`https://github.com/Org/Repo/blob/${COMMIT}/dir/result.csv`);
    expect(trainium3SourceUrl(dataset().sources[0])).toBe(source.url);
  });

  it('appends derived columns and marks their metrics as derived', () => {
    const result = buildTrainium3Result(dataset(), {
      main: {
        metrics: [{ key: 'share_pct', unit: '%' }],
        row: (row, series, chart) => ({
          share_pct:
            row.gbps === null ? null : ((row.gbps as number) / chart.references[0].value) * 100,
          from: series.key,
        }),
      },
    });
    const chart = trainium3Chart(result, 'main');
    expect(chart.metrics).toEqual([
      { key: 'gbps', unit: 'GB/s' },
      { key: 'share_pct', unit: '%', derived: true },
    ]);
    expect(chart.series[0].rows[1]).toEqual({
      bytes: 2048,
      gbps: 100,
      ok: false,
      share_pct: 50,
      from: 'first',
    });
    expect(chart.series[1].rows[0].share_pct).toBeNull();
  });

  it('throws for a chart id the result does not have', () => {
    expect(() => trainium3Chart(buildTrainium3Result(dataset()), 'other')).toThrow(
      'Trainium3 result example has no chart other',
    );
  });
});

const withTables = (): Trainium3CompactDataset => ({
  ...dataset(),
  charts: [],
  tables: [
    {
      id: 'classes',
      columns: ['key', 'cycles'],
      rows: [
        ['ring', 2682],
        ['diagonal', null],
      ],
    },
  ],
  extras: { nodes: 512 },
});

describe('tables and extras', () => {
  it('accepts a dataset without charts when it has tables or extras', () => {
    expect(parseTrainium3Dataset(withTables()).charts).toEqual([]);
    expect(
      parseTrainium3Dataset({ ...dataset(), charts: [], extras: { model: 1 } }).extras,
    ).toEqual({ model: 1 });
  });

  it('expands table rows into named cells and passes extras through', () => {
    const result = buildTrainium3Result(withTables());
    expect(trainium3Table(result, 'classes').rows).toEqual([
      { key: 'ring', cycles: 2682 },
      { key: 'diagonal', cycles: null },
    ]);
    expect(result.extras).toEqual({ nodes: 512 });
    expect(() => trainium3Table(result, 'links')).toThrow(
      'Trainium3 result example has no table links',
    );
  });

  it('leaves tables and extras out of a result that has none', () => {
    const result = buildTrainium3Result(dataset());
    expect(result).not.toHaveProperty('tables');
    expect(result).not.toHaveProperty('extras');
  });
});

describe('trainium3ChartTable', () => {
  it('lists one line per point with its series key and dimension values', () => {
    const table = trainium3ChartTable(trainium3Chart(buildTrainium3Result(dataset()), 'main'));
    expect(table.headers).toEqual(['series', 'mode', 'bytes', 'gbps', 'ok']);
    expect(table.rows).toEqual([
      ['first', 'a', 1024, 50, true],
      ['first', 'a', 2048, 100, false],
      ['second', 'b', 1024, null, true],
    ]);
  });
});
