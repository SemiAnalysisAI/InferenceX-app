/**
 * The shape every Trainium3 microbenchmark result takes. A data file keeps rows as compact tuples;
 * `buildTrainium3Result` expands them once, and both the page and the read-only API read that
 * expanded result, so they cannot disagree.
 */
export type Trainium3Cell = number | string | boolean | null;

export interface Trainium3Source {
  repository: string;
  commit: string;
  path: string;
  sha256: string;
}

export interface Trainium3Axis {
  key: string;
  unit: string;
  scale: 'log' | 'linear';
}

export interface Trainium3Metric {
  key: string;
  unit: string;
  /** Computed from measured columns by the shared transform, not stored in the data file. */
  derived?: true;
}

export interface Trainium3Dimension {
  key: string;
  values: readonly string[];
}

export interface Trainium3Reference {
  key: string;
  metric: string;
  value: number;
  source: string;
}

interface ChartBase {
  id: string;
  x: Trainium3Axis;
  metrics: readonly Trainium3Metric[];
  dimensions: readonly Trainium3Dimension[];
  references: readonly Trainium3Reference[];
}

export interface Trainium3CompactChart extends ChartBase {
  columns: readonly string[];
  series: readonly {
    key: string;
    dimensions: Readonly<Record<string, string>>;
    rows: readonly (readonly Trainium3Cell[])[];
  }[];
}

/** Measurements that are not a chart's series, such as one row per link class of a topology. */
export interface Trainium3CompactTable {
  id: string;
  columns: readonly string[];
  rows: readonly (readonly Trainium3Cell[])[];
}

export interface Trainium3Table {
  id: string;
  rows: readonly Trainium3Row[];
}

export interface Trainium3CompactDataset {
  test: string;
  sources: readonly Trainium3Source[];
  run: Readonly<Record<string, string>>;
  method: string;
  limitations: readonly string[];
  charts: readonly Trainium3CompactChart[];
  tables?: readonly Trainium3CompactTable[];
  /** Test-specific structure that is neither a chart nor a table, passed through unchanged. */
  extras?: Readonly<Record<string, unknown>>;
}

export type Trainium3Row = Readonly<Record<string, Trainium3Cell>>;

export interface Trainium3Series {
  key: string;
  dimensions: Readonly<Record<string, string>>;
  rows: readonly Trainium3Row[];
}

export interface Trainium3Chart extends ChartBase {
  series: readonly Trainium3Series[];
}

export interface Trainium3Result {
  test: string;
  metadata: {
    sources: readonly (Trainium3Source & { url: string })[];
    run: Readonly<Record<string, string>>;
    method: string;
    limitations: readonly string[];
  };
  charts: readonly Trainium3Chart[];
  tables?: readonly Trainium3Table[];
  extras?: Readonly<Record<string, unknown>>;
}

/** Columns a view computes from the measured ones, declared per chart id. */
export interface Trainium3Derivation {
  metrics: readonly Omit<Trainium3Metric, 'derived'>[];
  row: (row: Trainium3Row, series: { key: string }, chart: ChartBase) => Trainium3Row;
}

const fail = (test: string, message: string): never => {
  throw new Error(`Trainium3 dataset ${test}: ${message}`);
};

