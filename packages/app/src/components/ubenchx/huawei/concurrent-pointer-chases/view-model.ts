/**
 * What the concurrent pointer chases graph draws for one Y-axis choice: the one series of the
 * result with the chosen column, the reference line at the Vector core count, and the CSV table.
 * Pure, and every value is a column of the result module, so the page, its tests and the
 * read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

export const POINTER_CHASE_CHART = 'whole-launch';

export const POINTER_CHASE_METRICS = [
  'whole_launch_ns_per_step',
  'aggregate_mloads_per_s',
] as const;
export type PointerChaseMetric = (typeof POINTER_CHASE_METRICS)[number];

export interface PointerChasePoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface PointerChaseSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  points: PointerChasePoint[];
}

/** The drawn series: every row of the result's one series, in order of launched blocks. */
export function pointerChaseSeries(
  result: Trainium3Result,
  metric: PointerChaseMetric,
): PointerChaseSeries[] {
  const chart = trainium3Chart(result, POINTER_CHASE_CHART);
  return chart.series.map((entry) => {
    const key = `${chart.id}/${entry.key}`;
    return {
      key,
      points: entry.rows
        .map((row) => ({
          x: trainium3Number(row, chart.x.key)!,
          y: trainium3Number(row, metric)!,
          seriesKey: key,
          row,
        }))
        .toSorted((a, b) => a.x - b.x),
    };
  });
}

/** The x axis: from zero to past the last launch, with a tick every ten blocks, as the figure. */
export function pointerChaseAxis(result: Trainium3Result): {
  domain: [number, number];
  ticks: number[];
} {
  const chart = trainium3Chart(result, POINTER_CHASE_CHART);
  const blocks = chart.series.flatMap((entry) =>
    entry.rows.map((row) => trainium3Number(row, chart.x.key)!),
  );
  const last = Math.max(...blocks);
  const ticks: number[] = [];
  for (let tick = 0; tick <= last; tick += 10) ticks.push(tick);
  return { domain: [0, last + 2], ticks };
}

/** The CSV table: every row with both the stored and the derived column. */
export function pointerChaseCsvTable(result: Trainium3Result) {
  return trainium3ChartTable(trainium3Chart(result, POINTER_CHASE_CHART));
}
