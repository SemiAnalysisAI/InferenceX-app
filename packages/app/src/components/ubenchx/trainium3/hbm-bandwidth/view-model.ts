/**
 * What the HBM bandwidth graph draws for one Memory access, Scope and Y-axis choice: the series of
 * the selected scopes, their reference lines and the table behind the CSV export. Pure, and every
 * value is a column of the result module, so the page, its tests and the read-only API cannot
 * disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import { mergeTrainium3Tables, type Trainium3MergedTable } from '../merge-tables';

/**
 * The read-only API's chart ids, in the order of the Scope control: 1 NeuronCore, then 1 chip
 * (its eight NeuronCores at once). The legend and the CSV list a mode's series in this order.
 */
export const HBM_SCOPES = ['one-neuroncore', 'full-chip'] as const;
export type HbmScope = (typeof HBM_SCOPES)[number];

export const HBM_DIRECTIONS = ['load', 'store'] as const;
export type HbmDirection = (typeof HBM_DIRECTIONS)[number];

export const HBM_MODES = ['static', 'hwdge', 'swdge'] as const;
export type HbmMode = (typeof HBM_MODES)[number];

export const HBM_METRICS = ['bandwidth_gbps', 'mbu_pct'] as const;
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

/** The selected scopes in the control's order, whatever order they were picked in. */
const inOrder = (scopes: readonly HbmScope[]) =>
  HBM_SCOPES.filter((scope) => scopes.includes(scope));

/**
 * The Y-axis choices a scope selection offers. GB/s is offered for one scope only: 1 chip carries
 * about eight times 1 NeuronCore, so on one GB/s axis the NeuronCore curves flatten against the
 * bottom. As MBU each scope is divided by its own reference and the two share an axis.
 */
export function hbmMetrics(scopes: readonly HbmScope[]): readonly HbmMetric[] {
  return inOrder(scopes).length > 1 ? ['mbu_pct'] : HBM_METRICS;
}

/** The Y axis drawn: the reader's choice where the scope selection offers it, MBU where not. */
export function hbmMetric(scopes: readonly HbmScope[], preferred: HbmMetric): HbmMetric {
  return hbmMetrics(scopes).includes(preferred) ? preferred : 'mbu_pct';
}

/** The series of one direction: per descriptor mode, each selected scope. */
export function hbmSeries(
  result: Trainium3Result,
  direction: HbmDirection,
  metric: HbmMetric,
  scopes: readonly HbmScope[],
): HbmSeries[] {
  return HBM_MODES.flatMap((mode) =>
    inOrder(scopes).map((scope) => {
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
 * In GB/s each scope has its own specification line, which belongs to that scope's series. As
 * memory bandwidth utilization (MBU) every series is divided by its own scope's value, so one line
 * at 100% serves all of them.
 */
export function hbmReferences(
  result: Trainium3Result,
  direction: HbmDirection,
  metric: HbmMetric,
  scopes: readonly HbmScope[],
): HbmReference[] {
  if (metric === 'mbu_pct') return [{ key: 'mbu_reference', value: 100 }];
  const series = hbmSeries(result, direction, metric, scopes);
  return inOrder(scopes).map((scope) => {
    const reference = trainium3Chart(result, scope).references[0];
    return {
      key: reference.key,
      value: reference.value,
      scope,
      series: series.filter((entry) => entry.scope === scope).map((entry) => entry.key),
    };
  });
}

/** The CSV table of one direction: every point of the selected scopes, one line each. */
export function hbmCsvTable(
  result: Trainium3Result,
  direction: HbmDirection,
  scopes: readonly HbmScope[],
): Trainium3MergedTable {
  return mergeTrainium3Tables(
    'scope',
    inOrder(scopes).map((scope) => {
      const table = trainium3ChartTable(trainium3Chart(result, scope));
      const column = table.headers.indexOf('direction');
      return {
        name: scope,
        headers: table.headers,
        rows: table.rows.filter((row) => row[column] === direction),
      };
    }),
  );
}
