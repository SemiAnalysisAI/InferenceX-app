/**
 * What the AICPU vs host CPU graph draws: one row per configuration with a marker and a whisker
 * for each of the two series, the value axis and the CSV table. Pure, and every value is a column
 * of the result module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

export const AICPU_CHART = 'pipeline-time-difference';
export const AICPU_METRIC = 'host_minus_aicpu_us';

/** Where the sequence lengths originate; the two series of the figure, in its legend order. */
export const AICPU_ORIGINS = ['npu', 'host'] as const;
export type AicpuOrigin = (typeof AICPU_ORIGINS)[number];

export interface AicpuPoint {
  /** `<API chart id>/<API series key>`. */
  seriesKey: string;
  origin: AicpuOrigin;
  /** The row label of the figure, which is the band of the chart. */
  configuration: string;
  value: number;
  /** The whisker ends; null where the figure hides one under the marker. */
  low: number | null;
  high: number | null;
  row: Trainium3Row;
}

export interface AicpuModel {
  /** The configurations, top to bottom as the figure lists them. */
  configurations: string[];
  points: AicpuPoint[];
  /**
   * The value axis: the multiples of five that hold zero and every marker and whisker end with
   * a margin of 2 µs, which is the axis of the article's figure.
   */
  domain: [number, number];
  /** Where the two pipelines take the same time. */
  zero: number;
}

export function aicpuModel(result: Trainium3Result): AicpuModel {
  const chart = trainium3Chart(result, AICPU_CHART);
  const points = chart.series.flatMap((entry) =>
    entry.rows.map((row) => ({
      seriesKey: `${chart.id}/${entry.key}`,
      origin: entry.dimensions.lengths_origin as AicpuOrigin,
      configuration: String(row.configuration),
      value: trainium3Number(row, AICPU_METRIC)!,
      low: trainium3Number(row, 'whisker_low_us'),
      high: trainium3Number(row, 'whisker_high_us'),
      row,
    })),
  );
  const order = new Map<string, number>();
  for (const point of points)
    order.set(point.configuration, trainium3Number(point.row, chart.x.key)!);
  const configurations = [...order.keys()].toSorted((a, b) => order.get(a)! - order.get(b)!);
  const [zero] = chart.references.map((reference) => reference.value);
  const extremes = points.flatMap((point) =>
    [point.value, point.low, point.high].filter((value): value is number => value !== null),
  );
  const step = 5;
  const margin = 2;
  return {
    configurations,
    points,
    domain: [
      Math.floor((Math.min(zero, ...extremes) - margin) / step) * step,
      Math.ceil((Math.max(zero, ...extremes) + margin) / step) * step,
    ],
    zero,
  };
}

/** The CSV table: every row of both series with its whisker ends. */
export function aicpuCsvTable(result: Trainium3Result) {
  return trainium3ChartTable(trainium3Chart(result, AICPU_CHART));
}
