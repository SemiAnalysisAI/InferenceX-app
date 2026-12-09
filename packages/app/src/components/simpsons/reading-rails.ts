import { bound, dist, type Plot, type XY } from './chart-rail';
import { curveLinear, curveMonotoneX, line as dataLine } from 'd3';
const guess = (p: XY, q: XY, x: number) => p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x || 1);

/** The stock axis generator stores its exact positioned scale on the group.
 * Invert that same function, including log axes and zoom, in its own SVG space. */
export function readAxis(svg: SVGSVGElement, axis: 'x' | 'y', screen: XY) {
  const el = svg.querySelector<SVGGElement & { __axis?: (n: number) => number }>(`.${axis}-axis`);
  const scale = el?.__axis,
    m = el?.getScreenCTM();
  if (!el || !scale || !m) return NaN;
  const ticks = [...el.querySelectorAll<SVGGElement & { __data__?: number }>('.tick')]
    .map((g) => g.__data__)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (ticks.length < 2) return NaN;
  const v = new DOMPoint(screen.x, screen.y).matrixTransform(m.inverse())[axis];
  let lo = Math.min(...ticks),
    hi = Math.max(...ticks);
  const dir = Math.sign(scale(hi) - scale(lo));
  if (!dir) return NaN;
  if ((v - scale(lo)) * dir < 0 || (v - scale(hi)) * dir > 0) return NaN;
  for (let k = 0; k < 48; k++) {
    const n = (lo + hi) / 2;
    if ((v - scale(n)) * dir > 0) lo = n;
    else hi = n;
  }
  return (lo + hi) / 2;
}

// Work in screen coordinates, not the row order or a chord across a Bézier.
// Rooflines are x-monotone; each y-at-x comes from getPointAtLength on the
// committed SVG path, not a synthetic interpolation of its measured samples.
export function pathTrack(line: Plot['lines'][number], origin: DOMRect) {
  const path = line.path,
    len = path.getTotalLength(),
    matrix = path.getScreenCTM();
  if (!matrix || !len) return;
  const at = (s: number) => {
    const q = path.getPointAtLength(bound(s, 0, len)).matrixTransform(matrix);
    return { x: q.x - origin.x, y: q.y - origin.y };
  };
  const a = at(0),
    b = at(len),
    dir = Math.sign(b.x - a.x);
  if (!dir) return;
  const sample = (x: number) => {
    let lo = 0,
      hi = len;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if ((x - at(mid).x) * dir > 0) lo = mid;
      else hi = mid;
    }
    return at((lo + hi) / 2);
  };
  return {
    name: line.hardware,
    path,
    min: Math.min(a.x, b.x),
    max: Math.max(a.x, b.x),
    sample,
    guide: line.guide,
  };
}
export function findCrossing(plot: Plot) {
  const paths = plot.lines.map((l) => pathTrack(l, plot.origin)).filter((t) => t !== undefined);
  const g = plot.bounds;
  let best:
    | {
        p: XY;
        first: NonNullable<ReturnType<typeof pathTrack>>;
        second: NonNullable<ReturnType<typeof pathTrack>>;
        score: number;
        inlet: XY[];
        outlet: XY[];
        lisa: XY;
      }
    | undefined;
  for (const [i, a] of paths.entries())
    for (const b of paths.slice(i + 1)) {
      if (!a.name || !b.name || a.name === b.name) continue;
      // Cheap guide segments bracket candidates before invoking exact path queries.
      for (let ai = 1; ai < a.guide.length; ai++)
        for (let bi = 1; bi < b.guide.length; bi++) {
          const u = a.guide[ai - 1],
            v = a.guide[ai],
            s = b.guide[bi - 1],
            t = b.guide[bi];
          let lo = Math.max(g.x, a.min, b.min, Math.min(u.x, v.x), Math.min(s.x, t.x));
          let hi = Math.min(g.x + g.w, a.max, b.max, Math.max(u.x, v.x), Math.max(s.x, t.x));
          if (hi - lo < 0.001) continue;
          const d = (x: number) => guess(u, v, x) - guess(s, t, x);
          if (d(lo) * d(hi) > 0) continue;
          const diff = (x: number) => a.sample(x).y - b.sample(x).y;
          const dl = diff(lo),
            dh = diff(hi);
          if (dl * dh > 0 || Math.abs(dh - dl) < 0.01) continue;
          for (let k = 0; k < 13; k++) {
            const m = (lo + hi) / 2;
            if (diff(m) * dl > 0) lo = m;
            else hi = m;
          }
          const x = (lo + hi) / 2,
            p = a.sample(x);
          if (p.y < g.y + 2 || p.y > g.y + g.h - 2 || dist(p, b.sample(x)) > 1) continue;
          const from = Math.max(g.x, a.min, x - g.w * 0.22),
            to = Math.min(g.x + g.w, b.max, x + g.w * 0.22);
          const score = Math.min(x - from, to - x);
          if (score < 10 || (best && score <= best.score)) continue;
          const inlet = Array.from({ length: 11 }, (_, j) =>
            a.sample(from + ((x - from) * j) / 10),
          );
          const outlet = Array.from({ length: 11 }, (_, j) => b.sample(x + ((to - x) * j) / 10));
          if ([...inlet, ...outlet].some((q) => q.y < g.y - 1 || q.y > g.y + g.h + 1)) continue;
          best = {
            p,
            first: a,
            second: b,
            score,
            inlet,
            outlet,
            lisa: b.sample(Math.min(g.x + g.w, b.max, to + 32)),
          };
        }
    }
  return best;
}

