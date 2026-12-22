import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import type { RailMark } from './prank-stage';

export interface XY {
  x: number;
  y: number;
}
export type Box = XY & { w: number; h: number };
export type Dot = XY & {
  hw: string;
  interactive?: boolean;
  row?: {
    x?: number;
    y?: number;
    median_ttft?: number;
    median_intvty?: number;
    conc?: number;
    output_tput_per_gpu?: number;
    tokensPerDollarH?: { y: number };
    costh?: { y: number };
    hw?: string;
    hwKey?: string;
    model?: string;
  };
  shape?: string;
};
export const bound = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
export const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

interface Line {
  path: SVGPathElement;
  a: XY;
  b: XY;
  hardware: string;
  d: string;
  guide: XY[];
}
// Cache local path samples, never viewport coordinates. D3 reuses the same
// geometry across stock panel paints, scrolls and resize observations.
const paths = new WeakMap<SVGPathElement, { d: string; guide: DOMPoint[] }>();
export function readPlot(svg: SVGSVGElement) {
  const origin = svg.getBoundingClientRect(),
    edge = plotBounds(svg);
  const face = { x: 0, y: 0, w: origin.width, h: origin.height };
  const bounds = edge
    ? {
        x: edge.left - origin.x,
        y: edge.top - origin.y,
        w: edge.right - edge.left,
        h: edge.bottom - edge.top,
      }
    : {
        x: Math.min(origin.width * 0.14, 52),
        y: 14,
        w: origin.width - Math.min(origin.width * 0.18, 70),
        h: origin.height - 62,
      };
  if (bounds.w < 65 || bounds.h < 65) return null;
  const inside = (p: XY) =>
    p.x >= bounds.x - 2 &&
    p.x <= bounds.x + bounds.w + 2 &&
    p.y >= bounds.y - 2 &&
    p.y <= bounds.y + bounds.h + 2;
  const snap =
    svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? [];
  const points: Dot[] = snap
    .filter((q) => q.interactive || q.opacity > 0.25)
    .map((q) => ({
      x: q.clientX - origin.x,
      y: q.clientY - origin.y,
      hw: q.attrs['hw-key'] ?? '',
      interactive: q.interactive,
      row: q.datum as Dot['row'],
      shape: q.shape,
    }))
    .filter(inside);
  if (points.length === 0) {
    for (const e of svg.querySelectorAll<SVGGraphicsElement>(
      '.dot-group,.unofficial-overlay-pt,.bar,.bars rect,.bar-group rect,.data-point,circle[class*="point"],circle.visible-shape,[data-testid="waterfall-step"] rect:nth-last-of-type(1)',
    )) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const p = {
        x: r.x + r.width / 2 - origin.x,
        y: (e.tagName === 'rect' ? r.y : r.y + r.height / 2) - origin.y,
        hw: e.dataset.hwKey ?? '',
      };
      if (inside(p)) points.push(p);
    }
  }
  const lines: Line[] = [];
  for (const path of svg.querySelectorAll<SVGPathElement>(
    'path.roofline-path,path.line-path,path.trend-line,path[data-series],figure[data-testid="historical-trend-figure"] path[stroke^="#"][fill="none"],figure[data-testid="historical-trend-figure"] path.fr-start-line',
  )) {
    const d = path.getAttribute('d'),
      css = getComputedStyle(path);
    if (
      !d ||
      d.length < 5 ||
      Number(css.opacity) <= 0 ||
      css.display === 'none' ||
      (css.visibility === 'hidden' && !Object.hasOwn(path.dataset, 'canvasUnderlay'))
    )
      continue;
    const m = path.getScreenCTM();
    if (!m) continue;
    const xy = (t: DOMPoint) => ({ x: t.x - origin.x, y: t.y - origin.y });
    let cached = paths.get(path);
    if (cached?.d !== d) {
      const len = path.getTotalLength();
      if (len < 1) continue;
      const count = bound(Math.ceil(len / 20), 4, 65);
      cached = {
        d,
        guide: Array.from({ length: count + 1 }, (_, i) =>
          path.getPointAtLength((len * i) / count),
        ),
      };
      paths.set(path, cached);
    }
    let a = xy(cached.guide[0].matrixTransform(m)),
      b = xy(cached.guide.at(-1)!.matrixTransform(m));
    if (a.y > b.y) [a, b] = [b, a];
    const box = {
      x: Math.min(a.x, b.x) - 2,
      y: a.y - 2,
      w: Math.abs(a.x - b.x) + 4,
      h: b.y - a.y + 4,
    };
    if (!overlap(box, bounds)) continue;
    const guide = cached.guide.map((p) => xy(p.matrixTransform(m)));
    lines.push({
      path,
      d,
      a,
      b,
      guide,
      hardware: path.dataset.hwKey ?? path.dataset.series ?? '',
    });
  }
  lines.sort(
    (a, b) =>
      Math.max(bounds.y, a.a.y) - Math.max(bounds.y, b.a.y) || dist(b.a, b.b) - dist(a.a, a.b),
  );
  const peak =
    points.reduce<XY | undefined>((best, p) => (!best || p.y < best.y ? p : best), undefined) ??
    lines[0]?.a;
  const signature = `${Math.round(bounds.w)}/${Math.round(bounds.h)}/${points.length}/${lines.map((l) => l.hardware + l.d).join(';')}/${points.length > 0 ? `${Math.round(peak!.y)}:${Math.round(points[0].x)}` : ''}`;
  return { bounds, face, origin, points, lines, peak, signature };
}
export type Plot = NonNullable<ReturnType<typeof readPlot>>;
/** Use the endpoints of the portion painted inside the grid, in CSS pixels.
 * Clip segments at the grid edge instead of counting an offscreen endpoint. */
