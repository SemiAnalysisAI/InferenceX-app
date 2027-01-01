import { ticks, tickStep } from 'd3';
import { rankSystems, readCurveAt, relativeChange } from '../utils/system-readings';

interface ComparableCurve {
  gpu: string;
  name: string;
  source: string;
  hwKey: string;
  precision: string;
  date: string;
  points: readonly { x: number; y: number }[];
}
export interface Pair {
  subject: string;
  baseline: string;
}

export function coversWholeSpeed(curve: ComparableCurve) {
  return (
    curve.points.length > 1 && Math.max(1, Math.ceil(curve.points[0].x)) <= curve.points.at(-1)!.x
  );
}

/** Whole target speeds, excluding gaps. A comparison needs both systems in the same source. */
export function speedRanges(curves: readonly ComparableCurve[], pair: Pair | null) {
  if (pair && pair.subject === pair.baseline) return [];
  const eligible = curves.filter(coversWholeSpeed);
  const ranges: { min: number; max: number }[] = [];
  for (const first of eligible) {
    if (pair && first.gpu !== pair.subject) continue;
    for (const second of pair ? eligible : [first]) {
      if (pair && (second.gpu !== pair.baseline || second.source !== first.source)) continue;
      const min = Math.max(1, Math.ceil(first.points[0].x), Math.ceil(second.points[0].x));
      const max = Math.min(Math.floor(first.points.at(-1)!.x), Math.floor(second.points.at(-1)!.x));
      if (min <= max) ranges.push({ min, max });
    }
  }
  const merged: typeof ranges = [];
  for (const range of ranges.sort((a, b) => a.min - b.min)) {
    const last = merged.at(-1);
    if (last && range.min <= last.max + 1) last.max = Math.max(last.max, range.max);
    else merged.push(range);
  }
  return merged;
}

/**
 * Native keyboard and assistive changes arrive one increment at a time. If
 * the next increment is in a gap, continue in the requested direction to the
 * next covered speed inside this plot. Pointer drags can still preview gaps.
 */
export function coveredStep(
  next: number,
  current: number,
  from: number,
  to: number,
  ranges: readonly { min: number; max: number }[],
) {
  if (current === next) return next;
  let before = current;
  let after = current;
  for (const range of ranges) {
    const lo = Math.max(from, range.min);
    const hi = Math.min(to, range.max);
    if (lo > hi) continue;
    if (lo <= next && next <= hi) return next;
    if (hi < next) before = hi;
    if (lo > next) {
      after = lo;
      break;
    }
  }
  // Home and End can land outside the outermost supported interval.
  return next > current
    ? after > current
      ? after
      : Math.max(before, current)
    : before < current
      ? before
      : Math.min(after, current);
}

export const DEFAULT_SPEED = 350;

type Slot = string | null;
type SeriesSlots = readonly [Slot, Slot, Slot];

// Index by color, not rank. Only a change of membership can free a slot.
export function seriesSlots(
  visible: readonly string[],
  previous: SeriesSlots = [null, null, null],
): SeriesSlots {
  const entering = visible.filter((gpu) => !previous.includes(gpu));
  const keep = (gpu: Slot) =>
    gpu !== null && visible.includes(gpu) ? gpu : (entering.shift() ?? null);
  const next: SeriesSlots = [keep(previous[0]), keep(previous[1]), keep(previous[2])];
  return next.every((gpu, i) => gpu === previous[i]) ? previous : next;
}

export function formatValue(n: number, significant = n >= 1e9 ? 3 : 4) {
  const rounded = Number(n.toPrecision(significant));
  const unit =
    rounded >= 1e12 ? 'T' : rounded >= 1e9 ? 'B' : rounded >= 1e6 ? 'M' : rounded >= 1e3 ? 'k' : '';
  const scale = { T: 1e12, B: 1e9, M: 1e6, k: 1e3, '': 1 }[unit];
  return (
    (rounded / scale).toLocaleString('en-US', { maximumSignificantDigits: significant }) + unit
  );
}

export function percent(change: number) {
  if (change === 0) return '0.0%';
  const absolute = Math.abs(change) * 100;
  const value = absolute < 0.05 ? Number(absolute.toPrecision(1)) : absolute.toFixed(1);
  return `${change > 0 ? '+' : '−'}${value}%`;
}

