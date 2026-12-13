/**
 * What the async copy vs. TMA graph draws for one Y-axis choice: one line per load instruction,
 * each through its best configuration at every bytes in flight. Pure, and every value is a column
 * of the result module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';
import type { BlackwellLoadMetric } from '../load';

export const COMPARISON_INSTRUCTIONS = ['ldgsts', 'tma'] as const;
export type ComparisonInstruction = (typeof COMPARISON_INSTRUCTIONS)[number];

export const COMPARISON_CHARTS = ['throughput', 'latency'] as const;
export type ComparisonChart = (typeof COMPARISON_CHARTS)[number];

export interface ComparisonPoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface ComparisonSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  instruction: ComparisonInstruction;
  points: ComparisonPoint[];
}

/** The chart of the result a Y-axis choice draws. */
export function comparisonChart(metric: BlackwellLoadMetric): ComparisonChart {
  return metric === 'latency_ns' ? 'latency' : 'throughput';
}

/** The two instructions of the drawn chart, each by rising bytes in flight. */
export function comparisonSeries(
  result: Trainium3Result,
  metric: BlackwellLoadMetric,
): ComparisonSeries[] {
  const chart = trainium3Chart(result, comparisonChart(metric));
  return COMPARISON_INSTRUCTIONS.map((instruction) => {
    const key = `${chart.id}/${instruction}`;
    const entry = chart.series.find((candidate) => candidate.key === instruction);
    if (!entry) throw new Error(`${result.test}: chart ${chart.id} has no series ${instruction}`);
    return {
      key,
      instruction,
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
export function comparisonCsvTable(result: Trainium3Result, metric: BlackwellLoadMetric) {
  return trainium3ChartTable(trainium3Chart(result, comparisonChart(metric)));
}
