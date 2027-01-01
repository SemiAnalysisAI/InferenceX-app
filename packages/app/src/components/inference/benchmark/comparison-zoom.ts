import { zoomIdentity } from 'd3';

import type { D3ChartHandle } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';

/**
 * Use the original linear axes so another press after panning always returns
 * to the same window. The guide is a speed, not another measured point.
 */
export function focusComparison(
  chart: Pick<D3ChartHandle, 'getScales' | 'zoomTo'> | null,
  target: number,
  values: readonly number[],
) {
  const scales = chart?.getScales();
  if (!scales || !chart?.zoomTo || values.length === 0) return;
  const x = scales.xScale as ContinuousScale;
  const y = scales.yScale as ContinuousScale;
  const width = Math.max(...x.range());
  const height = Math.max(...y.range());
  const cursor = x(target);
  const ys = values.map((value) => y(value));
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  if (!(width > 0 && height > 0 && cursor >= 0 && cursor <= width && top >= 0 && bottom <= height))
    return;

  // Keep the target and both readings visible, with room for nearby points.
  // Preserve D3's uniform zoom and the plot's extent constraints.
  // Aim for 72% occupancy. With widely separated readings, keep half the
  // remaining headroom instead of clamping the transform back to the overview.
  const span = bottom - top;
  const windowHeight = Math.min(span / 0.72, (height + span) / 2);
  const k = Math.min(8, height / windowHeight);
  if (k <= 1) return;
  const center = (length: number, point: number) =>
    Math.max(length * (1 - k), Math.min(0, length / 2 - k * point));
  chart.zoomTo(
    zoomIdentity.translate(center(width, cursor), center(height, (top + bottom) / 2)).scale(k),
  );
}
