import type { RequestTimeline, TimelinePhase } from './timeline-lanes';

export interface SortedRequestTimes {
  credits: ArrayLike<number>;
  starts: ArrayLike<number>;
  ends: ArrayLike<number>;
}

export function sortedRequestTimes(
  { columns }: RequestTimeline,
  { lanes, count, originNs }: TimelinePhase,
): SortedRequestTimes {
  const sorted = (column: Float64Array): Float64Array => {
    const values = new Float64Array(count);
    let next = 0;
    for (const { from, to } of lanes) {
      for (let entry = from; entry < to; entry++) values[next++] = column[entry]! - originNs;
    }
    return values.sort();
  };
  return {
    credits: sorted(columns.credit),
    starts: sorted(columns.start),
    ends: sorted(columns.end),
  };
}

export interface CursorStats {
  running: number;
  waiting: number;
  completed: number;
  inflight: number;
}

export function countLeq(sorted: ArrayLike<number>, target: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function countLt(sorted: ArrayLike<number>, target: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function cursorStatsAt(times: SortedRequestTimes, t: number): CursorStats {
  const startsLeq = countLeq(times.starts, t);
  const running = Math.max(0, startsLeq - countLt(times.ends, t));
  const waiting = Math.max(0, countLeq(times.credits, t) - startsLeq);
  const completed = countLeq(times.ends, t);
  return { running, waiting, completed, inflight: running + waiting };
}
