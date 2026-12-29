import type { OperatorXTimeline } from '@semianalysisai/inferencex-db/operatorx/timeline';

export interface KernelTime {
  /** Index into the timeline's `names`. */
  name: number;
  usPerCall: number;
  /** Of the kernels' total time; null when that total is zero. */
  share: number | null;
}

/**
 * Each kernel's time per call and share, in `kernels` order. A split case reads it off rank
 * 0's replay, since the profile's per-call average spans every replay, and a collective's
 * slow ones (waiting on another rank) would make the table disagree with the timeline and
 * latency.
 */
export function kernelTimes(timeline: OperatorXTimeline): KernelTime[] {
  const byName = new Map<number, number>();
  const replay = timeline.ranks !== null && !timeline.truncated;
  if (replay) for (const e of timeline.events) byName.set(e[0], (byName.get(e[0]) ?? 0) + e[3]);
  const times = timeline.kernels.map((k) => (replay ? (byName.get(k.name) ?? 0) : k.usPerCall));
  const total = times.reduce((sum, us) => sum + us, 0);
  return timeline.kernels.map((k, i) => ({
    name: k.name,
    usPerCall: times[i],
    share: total > 0 ? times[i] / total : null,
  }));
}