/** Checks a data file once at module load, so a malformed file fails the build and the tests. */
export function parseTrainium3Dataset(input: unknown): Trainium3CompactDataset {
  const dataset = input as Trainium3CompactDataset;
  const test = typeof dataset?.test === 'string' ? dataset.test : '(unnamed)';
  if (!Array.isArray(dataset.sources) || dataset.sources.length === 0) fail(test, 'no sources');
  for (const source of dataset.sources) {
    if (!/^[0-9a-f]{40}$/u.test(source.commit)) fail(test, `bad commit for ${source.path}`);
    if (!/^[0-9a-f]{64}$/u.test(source.sha256)) fail(test, `bad sha256 for ${source.path}`);
  }
  if (!Array.isArray(dataset.charts)) fail(test, 'no charts');
  const tables = dataset.tables ?? [];
  if (dataset.charts.length === 0 && tables.length === 0 && dataset.extras === undefined)
    fail(test, 'no charts, tables or extras');
  const tableIds = new Set<string>();
  for (const table of tables) {
    if (tableIds.has(table.id)) fail(test, `duplicate table ${table.id}`);
    tableIds.add(table.id);
    for (const row of table.rows)
      if (row.length !== table.columns.length)
        fail(test, `table ${table.id}: a row has ${row.length} cells`);
  }
  const chartIds = new Set<string>();
  for (const chart of dataset.charts) {
    if (chartIds.has(chart.id)) fail(test, `duplicate chart ${chart.id}`);
    chartIds.add(chart.id);
    if (chart.x.scale !== 'log' && chart.x.scale !== 'linear')
      fail(test, `${chart.id}: unknown x scale`);
    for (const key of [chart.x.key, ...chart.metrics.map((metric) => metric.key)])
      if (!chart.columns.includes(key)) fail(test, `${chart.id}: column ${key} is missing`);
    for (const reference of chart.references)
      if (!chart.metrics.some((metric) => metric.key === reference.metric))
        fail(test, `${chart.id}: reference ${reference.key} names an unknown metric`);
    const seriesKeys = new Set<string>();
    for (const series of chart.series) {
      if (seriesKeys.has(series.key)) fail(test, `${chart.id}: duplicate series ${series.key}`);
      seriesKeys.add(series.key);
      for (const dimension of chart.dimensions)
        if (!dimension.values.includes(series.dimensions[dimension.key]))
          fail(test, `${chart.id}/${series.key}: bad ${dimension.key}`);
      for (const row of series.rows)
        if (row.length !== chart.columns.length)
          fail(test, `${chart.id}/${series.key}: a row has ${row.length} cells`);
    }
  }
  return dataset;
}

export function trainium3SourceUrl(source: Trainium3Source): string {
  return `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`;
}

export function buildTrainium3Result(
  dataset: Trainium3CompactDataset,
  derivations: Readonly<Record<string, Trainium3Derivation>> = {},
): Trainium3Result {
  return {
    test: dataset.test,
    metadata: {
      sources: dataset.sources.map((source) => ({ ...source, url: trainium3SourceUrl(source) })),
      run: dataset.run,
      method: dataset.method,
      limitations: dataset.limitations,
    },
    charts: dataset.charts.map(({ columns, series, ...chart }) => {
      const derivation = derivations[chart.id];
      return {
        ...chart,
        metrics: [
          ...chart.metrics,
          ...(derivation?.metrics ?? []).map((metric) => ({ ...metric, derived: true as const })),
        ],
        series: series.map((entry) => ({
          key: entry.key,
          dimensions: entry.dimensions,
          rows: entry.rows.map((cells) => {
            const row: Record<string, Trainium3Cell> = {};
            for (const [index, column] of columns.entries()) row[column] = cells[index];
            return derivation ? { ...row, ...derivation.row(row, entry, chart) } : row;
          }),
        })),
      };
    }),
    ...(dataset.tables === undefined
      ? {}
      : {
          tables: dataset.tables.map((table) => ({
            id: table.id,
            rows: table.rows.map((cells) =>
              Object.fromEntries(table.columns.map((column, index) => [column, cells[index]])),
            ),
          })),
        }),
    ...(dataset.extras === undefined ? {} : { extras: dataset.extras }),
  };
}

/** A table of a result by id; throws for an unknown id. */
export function trainium3Table(result: Trainium3Result, id: string): Trainium3Table {
  const table = result.tables?.find((candidate) => candidate.id === id);
  if (!table) throw new Error(`Trainium3 result ${result.test} has no table ${id}`);
  return table;
}

/** A chart of a result by id; throws for an unknown id so a typo cannot draw an empty chart. */
export function trainium3Chart(result: Trainium3Result, id: string): Trainium3Chart {
  const chart = result.charts.find((candidate) => candidate.id === id);
  if (!chart) throw new Error(`Trainium3 result ${result.test} has no chart ${id}`);
  return chart;
}

/** A numeric cell, or null when the measurement is absent. */
export function trainium3Number(row: Trainium3Row, column: string): number | null {
  const value = row[column];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** A chart as a flat table for the CSV export: one line per point, with its series and dimensions. */
export function trainium3ChartTable(chart: Trainium3Chart): {
  headers: string[];
  rows: Trainium3Cell[][];
} {
  const dimensionKeys = chart.dimensions.map((dimension) => dimension.key);
  const columns = [
    ...new Set(chart.series.flatMap((series) => series.rows.flatMap((row) => Object.keys(row)))),
  ];
  return {
    headers: ['series', ...dimensionKeys, ...columns],
    rows: chart.series.flatMap((series) =>
      series.rows.map((row) => [
        series.key,
        ...dimensionKeys.map((key) => series.dimensions[key]),
        ...columns.map((column) => row[column] ?? null),
      ]),
    ),
  };
}
