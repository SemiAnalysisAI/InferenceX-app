/**
 * What the async copy vs. TMA graph draws for one Y-axis choice: per load instruction, every
 * measured configuration as a dot and a line through the envelope (the highest throughput, or the
 * lowest latency, at each bytes in flight). Pure, and every value is a column of the result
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

export const COMPARISON_INSTRUCTIONS = ['ldgsts', 'tma'] as const;
export type ComparisonInstruction = (typeof COMPARISON_INSTRUCTIONS)[number];

export const COMPARISON_CHARTS = ['throughput', 'latency'] as const;
export type ComparisonChart = (typeof COMPARISON_CHARTS)[number];

/** The parameters a benchmark sweeps, in the order the page names them. */
export const COMPARISON_PARAMETERS = [
  'ctas_per_sm',
  'threads_per_cta',
  'stages',
  'load_bytes',
  'box_width',
  'box_height',
] as const;
export type ComparisonParameter = (typeof COMPARISON_PARAMETERS)[number];

/** The values the configurations of one instruction take of each parameter that applies to it. */
export type ComparisonSweep = Readonly<Partial<Record<ComparisonParameter, readonly number[]>>>;

export interface ComparisonPoint {
  x: number;
  y: number;
  seriesKey: string;
  /** Set on the dots, which share an x with the envelope and with each other. */
  id?: string;
  row: Trainium3Row;
}

export interface ComparisonSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  instruction: ComparisonInstruction;
  /** The envelope: the `best` configuration at each bytes in flight, by rising bytes. */
  points: ComparisonPoint[];
  /** Every other configuration: the dots off the line. */
  scatter: ComparisonPoint[];
}

/** The chart of the result a Y-axis choice draws. */
export function comparisonChart(metric: BlackwellLoadMetric): ComparisonChart {
  return metric === 'latency_ns' ? 'latency' : 'throughput';
}

/** The two instructions of the drawn chart: the envelope of each and the dots off it. */
export function comparisonSeries(
  result: Trainium3Result,
  metric: BlackwellLoadMetric,
): ComparisonSeries[] {
  const chart = trainium3Chart(result, comparisonChart(metric));
  return COMPARISON_INSTRUCTIONS.map((instruction) => {
    const key = `${chart.id}/${instruction}`;
    const entry = chart.series.find((candidate) => candidate.key === instruction);
    if (!entry) throw new Error(`${result.test}: chart ${chart.id} has no series ${instruction}`);
    const place = (row: Trainium3Row): ComparisonPoint => ({
      x: trainium3Number(row, 'bytes_in_flight')!,
      y: trainium3Number(row, metric)!,
      seriesKey: key,
      row,
    });
    return {
      key,
      instruction,
      points: entry.rows
        .filter((row) => row.best === true)
        .map(place)
        .toSorted((a, b) => a.x - b.x),
      // The place of a row in the API series tells the dots at one bytes in flight apart.
      scatter: entry.rows.flatMap((row, index) =>
        row.best === true ? [] : [{ ...place(row), id: `row-${index}` }],
      ),
    };
  });
}

/** Every bytes in flight either instruction was measured at, rising: the ticks of the x axis. */
export function comparisonSizes(result: Trainium3Result, metric: BlackwellLoadMetric): number[] {
  const sizes = trainium3Chart(result, comparisonChart(metric)).series.flatMap((entry) =>
    entry.rows.map((row) => trainium3Number(row, 'bytes_in_flight')!),
  );
  return [...new Set(sizes)].toSorted((a, b) => a - b);
}

/** How many configurations of a point's instruction put as many bytes in flight as it does. */
export function comparisonConfigurations(
  result: Trainium3Result,
  metric: BlackwellLoadMetric,
  point: Pick<ComparisonPoint, 'seriesKey' | 'x'>,
): number {
  const chart = trainium3Chart(result, comparisonChart(metric));
  const entry = chart.series.find((series) => `${chart.id}/${series.key}` === point.seriesKey);
  if (!entry) throw new Error(`${result.test}: no series ${point.seriesKey}`);
  return entry.rows.filter((row) => trainium3Number(row, 'bytes_in_flight') === point.x).length;
}

/**
 * The benchmark configuration behind the drawn chart: per instruction, the values its sweep takes
 * of each parameter, as the result's `extras.configuration` lists them.
 */
export function comparisonConfiguration(
  result: Trainium3Result,
  metric: BlackwellLoadMetric,
): Record<ComparisonInstruction, ComparisonSweep> {
  const configuration = result.extras?.configuration as
    | Record<ComparisonChart, Record<ComparisonInstruction, ComparisonSweep>>
    | undefined;
  const sweeps = configuration?.[comparisonChart(metric)];
  if (!sweeps) throw new Error(`${result.test}: no benchmark configuration`);
  return sweeps;
}

/** The CSV table: every row of the drawn chart. */
export function comparisonCsvTable(result: Trainium3Result, metric: BlackwellLoadMetric) {
  return trainium3ChartTable(trainium3Chart(result, comparisonChart(metric)));
}
