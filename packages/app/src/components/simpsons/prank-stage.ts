import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { chartTicket } from './chart-tickets';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { ART, type Copy } from './strings';

interface Spot {
  x: number;
  y: number;
}
const spot = (x: number, y: number): Spot => ({ x, y });
const move = (p: Spot, dx: number, dy: number) => spot(p.x + dx, p.y + dy);
const mid = (a: Spot, b: Spot, k: number, lift = 0) =>
  spot(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k - lift);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const visible = (p: Spot) =>
  p.x >= 18 && p.x <= window.innerWidth - 18 && p.y >= 100 && p.y < window.innerHeight - 10;
const CHART = 'svg[data-testid="d3-chart-svg"]';

/** Read at take-off, never on animation frames. D3 reports client coordinates after pan/zoom. */
function locations(round: number, board: HTMLElement, manual: boolean, target?: SVGSVGElement) {
  const charts = target
    ? [target]
    : [...document.querySelectorAll<SVGSVGElement>(CHART)].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 100 && r.bottom > 145 && r.top < innerHeight - 45;
      });
  if (charts.length === 0) {
    const r = board.getBoundingClientRect();
    if (
      (!manual && !/^\/(?:zh\/?)?$/.test(location.pathname)) ||
      r.width < 40 ||
      r.bottom < 100 ||
      r.top >= innerHeight
    )
      return null;
    const y = clamp(r.bottom - 13, 127, innerHeight - 12);
    return {
      left: spot(r.left + r.width * 0.22, y),
      right: spot(r.right - r.width * 0.22, y),
      asset: spot(r.left + r.width * 0.55, y),
      launch: spot(r.left + r.width * 0.11, y),
      home: true,
      svg: null,
    };
  }
  const svg = charts[round % charts.length];
  const other = charts[(round + 1) % charts.length];
  const plot = plotBounds(svg);
  const r = svg.getBoundingClientRect();
  const card = (svg.closest('[data-slot="card"],figure') ?? svg).getBoundingClientRect();
  const plotLeft = clamp(plot?.left ?? r.left + 19, 18, innerWidth - 46);
  const plotRight = clamp(plot?.right ?? r.right - 18, plotLeft + 28, innerWidth - 18);
  const top = clamp(plot?.top ?? r.top + 13, 140, innerHeight - 30);
  const cardLeft = spot(clamp(card.left + 61, 43, innerWidth - 43), card.top);
  const cardRight = spot(clamp(card.right - 64, 43, innerWidth - 43), card.top);
  const left = visible(cardLeft) ? cardLeft : spot(plotLeft + (plotRight - plotLeft) * 0.12, top);
  const right = visible(cardRight)
    ? cardRight
    : spot(plotLeft + (plotRight - plotLeft) * 0.86, top);
  const layer = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
  const anchors = (layer?.scatterPoints?.() ?? [])
    .filter((p) => p.opacity > 0.5 && p.interactive)
    .map((p) => spot(p.clientX, p.clientY));
  if (anchors.length === 0)
    for (const el of svg.querySelectorAll<SVGGraphicsElement>(
      '.dot-group,.unofficial-overlay-pt,rect.bar,.bar-group rect,[data-testid*="bar-segment"],.bars rect',
    )) {
      const box = el.getBoundingClientRect();
      const ctm = el.getScreenCTM();
      anchors.push(
        el.matches('g') && ctm ? spot(ctm.e, ctm.f) : spot(box.x + box.width / 2, box.top),
      );
    }
  const eligible = anchors.filter(
    (p) =>
      visible(p) &&
      p.x >= plotLeft &&
      p.x <= plotRight &&
      (!plot || (p.y >= plot.top && p.y <= plot.bottom)),
  );
  const legend = (svg.closest('[data-slot="card"],figure') ?? svg.parentElement)
    ?.querySelector('[data-testid*="legend"] button,[data-testid="chart-legend"]')
    ?.getBoundingClientRect();
  const legendSpot = legend && spot(legend.left + Math.min(legend.width / 2, 50), legend.top);
  const asset =
    round % 7 === 5 && legendSpot && visible(legendSpot)
      ? legendSpot
      : (eligible[
          (round * 13 + Math.floor(eligible.length * 0.38)) % Math.max(1, eligible.length)
        ] ?? spot((plotLeft + plotRight) / 2, top));
  const next = (other.closest('[data-slot="card"],figure') ?? other).getBoundingClientRect();
  const otherTop = spot(clamp(next.left + 48, 36, innerWidth - 36), next.top);
  const launch =
    charts.length > 1 && visible(otherTop) ? otherTop : spot(Math.max(23, left.x - 46), left.y + 6);
  return { left, right, asset, launch, home: false, svg };
}

