export interface FeatureBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export const featuredSeat: { rider: HTMLElement | null; onArrival: (() => void) | null } = {
  rider: null,
  onArrival: null,
};
export const guestRoutes = new Map<Element, DOMRect[]>();

/** Reserve the swept boxes, not just the drawing sampled at the last animation frame. */
export function reservePassage(node: Element, width: number, height: number, frames: number[][]) {
  const route: DOMRect[] = [];
  for (let i = 1; i < frames.length; i++) {
    const [x0, y0, s0] = frames[i - 1],
      [x1, y1, s1] = frames[i],
      count = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 100));
    for (let j = 0; j < count; j++) {
      const t = j / count,
        u = (j + 1) / count,
        x = x0 + (x1 - x0) * t + width / 2,
        y = y0 + (y1 - y0) * t + height / 2,
        dx = (x1 - x0) / count,
        dy = (y1 - y0) / count,
        scale = Math.max(s0 + (s1 - s0) * t, s0 + (s1 - s0) * u),
        // The umbrella tilts by up to ten degrees during this flight.
        w = (width + height * 0.18) * scale,
        h = (height + width * 0.18) * scale;
      route.push(
        new DOMRect(
          x + Math.min(0, dx) - w / 2,
          y + Math.min(0, dy) - h / 2,
          w + Math.abs(dx),
          h + Math.abs(dy),
        ),
      );
    }
  }
  guestRoutes.set(node, route);
  featuredSeat.onArrival?.();
}
/** Cover the actual paths in short strips. Keep disconnected bands separate,
 * so a captioned rider can still stand between two groups of soot. */
