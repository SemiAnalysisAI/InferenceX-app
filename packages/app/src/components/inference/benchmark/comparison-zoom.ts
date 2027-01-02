import { active, zoomIdentity, zoomTransform, type ZoomTransform } from 'd3';

import type { D3ChartHandle } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';

type Chart = Pick<D3ChartHandle, 'getScales' | 'getSvgElement' | 'zoomTo'>;
export type ComparisonZoom = Pick<ZoomTransform, 'x' | 'y' | 'k'> & { domains: string };

function axes(chart: Pick<Chart, 'getScales'> | null | undefined) {
  const scales = chart?.getScales();
  if (!scales) return null;
  const x = scales.xScale as ContinuousScale;
  const y = scales.yScale as ContinuousScale;
  const width = Math.max(...x.range());
  const height = Math.max(...y.range());
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** Store translations as fractions of the plot so a viewport change in Table
 * preserves the same visible data when the chart mounts again. */
export function captureComparisonZoom(chart: Chart | null | undefined): ComparisonZoom | null {
  const svg = chart?.getSvgElement();
  // Reset animates to identity. Switching to Table during the transition
  // should finish the reset, never store a frame mid-animation.
  if (!svg || active(svg, 'zoom')) return null;
  const { x, y, k } = zoomTransform(svg);
  if (k === 1 && x === 0 && y === 0) return null;
  const plot = axes(chart);
  if (!plot) return null;
  return {
    x: x / plot.width,
    y: y / plot.height,
    k,
    domains: JSON.stringify([plot.x.domain(), plot.y.domain()]),
  };
}

function sameTransform(a: ComparisonZoom, b: ComparisonZoom) {
  return a.k === b.k && Math.abs(a.x - b.x) <= 1e-6 && Math.abs(a.y - b.y) <= 1e-6;
}

// Check the normalized transform before releasing an automatic frame. A pan
// or a manual zoom transfers ownership to the reader, including after a resize.
export function reconcilePairFrame(chart: Chart, frame: ComparisonZoom, samePair: boolean) {
  const current = captureComparisonZoom(chart);
  if (!current || !sameTransform(current, frame)) return null;
  if (samePair && frame.domains === current.domains) return frame;
  chart.zoomTo?.(zoomIdentity);
  return null;
}

// An offscreen speed edit can move the chart. Follow the new transform only
// if the reader had left the automatic view untouched before the edit.
function followPairFrame(chart: Chart, before: ComparisonZoom | null, automatic?: ComparisonZoom) {
  if (
    !before ||
    !automatic ||
    before.domains !== automatic.domains ||
    !sameTransform(before, automatic)
  )
    return null;
  return captureComparisonZoom(chart);
}

export function restoreComparisonZoom(
  chart: Chart | null | undefined,
  saved: ComparisonZoom | null,
  target: number | null,
  values: readonly number[],
  automatic?: ComparisonZoom,
) {
  if (!saved || !chart?.zoomTo || !chart.getSvgElement()) return null;
  const plot = axes(chart);
  // A third series can change the axes without changing the pair's coverage.
  // Keep the fresh overview instead of applying a pan to unrelated data.
  if (!plot || saved.domains !== JSON.stringify([plot.x.domain(), plot.y.domain()])) return null;
  const pan = zoomIdentity.translate(saved.x * plot.width, saved.y * plot.height).scale(saved.k);
  // Choose the final frame before touching D3, avoiding a jump via the old view.
  const next = target === null ? null : targetFrame(plot, target, values, pan);
  chart.zoomTo(next ?? pan);
  return followPairFrame(chart, saved, automatic);
}

/**
 * A high-throughput third system can compress both selected curves into
 * the bottom sixth of the plot. On entry only, frame the two readings AND
 * their neighboring tests. Leave every series, axis and filter intact.
 */
export function frameCrowdedPair(
  chart: Chart,
  target: number,
  values: readonly number[],
  points: readonly { x: number; y: number }[],
) {
  if (!chart.zoomTo || values.length !== 2 || points.length === 0) return;
  const svg = chart.getSvgElement();
  const plot = axes(chart);
  if (!svg || !plot) return;
  const current = zoomTransform(svg);
  if (current.k !== 1 || current.x !== 0 || current.y !== 0) return;
  const { x, y, width, height } = plot;
  const cursor = x(target);
  if (y.domain()[0] !== 0 || !(cursor >= 0 && cursor <= width)) return;
  const readings = values.map((value) => y(value));
  if (!readings.every((v) => v >= (height * 5) / 6 && v <= height)) return;
  const xs = points.map((p) => x(p.x));
  const ys = points.map((p) => y(p.y));
  if (!xs.every((v) => v >= 0 && v <= width) || !ys.every((v) => v >= 0 && v <= height)) return;

  // Keep zero visible. Reserve 8% on either side and 12% above the tests.
  // A dedicated press on Zoom can go closer, up to 8×.
  const radius = Math.max(...xs.map((v) => Math.abs(v - cursor)));
  const span = height - Math.min(...readings, ...ys);
  const k = Math.min(6, (0.42 * width) / radius, (0.88 * height) / span);
  if (k < 2) return;
  const dx = Math.max(width * (1 - k), Math.min(0, width / 2 - k * cursor));
  chart.zoomTo(zoomIdentity.translate(dx, height * (1 - k)).scale(k));
  return {
    k,
    x: dx / width,
    y: 1 - k,
    domains: JSON.stringify([x.domain(), y.domain()]),
  };
}

/** Only a committed edit can move an existing zoom. A direct Zoom press still
 * recenters the selection even if the points are already on screen. */
export function keepComparisonVisible(
  chart: Chart | null | undefined,
  target: number,
  values: readonly number[],
  automatic?: ComparisonZoom,
) {
  const svg = chart?.getSvgElement();
  if (!chart || !svg) return null;
  const before = automatic ? captureComparisonZoom(chart) : null;
  const current = zoomTransform(svg);
  if (current.k > 1) focusComparison(chart, target, values, current);
  return followPairFrame(chart, before, automatic);
}

/**
 * Use the original linear axes so another press after panning always returns
 * to the same window. The guide is a speed, not another measured point.
 */
export function focusComparison(
  chart: Pick<D3ChartHandle, 'getScales' | 'zoomTo'> | null,
  target: number,
  values: readonly number[],
  current?: ZoomTransform,
) {
  const plot = axes(chart);
  if (!plot || !chart?.zoomTo) return;
  const next = targetFrame(plot, target, values, current);
  if (next) chart.zoomTo(next);
}

function targetFrame(
  { x, y, width, height }: NonNullable<ReturnType<typeof axes>>,
  target: number,
  values: readonly number[],
  current?: ZoomTransform,
) {
  if (values.length === 0) return null;
  const cursor = x(target);
  const ys = values.map((value) => y(value));
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  if (!(cursor >= 0 && cursor <= width && top >= 0 && bottom <= height)) return null;

  if (current) {
    const speed = current.applyX(cursor);
    if (
      speed >= 0 &&
      speed <= width &&
      current.applyY(top) >= 0 &&
      current.applyY(bottom) <= height
    )
      return null;
  }

  // Keep the target and both readings visible, with room for nearby points.
  // Preserve D3's uniform zoom and the plot's extent constraints.
  // Aim for 72% occupancy. With widely separated readings, keep half the
  // remaining headroom instead of clamping the transform back to the overview.
  const span = bottom - top;
  const windowHeight = Math.min(span / 0.72, (height + span) / 2);
  const k = Math.min(8, height / windowHeight);
  // A pair spanning the entire axis fits only in the unzoomed view.
  if (k <= 1) return current ? zoomIdentity : null;
  const center = (length: number, point: number) =>
    Math.max(length * (1 - k), Math.min(0, length / 2 - k * point));
  return zoomIdentity.translate(center(width, cursor), center(height, (top + bottom) / 2)).scale(k);
}
