/**
 * Round-end and pin moments read from the settled chart: the MVP star on the leader, the ninja
 * defuse, the Olofpass burning defuse, the StatTrak pin counter and the clutch 1vX badge. Each one
 * prints numbers recomputed from the points drawn now and draws only inside the plot. Nothing here
 * takes the pointer.
 */
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { playClip } from './csgo-audio';
import { callName, pushKill } from './csgo-feed';
import { htmlEl } from './csgo-dom';
import { splitFront } from './csgo-fans';
import { caption, clearMoments, displayName, stand } from './csgo-moments';
import {
  axisText,
  chartState,
  labelsOf,
  lowerBetter,
  num,
  plotBox,
  type Seat,
  shownBox,
  zh,
} from './csgo-geo';

const STAR = '/decorative/csgo/mvp-star.svg';
const C4_ICON = '/decorative/csgo/c4-planted.svg';
const KIT_ICON = '/decorative/csgo/defuse-kit.svg';
const MOLOTOV_ICON = '/decorative/csgo/molotov-icon.svg';

/** The chart's own number format (the stock axis formatter), so 13370021 reads 13.4M. */
export function figure(value: number): string {
  return formatHoverValue(value);
}

/** The unit in the y label's last brackets, "tok/$" for "Total Tokens per $1 TCO (tok/$)", or nothing. */
export function yUnit(svg: SVGSVGElement): string {
  const label = axisText(svg, '.y-axis-label');
  const match = /[(（](?<unit>[^()（）]+)[)）]\s*$/.exec(label);
  return match?.groups?.unit?.trim() ?? '';
}

/** Nudges a piece fully inside the plot, so nothing of the play is drawn over the axes. */
export function keep(svg: SVGSVGElement, host: HTMLElement, node: HTMLElement) {
  const area = shownBox(svg);
  if (!area) return;
  const r = node.getBoundingClientRect();
  const dx =
    r.left < area.left ? area.left - r.left : r.right > area.right ? area.right - r.right : 0;
  const dy =
    r.top < area.top ? area.top - r.top : r.bottom > area.bottom ? area.bottom - r.bottom : 0;
  if (dx !== 0) node.style.left = `${Math.round(Number.parseFloat(node.style.left) + dx)}px`;
  if (dy !== 0) node.style.top = `${Math.round(Number.parseFloat(node.style.top) + dy)}px`;
}

/** Re-seats a stood cut-out at a larger size with its feet on the point, `lean` px to one side. */
export function grow(
  host: HTMLElement,
  fig: HTMLElement,
  at: { x: number; y: number },
  size: { w: number; h: number },
  lean: number,
) {
  const box = host.getBoundingClientRect();
  fig.style.width = `${size.w}px`;
  fig.style.height = `${size.h}px`;
  fig.style.left = `${Math.round(at.x - box.left - size.w / 2 + lean)}px`;
  fig.style.top = `${Math.round(at.y - box.top - size.h)}px`;
}

/** A sourced icon or a cut-out laid on the plot as a moment figure; it never takes the pointer. */
export function piece(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  src: string,
  testid: string,
  at: { x: number; y: number },
  size: { w: number; h: number },
  /** False when the caller seats a whole group inside the plot itself. */
  fit = true,
): HTMLElement {
  const box = host.getBoundingClientRect();
  const wrap = document.createElement('div');
  wrap.className = `csgo-moment-fig csgo-moment-icon no-export ${testid}`;
  wrap.dataset.testid = testid;
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.width = `${size.w}px`;
  wrap.style.height = `${size.h}px`;
  wrap.style.left = `${Math.round(at.x - box.left)}px`;
  wrap.style.top = `${Math.round(at.y - box.top)}px`;
  wrap.replaceChildren(
    htmlEl('img', { src, width: size.w, height: size.h, alt: '', draggable: 'false' }),
  );
  layer.append(wrap);
  if (fit) keep(svg, host, wrap);
  return wrap;
}

/* ---------- StatTrak: how many times this series has been pinned ---------- */

const pins = new Map<string, number>();

/** One more pin on this series; the count lives as long as the page. */
export function bumpStatTrak(series: string): number {
  const next = (pins.get(series) ?? 0) + 1;
  pins.set(series, next);
  return next;
}

export function statTrakOf(seat: Seat): string {
  const hw = (seat.datum as { hwKey?: unknown } | undefined)?.hwKey;
  return typeof hw === 'string' && hw ? hw : (seat.hw ?? seat.name);
}

export function resetStatTrak() {
  pins.clear();
}

/* ---------- MVP star on the leader at round end ---------- */