export const beats = [
  { winner: 0, clip: 'bart-laugh' }, // skateboard clips Lisa's horn
  { winner: 1, clip: 'sax' }, // her solo sends Bart flying
  { winner: 1, clip: 'ay-caramba' }, // donut point boomerangs into its sender
  { winner: 1, clip: 'lisa-laugh' }, // pop quiz replaces the board
  { winner: 1, clip: 'lisa-doh' }, // Bart chalks nonsense; Lisa corrects his units
  { winner: 0, clip: 'shorts' }, // Bart drops a donut on Lisa's landing
  { winner: 0, clip: 'ha-ha' }, // Nelson jumps out at Lisa
] as const;
interface Frame {
  p: Spot;
  t: number;
  r?: number;
  a?: number;
  z?: number;
}
const f = (t: number, p: Spot, r = 0, a = 1, z = 1): Frame => ({ t, p, r, a, z });
const rest = (el: HTMLElement, frames: Frame[], w: number, h: number, duration = 3650) => {
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  return el.animate(
    frames.map(({ p, t, r, a, z }) => ({
      offset: t,
      opacity: a,
      transform: `translate3d(${p.x - w / 2}px,${p.y - h}px,0) rotate(${r}deg) scale(${z})`,
    })),
    { duration, fill: 'both', easing: 'linear' },
  );
};
export interface RailMark {
  x: number;
  y: number;
  marker?: boolean;
}
const wheels = { x: 0.429, y: 0.872, tilt: 22.5 };

export function boardPose(p: RailMark, next: RailMark, w: number, h: number, lift = 0) {
  const dx = next.x - p.x,
    dy = next.y - p.y,
    face = dx < 0 ? -1 : 1;
  const angle = ((Math.atan2(dy, Math.abs(dx) || 0.01) * 180) / Math.PI - wheels.tilt) * face;
  return `translate3d(${p.x - w * wheels.x}px,${p.y - lift - h * wheels.y}px,0) rotate(${angle}deg) scaleX(${face})`;
}

/** Takeoff reads the rail once. Composite the wheel contact, slope and ollies without frame callbacks. */
export function runRide(bart: HTMLElement, rail: RailMark[], w: number, h: number, park: string) {
  if (rail.length < 2) return null;
  const times = [0],
    lengths = [0];
  for (let i = 1; i < rail.length; i++) {
    const a = rail[i - 1],
      b = rail[i],
      ds = Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(lengths[i - 1] + ds);
    times.push(times[i - 1] + ds / (0.85 + Math.max(0, (b.y - a.y) / Math.max(1, ds)) * 1.9));
  }
  const contacts = lengths.filter((_, i) => rail[i].marker && i > 0 && i < rail.length - 1);
  const frames: Keyframe[] = rail.map((p, i) => {
    const near = contacts.reduce((best, v) => Math.min(best, Math.abs(v - lengths[i])), Infinity);
    const lift =
      near < w * 0.32 ? Math.cos(((near / (w * 0.32)) * Math.PI) / 2) ** 2 * h * 0.25 : 0;
    const next = rail[i + 1] ?? { x: p.x + p.x - rail[i - 1].x, y: p.y + p.y - rail[i - 1].y };
    return {
      offset: 0.04 + (0.83 * times[i]) / (times.at(-1) || 1),
      transform: boardPose(p, next, w, h, lift),
      opacity: 1,
    };
  });
  const end = rail.at(-1)!,
    prev = rail.at(-2)!,
    direction = Math.sign(end.x - prev.x) || 1;
  frames.unshift({ offset: 0, transform: park, opacity: 1 });
  frames.push(
    {
      offset: 0.92,
      opacity: 1,
      transform: boardPose(
        { ...end, x: end.x + direction * w * 0.32 },
        { ...end, x: end.x + direction * w * 0.7 },
        w,
        h,
        h * 0.46,
      ),
    },
    {
      offset: 0.96,
      transform: boardPose(end, { x: end.x + direction, y: end.y }, w, h),
      opacity: 1,
    },
    { offset: 1, transform: park, opacity: 1 },
  );
  return bart.animate(frames, { duration: 4450, easing: 'linear' });
}

