export interface CoincidentAxis {
  scale: 'log' | 'linear';
  domain: readonly [number, number];
  /** Length of the axis on screen. */
  pixels: number;
}

/** Position of a value along an axis, in pixels from the start of its domain. */
function position(value: number, { scale, domain: [low, high], pixels }: CoincidentAxis): number {
  const fraction =
    scale === 'log' ? Math.log(value / low) / Math.log(high / low) : (value - low) / (high - low);
  return fraction * pixels;
}

/**
 * The points of other series that sit under `point` on the plot: within `radius` pixels of it,
 * and for each series only the nearest one. The pointer reaches only the topmost of such points,
 * so the chart shows their values together with it. The result follows the order of `points`.
 */
export function coincidentTrainium3Points<
  TPoint extends { x: number; y: number; seriesKey: string },
>(
  point: TPoint,
  points: readonly TPoint[],
  { x, y, radius }: { x: CoincidentAxis; y: CoincidentAxis; radius: number },
): TPoint[] {
  const x0 = position(point.x, x);
  const y0 = position(point.y, y);
  const nearest = new Map<string, { point: TPoint; distance: number }>();
  for (const other of points) {
    if (other.seriesKey === point.seriesKey) continue;
    const distance = Math.hypot(position(other.x, x) - x0, position(other.y, y) - y0);
    // A value an axis cannot hold gives NaN, which fails this comparison.
    if (!(distance <= radius)) continue;
    const best = nearest.get(other.seriesKey);
    if (best === undefined || distance < best.distance)
      nearest.set(other.seriesKey, { point: other, distance });
  }
  return [...nearest.values()].map((entry) => entry.point);
}
