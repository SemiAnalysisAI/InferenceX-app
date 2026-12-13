/**
 * What the TMA multicast graph draws for one Y-axis choice, as the repository's figure does: one
 * line per way of sharing a load within a cluster, each through the best box shape at every bytes
 * in flight. Pure, and every value is a column of the result module, so the page, its tests and
 * the read-only API cannot disagree.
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

const KIB = 1024;

export interface MulticastPoint {
  x: number;
  y: number;
  seriesKey: string;
  sharing: MulticastSharing;
  clusterSize: number;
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

/**
 * The benchmark configuration every point shares, as the result's `extras.configuration` gives it
 * for the chart: the text under the page title. The tile widths and cluster sizes are what the
 * points differ in.
 */
export interface MulticastConfiguration {
  ctas_per_sm: number;
  threads_per_cta: number;
  load_warps_per_cta: number;
  tiles_in_flight_per_warp: number;
  tile_widths_float32: readonly number[];
  cluster_sizes: readonly number[];
  /** The kernel source the fixed values were read from, in the source repository. */
  kernel: string;
}

export function multicastConfiguration(result: Trainium3Result): MulticastConfiguration {
  const configuration = (
    result.extras?.configuration as Record<string, MulticastConfiguration> | undefined
  )?.[MULTICAST_CHART];
  if (!configuration) throw new Error(`${result.test}: no configuration of ${MULTICAST_CHART}`);
  return configuration;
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
    const clusterSize = trainium3Number(entry.rows[0], 'cluster_size')!;
    return {
      key,
      sharing,
      clusterSize,
      points: entry.rows
        .filter((row) => row.best === true)
        .map((row) => {
          const x = trainium3Number(row, 'bytes_in_flight')!;
          return {
            x,
            y: trainium3Number(row, metric)!,
            seriesKey: key,
            sharing,
            clusterSize,
            shapes: shapes.get(x)!,
            row,
          };
        })
        .toSorted((a, b) => a.x - b.x),
    };
  });
}

/**
 * The ticks of the linear bytes axis: one per measured size, as in the figure. The chart leaves
 * out a tick that would be drawn too close after the one before it (8 KiB at most widths).
 */
export function multicastTicks(result: Trainium3Result): number[] {
  const sizes = new Set(
    trainium3Chart(result, MULTICAST_CHART).series.flatMap((entry) =>
      entry.rows.map((row) => trainium3Number(row, 'bytes_in_flight')!),
    ),
  );
  return [...sizes].toSorted((a, b) => a - b);
}

/** A tick of the bytes axis as a bare number of KiB; the axis label names the unit. */
export function multicastTickLabel(bytes: number): string {
  return String(bytes / KIB);
}

/**
 * The range of the y axis. Fill throughput starts at zero. L2 bytes per SMEM byte lies between
 * 1 / cluster size and 1, so its axis runs from just under 0.5 to just over 1, as in the figure,
 * and the rise of the implicit line is not flattened by an empty lower half.
 */
export function multicastYAxis(metric: MulticastMetric):
  | {
      domain: readonly [number, number];
      tickValues: readonly number[];
      tickFormat: (value: number) => string;
    }
  | undefined {
  return metric === 'l2_bytes_per_smem_byte'
    ? {
        domain: [0.45, 1.05],
        tickValues: [0.5, 0.6, 0.7, 0.8, 0.9, 1],
        tickFormat: (value) => value.toFixed(1),
      }
    : undefined;
}

/** The CSV table: every measured box shape, the drawn ones marked `best`. */
export function multicastCsvTable(result: Trainium3Result) {
  return trainium3ChartTable(trainium3Chart(result, MULTICAST_CHART));
}
