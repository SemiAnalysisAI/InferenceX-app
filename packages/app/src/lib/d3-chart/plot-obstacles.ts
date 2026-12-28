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
    const r = element.getBoundingClientRect();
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
    const length = path.getTotalLength?.();
    const toPlot = path.getScreenCTM();
    if (!toPlot || length === undefined || !Number.isFinite(length)) continue;
    const m = inverse.multiply(toPlot);
    // A zoomed curve can be many thousands of pixels long, so sample it coarsely and fill the
    // stretches that cross the plot with straight steps.
    const steps = Math.min(400, Math.ceil(length / 5));
    let from: { x: number; y: number } | null = null;
    for (let i = 0; i <= steps; i++) {
      const raw = path.getPointAtLength((length * i) / Math.max(1, steps));
      const p = { x: raw.x * m.a + m.e, y: raw.y * m.d + m.f };
      const last: { x: number; y: number } = from ?? p;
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
