/**
 * What the HBM bandwidth graph draws for one Direction and Y-axis choice: the series of both
 * scopes, their reference lines and the table behind the CSV export. Pure, and every value is a
 * column of the result module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Cell,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';

/** The read-only API's chart ids. A legend lists a mode's chip series before its NeuronCore one. */
export const HBM_SCOPES = ['full-chip', 'one-neuroncore'] as const;
export type HbmScope = (typeof HBM_SCOPES)[number];

export const HBM_DIRECTIONS = ['load', 'store'] as const;
export type HbmDirection = (typeof HBM_DIRECTIONS)[number];

export const HBM_MODES = ['static', 'hwdge', 'swdge'] as const;
export type HbmMode = (typeof HBM_MODES)[number];

export const HBM_METRICS = ['bandwidth_gbps', 'reference_share_pct'] as const;
export type HbmMetric = (typeof HBM_METRICS)[number];

export interface HbmPoint {
  x: number;
  y: number;
  seriesKey: string;
  /** A partial capture: the trace holds less than the whole burst. */
  flagged: boolean;
  row: Trainium3Row;
}

export interface HbmSeries {
  /** `<API chart id>/<API series key>`, so a drawn series is `charts[id].series[key]` of the API. */
  key: string;
  scope: HbmScope;
  direction: HbmDirection;
  mode: HbmMode;
  points: HbmPoint[];
}

export interface HbmReference {
  key: string;
  value: number;
  /** The scope whose specification the line is; absent when one line serves both scopes. */
  scope?: HbmScope;
  /** The series the line belongs to; absent when it applies to every series. */
  series?: string[];
}

export interface HbmTable {
  headers: string[];
  rows: Trainium3Cell[][];
}

/** The six series of one direction: per descriptor mode, the chip and then one NeuronCore. */
export function hbmSeries(
  result: Trainium3Result,
  direction: HbmDirection,
  metric: HbmMetric,
): HbmSeries[] {
  return HBM_MODES.flatMap((mode) =>
    HBM_SCOPES.map((scope) => {
      const chart = trainium3Chart(result, scope);
      const entry = chart.series.find(
        (candidate) =>
          candidate.dimensions.direction === direction &&
          candidate.dimensions.descriptor_mode === mode,
      );
      if (!entry) throw new Error(`Trainium3 chart ${scope} has no ${direction} ${mode} series`);
      const key = `${chart.id}/${entry.key}`;
      return {
        key,
        scope,
        direction,
        mode,
        points: entry.rows.map((row) => ({
          x: trainium3Number(row, 'transfer_bytes')!,
          y: trainium3Number(row, metric)!,
          seriesKey: key,
          flagged: trainium3Number(row, 'captured_fraction')! < 1,
          row,
        })),
      };
    }),
  );
}

/**
 * In GB/s each scope has its own specification line, which belongs to that scope's series. As a
 * share of reference every series is divided by its own scope's value, so one line at 100% serves
 * all of them.
 */
export function hbmReferences(
  result: Trainium3Result,
  direction: HbmDirection,
  metric: HbmMetric,
): HbmReference[] {
  if (metric === 'reference_share_pct') return [{ key: 'reference_share', value: 100 }];
  const series = hbmSeries(result, direction, metric);
  return HBM_SCOPES.map((scope) => {
    const reference = trainium3Chart(result, scope).references[0];
    return {
      key: reference.key,
      value: reference.value,
      scope,
      series: series.filter((entry) => entry.scope === scope).map((entry) => entry.key),
    };
  });
}

/**
 * Stacks one table per scope into one table. The columns are `series`, `scope`, the columns every
 * scope has, then each scope's own; a cell is null where its scope has no such column.
 */
export function mergeScopeTables(
  tables: readonly {
    scope: string;
    headers: readonly string[];
    rows: readonly Trainium3Cell[][];
  }[],
): HbmTable {
  const all = [...new Set(tables.flatMap((table) => table.headers))].filter(
    (header) => header !== 'series',
  );
  const shared = all.filter((header) => tables.every((table) => table.headers.includes(header)));
  const columns = [...shared, ...all.filter((header) => !shared.includes(header))];
  return {
    headers: ['series', 'scope', ...columns],
    rows: tables.flatMap((table) => {
      const index = new Map(table.headers.map((header, position) => [header, position]));
      const cell = (row: readonly Trainium3Cell[], header: string) => {
        const position = index.get(header);
        return position === undefined ? null : row[position];
      };
      return table.rows.map((row) => [
        cell(row, 'series'),
        table.scope,
        ...columns.map((header) => cell(row, header)),
      ]);
    }),
  };
}

/** The CSV table of one direction: every point of both scopes, one line each. */
export function hbmCsvTable(result: Trainium3Result, direction: HbmDirection): HbmTable {
  return mergeScopeTables(
    HBM_SCOPES.map((scope) => {
      const table = trainium3ChartTable(trainium3Chart(result, scope));
      const column = table.headers.indexOf('direction');
      return {
        scope,
        headers: table.headers,
        rows: table.rows.filter((row) => row[column] === direction),
      };
    }),
  );
}