export interface Mvp {
  name: string;
  value: number;
  label: string;
}

/**
 * The round's MVP is the series leader on the y axis among the points plotted now. The star is the
 * Valve MVP star, painted above that point; the caption prints the point's own y value.
 */
export function mvpStar(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  seats: Seat[],
): Mvp | null {
  const low = lowerBetter(axisText(svg, '.y-axis-label'));
  let lead: Seat | null = null;
  let value: number | null = null;
  for (const seat of seats) {
    const y = seat.fake ? null : num(seat.datum?.y);
    if (y !== null && (value === null || (low ? y < value : y > value))) {
      lead = seat;
      value = y;
    }
  }
  if (!lead || value === null) return null;
  // A play still on the chart keeps it; the star would wipe it.
  if (Date.now() < chartState.holdUntil) return null;
  clearMoments(layer);
  const box = host.getBoundingClientRect();
  const label = axisText(svg, '.y-axis-label');
  const unit = yUnit(svg);
  const text = `${figure(value)}${unit ? ` ${unit}` : ''}`;
  // A player card anchored to the leader's point: the CT's portrait, the Valve MVP star and the point's own value.
  const wrap = document.createElement('div');
  wrap.className = 'csgo-mvp csgo-moment-fig no-export';
  wrap.dataset.testid = 'csgo-mvp';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.dataset.value = String(value);
  const portrait = layer.querySelector('[data-chart-cast="ct"] img');
  const face =
    portrait instanceof HTMLImageElement && portrait.src
      ? [htmlEl('img', { class: 'csgo-mvp-face', src: portrait.src, alt: '', draggable: 'false' })]
      : [];
  wrap.replaceChildren(
    ...face,
    htmlEl('img', {
      class: 'csgo-mvp-star',
      src: STAR,
      width: 34,
      height: 34,
      alt: '',
      draggable: 'false',
      'data-testid': 'csgo-mvp-star',
    }),
    htmlEl('b', { class: 'csgo-mvp-value' }, figure(value)),
  );
  layer.append(wrap);
  const cardW = wrap.offsetWidth;
  const cardH = wrap.offsetHeight;
  wrap.style.left = `${Math.round(lead.clientX - box.left - cardW / 2)}px`;
  wrap.style.top = `${Math.round(lead.clientY - box.top - cardH - 14)}px`;
  keep(svg, host, wrap);
  const name = displayName(lead);
  const tag = caption(
    layer,
    host,
    svg,
    { x: lead.clientX, y: lead.clientY },
    zh()
      ? [`本回合最佳 · ${name} · ${text}`, `本回合最佳 · ${text}`]
      : [`MVP · ${name} · ${text}`, `MVP · ${text}`],
    'csgo-mvp-tag csgo-wrap',
  );
  tag.dataset.testid = 'csgo-mvp-tag';
  tag.dataset.value = String(value);
  pushKill(
    zh() ? `${callName(lead.name)} [本回合最佳] ${text}` : `${callName(lead.name)} [MVP] ${text}`,
  );
  tag.dataset.text = text;
  window.setTimeout(() => {
    wrap.remove();
    tag.remove();
  }, 4200);
  return { name: lead.name, value, label };
}

/* ---------- ninja defuse and Olofpass burning defuse ---------- */

export interface DefuseRead {
  /** Seconds left on the fuse at the click. */
  left: number;
  /** Dominated points burning right now, or 0 when no molotov is lit. */
  burning: number;
}

/** Points burning now: the flames the live Molotov block holds, recounted. */
export function burningNow(host: HTMLElement): number {
  const burn = host.querySelector(':scope > .csgo-behind > .csgo-burn');
  return burn ? burn.querySelectorAll(':scope > i').length : 0;
}

/** Where the play happens: the plot side with room for the pieces beside the planted point. */
function sideOf(svg: SVGSVGElement, x: number): 1 | -1 {
  const area = plotBox(svg);
  return !area || x + 96 < area.right ? 1 : -1;
}

function hit(
  a: ReturnType<typeof rect>,
  b: { left: number; top: number; right: number; bottom: number },
) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

function rect(x: number, y: number, w: number, h: number) {
  return { left: x, top: y, right: x + w, bottom: y + h };
}

/**
 * The defuse itself, drawn on the pinned point: the CT crouched beside the planted C4 with the kit
 * icon, and for the Olofpass the molotov icon and flames around him. Everything is laid down in one
 * frame and never moves again.
 */
