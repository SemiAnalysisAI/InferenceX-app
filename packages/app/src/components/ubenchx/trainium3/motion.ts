/**
 * Motion between two states of a series, as pure geometry: when the points of a drawn series are
 * replaced (another run of the same thing on the same axes), its line and its band glide from the
 * old values to the new ones. The two states need not share their x values or their length: every
 * point of the new state starts from the value the old state had at that x.
 */
export interface Trainium3MotionPoint {
  x: number;
  y: number;
  /** The upper edge of the series' band at this point. */
  bandTo?: number;
}

export interface Trainium3MotionValue {
  y: number;
  /** The band's upper edge; the line itself where the state has no band. */
  bandTo: number;
}

/** How long a series takes from its old values to its new ones, in milliseconds. */
export const TRAINIUM3_MOTION_MS = 500;

const valueOf = (point: Trainium3MotionPoint): Trainium3MotionValue => ({
  y: point.y,
  bandTo: point.bandTo ?? point.y,
});

/**
 * The value of a series at `x`: on a straight line between the two points around it, and the
 * first or last point's value outside the series. `points` are sorted by x and not empty.
 */
export function trainium3MotionValueAt(
  points: readonly Trainium3MotionPoint[],
  x: number,
): Trainium3MotionValue {
  if (points.length === 0) throw new Error('trainium3MotionValueAt needs at least one point');
  if (x <= points[0].x) return valueOf(points[0]);
  const last = points.at(-1)!;
  if (x >= last.x) return valueOf(last);
  // The first point right of x: a binary search, since a series has hundreds of points.
  let low = 1;
  let high = points.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle].x < x) low = middle + 1;
    else high = middle;
  }
  const [left, right] = [valueOf(points[low - 1]), valueOf(points[low])];
  const span = points[low].x - points[low - 1].x;
  const share = span === 0 ? 1 : (x - points[low - 1].x) / span;
  return {
    y: left.y + (right.y - left.y) * share,
    bandTo: left.bandTo + (right.bandTo - left.bandTo) * share,
  };
}

/**
 * Where every point of the new state starts from: the old state's value at the point's x. Both
 * states are sorted by x; an empty old state has nothing to start from, so the result is the new
 * state itself.
 */
export function trainium3MotionStart(
  before: readonly Trainium3MotionPoint[],
  after: readonly Trainium3MotionPoint[],
): Trainium3MotionValue[] {
  if (before.length === 0) return after.map(valueOf);
  return after.map((point) => trainium3MotionValueAt(before, point.x));
}

/**
 * The points drawn at `progress` of the way (0 to 1, after easing) from the start values to the
 * new state: the new state's x values, with y and the band's edge in between.
 */
export function trainium3MotionFrame<T extends Trainium3MotionPoint>(
  start: readonly Trainium3MotionValue[],
  after: readonly T[],
  progress: number,
): (T & Trainium3MotionValue)[] {
  return after.map((point, index) => {
    const end = valueOf(point);
    const from = start[index] ?? end;
    return {
      ...point,
      y: from.y + (end.y - from.y) * progress,
      bandTo: from.bandTo + (end.bandTo - from.bandTo) * progress,
    };
  });
}
