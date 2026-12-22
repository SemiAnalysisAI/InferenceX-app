/**
 * What the PSUM to SBUF graph draws for one Y-axis choice: the series of the three API charts on
 * one graph, their reference lines and the table behind the CSV export. Pure, and every value is a
 * column of the result module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import { mergeTrainium3Tables, type Trainium3MergedTable } from '../merge-tables';

/** The read-only API's chart ids, which are also the three measurement conditions. */
export const PSUM_CHARTS = ['each-engine-alone', 'both-engines', 'both-engines-combined'] as const;
export type PsumChart = (typeof PSUM_CHARTS)[number];

/** The API's series keys: one engine, or the two engines' rates added. */
export type PsumEngine = 'scalar' | 'vector' | 'combined';

export const PSUM_METRICS = ['bytes_per_cycle', 'mbu_pct', 'copy_time_cycles'] as const;
export type PsumMetric = (typeof PSUM_METRICS)[number];

/**
 * Legend order: per engine, alone and then with both engines running; the two engines' sum last.
 * Each entry is `charts[chart].series[engine]` of the API.
 */
const DRAWN: readonly { chart: PsumChart; engine: PsumEngine }[] = [
  { chart: 'each-engine-alone', engine: 'scalar' },
  { chart: 'both-engines', engine: 'scalar' },
  { chart: 'each-engine-alone', engine: 'vector' },
  { chart: 'both-engines', engine: 'vector' },
  { chart: 'both-engines-combined', engine: 'combined' },
];

export interface PsumPoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface PsumSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  chart: PsumChart;
  engine: PsumEngine;
  points: PsumPoint[];
}

export interface PsumReference {
  /** The API reference key, or `mbu_reference` for the 100% line. */
  key: string;
  value: number;
  /** The series the line belongs to; absent when it applies to every series. */
  series?: string[];
}

/**
 * The series that have the metric. Time per copy belongs to one engine, so the sum of the two
 * engines has no `copy_time_cycles` and is not drawn on that axis.
 */
export function psumSeries(result: Trainium3Result, metric: PsumMetric): PsumSeries[] {
  return DRAWN.flatMap(({ chart: id, engine }) => {
    const chart = trainium3Chart(result, id);
    if (!chart.metrics.some((candidate) => candidate.key === metric)) return [];
    const entry = chart.series.find((candidate) => candidate.key === engine);
    if (!entry) throw new Error(`Trainium3 chart ${id} has no ${engine} series`);
    const key = `${id}/${engine}`;
    return [
      {
        key,
        chart: id,
        engine,
        points: entry.rows.map((row) => ({
          x: trainium3Number(row, 'copy_bytes')!,
          y: trainium3Number(row, metric)!,
          seriesKey: key,
          row,
        })),
      },
    ];
  });
}

/**
 * In bytes per cycle the one-engine ceiling belongs to the four per-engine series and the
 * two-engine ceiling to their sum. As memory bandwidth utilization (MBU) every series is divided
 * by its own ceiling, so one line at 100% serves all of them. Time per copy has no ceiling.
 */
export function psumReferences(result: Trainium3Result, metric: PsumMetric): PsumReference[] {
  if (metric === 'copy_time_cycles') return [];
  if (metric === 'mbu_pct') return [{ key: 'mbu_reference', value: 100 }];
  // The two per-engine charts share one ceiling: one line for the series of both.
  const lines = new Map<string, PsumReference & { series: string[] }>();
  for (const entry of psumSeries(result, metric)) {
    const reference = trainium3Chart(result, entry.chart).references.find(
      (candidate) => candidate.metric === metric,
    );
    if (!reference) throw new Error(`Trainium3 chart ${entry.chart} has no ${metric} reference`);
    const line = lines.get(reference.key) ?? {
      key: reference.key,
      value: reference.value,
      series: [],
    };
    line.series.push(entry.key);
    lines.set(reference.key, line);
  }
  return [...lines.values()];
}

/** The CSV table: every point of the three charts, one line each, whatever the Y-axis choice. */
export function psumCsvTable(result: Trainium3Result): Trainium3MergedTable {
  return mergeTrainium3Tables(
    'chart',
    PSUM_CHARTS.map((id) => ({ name: id, ...trainium3ChartTable(trainium3Chart(result, id)) })),
  );
}
