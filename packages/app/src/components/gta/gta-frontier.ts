/**
 * The true Pareto frontier of what a scatter chart shows right now, read from the chart's own
 * point layer: the measured points that no other visible point beats on both axes. The train,
 * Big Smoke's itinerary and the "leader" all come from here, so whatever the theme calls the
 * frontier or the leader is true of the points on screen after a legend change, a zoom or a
 * model change.
 *
 * Which way is "better" on each axis is not guessed from the axis: each series' own frontier
 * line (the chart draws one per series) is matched against the four possible directions and the
 * direction whose non-dominated points sit on those lines wins.
 */
import { CANVAS_POINT_LAYER_SELECTOR } from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';

export interface FrontierPoint {
  /** Viewport position of the point's centre. */
  x: number;
  y: number;
  /** The series (hardware key) the point belongs to. */
  key: string;
  /** The datum the chart drew the point from. */
  datum: unknown;
  /** The colour the chart drew it in. */
  color: string;
}

export interface Frontier {
  /** Frontier points, left to right on screen. */
  points: FrontierPoint[];
  /** Series that hold the frontier, left to right, each once. */
  series: string[];
  /** The series that owns the best point on the y axis: the chart's leader. */
  lead: string | null;
  /** +1 when larger screen x is better, -1 when smaller is. */
  sx: 1 | -1;
  /** +1 when higher on screen is better, -1 when lower is. */
  sy: 1 | -1;
  /** Every visible point, for callers that need the rest. */
  all: FrontierPoint[];
}

const EXPORT_SELECTOR = "[id$='-export']";

/** The non-dominated points of a set for one direction pair, in screen terms. */
function nonDominated<T extends { x: number; y: number }>(
  pts: readonly T[],
  sx: number,
  sy: number,
): T[] {
  const u = (p: T) => sx * p.x;
  const v = (p: T) => -sy * p.y;
  const sorted = pts.toSorted((a, b) => u(b) - u(a) || v(b) - v(a));
  const out: T[] = [];
  let best = -Infinity;
  for (const p of sorted) {
    if (v(p) > best + 0.5) {
      out.push(p);
      best = v(p);
    }
  }
  return out;
}

/** Visible points of the scatter chart drawn in `svg`, in viewport coordinates. */
export function visiblePoints(svg: SVGSVGElement): FrontierPoint[] {
  if (svg.closest(EXPORT_SELECTOR)) return [];
  const layer = svg.querySelector<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR);
  const list = layer?.scatterPoints?.() ?? [];
  const bounds = plotBounds(svg);
  if (!bounds) return [];
  const out: FrontierPoint[] = [];
  for (const point of list) {
    if (point.opacity <= 0.5 || point.faded) continue;
    const { clientX: x, clientY: y } = point;
    if (x < bounds.left - 1 || x > bounds.right + 1 || y < bounds.top - 1 || y > bounds.bottom + 1)
      continue;
    const datum = point.datum as { hwKey?: unknown } | null;
    const key = typeof datum?.hwKey === 'string' ? datum.hwKey : point.color;
    out.push({ x, y, key, datum: point.datum, color: point.color });
  }
  return out;
}

/** Which direction pair the chart's own per-series frontier lines agree with. */
function direction(svg: SVGSVGElement, pts: readonly FrontierPoint[]): { sx: 1 | -1; sy: 1 | -1 } {
  const samples: { x: number; y: number }[] = [];
  for (const path of svg.querySelectorAll<SVGPathElement>('.roofline-path')) {
    if (path.closest(EXPORT_SELECTOR)) continue;
    const matrix = path.getScreenCTM();
    let total: number;
    try {
      total = path.getTotalLength();
    } catch {
      total = 0;
    }
    if (!matrix || total <= 0) continue;
    const steps = Math.max(4, Math.min(60, Math.round(total / 6)));
    for (let step = 0; step <= steps; step++) {
      const at = path.getPointAtLength((total * step) / steps);
      samples.push({
        x: matrix.a * at.x + matrix.c * at.y + matrix.e,
        y: matrix.b * at.x + matrix.d * at.y + matrix.f,
      });
    }
  }
  // Without lines to ask, the usual reading: right and up are better.
  if (samples.length === 0) return { sx: 1, sy: 1 };
  const onLine = (p: { x: number; y: number }) =>
    samples.some((s) => Math.abs(s.x - p.x) < 4 && Math.abs(s.y - p.y) < 4);
  const bySeries = new Map<string, FrontierPoint[]>();
  for (const p of pts) bySeries.set(p.key, [...(bySeries.get(p.key) ?? []), p]);
  let best = { sx: 1 as 1 | -1, sy: 1 as 1 | -1, score: -Infinity };
  for (const sx of [1, -1] as const) {
    for (const sy of [1, -1] as const) {
      let score = 0;
      for (const group of bySeries.values()) {
        if (group.length < 2) continue;
        for (const p of nonDominated(group, sx, sy)) score += onLine(p) ? 1 : -1;
      }
      // Ties go to the usual reading, which is listed first.
      if (score > best.score) best = { sx, sy, score };
    }
  }
  return { sx: best.sx, sy: best.sy };
}

/** The frontier of the scatter chart drawn in `svg`, or null when it shows fewer than two points. */
export function chartFrontier(svg: SVGSVGElement): Frontier | null {
  const all = visiblePoints(svg);
  if (all.length === 0) return null;
  const { sx, sy } = direction(svg, all);
  const points = nonDominated(all, sx, sy).toSorted((a, b) => a.x - b.x);
  const series: string[] = [];
  for (const p of points) if (!series.includes(p.key)) series.push(p.key);
  const top = all.reduce((acc, p) => (sy * (acc.y - p.y) > 0 ? p : acc));
  return { points, series, lead: top.key, sx, sy, all };
}

/** A cheap fingerprint of the frontier, to notice when a toggle, zoom or model change moves it. */
export function frontierSignature(frontier: Frontier | null): string {
  if (!frontier) return '';
  return frontier.points.map((p) => `${p.key}@${Math.round(p.x)},${Math.round(p.y)}`).join('|');
}

/** The name the chart's legend gives a series key, else the key spelled out. */
export function seriesName(key: string): string {
  const label = document.querySelector<HTMLLabelElement>(
    `label[for="checkbox-${CSS.escape(key)}"]`,
  );
  const title = label?.title.trim();
  return title || key.replaceAll(/[_-]+/gu, ' ').trim().toUpperCase();
}
