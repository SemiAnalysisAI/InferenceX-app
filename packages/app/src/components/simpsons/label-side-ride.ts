import { bound, dist, type Box, type Plot, type XY } from './chart-rail';
import { boardPose } from './prank-stage';

const area = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// Give the two continuous riders a local, measured stretch of rail while
// another scene owns the plot. A tiny viewport may have no seat for a fixed
// caption clear of the complete four-series circuit.
export function sideRide(
  node: HTMLElement,
  plot: Plot,
  label: Box,
  obstacles: Box[],
  held: (() => void)[],
) {
  const width = node.offsetWidth,
    height = node.offsetHeight,
    bart = node.dataset.chartCast === 'bart',
    ox = width * (bart ? 0.429 : 0.5),
    oy = height * (bart ? 0.872 : 0.9);
  // During the arrival broadcast Bart's cel is enlarged about his shoe.
  // Test the four corners of the painted child, not its unchanged layout box.
  const image = node.querySelector('img');
  const css = image && getComputedStyle(image);
  const local = new DOMMatrix(css && css.transform !== 'none' ? css.transform : undefined);
  const [ix, iy] = css?.transformOrigin.split(' ').map(Number.parseFloat) ?? [0, 0];
  let best: { base: string; x: number; y: number; envelope: Box } | undefined,
    score = Infinity;
  for (const { guide } of plot.lines) {
    for (let i = 1; i < guide.length; i++) {
      const a = guide[i - 1],
        b = guide[i],
        length = dist(a, b);
      if (length < 3 || length > 48) continue;
      const base = bart
        ? boardPose(a, b, width, height)
        : `translate(${a.x - width * 0.52}px,${a.y - height * 0.94}px)`;
      const m = new DOMMatrix(base),
        dx = b.x - a.x,
        dy = b.y - a.y,
        corners: XY[] = [];
      for (const x of [0, width])
        for (const y of [0, height]) {
          const c = new DOMPoint(x - ix, y - iy).matrixTransform(local);
          const v = new DOMPoint(c.x + ix - ox, c.y + iy - oy).matrixTransform(m);
          corners.push({ x: v.x + ox, y: v.y + oy }, { x: v.x + ox + dx, y: v.y + oy + dy });
        }
      const x = Math.min(...corners.map((v) => v.x)) - 3,
        y = Math.min(...corners.map((v) => v.y)) - 3,
        envelope = {
          x,
          y,
          w: Math.max(...corners.map((v) => v.x)) + 3 - x,
          h: Math.max(...corners.map((v) => v.y)) + 3 - y,
        };
      if (area(label, envelope) > 0) continue;
      const outside = Math.max(0, envelope.w * envelope.h - area(plot.bounds, envelope));
      const cost =
        100 * outside + obstacles.reduce((sum, box) => sum + area(box, envelope), 0) + 48 - length;
      if (cost < score) {
        best = { base, x: dx, y: dy, envelope };
        score = cost;
      }
    }
  }
  if (!best) return;
  node.dataset.labelRail = 'yes';
  node.style.setProperty('--sp-label-rail', best.base);
  obstacles.push(best.envelope);
  const motion = matchMedia('(prefers-reduced-motion: reduce)').matches
    ? null
    : node.animate([{ translate: '0px 0px' }, { translate: `${best.x}px ${best.y}px` }], {
        duration: bound(Math.hypot(best.x, best.y) * 55, 650, 1650),
        iterations: Infinity,
        direction: 'alternate',
        easing: 'ease-in-out',
      });
  held.push(() => {
    motion?.cancel();
    delete node.dataset.labelRail;
    node.style.removeProperty('--sp-label-rail');
  });
}