export function reserveSwarm(
  sheet: SVGSVGElement,
  b: FeatureBounds,
  size: number,
  paths: { x: number; y: number }[][],
) {
  const cells: DOMRect[] = [];
  for (let x = b.left - size; x < b.right + size; x += 92) {
    const bands: number[][] = [];
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          z = path[i],
          dx = z.x - a.x,
          dy = z.y - a.y;
        if (Math.max(a.x, z.x) + size < x || Math.min(a.x, z.x) > x + 92) continue;
        const ts = dx ? [(x - size - a.x) / dx, (x + 92 - a.x) / dx] : [0, 1];
        const t = clamp(Math.min(...ts), 0, 1),
          u = clamp(Math.max(...ts), 0, 1);
        const y0 = a.y + dy * t,
          y1 = a.y + dy * u;
        bands.push([Math.min(y0, y1) - 2, Math.max(y0, y1) + size + 2]);
      }
    }
    bands.sort((a, z) => a[0] - z[0]);
    let band: number[] | undefined;
    for (const next of bands) {
      if (band && next[0] <= band[1] + 8) band[1] = Math.max(band[1], next[1]);
      else {
        if (band) cells.push(new DOMRect(x, band[0], 92, band[1] - band[0]));
        band = next;
      }
    }
    if (band) cells.push(new DOMRect(x, band[0], 92, band[1] - band[0]));
  }
  guestRoutes.set(sheet, cells);
  featuredSeat.onArrival?.();
}
export function separateTicket() {
  const ticket = document.querySelector<HTMLElement>('.ghibli-carrier-ticket');
  if (!ticket) return;
  const t = ticket.getBoundingClientRect();
  const obstacles = [
    ...document.querySelectorAll(
      '.ghibli-journey-caption,.known-issue-annotation,.ghibli-journey-cutout,.ghibli-point-fare',
    ),
  ]
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.height && r.width);
  const area = (x: number, y: number) =>
    obstacles.reduce(
      (n, r) =>
        n +
        Math.max(0, Math.min(x + t.width, r.right) - Math.max(x, r.left)) *
          Math.max(0, Math.min(y + t.height, r.bottom) - Math.max(y, r.top)),
      0,
    );
  if (!area(t.left, t.top)) return;
  const top = (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 4;
  const choices = obstacles.flatMap((r) => [
    [t.left, r.bottom + 6],
    [t.left, r.top - t.height - 6],
    [r.right + 6, t.top],
    [r.left - t.width - 6, t.top],
  ]);
  const candidates = choices.map(([x, y]) => [
    clamp(x, 4, innerWidth - t.width - 4),
    clamp(y, top, innerHeight - t.height - 4),
  ]);
  const score = ([x, y]: number[]) => area(x, y) * 1e5 + Math.hypot(x - t.left, y - t.top);
  const [x, y] = candidates.sort((a, b) => score(a) - score(b))[0];
  ticket.style.left = `${x}px`;
  ticket.style.top = `${y}px`;
}
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export function castNear(box: FeatureBounds, stage: HTMLElement) {
  return [
    ...document.querySelectorAll<HTMLElement | SVGImageElement>(
      'img[src*="/ghibli/"],image[href*="/ghibli/"]',
    ),
  ]
    .filter(
      (el) =>
        !stage.contains(el) &&
        !el.closest(
          '.ghibli-horizon,.ghibli-chart-paper,.ghibli-journey-caption,[data-testid=point-details-panel]',
        ),
    )
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(
      ({ r, el }) =>
        r.width >= 18 &&
        r.height >= 16 &&
        r.right > box.left - 100 &&
        r.left < box.right + 100 &&
        r.bottom > box.top - 100 &&
        r.top < box.bottom + 100 &&
        getComputedStyle(el).visibility === 'visible',
    );
}
export function featureSeat(
  point: number[],
  w: number,
  h: number,
  b: FeatureBounds,
  others: DOMRect[],
  keepPin: boolean,
  reserved: DOMRect[] = [],
) {
  const [px, py] = point,
    positions: number[][] = [];
  for (const dx of [-w - 10, 10, -w / 2])
    for (const dy of [-h - 9, 9, -h / 2]) positions.push([px + dx, py + dy]);
  // A usable pocket on a phone can be narrower than a grid step. Its edges
  // are given by the cast boxes, not by multiples of the sampling interval.
  const xs = new Set([b.left + 1, b.right - w - 1, px - w / 2]);
  const ys = new Set([b.top + 1, b.bottom - h - 1, py - h / 2]);
  for (const r of [...others, ...reserved]) {
    xs.add(clamp(r.left - w - 1, b.left + 1, b.right - w - 1));
    xs.add(clamp(r.right + 1, b.left + 1, b.right - w - 1));
    ys.add(clamp(r.top - h - 1, b.top + 1, b.bottom - h - 1));
    ys.add(clamp(r.bottom + 1, b.top + 1, b.bottom - h - 1));
  }
  for (const x of xs) for (const y of ys) positions.push([x, y]);
  for (let x = b.left; x <= b.right - w + 12; x += 22)
    for (let y = b.top; y <= b.bottom - h + 12; y += 18) positions.push([x, y]);
  let best = [b.left, b.top],
    score = Infinity;
  for (let i = 0; i < positions.length; i++) {
    const x = clamp(positions[i][0], b.left + 1, b.right - w - 1),
      y = clamp(positions[i][1], b.top + 1, b.bottom - h - 1);
    const pinPenalty =
      keepPin && px >= x - 7 && px <= x + w + 7 && py >= y - 7 && py <= y + h + 7 ? 100000 : 0;
    const distance = Math.hypot(x + w / 2 - px, y + h / 2 - py);
    // Occlusion can only add to this cost. Most pockets cannot beat the
    // current seat, even before testing the individual soot paths.
    if (pinPenalty + distance + i * 0.001 >= score) continue;
    const right = x + w,
      bottom = y + h;
    let booked = 0;
    for (const r of reserved) {
      if (r.right <= x || r.bottom <= y || r.left >= right || r.top >= bottom) continue;
      booked +=
        (Math.min(r.right, right) - Math.max(r.left, x)) *
        (Math.min(r.bottom, bottom) - Math.max(r.top, y));
    }
    if (pinPenalty + booked * 1e5 + distance + i * 0.001 >= score) continue;
    let max = 0,
      sum = 0;
    for (const r of others) {
      if (r.right <= x || r.bottom <= y || r.left >= right || r.top >= bottom) continue;
      const overlap =
        ((Math.min(r.right, right) - Math.max(r.left, x)) *
          (Math.min(r.bottom, bottom) - Math.max(r.top, y))) /
        (w * h);
      max = Math.max(max, overlap);
      sum += overlap;
    }
    const rank =
      pinPenalty +
      booked * 1e5 +
      Math.max(0, max - 0.025) * 8000000 +
      Math.max(0, max - 0.005) * 200000 +
      sum * 300 +
      distance +
      i * 0.001;
    if (rank < score) {
      score = rank;
      best = [x, y];
    }
  }
  return best;
}
