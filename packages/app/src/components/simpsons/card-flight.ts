import { bound, type XY } from './chart-rail';

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}
const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
const pathLength = (p: XY[]) => p.reduce((n, q, i) => n + (i ? distance(p[i - 1], q) : 0), 0);
const lerp = (a: XY, b: XY, n: number) => ({ x: a.x + n * (b.x - a.x), y: a.y + n * (b.y - a.y) });
const cuts = (a: XY, b: XY, box: Box) => {
  let lo = 0,
    hi = 1;
  for (const [k, min, max] of [
    ['x', box.l, box.r],
    ['y', box.t, box.b],
  ] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 0.001) {
      if (a[k] <= min || a[k] >= max) return false;
    } else {
      const u = (min - a[k]) / d,
        v = (max - a[k]) / d;
      lo = Math.max(lo, Math.min(u, v));
      hi = Math.min(hi, Math.max(u, v));
    }
  }
  return hi - lo > 0.00001;
};

/** Replot the flight, not the card. The forbidden rectangle is inflated by
 * the whole cel and the tilt, so even the sax bell clears the printed words.
 * The ordinary arc is unchanged when there is no card in its path. */
export function guardCardFlight(
  trip: Animation,
  start: XY,
  crest: XY,
  end: XY,
  width: number,
  height: number,
) {
  const cards = [...document.querySelectorAll<HTMLElement>('.sp-dispatch-card')];
  if (cards.length === 0 || !(trip.effect instanceof KeyframeEffect)) return () => {};
  const effect = trip.effect,
    original = effect.getKeyframes();
  let last = '';
  const route = () => {
    const card = cards.find(
      (c) => !c.hidden && !c.dataset.retired && c.getClientRects().length > 0,
    );
    if (!card) {
      if (last) effect.setKeyframes(original);
      last = '';
      return;
    }
    const r = card.getBoundingClientRect(),
      key = [r.x, r.y, r.width, r.height].join('/');
    if (key === last) return;
    last = key;
    const pad = Math.ceil(Math.max(width, height) * 0.15) + 4;
    const rect = {
      l: r.left - width - pad,
      r: r.right + pad,
      t: r.top - height - pad,
      b: r.bottom + pad,
    };
    const inside = (p: XY) => p.x > rect.l && p.x < rect.r && p.y > rect.t && p.y < rect.b;
    if (![start, crest, end].some(inside) && !cuts(start, crest, rect) && !cuts(crest, end, rect)) {
      effect.setKeyframes(original);
      return;
    }
    const cap = (p: XY) => ({
      x: bound(p.x, 2, innerWidth - width - 2),
      y: bound(p.y, 55, innerHeight - height - 2),
    });
    const free = (p: XY) => {
      const h = cap(p);
      if (!inside(h)) return h;
      return (
        [
          { x: rect.l, y: h.y },
          { x: rect.r, y: h.y },
          { x: h.x, y: rect.t },
          { x: h.x, y: rect.b },
        ]
          .map(cap)
          .filter((q) => !inside(q))
          .sort((a, b) => distance(a, h) - distance(b, h))[0] ?? h
      );
    };
    const a = free(start),
      b = free(end),
      corners = [
        { x: rect.l, y: rect.t },
        { x: rect.l, y: rect.b },
        { x: rect.r, y: rect.t },
        { x: rect.r, y: rect.b },
      ]
        .map(cap)
        .filter((p) => !inside(p));
    const mids = [free(crest), ...corners];
    const routes: XY[][] = [
      [a, b],
      ...mids.map((x) => [a, x, b]),
      ...corners.flatMap((x) => corners.map((y) => [a, x, y, b])),
    ];
    const path = routes
      .filter((q) => q.every((p, i) => !i || !cuts(q[i - 1], p, rect)))
      .sort((x, y) => pathLength(x) - pathLength(y))[0];
    if (!path) return;
    if (path.length === 2) path.splice(1, 0, lerp(a, b, 0.5));
    const total = pathLength(path);
    let walked = 0;
    effect.setKeyframes(
      path.map((p, i) => {
        if (i) walked += distance(path[i - 1], p);
        return {
          offset: total ? walked / total : i / (path.length - 1),
          transform: `translate(${p.x}px,${p.y}px)`,
          opacity: i === 0 || i === path.length - 1 ? 0 : 1,
        };
      }),
    );
  };
  route();
  const observed = new MutationObserver(route),
    size = new ResizeObserver(route);
  cards.forEach((card) => {
    observed.observe(card, {
      attributes: true,
      attributeFilter: ['style', 'hidden', 'data-retired', 'data-docked', 'data-shot'],
    });
    size.observe(card);
  });
  window.addEventListener('scroll', route, { capture: true, passive: true });
  return () => {
    observed.disconnect();
    size.disconnect();
    window.removeEventListener('scroll', route, true);
  };
}
