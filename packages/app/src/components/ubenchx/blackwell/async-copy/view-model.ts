/**
 * What the asynchronous copy graph draws for one Chart, Y-axis and Connect-points-by choice: which
 * chart of the result, its rows as lines and faint dots, the ticks of the bytes axis and the
 * configuration the plotted points have in common. Pure, and every value is a column or an extra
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

/** The two sweeps, named for the FlashInfer kernels whose configurations they cover. */
export const ASYNC_COPY_CONFIGS = ['mha', 'mla'] as const;
export type AsyncCopyConfig = (typeof ASYNC_COPY_CONFIGS)[number];

/**
 * How the points of the MLA sweep are joined into lines: by number of pipeline stages, by number
 * of load warps, or along the envelope (the highest throughput at each bytes in flight).
 */
export const ASYNC_COPY_GROUPINGS = ['stages', 'load_warps', 'envelope'] as const;
export type AsyncCopyGrouping = (typeof ASYNC_COPY_GROUPINGS)[number];

/** What a series stands for: a load type, a number of pipeline stages or a number of load warps. */
export type AsyncCopyDimension = 'load_bytes' | 'stages' | 'load_warps';

export const ASYNC_COPY_CHARTS = [
  'mha-throughput',
  'mla-throughput',
  'mha-latency',
  'mla-latency',
] as const;
export type AsyncCopyChart = (typeof ASYNC_COPY_CHARTS)[number];

/** The parameters of a configuration, in the order the page names them. */
export const ASYNC_COPY_PARAMETERS = [
  'ctas_per_sm',
  'threads_per_cta',
  'stages',
  'load_bytes',
] as const;
export type AsyncCopyParameter = (typeof ASYNC_COPY_PARAMETERS)[number];

/** The values each parameter takes among the rows of a chart. The latency kernel has no stages. */
export type AsyncCopyConfiguration = Readonly<Partial<Record<AsyncCopyParameter, number[]>>>;

const KIB = 1024;
/**
 * The ticks `plot_ldgsts_tput_mha.py` puts on its linear bytes axis: the bytes-in-flight values
 * the configurations cluster at. The other charts tick every measured size.
 */
export const MHA_THROUGHPUT_TICKS: readonly number[] = [1, 4, 8, 12, 16, 24, 32, 48, 64].map(
  (kib) => kib * KIB,
);

export interface AsyncCopySelection {
  metric: BlackwellLoadMetric;
  config: AsyncCopyConfig;
  grouping: AsyncCopyGrouping;
}

export interface AsyncCopyPoint {
  x: number;
  y: number;
  seriesKey: string;
  /** Tells the faint dots of a series at one bytes in flight apart; absent on a line's points. */
  id?: string;
  /** The MLA kernel's own configuration. */
  flagged: boolean;
  /** How many measured configurations of this series put this many bytes in flight. */
  configurations: number;
  row: Trainium3Row;
}

export interface AsyncCopySeries {
  /** `<API chart id>/<dimension>_<value>`, or `<API chart id>/ldgsts` for a chart's one line. */
  key: string;
  /** What the series stands for, and its value of it; null for a chart's one line. */
  dimension: AsyncCopyDimension | null;
  value: number | null;
  /** The load type of a load-size series (`float`, `float2`, `float4`). */
  loadType: string | null;
  /** The threads per CTA of a load-warps series. */
  threads: number | null;
  /** The line: one point at each bytes in flight. */
  points: AsyncCopyPoint[];
  /** The configurations off the line, drawn as faint dots. */
  scatter: AsyncCopyPoint[];
}

/** The chart of the result a selection draws: each sweep has a throughput and a latency chart. */
export function asyncCopyChart(selection: AsyncCopySelection): AsyncCopyChart {
  return `${selection.config}-${selection.metric === 'latency_ns' ? 'latency' : 'throughput'}`;
}

/**
 * Connect points by applies to the throughput of the MLA sweep, which varies stages and load
 * warps. Its latency rows have no stages (the latency kernel issues one load per thread) and one
 * configuration at each bytes in flight, so they are one line.
 */
export function asyncCopyControls(selection: AsyncCopySelection): { grouping: boolean } {
  return { grouping: asyncCopyChart(selection) === 'mla-throughput' };
}