export function steepestVisible(plot: Plot) {
  const { x, y, w, h } = plot.bounds;
  let winner: { line: Line; slope: number; span: number; clipped: XY[] } | undefined;
  for (const line of plot.lines) {
    const inside: XY[] = [];
    for (let i = 1; i < line.guide.length; i++) {
      const a = line.guide[i - 1],
        b = line.guide[i],
        dx = b.x - a.x,
        dy = b.y - a.y;
      let lo = 0,
        hi = 1;
      for (const [p, q] of [
        [-dx, a.x - x],
        [dx, x + w - a.x],
        [-dy, a.y - y],
        [dy, y + h - a.y],
      ]) {
        if (!p) {
          if (q < -0.01) hi = -1;
        } else if (p < 0) lo = Math.max(lo, q / p);
        else hi = Math.min(hi, q / p);
      }
      if (lo <= hi)
        inside.push({ x: a.x + dx * lo, y: a.y + dy * lo }, { x: a.x + dx * hi, y: a.y + dy * hi });
    }
    if (inside.length < 2) continue;
    const a = inside[0],
      b = inside.at(-1)!,
      span = dist(a, b);
    if (span < 1) continue;
    const slope = Math.abs(b.y - a.y) / Math.max(0.001, Math.abs(b.x - a.x));
    if (!winner || slope > winner.slope || (slope === winner.slope && span > winner.span)) {
      const clipped = inside.filter((p, i) => !i || dist(p, inside[i - 1]) > 0.001);
      if (clipped.length === 2) clipped.splice(1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      if (a.y > b.y) clipped.reverse();
      winner = { line, slope, span, clipped };
    }
  }
  return winner;
}
export function lineAt(lines: Line[], p: XY) {
  let hit = '',
    best = 8 * 8;
  for (const line of lines) {
    for (let i = 1; i < line.guide.length; i++) {
      const a = line.guide[i - 1],
        b = line.guide[i],
        dx = b.x - a.x,
        dy = b.y - a.y;
      const t = bound(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
      if (d < best) {
        best = d;
        hit = line.hardware;
      }
    }
  }
  return hit;
}

/** Sample the actual Bézier at snapshot time. Zoomed-out portions are excluded. */
export function sampleRail(plot: Plot, preferred: string, steep = false) {
  let lines = preferred ? plot.lines.filter((l) => l.hardware === preferred) : [];
  if (lines.length === 0) lines = plot.lines;
  if (steep)
    lines = [...lines].sort(
      (a, b) =>
        (b.b.y - b.a.y) / Math.max(1, Math.abs(b.b.x - b.a.x)) -
        (a.b.y - a.a.y) / Math.max(1, Math.abs(a.b.x - a.a.x)),
    );
  for (const line of lines) {
    const len = line.path.getTotalLength(),
      m = line.path.getScreenCTM();
    if (!m) continue;
    const origin = line.path.ownerSVGElement!.getBoundingClientRect();
    const n = bound(Math.ceil(len / 6), 22, 170),
      p = plot.bounds;
    const samples: RailMark[] = [];
    for (let i = 0; i <= n; i++) {
      const at = line.path.getPointAtLength((len * i) / n).matrixTransform(m);
      const x = at.x - origin.x,
        y = at.y - origin.y;
      if (x >= p.x - 1 && x <= p.x + p.w + 1 && y >= p.y - 1 && y <= p.y + p.h + 1)
        samples.push({ x, y });
    }
    if (samples.length < 4 || dist(samples[0], samples.at(-1)!) < 25) continue;
    if (samples[0].y > samples.at(-1)!.y) samples.reverse();
    for (const dot of plot.points) {
      if (line.hardware && line.hardware !== dot.hw) continue;
      let closest = samples[0],
        near = Infinity;
      for (const s of samples) {
        const miss = dist(s, dot);
        if (miss < near) {
          closest = s;
          near = miss;
        }
      }
      if (near < 9) closest.marker = true;
    }
    return samples;
  }
  return [];
}