function defuseScene(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  at: { x: number; y: number },
  burning: boolean,
  left: number,
): HTMLElement[] {
  const side = sideOf(svg, at.x);
  const made: HTMLElement[] = [];
  const phone = window.matchMedia('(max-width: 700px)').matches;
  const body = phone ? { w: 38, h: 76 } : { w: 54, h: 108 };
  const c4 = phone ? 36 : 48;
  const kit = phone ? { w: 30, h: 35 } : { w: 40, h: 47 };
  // The C4's own timer, read from the fuse at the click; measured first, so the pieces can be laid out as one group.
  const timer = document.createElement('div');
  timer.className = 'csgo-moment-fig csgo-scene-timer no-export';
  timer.dataset.testid = 'csgo-scene-timer';
  timer.setAttribute('aria-hidden', 'true');
  timer.textContent = left.toFixed(2);
  layer.append(timer);
  const tw = timer.offsetWidth;
  const th = timer.offsetHeight;
  // The play is one group: the CT, the C4, the kit and the timer keep their places against each other, and the whole
  // group is seated where it sits inside the plot, clear of the line labels and of the riders.
  const area = shownBox(svg);
  const labels = labelsOf(svg);
  const riders = [
    ...layer.querySelectorAll('.csgo-actor:not([data-chart-cast="c4"]), .csgo-moment-fig'),
  ]
    .filter((node) => node !== timer)
    .map((node) => node.getBoundingClientRect())
    .filter((r) => r.width > 4 && r.height > 4);
  interface Spot {
    s: 1 | -1;
    bombX: number;
    timerAt: { x: number; y: number };
    dx: number;
    dy: number;
    cost: number;
  }
  let best: Spot | null = null;
  for (const s of [side, side === 1 ? -1 : 1] as const) {
    const bombX = s > 0 ? at.x + 2 : at.x - c4 - 2;
    const ct = rect(
      at.x - body.w / 2 - s * Math.round(body.w * 0.6),
      at.y - body.h,
      body.w,
      body.h,
    );
    const bomb = rect(bombX, at.y - c4, c4, c4);
    const kitR = rect(bombX + 3, at.y - c4 - kit.h - 4, kit.w, kit.h);
    const spots = [
      { x: bombX + (s > 0 ? c4 + 4 : -tw - 4), y: at.y - c4 + 4 },
      { x: bombX + (c4 - tw) / 2, y: at.y + 4 },
      { x: bombX + 3 + (kit.w - tw) / 2, y: kitR.top - th - 3 },
    ];
    for (const [index, spot] of spots.entries()) {
      const tr = rect(spot.x, spot.y, tw, th);
      const parts = [ct, bomb, kitR, tr];
      const union = {
        left: Math.min(...parts.map((r) => r.left)),
        top: Math.min(...parts.map((r) => r.top)),
        right: Math.max(...parts.map((r) => r.right)),
        bottom: Math.max(...parts.map((r) => r.bottom)),
      };
      let dx = 0;
      let dy = 0;
      if (area) {
        dx =
          union.left < area.left
            ? area.left - union.left
            : union.right > area.right
              ? area.right - union.right
              : 0;
        dy =
          union.top < area.top
            ? area.top - union.top
            : union.bottom > area.bottom
              ? area.bottom - union.bottom
              : 0;
      }
      const moved = parts.map((r) =>
        rect(r.left + dx, r.top + dy, r.right - r.left, r.bottom - r.top),
      );
      let cost = (Math.abs(dx) + Math.abs(dy)) * 4 + index * 30 + (s === side ? 0 : 60);
      for (const label of labels) for (const r of moved) cost += hit(r, label) * 6;
      for (const rider of riders) for (const r of moved) cost += hit(r, rider) * 3;
      if (best === null || cost < best.cost)
        best = { s, bombX, timerAt: { x: spot.x, y: spot.y }, dx, dy, cost };
    }
  }
  const pick: Spot = best ?? {
    s: side,
    bombX: side > 0 ? at.x + 2 : at.x - c4 - 2,
    timerAt: { x: at.x, y: at.y },
    dx: 0,
    dy: 0,
    cost: 0,
  };
  const frame = host.getBoundingClientRect();
  const move = { x: at.x + pick.dx, y: at.y + pick.dy };
  const ct = stand(layer, host, 'ct', at, 'csgo-defuser');
  if (ct) {
    ct.dataset.testid = 'csgo-defuser';
    grow(host, ct, move, body, -pick.s * Math.round(body.w * 0.6));
    made.push(ct);
  }
  const bombX = pick.bombX + pick.dx;
  const bomb = piece(
    layer,
    host,
    svg,
    C4_ICON,
    'csgo-scene-c4',
    { x: bombX, y: move.y - c4 },
    { w: c4, h: c4 },
    false,
  );
  made.push(
    bomb,
    piece(
      layer,
      host,
      svg,
      KIT_ICON,
      'csgo-scene-kit',
      { x: bombX + 3, y: move.y - c4 - kit.h - 4 },
      kit,
      false,
    ),
  );
  timer.style.left = `${Math.round(pick.timerAt.x + pick.dx - frame.left)}px`;
  timer.style.top = `${Math.round(pick.timerAt.y + pick.dy - frame.top)}px`;
  made.push(timer);
  const side2 = pick.s;
  if (!burning) return made;
  // The fire stays lit for the whole play, so the points counted on the plate are burning while it is read.
  const fire = host.querySelector<HTMLElement>(':scope > .csgo-behind > .csgo-burn');
  if (fire) {
    fire.dataset.hold = '1';
    fire.style.animation = 'none';
    window.setTimeout(() => fire.remove(), SCENE_HOLD + SCENE_LIFE);
  }
  const box = host.getBoundingClientRect();
  const cx = move.x - box.left - side2 * 4;
  const cy = move.y - box.top - 34;
  for (let i = 0; i < 6; i += 1) {
    const flame = document.createElement('i');
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    flame.className = 'csgo-moment-flame no-export';
    flame.dataset.testid = 'csgo-scene-flame';
    flame.setAttribute('aria-hidden', 'true');
    flame.style.left = `${Math.round(cx + Math.cos(angle) * 48)}px`;
    flame.style.top = `${Math.round(cy + Math.sin(angle) * 40)}px`;
    flame.style.animationDelay = `${(i % 3) * 70}ms`;
    layer.append(flame);
    made.push(flame);
  }
  made.push(
    piece(
      layer,
      host,
      svg,
      MOLOTOV_ICON,
      'csgo-scene-molotov',
      { x: side2 > 0 ? move.x - 84 : move.x + 54, y: move.y - 74 },
      { w: 28, h: 48 },
    ),
  );
  return made;
}

