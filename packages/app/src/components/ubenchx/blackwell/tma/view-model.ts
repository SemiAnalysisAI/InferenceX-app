/**
 * What the TMA graph draws for one Y-axis choice and one way of joining the points. Throughput is
 * every configuration of the sweep as a dot, joined either through the highest at each bytes in
 * flight (the repository's figure) or by number of pipeline stages; latency is the median of one
 * load with its fastest and slowest round trip. Pure, and every value is a column of the result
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

/** How the throughput dots are joined: through the highest, or by pipeline stages. */
export const TMA_CONNECTIONS = ['envelope', 'stages'] as const;
export type TmaConnection = (typeof TMA_CONNECTIONS)[number];

/** The series key of the envelope line; it is not a series of the API, which marks its rows `best`. */
export const TMA_ENVELOPE_KEY = 'throughput/envelope';

export interface TmaPoint {
  x: number;
  y: number;
  seriesKey: string;
  /** Tells a dot off the line from the others at its bytes in flight. */
  id?: string;
  /** The fastest and the slowest round trip of a latency point, in the unit of `y`. */
  spread?: readonly [number, number];
  row: Trainium3Row;
}

export interface TmaSeries {
  key: string;
  /** The pipeline stages of a series drawn by stages; null for the envelope and for latency. */
  stages: number | null;
  /** The points the line joins, by rising bytes in flight. */
  points: TmaPoint[];
  /** The configurations off the line, drawn as faint dots. */
  scatter: TmaPoint[];
}

/** What every plotted point of a chart shares, as the generator wrote it from the sweep. */
export interface TmaConfiguration {
  ctas_per_sm: number;
  threads_per_cta: number;
  tile_width_float32: number;
  tile_heights: readonly number[];
  kernel: string;
  pipeline_stages?: readonly number[];
  loads_per_cta?: number;
}

/** The chart of the result a Y-axis choice draws. Latency was measured in a sweep of its own. */
export function tmaChart(metric: BlackwellLoadMetric): TmaChart {
  return metric === 'latency_ns' ? 'latency' : 'throughput';
}

/**
 * The ways the points of a Y-axis choice can be joined. The latency sweep issues one load per CTA
 * with no pipeline, so it has one configuration per bytes in flight and nothing to choose.
 */
export function tmaConnections(metric: BlackwellLoadMetric): readonly TmaConnection[] {
  return tmaChart(metric) === 'throughput' ? TMA_CONNECTIONS : [];
}

export function tmaConfiguration(result: Trainium3Result, chart: TmaChart): TmaConfiguration {
  const { configuration } = result.extras as {
    configuration: Record<TmaChart, TmaConfiguration>;
  };
  return configuration[chart];
}

const byBytes = (a: TmaPoint, b: TmaPoint) => a.x - b.x;

/**
 * The drawn series. Throughput through the envelope is one series: its line joins the rows the
 * API marks `best` and every other row is a dot off the line. Throughput by stages is one line per
 * API series, with every row on a line. Latency is one line of medians, each with its spread.
 */
export function tmaSeries(
  result: Trainium3Result,
  metric: BlackwellLoadMetric,
  connection: TmaConnection,
): TmaSeries[] {
  const chart = trainium3Chart(result, tmaChart(metric));
  const point = (row: Trainium3Row, seriesKey: string): TmaPoint => ({
    x: trainium3Number(row, 'bytes_in_flight')!,
    y: trainium3Number(row, metric)!,
    seriesKey,
    row,
  });

  if (chart.id === 'latency')
    return chart.series.map((entry) => {
      const key = `${chart.id}/${entry.key}`;
      return {
        key,
        stages: null,
        points: entry.rows
          .map((row) => {
            const drawn = point(row, key);
            // The fastest and slowest come from a launch of their own, so one row's fastest lies
            // above its median: the whisker then starts at the median, as in the repository's plot.
            return {
              ...drawn,
              spread: [
                Math.min(trainium3Number(row, 'latency_min_ns')!, drawn.y),
                Math.max(trainium3Number(row, 'latency_max_ns')!, drawn.y),
              ] as const,
            };
          })
          .toSorted(byBytes),
        scatter: [],
      };
    });

  if (connection === 'stages')
    return chart.series.map((entry) => {
      const key = `${chart.id}/${entry.key}`;
      return {
        key,
        stages: Number(entry.dimensions.stages),
        points: entry.rows.map((row) => point(row, key)).toSorted(byBytes),
        scatter: [],
      };
    });

  const rows = chart.series.flatMap((entry) =>
    entry.rows.map((row) => ({ row, source: entry.key })),
  );
  return [
    {
      key: TMA_ENVELOPE_KEY,
      stages: null,
      points: rows
        .filter(({ row }) => row.best === true)
        .map(({ row }) => point(row, TMA_ENVELOPE_KEY))
        .toSorted(byBytes),
      scatter: rows
        .filter(({ row }) => row.best !== true)
        .map(({ row, source }) => ({
          ...point(row, TMA_ENVELOPE_KEY),
          id: `${source}/${row.bytes_in_flight}`,
        }))
        .toSorted(byBytes),
    },
  ];
}

/** Every measured bytes in flight of the drawn chart, rising: the ticks of the x axis. */
export function tmaSizes(result: Trainium3Result, metric: BlackwellLoadMetric): number[] {
  const sizes = trainium3Chart(result, tmaChart(metric)).series.flatMap((entry) =>
    entry.rows.map((row) => trainium3Number(row, 'bytes_in_flight')!),
  );
  return [...new Set(sizes)].toSorted((a, b) => a - b);
}

/** The CSV table: every row of the drawn chart. */
export function tmaCsvTable(result: Trainium3Result, metric: BlackwellLoadMetric) {
  return trainium3ChartTable(trainium3Chart(result, tmaChart(metric)));
}
