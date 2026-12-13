/**
 * What the async copy graph draws for one Y-axis, Kernel config and Group-by choice: which chart
 * of the result, its rows as series, and the reference line. Pure, and every value is a column of
 * the result module, so the page, its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

export const ASYNC_COPY_METRICS = ['throughput_tbps', 'mbu_pct', 'latency_ns'] as const;
export type AsyncCopyMetric = (typeof ASYNC_COPY_METRICS)[number];

/** The two throughput sweeps, named for the FlashInfer kernels whose configurations they cover. */
export const ASYNC_COPY_CONFIGS = ['mha', 'mla'] as const;
export type AsyncCopyConfig = (typeof ASYNC_COPY_CONFIGS)[number];

/** How the rows of the MLA sweep are joined into lines. */
export const ASYNC_COPY_GROUPINGS = ['stages', 'load_warps'] as const;
export type AsyncCopyGrouping = (typeof ASYNC_COPY_GROUPINGS)[number];

/** What a series stands for: a load size, a number of pipeline stages or a number of load warps. */
export type AsyncCopyDimension = 'load_bytes' | AsyncCopyGrouping;

export const ASYNC_COPY_CHARTS = ['mha-throughput', 'mla-throughput', 'latency'] as const;
export type AsyncCopyChart = (typeof ASYNC_COPY_CHARTS)[number];

/** The stages and load warps of the FlashInfer MLA kernel itself, marked in its sweep. */
export const MLA_KERNEL = { stages: 12, load_warps: 2 } as const;

export interface AsyncCopySelection {
  metric: AsyncCopyMetric;
  config: AsyncCopyConfig;
  grouping: AsyncCopyGrouping;
}

export interface AsyncCopyPoint {
  x: number;
  y: number;
  seriesKey: string;
  /** The MLA kernel's own configuration. */
  flagged: boolean;
  /** How many measured configurations of this series put this many bytes in flight. */
  configurations: number;
  row: Trainium3Row;
}

export interface AsyncCopySeries {
  /** `<API chart id>/<dimension>_<value>`, or `latency/ldgsts` for the one latency line. */
  key: string;
  /** What the series stands for, and its value of it; null for the one latency line. */
  dimension: AsyncCopyDimension | null;
  value: number | null;
  points: AsyncCopyPoint[];
}

/** The chart of the result a selection draws. Latency was measured in one sweep of its own. */
export function asyncCopyChart(selection: AsyncCopySelection): AsyncCopyChart {
  return selection.metric === 'latency_ns' ? 'latency' : `${selection.config}-throughput`;
}

/** Kernel config applies to the throughput sweeps, and Group by to the MLA one. */
export function asyncCopyControls(selection: AsyncCopySelection): {
  config: boolean;
  grouping: boolean;
} {
  const chart = asyncCopyChart(selection);
  return { config: chart !== 'latency', grouping: chart === 'mla-throughput' };
}

/**
 * What the series of a selection stand for. Latency is one line over every load size, as the
 * article draws it: the series of one load size would rise wherever only its slower
 * configurations reach a given number of bytes in flight.
 */
export function asyncCopyDimension(selection: AsyncCopySelection): AsyncCopyDimension | null {
  const chart = asyncCopyChart(selection);
  if (chart === 'latency') return null;
  return chart === 'mla-throughput' ? selection.grouping : 'load_bytes';
}

/**
 * The drawn series: the best configuration at each bytes in flight (per load size the highest
 * throughput, or over every load size the lowest median latency), or the MLA sweep joined by
 * stages or by load warps.
 */
export function asyncCopySeries(
  result: Trainium3Result,
  selection: AsyncCopySelection,
): AsyncCopySeries[] {
  const chart = trainium3Chart(result, asyncCopyChart(selection));
  const dimension = asyncCopyDimension(selection);
  const groups = new Map<number | null, Trainium3Row[]>();
  const counts = new Map<string, number>();
  for (const entry of chart.series)
    for (const row of entry.rows) {
      const value = dimension === null ? null : trainium3Number(row, dimension)!;
      const at = `${value}/${trainium3Number(row, 'bytes_in_flight')!}`;
      counts.set(at, (counts.get(at) ?? 0) + 1);
      if (row.best !== true) continue;
      groups.set(value, [...(groups.get(value) ?? []), row]);
    }
  return [...groups.entries()]
    .toSorted(([a], [b]) => (a ?? 0) - (b ?? 0))
    .map(([value, rows]) => {
      const key =
        dimension === null
          ? `${chart.id}/${chart.series[0].key}`
          : `${chart.id}/${dimension}_${value}`;
      return {
        key,
        dimension,
        value,
        points: rows
          .map((row) => {
            const x = trainium3Number(row, 'bytes_in_flight')!;
            return {
              x,
              y: trainium3Number(row, selection.metric)!,
              seriesKey: key,
              flagged:
                chart.id === 'mla-throughput' &&
                trainium3Number(row, 'stages') === MLA_KERNEL.stages &&
                trainium3Number(row, 'load_warps') === MLA_KERNEL.load_warps,
              configurations: counts.get(`${value}/${x}`)!,
              row,
            };
          })
          .toSorted((a, b) => a.x - b.x),
      };
    });
}

/** The HBM reference of a throughput selection: 8 TB/s, or 100% as MBU. None for latency. */
export function asyncCopyReference(
  result: Trainium3Result,
  selection: AsyncCopySelection,
): { key: string; value: number } | null {
  if (selection.metric === 'latency_ns') return null;
  const [reference] = trainium3Chart(result, asyncCopyChart(selection)).references;
  return selection.metric === 'mbu_pct'
    ? { key: 'mbu_reference', value: 100 }
    : { key: reference.key, value: reference.value };
}

/** The CSV table: every measured configuration of the drawn chart, the best ones marked. */
export function asyncCopyCsvTable(result: Trainium3Result, selection: AsyncCopySelection) {
  return trainium3ChartTable(trainium3Chart(result, asyncCopyChart(selection)));
}
