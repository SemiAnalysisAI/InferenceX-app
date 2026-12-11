/**
 * What the transcendental-functions graph draws for one Y-axis choice: four curves from the charts
 * of the read-only API on one graph, their reference lines and the table behind the CSV export.
 * Pure, and every plotted value is a column of the result module, so the page, its tests and the
 * API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import { mergeTrainium3Tables, type Trainium3MergedTable } from '../merge-tables';

/** The Y-axis choices; each is a column of every drawn row. */
export const TRANSCENDENTAL_METRICS = [
  'throughput_elements_per_cycle',
  'datapath_utilization_pct',
  'interval_cycles',
] as const;
export type TranscendentalMetric = (typeof TRANSCENDENTAL_METRICS)[number];

/** The charts of the read-only API, in the order of the CSV export. */
export const TRANSCENDENTAL_CHARTS = [
  'softmax-fp32',
  'softmax-bf16',
  'activations',
  'activations-mean',
] as const;
export type TranscendentalChart = (typeof TRANSCENDENTAL_CHARTS)[number];

export type TranscendentalCurve = 'vector_fp32' | 'vector_bf16' | 'scalar_fp32' | 'activations';

/**
 * The four curves, in legend order. The three softmax exp curves come from one run, the
 * 2026-11-24 one on trn3n.48xlarge: it is the only run with BF16 input, and it repeated the two
 * FP32 kernels, so BF16 and FP32 input are compared like for like. The earlier FP32-only run
 * (chart `softmax-fp32`, within one cycle of the repeats) and the six separate activation
 * functions are not drawn, and stay in the API and the CSV export.
 */
const DRAWN: readonly { curve: TranscendentalCurve; chart: TranscendentalChart; series: string }[] =
  [
    { curve: 'vector_fp32', chart: 'softmax-bf16', series: 'exp_vector_softmax' },
    { curve: 'vector_bf16', chart: 'softmax-bf16', series: 'exp_vector_softmax_bf16' },
    { curve: 'scalar_fp32', chart: 'softmax-bf16', series: 'exp_scalar_softmax' },
    { curve: 'activations', chart: 'activations-mean', series: 'act_mean' },
  ];

export interface TranscendentalPoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface TranscendentalSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  curve: TranscendentalCurve;
  chart: TranscendentalChart;
  /** The API series key inside `chart`. */
  series: string;
  dimensions: Readonly<Record<string, string>>;
  points: TranscendentalPoint[];
}

export interface TranscendentalReference {
  /** The API reference key, or `datapath_width` for the 100% line. */
  key: string;
  value: number;
  /** The series the line belongs to; absent when it applies to every series. */
  series?: string[];
}

export function transcendentalSeries(
  result: Trainium3Result,
  metric: TranscendentalMetric,
): TranscendentalSeries[] {
  return DRAWN.map(({ curve, chart: id, series }) => {
    const chart = trainium3Chart(result, id);
    const entry = chart.series.find((candidate) => candidate.key === series);
    if (!entry) throw new Error(`Trainium3 chart ${id} has no ${series} series`);
    const key = `${id}/${series}`;
    return {
      key,
      curve,
      chart: id,
      series,
      dimensions: entry.dimensions,
      points: entry.rows.map((row) => ({
        x: trainium3Number(row, 'fdim')!,
        y: trainium3Number(row, metric)!,
        seriesKey: key,
        row,
      })),
    };
  });
}

/**
 * In elements per cycle every curve has the modelled data-path width of its engine and input
 * precision, one line per width for the curves that share it. As data-path utilization every curve
 * is divided by its own width, so one line at 100% serves all of them. Cycles per instruction has
 * no reference.
 */
export function transcendentalReferences(
  result: Trainium3Result,
  metric: TranscendentalMetric,
): TranscendentalReference[] {
  if (metric === 'interval_cycles') return [];
  if (metric === 'datapath_utilization_pct') return [{ key: 'datapath_width', value: 100 }];
  const lines = new Map<number, TranscendentalReference & { series: string[] }>();
  for (const entry of transcendentalSeries(result, metric)) {
    const width = trainium3Number(entry.points[0].row, 'datapath_width_elements_per_cycle')!;
    const reference = trainium3Chart(result, entry.chart).references.find(
      (candidate) => candidate.metric === metric && candidate.value === width,
    );
    if (!reference)
      throw new Error(`Trainium3 chart ${entry.chart} has no reference at ${width} for ${metric}`);
    const line = lines.get(width) ?? { key: reference.key, value: width, series: [] };
    line.series.push(entry.key);
    lines.set(width, line);
  }
  // Largest first, the order the labels read from the top of the graph.
  return [...lines.values()].toSorted((a, b) => b.value - a.value);
}

/** The CSV table: every point of the four API charts, one line each, whatever the Y-axis choice. */
export function transcendentalCsvTable(result: Trainium3Result): Trainium3MergedTable {
  return mergeTrainium3Tables(
    'chart',
    TRANSCENDENTAL_CHARTS.map((id) => ({
      name: id,
      ...trainium3ChartTable(trainium3Chart(result, id)),
    })),
  );
}
