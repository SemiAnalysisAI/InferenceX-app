import { paretoMaximizesX, type ParetoDirection } from '@/lib/charts/chart-utils';
import type { ParetoCoordinate } from '@/lib/charts/pareto-frontier';
import type { BetterDirection } from '@/lib/d3-chart/layers/better-corner';

import { isPowerCurveMetric } from './powerCurves';

export { globalParetoFrontier, type ParetoCoordinate } from '@/lib/charts/pareto-frontier';

/** Where the chart's "Better" arrow points: the Pareto corner, except power draw, which is demand rather than a score. */
export function betterDirectionFor(
  direction: ParetoDirection | undefined,
  metric: string,
): BetterDirection | null {
  if (!direction || isPowerCurveMetric(metric)) return null;
  return { maximizeX: paretoMaximizesX(direction), maximizeY: direction.startsWith('upper') };
}

const coordinates = (point: ParetoCoordinate) => `${point.x},${point.y}`;

export function paretoHighlightArea(
  points: readonly ParetoCoordinate[],
  cornerX: number,
  cornerY: number,
): string | null {
  if (points.length === 0) return null;
  const first = points[0];
  const last = points.at(-1)!;
  const polygon =
    cornerX === 0
      ? [{ x: cornerX, y: first.y }, ...points, { x: last.x, y: cornerY }]
      : [{ x: first.x, y: cornerY }, ...points, { x: cornerX, y: last.y }];
  polygon.push({ x: cornerX, y: cornerY });
  return `M${polygon.map(coordinates).join('L')}Z`;
}

export function paretoHighlightGeometry(
  frontier: readonly ParetoCoordinate[],
  xScale: (value: number) => number,
  yScale: (value: number) => number,
): { line: string | null; points: ParetoCoordinate[] } {
  const points = frontier
    .map((point) => ({ x: xScale(point.x), y: yScale(point.y) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    .toSorted((a, b) => a.x - b.x);
  if (points.length === 0) return { line: null, points };
  const line = `M${points.map(coordinates).join('L')}`;
  return { line, points };
}