/** How long the play stays on the chart on its own before the plate names it. */
export const SCENE_HOLD = 1100;
export const SCENE_LIFE = 4200;

/** True when a play was drawn, so the round-end star waits for the plate to finish. */
export function defuseMoment(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  at: { x: number; y: number },
  read: DefuseRead,
  name: string,
): boolean {
  const secs = read.left.toFixed(2);
  // The fuse's last beat prints 0.00: the click that lands in it defuses with nothing left.
  const zero = secs === '0.00';
  const ninja = read.left > 0 && read.left < 1;
  const burning = read.burning > 0;
  if (!zero && !ninja && !burning) return false;
  const cn = zh();
  const lead = zero
    ? cn
      ? '0.00 秒拆弹'
      : 'DEFUSE WITH 0.00'
    : burning
      ? cn
        ? `OLOFPASS · ${ninja ? '忍者' : ''}火中拆弹`
        : `OLOFPASS · ${ninja ? 'NINJA ' : ''}BURNING DEFUSE`
      : cn
        ? '忍者拆弹'
        : 'NINJA DEFUSE';
  const fire = burning
    ? cn
      ? `${read.burning} 个点在燃烧`
      : `${read.burning} points burning`
    : '';
  const left = cn ? `剩 ${secs}秒` : `${secs}s left`;
  const scene = defuseScene(layer, host, svg, at, burning, read.left);
  const first = scene[0];
  window.setTimeout(() => {
    // A newer pin or moment cleared the scene: nothing left to name.
    if (!first?.isConnected) return;
    const tag = caption(
      layer,
      host,
      svg,
      at,
      zero && !burning
        ? [`${lead} · ${name}`, lead]
        : [
            [lead, fire, left].filter(Boolean).join(' · '),
            [lead, burning ? fire : left].join(' · '),
            lead,
          ],
      `csgo-wrap ${burning ? 'csgo-olof-tag' : ''} ${ninja || zero ? 'csgo-ninja-tag' : ''} ${zero ? 'csgo-zero-tag' : ''}`
        .replaceAll(/\s+/g, ' ')
        .trim(),
      true,
    );
    tag.dataset.testid = zero ? 'csgo-zero-tag' : burning ? 'csgo-olof-tag' : 'csgo-ninja-tag';
    tag.dataset.zero = zero ? '1' : '0';
    tag.dataset.left = secs;
    tag.dataset.burning = String(read.burning);
    tag.dataset.ninja = ninja ? '1' : '0';
    pushKill(
      `${name} [${lead}] ${zero && !burning ? secs : [fire, left].filter(Boolean).join(' · ')}`,
    );
    if (ninja || zero) playClip('nice');
    window.setTimeout(() => {
      tag.remove();
      for (const node of scene) node.remove();
    }, SCENE_LIFE);
  }, SCENE_HOLD);
  return true;
}

