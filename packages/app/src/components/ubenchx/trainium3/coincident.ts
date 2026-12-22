/** A drawn point with the centre of its marker on screen, in pixels. */
export interface PlacedPoint<TPoint> {
  point: TPoint;
  x: number;
  y: number;
}

/**
 * The points of other series that sit under `self` on the plot: within `radius` pixels of it,
 * and for each series only one. The pointer reaches only the topmost of such points,
 * so the chart shows their values together with it. The positions are the markers' places on
 * screen, so zoom and axis rounding are already in them. The result follows the order of `placed`.
 *
 * The one point of a series is its nearest. Where `faint` is given, a point it names (a dot off
 * the series' line) stands for the series only when none of its other points is within the
 * radius: the marker of the line is the series' value there.
 */
export function coincidentTrainium3Points<TPoint extends { seriesKey: string }>(
  self: PlacedPoint<TPoint>,
  placed: readonly PlacedPoint<TPoint>[],
  radius: number,
  faint?: (point: TPoint) => boolean,
): TPoint[] {
  const chosen = new Map<string, { point: TPoint; distance: number; faint: boolean }>();
  for (const other of placed) {
    if (other.point.seriesKey === self.point.seriesKey) continue;
    const distance = Math.hypot(other.x - self.x, other.y - self.y);
    // A marker without a place gives NaN, which fails this comparison.
    if (!(distance <= radius)) continue;
    const candidate = { point: other.point, distance, faint: faint?.(other.point) ?? false };
    const best = chosen.get(other.point.seriesKey);
    if (
      best === undefined ||
      (best.faint && !candidate.faint) ||
      (best.faint === candidate.faint && distance < best.distance)
    )
      chosen.set(other.point.seriesKey, candidate);
  }
  return [...chosen.values()].map((entry) => entry.point);
}

/** A rectangle on screen, as `getBoundingClientRect` gives it. */
export interface ScreenFrame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Whether a marker's centre lies in the plot: the chart's frame less its margins. Zoom moves
 * markers out of the plot, where they are clipped but keep their place in the document; such a
 * marker is not on screen and cannot sit under a visible one.
 */
export function insideTrainium3Plot(
  { x, y }: { x: number; y: number },
  frame: ScreenFrame,
  margin: ScreenFrame,
): boolean {
  // Half a pixel of slack keeps a marker that sits exactly on an axis.
  return (
    x >= frame.left + margin.left - 0.5 &&
    x <= frame.right - margin.right + 0.5 &&
    y >= frame.top + margin.top - 0.5 &&
    y <= frame.bottom - margin.bottom + 0.5
  );
}