/** Reconstruct the stock curves from their bound rows (not the rounded SVG
 * commands or pixel samples). The two stock linear/log scales are applied
 * before the monotone interpolation, exactly as they are for the plot. */
export function crossingData(
  svg: SVGSVGElement,
  cross: NonNullable<ReturnType<typeof findCrossing>>,
  seed: number,
) {
  const axis = (key: 'x' | 'y') =>
    svg.querySelector<SVGGElement & { __axis?: (v: number) => number }>(`.${key}-axis`)?.__axis;
  const X = axis('x'),
    Y = axis('y');
  if (!X || !Y) return;
  const build = (path: SVGPathElement) => {
    const binding = (path as SVGPathElement & { __data__?: { points: XY[] } }).__data__;
    if (!binding?.points?.length) return;
    const points = binding.points.filter((q) => Number.isFinite(X(q.x)) && Number.isFinite(Y(q.y)));
    if (points.length < 2) return;
    let prev: XY = { x: 0, y: 0 };
    const parts: { a: XY; b: XY; c: XY; d: XY }[] = [];
    const curve = {
      moveTo(x: number, y: number) {
        prev = { x, y };
      },
      lineTo(x: number, y: number) {
        const dx = (x - prev.x) / 3,
          dy = (y - prev.y) / 3;
        this.bezierCurveTo(prev.x + dx, prev.y + dy, x - dx, y - dy, x, y);
      },
      bezierCurveTo(bx: number, by: number, cx: number, cy: number, x: number, y: number) {
        parts.push({ a: prev, b: { x: bx, y: by }, c: { x: cx, y: cy }, d: { x, y } });
        prev = { x, y };
      },
      closePath() {},
    };
    dataLine<XY>()
      .x((q) => X(q.x))
      .y((q) => Y(q.y))
      .curve(path.getAttribute('d')?.includes('C') ? curveMonotoneX : curveLinear)
      .context(curve as CanvasRenderingContext2D)(points);
    const yAt = (value: number) => {
      const x = X(value),
        p = parts.find(
          (q) => x >= Math.min(q.a.x, q.d.x) - 1e-8 && x <= Math.max(q.a.x, q.d.x) + 1e-8,
        );
      if (!p) return NaN;
      const t = bound((x - p.a.x) / (p.d.x - p.a.x || 1), 0, 1),
        u = 1 - t;
      return u * u * u * p.a.y + 3 * u * u * t * p.b.y + 3 * u * t * t * p.c.y + t * t * t * p.d.y;
    };
    return { points, yAt };
  };
  const a = build(cross.first.path),
    b = build(cross.second.path);
  if (!a || !b) return;
  const all = [...a.points, ...b.points],
    breaks = [...new Set(all.map((q) => q.x))].sort((l, r) => l - r);
  const residual = (x: number) => a.yAt(x) - b.yAt(x);
  const roots: number[] = [];
  for (let i = 1; i < breaks.length; i++) {
    let lo = breaks[i - 1],
      hi = breaks[i];
    const initial = residual(lo),
      end = residual(hi);
    if (!Number.isFinite(initial + end) || initial * end > 0 || Math.abs(initial - end) < 1e-8)
      continue;
    for (let n = 0; n < 46; n++) {
      const mid = (lo + hi) / 2;
      if (initial * residual(mid) > 0) lo = mid;
      else hi = mid;
    }
    roots.push((lo + hi) / 2);
  }
  const x = roots.sort((l, r) => Math.abs(seed - l) - Math.abs(seed - r))[0];
  if (x === undefined) return;
  let lo = Math.min(...all.map((q) => q.y)),
    hi = Math.max(...all.map((q) => q.y));
  const target = a.yAt(x),
    dir = Math.sign(Y(hi) - Y(lo));
  for (let i = 0; i < 48; i++) {
    const m = (lo + hi) / 2;
    if ((target - Y(m)) * dir > 0) lo = m;
    else hi = m;
  }
  return { x, y: (lo + hi) / 2, residual: residual(x) };
}