/* ---------- clutch 1vX ---------- */

let clutchKey = '';

/**
 * One series alone on the frontier, across at least three frontier points, while others are plotted:
 * a clutch 1vX where X is the number of other series on the chart. Counts come from the points
 * visible now.
 */
export function clutchOf(
  seats: Seat[],
  svg: SVGSVGElement,
): { seat: Seat; others: number; held: number; key: string; line: Seat[] } | null {
  const real = seats.filter((seat) => !seat.fake);
  const series = new Set(real.map(statTrakOf));
  if (series.size < 2) return null;
  const xLow = lowerBetter(axisText(svg, '.x-axis-label'));
  const yLow = lowerBetter(axisText(svg, '.y-axis-label'));
  const { front } = splitFront(real, xLow, yLow);
  if (front.length < 3) return null;
  const owners = new Set(front.map((dot) => statTrakOf(dot.seat)));
  if (owners.size !== 1) return null;
  const line = front.map((dot) => dot.seat).toSorted((a, b) => a.clientX - b.clientX);
  const mid = line[Math.floor(line.length / 2)]!;
  const key = `${[...owners][0]}|${front.length}|${series.size}`;
  return { seat: mid, others: series.size - 1, held: front.length, key, line };
}

export function clutchBadge(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  seats: Seat[],
): boolean {
  const found = clutchOf(seats, svg);
  if (!found) {
    clutchKey = '';
    return false;
  }
  if (found.key === clutchKey) return false;
  clutchKey = found.key;
  clearMoments(layer);
  const name = displayName(found.seat);
  const box = host.getBoundingClientRect();
  // The five (or more) frontier points are ringed; the last CT and the last T stand at the two ends of the line, leaning at each other.
  const made: HTMLElement[] = [];
  for (const seat of found.line) {
    const ring = document.createElement('i');
    ring.className = 'csgo-moment-ring no-export';
    ring.dataset.testid = 'csgo-clutch-ring';
    ring.setAttribute('aria-hidden', 'true');
    ring.style.left = `${Math.round(seat.clientX - box.left)}px`;
    ring.style.top = `${Math.round(seat.clientY - box.top)}px`;
    layer.append(ring);
    made.push(ring);
  }
  const first = found.line[0]!;
  const last = found.line.at(-1)!;
  const head = { x: first.clientX, y: first.clientY };
  const tail = { x: last.clientX, y: last.clientY };
  const ct = stand(layer, host, 'ct', head, 'csgo-duel-ct');
  const tee = stand(layer, host, 't', tail, 'csgo-duel-t');
  if (ct) ct.dataset.testid = 'csgo-duel-ct';
  if (tee) tee.dataset.testid = 'csgo-duel-t';
  if (ct) grow(host, ct, head, { w: 38, h: 76 }, -26);
  if (tee) grow(host, tee, tail, { w: 38, h: 76 }, 26);
  for (const fig of [ct, tee]) {
    if (!fig) continue;
    keep(svg, host, fig);
    made.push(fig);
  }
  const tag = caption(
    layer,
    host,
    svg,
    { x: found.seat.clientX, y: found.seat.clientY },
    zh()
      ? [
          `CLUTCH 1v${found.others} · ${name} 独占前沿 ${found.held} 个点`,
          `CLUTCH 1v${found.others} · ${found.held} 个前沿点`,
          `CLUTCH 1v${found.others}`,
        ]
      : [
          `CLUTCH 1v${found.others} · ${name} holds ${found.held} frontier points`,
          `CLUTCH 1v${found.others} · ${found.held} frontier points`,
          `CLUTCH 1v${found.others}`,
        ],
    'csgo-clutch-tag csgo-wrap',
  );
  tag.dataset.testid = 'csgo-clutch-tag';
  tag.dataset.others = String(found.others);
  tag.dataset.held = String(found.held);
  pushKill(
    zh()
      ? `${callName(found.seat.name)} [CLUTCH] 1v${found.others} · 前沿 ${found.held} 点`
      : `${callName(found.seat.name)} [CLUTCH] 1v${found.others} · ${found.held} frontier points`,
  );
  window.setTimeout(() => {
    tag.remove();
    for (const node of made) node.remove();
  }, SCENE_LIFE);
  return true;
}

export function resetClutch() {
  clutchKey = '';
}
