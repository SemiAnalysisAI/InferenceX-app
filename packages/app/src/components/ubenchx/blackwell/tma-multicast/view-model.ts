/**
 * What the TMA multicast graph draws for one Y-axis choice: one line per way of sharing a load
 * within a cluster, each through the best box shape at every bytes in flight. Pure, and every
 * value is a column of the result module, so the page, its tests and the read-only API cannot
 * disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

export const MULTICAST_CHART = 'multicast';

export const MULTICAST_METRICS = ['smem_fill_tbps', 'l2_bytes_per_smem_byte'] as const;
export type MulticastMetric = (typeof MULTICAST_METRICS)[number];

/** No sharing (clusters of 1), and the two ways a cluster of 2 can share one load. */
export const MULTICAST_SHARINGS = ['baseline', 'explicit', 'implicit'] as const;
export type MulticastSharing = (typeof MULTICAST_SHARINGS)[number];

/** Bytes between two ticks of the linear axis: the sweep runs in steps of 8 KiB up to 224 KiB. */
const TICK_STEP = 32 * 1024;

export interface MulticastPoint {
  x: number;
  y: number;
  seriesKey: string;
  /** How many box shapes were measured with this many bytes in flight. */
  shapes: number;
  row: Trainium3Row;
}

export interface MulticastSeries {
  /** `multicast/<API series key>`. */
  key: string;
  sharing: MulticastSharing;
  clusterSize: number;
  points: MulticastPoint[];
}

/** Per way of sharing, the box shape with the highest fill throughput at each bytes in flight. */
export function multicastSeries(
  result: Trainium3Result,
  metric: MulticastMetric,
): MulticastSeries[] {
  const chart = trainium3Chart(result, MULTICAST_CHART);
  return MULTICAST_SHARINGS.map((sharing) => {
    const key = `${chart.id}/${sharing}`;
    const entry = chart.series.find((candidate) => candidate.key === sharing);
    if (!entry) throw new Error(`${result.test}: chart ${chart.id} has no series ${sharing}`);
    const shapes = new Map<number, number>();
    for (const row of entry.rows) {
      const size = trainium3Number(row, 'bytes_in_flight')!;
      shapes.set(size, (shapes.get(size) ?? 0) + 1);
    }
    return {
      key,
      sharing,
      clusterSize: trainium3Number(entry.rows[0], 'cluster_size')!,
      points: entry.rows
        .filter((row) => row.best === true)
        .map((row) => {
          const x = trainium3Number(row, 'bytes_in_flight')!;
          return {
            x,
            y: trainium3Number(row, metric)!,
            seriesKey: key,
            shapes: shapes.get(x)!,
            row,
          };
        })
        .toSorted((a, b) => a.x - b.x),
    };
  });
}

/** The ticks of the linear bytes axis: every 32 KiB from zero through the largest point. */
export function multicastTicks(result: Trainium3Result): number[] {
  const sizes = trainium3Chart(result, MULTICAST_CHART).series.flatMap((entry) =>
    entry.rows.map((row) => trainium3Number(row, 'bytes_in_flight')!),
  );
  const ticks: number[] = [];
  for (let tick = 0; tick <= Math.max(...sizes); tick += TICK_STEP) ticks.push(tick);
  return ticks;
}

/** The HBM bandwidth, drawn on the fill-throughput axis only. */
export function multicastReference(
  result: Trainium3Result,
  metric: MulticastMetric,
): { key: string; value: number } | null {
  const reference = trainium3Chart(result, MULTICAST_CHART).references.find(
    (candidate) => candidate.metric === metric,
  );
  return reference ? { key: reference.key, value: reference.value } : null;
}

/** The CSV table: every measured box shape, the drawn ones marked `best`. */
export function multicastCsvTable(result: Trainium3Result) {
  return trainium3ChartTable(trainium3Chart(result, MULTICAST_CHART));
}
