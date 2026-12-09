import { bound, type Box, type Plot, type XY } from './chart-rail';
import { sideRide } from './label-side-ride';

/** Choose a single seat for the entire scene. Label placement should not
 * chase a costume from frame to frame or park on a prop that arrives later. */
export function seatSceneLabel(
  svg: SVGSVGElement,
  layer: HTMLElement,
  scene: HTMLElement,
  tag: HTMLElement,
  grid: Box,
  anchor: XY,
  plot: Plot,
  held: (() => void)[],
) {
  const origin = svg.getBoundingClientRect(),
    boxes: Box[] = [];
  const store = (x: number, y: number, w: number, h: number) =>
    boxes.push({ x: x - 3, y: y - 3, w: w + 6, h: h + 6 });
  const rect = (el: Element) => {
    const b = el.getBoundingClientRect();
    if (b.width > 0 && b.height > 0)
      store(b.left - origin.left, b.top - origin.top, b.width, b.height);
  };
  for (const el of svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss'))
    rect(el);
  for (const ring of scene.querySelectorAll('.sp-reading-target')) rect(ring);
  // The notice and this reading's actual target are hard exclusions, not
  // negotiable costs when the rest of the cast crowds the grid.
  const protectedBoxes = [...boxes];
  for (const other of layer.querySelectorAll<HTMLElement>('[data-simpsons-number]')) {
    if (other !== tag && other.offsetWidth && other.offsetHeight) rect(other);
  }
  for (const card of layer.querySelectorAll(
    '.sp-dispatch-card:not([hidden]),.sp-dispatch-player:not([hidden]) > img,.sp-control-story:not([hidden]) > img,.sp-data-star:not([hidden])',
  ))
    rect(card);
  for (const prop of layer.querySelectorAll('.sp-gorge-inset')) rect(prop);
  const featured: Box[] = [];
  const bodies = [
    ...scene.querySelectorAll<HTMLElement>(
      ':scope > img,.sp-red-cap,.sp-water-bomb,.sp-splash,.sp-departure',
    ),
    ...layer.querySelectorAll<HTMLElement>('[data-chart-cast]'),
  ];
  const riders: HTMLElement[] = [];
  for (const el of bodies) {
    if (el.hidden) continue;
    if (
      plot.lines.length > 0 &&
      (el.dataset.chartCast === 'bart' || el.dataset.chartCast === 'lisa') &&
      !el.dataset.readingActor &&
      !el.dataset.siblingCel &&
      !scene.classList.contains('sp-visitor-edition')
    ) {
      riders.push(el);
      continue;
    }
    const start = boxes.length;
    const img = el.querySelector('img') ?? el;
    rect(img);
    const w = img.offsetWidth,
      h = img.offsetHeight,
      resident = el.dataset.chartCast !== undefined,
      pivot = resident
        ? getComputedStyle(el).transformOrigin.split(' ').map(Number.parseFloat)
        : [0, 0];
    if (w === 0 || h === 0) continue;
    for (const anim of el.getAnimations()) {
      if (!(anim.effect instanceof KeyframeEffect)) continue;
      let prev: XY | undefined;
      let pad = 4;
      for (const f of anim.effect.getKeyframes()) {
        let point: XY | undefined;
        if (typeof f.translate === 'string' && f.translate.includes('px')) {
          const [x, y] = f.translate.split(' ').map(Number.parseFloat);
          if (Number.isFinite(x) && Number.isFinite(y)) point = { x, y };
          // Individual rotate/scale interpolate between keyframes. Reserve
          // the swept disc about the costume's real CSS pivot on those rides.
          if (f.rotate && Number.parseFloat(String(f.rotate)) !== 0) {
            const [ox, oy] = pivot;
            const radius = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy));
            pad = Math.max(pad, radius - Math.min(ox, w - ox, oy, h - oy) + 2);
          }
        } else if (
          typeof f.transform === 'string' &&
          f.transform !== 'none' &&
          !f.transform.includes('%') &&
          !f.transform.includes('var(')
        ) {
          try {
            const m = new DOMMatrix(f.transform);
            point = { x: m.e, y: m.f };
            if (resident) {
              const [ox, oy] = pivot;
              const corners = [
                [0, 0],
                [w, 0],
                [0, h],
                [w, h],
              ].map(([x, y]) => {
                const v = new DOMPoint(x - ox, y - oy).matrixTransform(m);
                return { x: v.x + ox - m.e, y: v.y + oy - m.f };
              });
              pad = Math.max(4, ...corners.flatMap((v) => [-v.x, -v.y, v.x - w, v.y - h])) + 4;
            }
          } catch {
            continue;
          }
        }
        if (!point) continue;
        const a = prev ?? point,
          dx = point.x - a.x,
          dy = point.y - a.y,
          n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 18));
        for (let i = 0; i <= n; i++)
          store(a.x + (dx * i) / n - pad, a.y + (dy * i) / n - pad, w + 2 * pad, h + 2 * pad);
        prev = point;
      }
    }
    if (el.dataset.readingActor || el.parentElement === scene) featured.push(...boxes.slice(start));
  }
  const w = tag.offsetWidth,
    h = tag.offsetHeight,
    l = grid.x + 3,
    r = Math.max(l, grid.x + grid.w - w - 3);
  const header = document.querySelector('header')?.getBoundingClientRect();
  const t = grid.y + 3,
    b = grid.y + grid.h - h - 3;
  let best = { x: bound(anchor.x - w / 2, l, r), y: bound(anchor.y + 12, t, b) },
    score = Infinity;
  for (let x = l; x <= r + 10; x += 10)
    for (let y = t; y <= b + 9; y += 9) {
      const X = Math.min(x, r),
        Y = Math.min(y, b);
      if (protectedBoxes.some((q) => X < q.x + q.w && X + w > q.x && Y < q.y + q.h && Y + h > q.y))
        continue;
      let cost = Math.hypot(X + w / 2 - anchor.x, Y + h / 2 - anchor.y);
      cost +=
        1e5 *
        (Math.max(0, (header?.bottom ?? 0) + 4 - origin.top - Y) +
          Math.max(0, origin.top + Y + h - innerHeight + 4));
      for (const q of featured)
        cost +=
          1e8 *
          Math.max(0, Math.min(X + w, q.x + q.w) - Math.max(X, q.x)) *
          Math.max(0, Math.min(Y + h, q.y + q.h) - Math.max(Y, q.y));
      for (const box of boxes) {
        cost +=
          10000 *
          Math.max(0, Math.min(X + w, box.x + box.w) - Math.max(X, box.x)) *
          Math.max(0, Math.min(Y + h, box.y + box.h) - Math.max(Y, box.y));
        if (cost >= score) break;
      }
      if (cost < score) {
        best = { x: X, y: Y };
        score = cost;
      }
    }
  tag.style.transform = `translate(${best.x}px,${best.y}px)`;
  tag.dataset.simpsonsNumber = '';
  window.dispatchEvent(new Event('sp-number-seat'));
  const label = { ...best, w, h };
  for (const rider of riders) sideRide(rider, plot, label, boxes, held);
}
