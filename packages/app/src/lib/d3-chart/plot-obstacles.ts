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

export function isDrawn(node: Element): boolean {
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
