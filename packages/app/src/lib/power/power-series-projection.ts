import type { GpuPowerRole, GpuPowerSeries } from '@/components/gpu-power/power-series';
import {
  allGpuPool,
  summarizeTraceWindow,
  tracePools,
  type PowerSeriesWindow,
  type TracePoolSummary,
} from '@/components/inference/utils/powerTimeline';

import { loadSwingStatsFromSeries, type LoadSwingStats } from './load-swing-stats';

/**
 * `series=power&bucketSeconds=N`: a power series sized for drawing.
 *
 * A one-hour trace holds about 3,700 one-second columns per GPU, several times
 * what a chart can show. The projection groups the columns into N-second
 * buckets by time and keeps what bucketing would otherwise lose:
 * - `power`: each GPU's mean over the bucket, from the readings it has there;
 * - `range`: the lowest and highest one-second reading of any GPU of a pool in
 *   the bucket, so a one-second spike or dip stays visible;
 * - `stats`: the figures the timeline shows beside the chart, computed from the
 *   one-second columns before bucketing.
 * A bucket without readings yields no column and a GPU without readings in a
 * bucket stays null: nothing is interpolated.
 */
export const MAX_POWER_BUCKET_SECONDS = 3600;

interface PowerRange {
  min: (number | null)[];
  max: (number | null)[];
}

export interface GpuPowerSeriesProjection extends GpuPowerSeries {
  range: { all: PowerRange } & Partial<Record<GpuPowerRole, PowerRange>>;
  stats: {
    /** The window the caller asked statistics for; null when it sent none. */
    window: PowerSeriesWindow | null;
    /** Peak one-second pool power inside the window, for all GPUs and each worker role. */
    pools: TracePoolSummary[];
    loadSwing: LoadSwingStats | null;
  };
}

/** `bucketSeconds` as sent, or null unless it is an integer from 1 to `MAX_POWER_BUCKET_SECONDS`. */
export function parseBucketSeconds(value: string): number | null {
  if (!/^[1-9]\d{0,3}$/u.test(value)) return null;
  const seconds = Number(value);
  return seconds <= MAX_POWER_BUCKET_SECONDS ? seconds : null;
}

export function projectPowerSeries(
  series: GpuPowerSeries,
  bucketSeconds: number,
  window: PowerSeriesWindow | null,
): GpuPowerSeriesProjection {
  const pools = [allGpuPool(series), ...tracePools(series)];
  const windowStartMs = window ? window[0] * 1000 : null;
  const windowEndMs = window ? window[1] * 1000 : null;
  const stats = {
    window,
    pools: summarizeTraceWindow({ series, windowStartMs, windowEndMs }, pools).pools,
    loadSwing: loadSwingStatsFromSeries(series, windowStartMs, windowEndMs),
  };

  // Columns grouped by the bucket their time falls in, in time order.
  const byBucket = new Map<number, number[]>();
  series.t.forEach((seconds, column) => {
    const bucket = Math.floor(seconds / bucketSeconds);
    const columns = byBucket.get(bucket);
    if (columns) columns.push(column);
    else byBucket.set(bucket, [column]);
  });
  const buckets = [...byBucket.entries()]
    .toSorted(([a], [b]) => a - b)
    .map(([, columns]) => columns.toSorted((a, b) => series.t[a] - series.t[b]));

  const rangeOf = (rows: readonly number[]): PowerRange => {
    const range: PowerRange = { min: [], max: [] };
    for (const columns of buckets) {
      let min: number | null = null;
      let max: number | null = null;
      for (const row of rows) {
        for (const column of columns) {
          const value = series.power[row][column];
          if (value === null || value === undefined) continue;
          if (min === null || value < min) min = value;
          if (max === null || value > max) max = value;
        }
      }
      range.min.push(min);
      range.max.push(max);
    }
    return range;
  };
  const range: GpuPowerSeriesProjection['range'] = { all: rangeOf(pools[0].rows) };
  for (const pool of pools.slice(1)) {
    if (pool.role !== 'all') range[pool.role] = rangeOf(pool.rows);
  }

  return {
    ...series,
    // A request finer than the stored buckets changes nothing, so it must not claim to.
    bucketSeconds: Math.max(bucketSeconds, series.bucketSeconds),
    // The first reading's time, so a bucket is drawn where its first second was.
    t: buckets.map((columns) => series.t[columns[0]]),
    power: series.power.map((row) =>
      buckets.map((columns) => {
        let sum = 0;
        let count = 0;
        for (const column of columns) {
          const value = row[column];
          if (value === null || value === undefined) continue;
          sum += value;
          count += 1;
        }
        return count > 0 ? Math.round((sum / count) * 1000) / 1000 : null;
      }),
    ),
    range,
    stats,
  };
}