export function runPrank(
  scene: HTMLElement,
  board: HTMLElement,
  round: number,
  manual: boolean,
  copy: Copy,
  onBeat: (winner: 0 | 1, clip: string) => void,
  target?: SVGSVGElement,
) {
  const where = locations(round, board, manual, target);
  if (!where) return null;
  const surface = where.svg?.closest('figure') ?? where.svg?.closest('[data-slot="card"]');
  const gutter =
    chartTicket(surface)?.querySelector<HTMLElement>('.sp-replay-gutter') ??
    (where.home ? board.querySelector<HTMLElement>('.sp-detention-stage') : null) ??
    scene;
  scene = gutter;
  const width = gutter.clientWidth;
  if (!width) return null;
  const size = innerWidth < 520 ? 43 : 57;
  const near = spot(width * 0.12, 84),
    far = spot(width * 0.86, 84);
  const source = where.svg?.getBoundingClientRect();
  const fraction = source ? clamp((where.asset.x - source.x) / source.width, 0.18, 0.8) : 0.52;
  const L = near,
    R = far,
    P = spot(width * fraction, 82),
    A = spot(24, 85);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const gag = round % beats.length;
  const offset = innerWidth < 520 ? 28 : 55;
  // Both landings are inside the clipped replay gutter.
  const N = P;
  const Q = spot(
    clamp(N.x + (N.x > innerWidth * 0.57 ? -offset : offset), 30, innerWidth - 30),
    N.y,
  );
  const actor = (key: string) => {
    const el = document.createElement('img');
    el.src = `${ART}${key}.webp`;
    el.alt = '';
    el.draggable = false;
    el.className = 'simpsons-actor';
    scene.append(el);
    return el;
  };
  const animations: Animation[] = [];
  const bart = actor([0, 1, 2, 3, 5].includes(gag) ? 'bart-ollie' : 'bart-board');
  const lisa = actor(gag < 2 ? 'lisa-sax' : 'lisa');
  // Each entrance is a jump between concrete ledges with a mid-air apex, not a random screen bounce.
  const bExit = gag === 1 || gag === 2 || gag === 3 ? move(L, -45, -33) : L;
  const landing = N;
  const recoil =
    gag === 1
      ? move(landing, -offset * 2, -size * 0.8)
      : gag === 3
        ? move(landing, offset, -size * 0.2)
        : landing;
  const bFrames = [
    f(0, A, -12, 0),
    f(0.08, L, 0),
    f(0.23, mid(L, landing, 0.5, size * 0.9), -18),
    f(0.38, landing, gag === 0 ? -7 : 0),
    f(0.5, recoil, gag === 1 ? -90 : gag === 3 ? 45 : -4),
    f(0.64, mid(recoil, bExit, 0.52, size * 0.8), gag === 1 ? -130 : -15),
    f(0.79, bExit, 5),
    f(0.91, bExit, 0),
    f(1, move(bExit, -30, -18), -9, 0),
  ];
  const lReact = [0, 5, 6].includes(gag) ? move(Q, offset * 0.4, -size * 0.62) : Q;
  const lFrames = [
    f(0, move(R, 16, 6), 9, 0),
    f(0.08, R, 0),
    f(0.18, R, 0),
    f(0.29, mid(R, Q, 0.5, size), 11),
    f(0.4, Q, 0),
    f(0.52, lReact, gag === 5 ? 22 : gag === 0 ? -25 : -6),
    f(0.68, mid(lReact, R, 0.5, size * 0.7), 9),
    f(0.79, R, 0),
    f(0.91, R, 0),
    f(1, move(R, 27, -13), 6, 0),
  ];
  animations.push(rest(bart, bFrames, size, size), rest(lisa, lFrames, size, size));
  const prop =
    gag === 0
      ? actor('sax-prop')
      : gag === 2 || gag === 5
        ? actor('donut')
        : gag === 6
          ? actor('nelson')
          : document.createElement('span');
  if (!prop.isConnected) {
    prop.className = `simpsons-prop simpsons-prop-${gag}`;
    prop.textContent = gag === 4 ? copy.badUnits : copy.props[gag];
    scene.append(prop);
  }
  const hand = move(Q, 0, -size * 0.45);
  const flick = move(N, 0, -size * 0.43);
  const propFrames =
    gag === 2
      ? [
          f(0, P, 0, 0),
          f(0.29, P, 0, 0),
          f(0.38, P),
          f(0.47, mid(P, hand, 0.58, 40), 120),
          f(0.53, hand, 230),
          f(0.58, mid(hand, flick, 0.48, 38), 280),
          f(0.65, flick, 360),
          f(0.76, P, 390),
          f(0.8, P, 400, 0),
          f(1, P, 400, 0),
        ]
      : gag === 1
        ? [
            f(0, hand, 0, 0),
            f(0.38, hand, 0, 0, 0.4),
            f(0.43, hand, -9, 1, 0.8),
            f(0.5, mid(hand, recoil, 0.5, 16), -17, 1, 1.25),
            f(0.62, recoil, -24, 0, 1.65),
            f(1, recoil, 0, 0),
          ]
        : gag === 6
          ? [
              f(0, P, 0, 0),
              f(0.36, move(P, 0, 18), 0, 0),
              f(0.43, P, -6, 1),
              f(0.6, P),
              f(0.76, move(P, 0, 18), 8, 0),
              f(1, P, 0, 0),
            ]
          : [
              f(0, hand, 0, 0),
              f(0.36, gag === 5 ? move(N, 0, -size) : hand, 0, 0),
              f(0.41, gag === 5 ? move(N, 0, -size) : hand, -8),
              f(
                0.53,
                gag === 0 ? move(hand, offset, -size * 0.7) : gag === 5 ? Q : flick,
                gag === 0 ? 150 : 8,
              ),
              f(
                0.66,
                gag === 0 ? move(hand, offset * 1.5, 12) : gag === 5 ? move(Q, 9, 4) : flick,
                gag === 0 ? 240 : -8,
              ),
              f(0.74, P, 0, 0),
              f(1, P, 0, 0),
            ];
  const propSize = gag === 6 ? size * 0.87 : gag === 4 ? 63 : 31;
  animations.push(rest(prop, propFrames, propSize, gag === 4 ? 23 : propSize));
  const caption = document.createElement('span');
  caption.className = 'simpsons-punch';
  caption.textContent = copy.gags[gag];
  scene.append(caption);
  const bubbleWidth = innerWidth < 520 ? 111 : 150;
  const bubble = spot(
    clamp(N.x, bubbleWidth / 2 + 8, innerWidth - bubbleWidth / 2 - 8),
    clamp(N.y - size - 12, 100, innerHeight - 65),
  );
  animations.push(
    rest(
      caption,
      [
        f(0, bubble, -4, 0, 0.8),
        f(0.36, bubble, -4, 0, 0.8),
        f(0.4, bubble, -3, 1, 1.08),
        f(0.45, bubble, -3),
        f(0.71, bubble, -3),
        f(0.77, bubble, -3, 0),
        f(1, bubble, 0, 0),
      ],
      bubbleWidth,
      29,
    ),
  );
  const strike = window.setTimeout(() => {
    if (gag === 0) lisa.src = `${ART}lisa.webp`;
    if (gag === 3) bart.src = `${ART}bart-board.webp`;
    onBeat(beats[gag].winner, beats[gag].clip);
  }, 1450);
  const correction =
    gag === 4
      ? window.setTimeout(() => {
          prop.textContent = copy.props[gag];
        }, 1900)
      : 0;
  const cleanup = () => {
    window.clearTimeout(strike);
    window.clearTimeout(correction);
    animations.forEach((a) => a.cancel());
    [bart, lisa, prop, caption].forEach((el) => el.remove());
  };
  return { cleanup, duration: 3650 };
}