/** What the series of a selection stand for; null where the chart is one line. */
export function asyncCopyDimension(selection: AsyncCopySelection): AsyncCopyDimension | null {
  const chart = asyncCopyChart(selection);
  if (chart === 'mha-throughput') return 'load_bytes';
  if (chart !== 'mla-throughput' || selection.grouping === 'envelope') return null;
  return selection.grouping;
}

function rowIsMlaKernel(result: Trainium3Result, row: Trainium3Row): boolean {
  const kernel = result.extras?.mla_kernel as Readonly<Record<string, number>>;
  return Object.entries(kernel).every(([column, value]) => row[column] === value);
}

/**
 * The drawn series. A series by load type, and a chart's one line, runs along the `best` rows (the
 * highest throughput, or the lowest median latency, at each bytes in flight) and keeps the other
 * configurations as faint dots. A series by stages or by load warps has one configuration at each
 * bytes in flight, so its line joins all of them.
 */
export function asyncCopySeries(
  result: Trainium3Result,
  selection: AsyncCopySelection,
): AsyncCopySeries[] {
  const chart = trainium3Chart(result, asyncCopyChart(selection));
  const dimension = asyncCopyDimension(selection);
  const regrouped = dimension === 'stages' || dimension === 'load_warps';
  const joined = (row: Trainium3Row) => regrouped || row.best === true;
  const groups = new Map<number | null, Trainium3Row[]>();
  for (const entry of chart.series)
    for (const row of entry.rows) {
      const value = dimension === null ? null : trainium3Number(row, dimension)!;
      groups.set(value, [...(groups.get(value) ?? []), row]);
    }
  return [...groups.entries()]
    .toSorted(([a], [b]) => (a ?? 0) - (b ?? 0))
    .map(([value, rows]) => {
      const key =
        dimension === null
          ? `${chart.id}/${chart.series[0].key}`
          : `${chart.id}/${dimension}_${value}`;
      const counts = new Map<number, number>();
      for (const row of rows) {
        const x = trainium3Number(row, 'bytes_in_flight')!;
        counts.set(x, (counts.get(x) ?? 0) + 1);
      }
      const point = (row: Trainium3Row, onLine: boolean): AsyncCopyPoint => {
        const x = trainium3Number(row, 'bytes_in_flight')!;
        return {
          x,
          y: trainium3Number(row, selection.metric)!,
          seriesKey: key,
          ...(onLine
            ? {}
            : {
                id: ASYNC_COPY_PARAMETERS.map((column) => row[column] ?? '-').join('x'),
              }),
          flagged: chart.id === 'mla-throughput' && rowIsMlaKernel(result, row),
          configurations: counts.get(x)!,
          row,
        };
      };
      return {
        key,
        dimension,
        value,
        loadType: dimension === 'load_bytes' ? String(rows[0].load_type) : null,
        threads: dimension === 'load_warps' ? trainium3Number(rows[0], 'threads_per_cta') : null,
        points: rows
          .filter(joined)
          .map((row) => point(row, true))
          .toSorted((a, b) => a.x - b.x),
        scatter: rows.filter((row) => !joined(row)).map((row) => point(row, false)),
      };
    });
}

/** The scale of the bytes axis and its ticks: the source figure's own, or every measured size. */
export function asyncCopyXAxis(
  result: Trainium3Result,
  selection: AsyncCopySelection,
): { scale: 'log' | 'linear'; ticks: readonly number[] } {
  const chart = trainium3Chart(result, asyncCopyChart(selection));
  if (chart.id === 'mha-throughput') return { scale: chart.x.scale, ticks: MHA_THROUGHPUT_TICKS };
  const sizes = chart.series.flatMap((entry) =>
    entry.rows.map((row) => trainium3Number(row, 'bytes_in_flight')!),
  );
  return { scale: chart.x.scale, ticks: [...new Set(sizes)].toSorted((a, b) => a - b) };
}

/** The configuration the points of a selection's chart have in common: its fixed values and ranges. */
export function asyncCopyConfiguration(
  result: Trainium3Result,
  selection: AsyncCopySelection,
): AsyncCopyConfiguration {
  const configurations = result.extras?.configuration as Readonly<
    Record<AsyncCopyChart, AsyncCopyConfiguration>
  >;
  return configurations[asyncCopyChart(selection)];
}

/** The CSV table: every measured configuration of the drawn chart, the envelope rows marked. */
export function asyncCopyCsvTable(result: Trainium3Result, selection: AsyncCopySelection) {
  return trainium3ChartTable(trainium3Chart(result, asyncCopyChart(selection)));
}
