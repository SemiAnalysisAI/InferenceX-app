import type { Selection } from 'd3';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether two boxes come within `gap` of each other. */
export const rectsOverlap = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

function isDrawn(node: Element): boolean {
  const style = getComputedStyle(node);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

/** The boxes of the visible elements matching `selector`, in the plot group's coordinates. */
export function drawnRects(
  plot: Selection<SVGGElement, unknown, null, undefined>,
  selector: string,
): Rect[] {
  const node = plot.node();
  const inverse = node?.getScreenCTM?.()?.inverse();
  if (!node || !inverse) return [];
  return [...node.querySelectorAll(selector)].filter(isDrawn).flatMap((element) => {
    // A curve label's box, without the thin leader line that can cross half the plot.
    const r = (element.querySelector('.ll-bg') ?? element).getBoundingClientRect();
    if (r.width === 0) return [];
    return [
      {
        x: r.x * inverse.a + inverse.e,
        y: r.y * inverse.d + inverse.f,
        w: r.width * inverse.a,
        h: r.height * inverse.d,
      },
    ];
  });
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Points along a path made of absolute moves, lines and cubics, as d3's curves are, or null for any
 * other. `getPointAtLength` is slow enough on a busy chart to make zooming stutter.
 */
export function samplePath(d: string): { point: Point; isMove: boolean }[] | null {
  if (/[^MLCZ\d\s,.e+-]/u.test(d)) return null;
  const samples: { point: Point; isMove: boolean }[] = [];
  let at: Point = { x: 0, y: 0 };
  let start = at;
  for (const { groups } of d.matchAll(/(?<command>[MLCZ])(?<args>[^MLCZ]*)/gu)) {
    const { command, args } = groups!;
    const n = (args.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gu) ?? []).map(Number);
    if (command === 'Z') {
      at = start;
      samples.push({ point: at, isMove: false });
      continue;
    }
    const size = command === 'C' ? 6 : 2;
    for (let i = 0; i + size <= n.length; i += size) {
      const end = { x: n[i + size - 2], y: n[i + size - 1] };
      if (command === 'C') {
        const steps = clampSteps(Math.hypot(end.x - at.x, end.y - at.y) / 8);
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          const u = 1 - t;
          const [a, b, c, e] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
          samples.push({
            point: {
              x: a * at.x + b * n[i] + c * n[i + 2] + e * end.x,
              y: a * at.y + b * n[i + 1] + c * n[i + 3] + e * end.y,
            },
            isMove: false,
          });
        }
      }
      const isMove = command === 'M' && i === 0;
      if (isMove) start = end;
      samples.push({ point: end, isMove });
      at = end;
    }
  }
  return samples;
}

const clampSteps = (steps: number) => Math.max(4, Math.min(60, Math.ceil(steps)));

function sampleWithBrowser(path: SVGPathElement) {
  const length = path.getTotalLength?.();
  if (length === undefined || !Number.isFinite(length)) return [];
  const steps = Math.max(1, Math.min(400, Math.ceil(length / 5)));
  return Array.from({ length: steps + 1 }, (_, i) => ({
    point: path.getPointAtLength((length * i) / steps) as Point,
    isMove: i === 0,
  }));
}

/** Small boxes along the drawn curves that `selector` matches, inside the plot. */
export function drawnCurves(
  g: Selection<SVGGElement, unknown, null, undefined>,
  selector: string,
  plot: { width: number; height: number },
): Rect[] {
  const plotNode = g.node();
  const inverse = plotNode?.getScreenCTM?.()?.inverse();
  if (!plotNode || !inverse) return [];
  const rects: Rect[] = [];
  for (const path of plotNode.querySelectorAll<SVGPathElement>(selector)) {
    // The canvas layer hides a path while it paints that path itself, so ignore `visibility`.
    const { display, opacity } = getComputedStyle(path);
    if (display === 'none' || opacity === '0') continue;
    const toPlot = path.getScreenCTM();
    if (!toPlot) continue;
    const m = inverse.multiply(toPlot);
    // The samples are coarse, so fill the stretches that cross the plot with straight steps.
    let from: Point | null = null;
    for (const { point, isMove } of samplePath(path.getAttribute('d') ?? '') ??
      sampleWithBrowser(path)) {
      const p = { x: point.x * m.a + m.e, y: point.y * m.d + m.f };
      const last: Point = isMove || !from ? p : from;
      from = p;
      if (
        Math.max(p.x, last.x) < 0 ||
        Math.min(p.x, last.x) > plot.width ||
        Math.max(p.y, last.y) < 0 ||
        Math.min(p.y, last.y) > plot.height
      ) {
        continue;
      }
      const fill = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 5));
      for (let k = 1; k <= fill; k++) {
        const x = last.x + ((p.x - last.x) * k) / fill;
        const y = last.y + ((p.y - last.y) * k) / fill;
        if (x >= 0 && x <= plot.width && y >= 0 && y <= plot.height) {
          rects.push({ x: x - 2, y: y - 2, w: 4, h: 4 });
        }
      }
    }
  }
  return rects;
}