// Center on a local interval, retaining round tick locations. A single long tail
// must not compress all the other curves into the first few pixels of a phone.
export function plotWindow(
  anchor: number,
  maximum: number,
  compare: boolean,
  speed = anchor,
): [number, number] {
  const step = Math.max(
    1,
    Math.round(tickStep(0, Math.min(maximum, anchor * 1.5), 5) * (compare ? 0.5 : 1)),
  );
  const span = step * (compare ? 3 : 5);
  const end = Math.max(anchor, maximum);
  const start = Math.max(
    0,
    Math.min(
      Math.ceil((end - span) / step) * step,
      compare
        ? Math.floor((Math.round(anchor / step) - 1.5) * step)
        : (Math.floor(anchor / step) - 2) * step,
    ),
  );
  const stop = Math.min(start + span, end);
  // A refreshed data range can shift the rounded ticks. Recenter a stale window
  // rather than pinning an off-scale value to a different speed at the edge.
  if (speed !== anchor && (speed < start || speed > stop))
    return plotWindow(speed, maximum, compare);
  return [start, stop];
}

// A handoff inside the default window keeps the same ticks and scale on both pages.
// Ignore unplottable singleton samples and unrelated accelerators with longer tails.
export function comparisonDomain(curves: readonly ComparableCurve[], pair: Pair, target: number) {
  let maximum = target;
  for (const curve of curves) {
    if (curve.gpu !== pair.subject && curve.gpu !== pair.baseline) continue;
    if (curve.points.length < 2) continue;
    maximum = Math.max(maximum, Math.floor(curve.points.at(-1)!.x));
  }
  const center = Math.min(DEFAULT_SPEED, maximum);
  const [from, to] = plotWindow(center, maximum, true);
  return { maximum, anchor: target >= from && target <= to ? center : target };
}

/** The measured point at this speed or its two neighbors on the sorted curve. */
export function bracket<T extends { x: number }>(points: readonly T[], speed: number) {
  const right = points.findIndex((p) => p.x >= speed);
  if (right === -1) return points.slice(-1);
  if (points[right].x === speed || right === 0) return [points[right]];
  return [points[right - 1], points[right]];
}

/** Read only within a measured curve. A lone sample does not define a curve. */
export function readingsAt<T extends ComparableCurve>(
  curves: readonly T[],
  speed: number,
): (T & { value: number })[] {
  return curves.flatMap((curve) => {
    const value = readCurveAt(curve.points, speed);
    return value === null ? [] : [{ ...curve, value }];
  });
}

/** Compare each accelerator's best eligible reading at one speed in a single source. */
export function compareAt<T extends ComparableCurve & { value: number }>(
  readings: readonly T[],
  pair: Pair,
) {
  if (pair.subject === pair.baseline) return null;
  const ranked = rankSystems(
    readings.filter((row) => row.gpu === pair.subject || row.gpu === pair.baseline),
  );
  // rankSystems keeps results from different sources separate. Never pick a run implicitly.
  if (ranked.length !== 2) return null;
  const subject = ranked.find((row) => row.gpu === pair.subject);
  const baseline = ranked.find((row) => row.gpu === pair.baseline);
  if (!subject || !baseline || subject.source !== baseline.source) return null;
  const change = relativeChange(subject.value, baseline.value);
  return change === null ? null : { subject, baseline, change };
}

// A nearby reversal is useful only when the same two configurations are still
// selected there. Do not present a change of stack as a change caused by speed.
export function reversalAtTick(
  curves: readonly ComparableCurve[],
  pair: Pair,
  speed: number,
  anchor: number,
  maximum: number,
) {
  const best = compareAt(readingsAt(curves, speed), pair);
  if (!best || best.change === 0) return null;
  const [from, to] = plotWindow(anchor, maximum, true, speed);
  const candidates = ticks(from, to, 3).filter((x) => x > 0 && x !== speed && Number.isInteger(x));
  // Prefer the opposite tick across the center, so switching back is predictable.
  const opposite = from + to - speed;
  candidates.sort((a, b) => Math.abs(opposite - a) - Math.abs(opposite - b));
  for (const target of candidates) {
    const row = compareAt(readingsAt(curves, target), pair);
    if (
      row &&
      row.subject.points === best.subject.points &&
      row.baseline.points === best.baseline.points &&
      row.change * best.change < 0
    ) {
      return { target, change: row.change, subject: row.subject.name };
    }
  }
  return null;
}
