/**
 * What the TMA graph draws for one Y-axis choice: the throughput sweep as one line per number of
 * pipeline stages, or the latency of one load. Pure, and every value is a column of the result
 * module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';
import type { BlackwellLoadMetric } from '../load';

export const TMA_CHARTS = ['throughput', 'latency'] as const;
export type TmaChart = (typeof TMA_CHARTS)[number];

export interface TmaPoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface TmaSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  /** The pipeline stages of a throughput series; null for the latency series. */
  stages: number | null;
  points: TmaPoint[];
}

/** The chart of the result a Y-axis choice draws. Latency was measured in a sweep of its own. */
export function tmaChart(metric: BlackwellLoadMetric): TmaChart {
  return metric === 'latency_ns' ? 'latency' : 'throughput';
}

/** Every row of the drawn chart, series by series, by rising bytes in flight. */
export function tmaSeries(result: Trainium3Result, metric: BlackwellLoadMetric): TmaSeries[] {
  const chart = trainium3Chart(result, tmaChart(metric));
  return chart.series.map((entry) => {
    const key = `${chart.id}/${entry.key}`;
    return {
      key,
      stages: entry.dimensions.stages === undefined ? null : Number(entry.dimensions.stages),
      points: entry.rows
        .map((row) => ({
          x: trainium3Number(row, 'bytes_in_flight')!,
          y: trainium3Number(row, metric)!,
          seriesKey: key,
          row,
        }))
        .toSorted((a, b) => a.x - b.x),
    };
  });
}

/** The CSV table: every row of the drawn chart. */
export function tmaCsvTable(result: Trainium3Result, metric: BlackwellLoadMetric) {
  return trainium3ChartTable(trainium3Chart(result, tmaChart(metric)));
}
