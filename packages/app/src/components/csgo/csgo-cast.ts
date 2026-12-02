/**
 * On-chart cast. Pointer-transparent. Jobs read chart geometry.
 * Re-seats on a timer and on chart events, not every animation frame.
 */
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { type Piece, htmlEl, literalNodes, svgEl } from './csgo-dom';
import { lastCsgoInput, playClip, playVoice } from './csgo-audio';
import { callName, calm, clearFeed, feed, pushKill, say, short } from './csgo-feed';
import {
  axisText,
  chartSettled,
  chartState,
  groupsOf,
  inView,
  labelsOf,
  lowerBetter,
  num,
  plotBox,
  pointsOf,
  ranked,
  type Seat,
  shownBox,
  zh,
} from './csgo-geo';
import {
  behindLayer,
  burnPlan,
  type Case,
  caseOf,
  chipOf,
  drawFlagRings,
  drawWire,
  econOf,
  fanCopy,
  flaggedSeats,
  kitOf,
  lightBurn,
  readPrices,
  syncBurn,
  wirePartner,
} from './csgo-fans';
import {
  bumpStatTrak,
  burningNow,
  clutchBadge,
  defuseMoment,
  SCENE_HOLD,
  SCENE_LIFE,
  mvpStar,
  resetClutch,
  resetStatTrak,
  statTrakOf,
} from './csgo-extra';
import {
  awpDrop,
  clearMoments,
  retire,
  watchBorn,
  watchStatistic,
  zeusArc,
  zeusOf,
} from './csgo-moments';
import {
  aceMoment,
  blindReset,
  knifeRound,
  mountPlays,
  pinPlay,
  playsBusy,
  resetPlays,
  rememberFullView,
  rushB,
  type Stage,
} from './csgo-plays';
import { CSGO_LINES, emitCsgoLine } from './csgo-radio';
import { type Rail, nearOn, railNear, railsOf, ride, type Placed } from './csgo-rails';
import { addRound, musicOn, readSave, readScore, swapHalf } from './csgo-store';
import { buildField, type Field, type Rect, reserve, seatFor, seatRadar } from './csgo-seats';
import {
  boardOpen,
  clearSetPieces,
  hideBoard,
  noteFocus,
  placeScope,
  placeSites,
  playKillcam,
  showBoard,
  type Site,
  siteOf,
  trackScope,
} from './csgo-setpieces';

const ACTOR = 'csgo-actor';
const LAYER = 'csgo-cast-layer';
const DEFAULT_FUSE = 40000;
/** How long the fuse holds at 0.00 before the blast, in ms. */
const ZERO_HOLD = 1000;

interface Plant {
  name: string;
  key?: string;
  clientX: number;
  clientY: number;
  at: number;
  fuse: number;
  e2el: number | null;
  site: Site;
  /** Median TTFT in seconds when it is under the kit threshold. */
  kit: number | null;
  /** How many times this series has been pinned, StatTrak style; 0 for a point with no series. */
  st: number;
  /** The stock known-issue case this point belongs to, if any. */
  flag: Case | null;
  /** The point has no series name on the chart, so no kill line names it. */
  fake?: boolean;
}

let pointer = { x: -4000, y: -4000 };
let plant: Plant | null = null;
let smoked = new Map<string, Seat[]>();
/** Where the plot was when the remembered points were read, so a scroll in between moves nothing. */
let lastOrigin = { left: 0, top: 0 };
let lastGroups = new Map<string, Seat[]>();
let scopeKey = '';
let scopeSince = 0;
let leaderName = '';
let leaderSeat: Seat | null = null;
let buyHeld = false;
let buyHot = -1;
let buyLatched = false;
let buyDown = 0;
let buyCenter = { x: 0, y: 0 };
let buyNames: string[] = [];
let buyIds: string[] = [];
let nextBeep = 0;
let armedJump = '';
const falls = new WeakMap<SVGSVGElement, { id: string; start: number }>();
let memeSent = false;
let zoomK = 1;
let buyUntil = 0;
let zones: DOMRect[] = [];
let ticks: DOMRect[] = [];
let sweepSoon = 0;
let chartClickAt = 0;
let resetting = false;
let resetFrame = 0;

function takeHtml(node: Element | null): HTMLElement | null {
  return node instanceof HTMLElement ? node : null;
}

function refreshZones(svg: SVGSVGElement) {
  const root = svg.closest('[data-testid="chart-figure"]') ?? document;
  zones = [];
  const nodes = root.querySelectorAll(
    '[data-chart-tooltip], [data-testid="chart-legend"], [data-slot="chart-legend-wrapper"], button, [role="button"], a[href], input, select',
  );
  for (const zone of nodes) {
    if (!(zone instanceof HTMLElement) || zone.closest(`.${LAYER}`)) continue;
    const box = zone.getBoundingClientRect();
    if (box.width < 8 || box.height < 8) continue;
    const style = getComputedStyle(zone);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.2)
      continue;
    zones.push(box);
  }
  ticks = [...svg.querySelectorAll('.x-axis text, .y-axis text, .tick text')]
    .map((node) => node.getBoundingClientRect())
    .filter((box) => box.width > 3 && box.height > 3);
}

function uiHits(left: number, top: number, width: number, height: number): boolean {
  const right = left + width;
  const bottom = top + height;
  return zones.some((box) => {
    const w = Math.min(box.right, right) - Math.max(box.left, left);
    const h = Math.min(box.bottom, bottom) - Math.max(box.top, top);
    return w > 8 && h > 8;
  });
}

function actor(layer: HTMLElement, name: string, build: () => Piece[], skin: string): HTMLElement {
  const found = takeHtml(layer.querySelector(`[data-chart-cast="${name}"]`));
  const node = found ?? document.createElement('div');
  if (!found) {
    node.className = ACTOR;
    node.dataset.chartCast = name;
    node.setAttribute('aria-hidden', 'true');
    layer.append(node);
  }
  // The skin key says when the markup must be rebuilt: figures keep theirs, a pinned point's chip is
  // keyed by everything printed on it, so a new pin never shows the old pin's numbers.
  if (node.dataset.skin !== skin) {
    node.replaceChildren(...build());
    node.dataset.skin = skin;
  }
  return node;
}

function placeActor(node: HTMLElement, x: number, y: number) {
  const next = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  if (node.style.transform !== next) node.style.transform = next;
}

const CHICKEN_ART = `<svg viewBox="0 0 64 48" aria-hidden="true"><ellipse cx="28" cy="28" rx="16" ry="11" fill="#f4f1ea" stroke="#101820" stroke-width="1.4"/><circle cx="42" cy="20" r="8" fill="#f4f1ea" stroke="#101820" stroke-width="1.2"/><path d="M46 12 l4-6 2 6z" fill="#de4b4b"/><path d="M48 20 h8 l-3 3z" fill="#e6bd68"/><circle cx="45" cy="18" r="1.3" fill="#101820"/><path d="M16 34 l-6 8 M22 36 l-2 8 M30 36 l2 8" stroke="#e6bd68" stroke-width="2" fill="none"/></svg>`;

const S1MPLE_ART = `<svg viewBox="0 0 72 88" aria-hidden="true"><path d="M36 16C22 4 8 10 2 24c12-2 22 2 34 12C48 12 58 8 70 24C64 10 50 4 36 16z" fill="#f4f1ea" stroke="#e6bd68" stroke-width="1.6"/><path d="M30 28l8 6-2 16-8 10 5 2 7-12 3 14 6 1-4-16 10 7 2-5-12-9 5-8z" fill="#1c2430" stroke="#f4f7fb" stroke-width="1.4"/><circle cx="34" cy="26" r="4" fill="#101820" stroke="#e6bd68"/><path d="M16 48l40 18" stroke="#7dffb3" stroke-width="3.2" stroke-linecap="round"/><path d="M52 62l10 5-3 3z" fill="#e6bd68"/><path d="M22 14l-8 8M50 14l8 8" stroke="#e6bd68" stroke-width="1.6" fill="none"/></svg>`;

function chickenSvg(): Piece[] {
  return plate(zh() ? '鸡' : 'chicken', 't', literalNodes(CHICKEN_ART));
}

function s1mpleSvg(): Piece[] {
  return plate('s1mple', 'ct', literalNodes(S1MPLE_ART));
}

function plate(name: string, side: string, inner: Piece[]): Piece[] {
  return [
    htmlEl('i', { 'data-n': name }),
    htmlEl('span', { class: 'csgo-nametag', 'data-side': side }, name),
    htmlEl('span', { class: 'csgo-ring', 'data-side': side }),
    ...inner,
  ];
}

function cutout(src: string, name: string, side: string): Piece[] {
  return plate(name, side, [htmlEl('img', { src, alt: '', draggable: 'false' })]);
}

function ensureLayer(svg: SVGSVGElement): HTMLElement | null {
  const host = svg.parentElement;
  if (!host || !document.documentElement.classList.contains('csgo')) return null;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const found = takeHtml(host.querySelector(`:scope > .${LAYER}`));
  if (found) {
    watchBorn(found);
    return found;
  }
  const layer = document.createElement('div');
  layer.className = `${LAYER} no-export`;
  layer.setAttribute('aria-hidden', 'true');
  host.append(layer);
  watchBorn(layer);
  return layer;
}

/** The chart the plays paint on, with its cast layer; null when no chart is drawn. */
function stageNow(): Stage | null {
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  if (!(svg instanceof SVGSVGElement)) return null;
  const layer = ensureLayer(svg);
  const host = svg.parentElement;
  return layer && host ? { svg, layer, host } : null;
}

/* ---------- series memory, smoke ---------- */

function scopeOf(svg: SVGSVGElement): string {
  const params = new URLSearchParams(window.location.search);
  for (const name of ['i_active', 'i_gpus', 'i_best']) params.delete(name);
  return [
    window.location.pathname,
    params.toString(),
    axisText(svg, '.x-axis-label'),
    axisText(svg, '.y-axis-label'),
  ].join('|');
}

function originOf(svg: SVGSVGElement) {
  const box = svg.getBoundingClientRect();
  return { left: box.left, top: box.top };
}

function remember(svg: SVGSVGElement, seats: Seat[]) {
  const key = scopeOf(svg);
  const next = groupsOf(seats);
  if (key !== scopeKey) {
    scopeKey = key;
    scopeSince = Date.now();
    smoked = new Map();
    lastGroups = next;
    lastOrigin = originOf(svg);
    leaderName = '';
    leaderSeat = null;
    return;
  }
  if (Date.now() - scopeSince > 1800 && zoomK < 1.03) {
    for (const [id, list] of lastGroups) {
      if (!next.has(id) && !smoked.has(id) && list.length > 0) {
        // The points were read earlier: carry them to where the plot is now if the page scrolled since.
        const now = originOf(svg);
        const dx = now.left - lastOrigin.left;
        const dy = now.top - lastOrigin.top;
        smoked.set(
          id,
          list.map((seat) => ({ ...seat, clientX: seat.clientX + dx, clientY: seat.clientY + dy })),
        );
      }
    }
  }
  for (const id of smoked.keys()) if (next.has(id)) smoked.delete(id);
  if (seats.length > 0) {
    lastGroups = next;
    lastOrigin = originOf(svg);
  }
}

function puffSpots(list: Seat[], cap: number): { x: number; y: number }[] {
  const sorted = [...list].sort((a, b) => a.clientX - b.clientX);
  const spots: { x: number; y: number }[] = [];
  for (const [index, seat] of sorted.entries()) {
    spots.push({ x: seat.clientX, y: seat.clientY });
    const after = sorted[index + 1];
    if (after)
      spots.push({ x: (seat.clientX + after.clientX) / 2, y: (seat.clientY + after.clientY) / 2 });
  }
  if (spots.length <= cap) return spots;
  const thin: typeof spots = [];
  for (let i = 0; i < cap; i += 1)
    thin.push(spots[Math.round((i * (spots.length - 1)) / (cap - 1))]!);
  return thin;
}

function placeSmoke(_layer: HTMLElement, host: HTMLElement) {
  const layer = behindLayer(host);
  const box = host.getBoundingClientRect();
  const plot = host.querySelector('[data-testid="d3-chart-svg"]');
  const area = plot instanceof SVGSVGElement ? plotBox(plot) : null;
  const edges = area
    ? {
        t: Math.max(0, Math.round(area.top - box.top)),
        r: Math.max(0, Math.round(box.right - area.right)),
        b: Math.max(0, Math.round(box.bottom - area.bottom)),
        l: Math.max(0, Math.round(area.left - box.left)),
      }
    : null;
  // The plot's edges feather the smoke out: no straight cut at an axis, and nothing past the plot.
  const feather = (node: HTMLElement) => {
    if (!edges) return;
    for (const [key, value] of Object.entries(edges)) {
      const name = `--sm-${key}`;
      if (node.style.getPropertyValue(name) !== `${value}px`)
        node.style.setProperty(name, `${value}px`);
    }
  };
  for (const node of layer.querySelectorAll('.csgo-smoke')) {
    if (node instanceof HTMLElement) feather(node);
  }
  for (const node of layer.querySelectorAll('.csgo-smoke')) {
    if (!(node instanceof HTMLElement) || node.dataset.leave === '1') continue;
    if (smoked.has(node.dataset.for ?? '')) continue;
    node.dataset.leave = '1';
    window.setTimeout(() => node.remove(), 340);
  }
  if (smoked.size === 0) return;
  // Puffs scale with the plot: a narrow plot gets small, fewer puffs so the lines stay readable through the smoke.
  const plotW = area ? area.right - area.left : 600;
  const plotH = area ? area.bottom - area.top : 400;
  const puffW = Math.round(Math.max(44, Math.min(120, plotW * 0.17)));
  const puffH = Math.round(puffW * 0.77);
  const narrow = plotW < 520;
  const byArea = Math.max(4, Math.floor((plotW * plotH * 0.5) / (puffW * puffH)));
  const base = Math.max(4, Math.floor(24 / smoked.size));
  const cap = narrow ? Math.min(byArea, base) : base;
  for (const [id, list] of smoked) {
    const live = [...layer.querySelectorAll('.csgo-smoke')].find(
      (node) =>
        node instanceof HTMLElement && node.dataset.for === id && node.dataset.leave !== '1',
    );
    if (live) continue;
    const smoke = document.createElement('div');
    smoke.className = 'csgo-smoke';
    smoke.dataset.testid = 'csgo-smoke';
    smoke.dataset.for = id;
    smoke.dataset.bloom = '1';
    smoke.dataset.narrow = narrow ? '1' : '0';
    smoke.style.setProperty('--puff-w', `${puffW}px`);
    smoke.style.setProperty('--puff-h', `${puffH}px`);
    feather(smoke);
    smoke.setAttribute('aria-hidden', 'true');
    smoke.replaceChildren(
      ...puffSpots(list, cap).map((spot, index) =>
        htmlEl('i', {
          style: `left:${Math.round(spot.x - box.left)}px;top:${Math.round(spot.y - box.top)}px;animation-delay:${(index % 5) * 90}ms`,
        }),
      ),
    );
    layer.append(smoke);
    say('smoke', 'vosmoke');
    emitCsgoLine('smoke');
    playClip('click');
  }
}

function leadGap(seats: Seat[]): number {
  const order = ranked(seats);
  if (order.length < 2) return 0.15;
  const gap = order[1]!.clientY - order[0]!.clientY;
  return Math.max(0, Math.min(1, gap / 180));
}

function noteLead(layer: HTMLElement, host: HTMLElement, seats: Seat[]) {
  const order = ranked(seats);
  const next = order[0];
  if (!next || next.fake) return;
  const steady = Date.now() - scopeSince > 2500;
  const identity = next.hw ?? `${next.color}|${next.name}`;
  if (leaderName && identity !== leaderName && leaderSeat && steady) {
    // The old leader is looked up again on the current scale: if the axes were rescaled it has moved
    // or left the plot, and the stale position would aim the tracer at nothing.
    const stale = leaderSeat;
    const again = seats.find((seat) => (seat.hw ?? `${seat.color}|${seat.name}`) === leaderName);
    playKillcam(layer, host, next, again ?? stale, next.name, stale.name, again !== undefined);
  }
  leaderName = identity;
  leaderSeat = next;
}

/* ---------- fuse, C4, blast ---------- */

function fuseOf(seat: Seat): number {
  const e2el = num(seat.datum?.median_e2el);
  return e2el !== null && e2el > 0
    ? Math.round(Math.max(4, Math.min(90, e2el)) * 1000)
    : DEFAULT_FUSE;
}

function blast(layer: HTMLElement, host: HTMLElement, clientX: number, clientY: number) {
  const box = host.getBoundingClientRect();
  const node = document.createElement('div');
  node.className = 'csgo-blast';
  node.dataset.testid = 'csgo-blast';
  node.setAttribute('aria-hidden', 'true');
  node.style.transform = `translate(${Math.round(clientX - box.left)}px, ${Math.round(clientY - box.top)}px)`;
  const sparks = Array.from({ length: 10 }, (_, index) =>
    htmlEl('b', {
      style: `--a:${index * 36 + (index % 2) * 11}deg;--d:${70 + (index % 3) * 26}px`,
    }),
  );
  node.replaceChildren(
    htmlEl('i', { class: 'csgo-blast-core' }),
    htmlEl('i', { class: 'csgo-blast-ring' }),
    htmlEl('i', { class: 'csgo-blast-rays' }),
    ...sparks,
    htmlEl('i', { class: 'csgo-blast-scorch' }),
  );
  layer.append(node);
  window.setTimeout(() => node.remove(), 6500);
}

const DECOR = '/decorative/csgo/';
const TAG_W = 98;
const ST_W = 38;
const TAG_H = 20;
const NOTE_W = 82;

/** Picks a side of the pinned point where the C4 tag covers no series label, control, tick or other marker. */
function bombTag(
  svg: SVGSVGElement,
  seats: Seat[],
  x: number,
  y: number,
  kit = 0,
  flag = 0,
  stat = 0,
  measured = 0,
): string {
  const labels = labelsOf(svg);
  const edge = plotBox(svg);
  // A play's figures and plates stay readable: the chip takes a side that does not cover them.
  const playPieces = [
    ...(svg.parentElement?.querySelectorAll('.csgo-moment-fig, .csgo-moment-tag') ?? []),
  ]
    .map((node) => node.getBoundingClientRect())
    .filter((r) => r.width > 4 && r.height > 4);
  // The chip's own width when it is drawn: the constants are only the guess for the first frame.
  const wide = measured > 20 ? measured : TAG_W + (kit + flag) * NOTE_W + stat * ST_W;
  const spots: [string, number, number][] = [
    ['above', x - wide / 2, y - 30],
    ['below', x - wide / 2, y + 14],
    ['right', x - 2 + 23, y - 9],
    ['left', x - 21 - wide, y - 9],
    ['right-up', x + 21, y - 30],
    ['right-down', x + 21, y + 16],
    ['left-up', x - 21 - wide, y - 30],
    ['left-down', x - 21 - wide, y + 16],
    ['above2', x - wide / 2, y - 54],
    ['below2', x - wide / 2, y + 40],
  ];
  const hit = (box: Rect, left: number, top: number, pad = 0) =>
    Math.min(box.right + pad, left + wide) - Math.max(box.left - pad, left) > 2 &&
    Math.min(box.bottom + pad, top + TAG_H) - Math.max(box.top - pad, top) > 2;
  const cost = (left: number, top: number) => {
    let total = 0;
    // A chip that would cross the plot's left or right edge is the worst place for it.
    if (edge && (left < edge.left + 2 || left + wide > edge.right - 2)) total += 20;
    // Nor may it hang past the plot's top or bottom, where the tick labels and the axis title sit.
    if (edge && (top < edge.top + 2 || top + TAG_H > edge.bottom - 2)) total += 20;
    total += playPieces.filter((box) => hit(box, left, top)).length * 6;
    if (labels.some((box) => hit(box, left, top))) total += 4;
    if (uiHits(left, top, wide, TAG_H)) total += 4;
    if (ticks.some((box) => hit(box, left, top))) total += 4;
    for (const seat of seats) {
      if (Math.abs(seat.clientX - x) < 3 && Math.abs(seat.clientY - y) < 3) continue;
      const box = {
        left: seat.clientX - 6,
        right: seat.clientX + 6,
        top: seat.clientY - 6,
        bottom: seat.clientY + 6,
      };
      if (hit(box, left, top, 2)) total += 1;
    }
    return total;
  };
  let best = spots[0]!;
  let low = Infinity;
  for (const spot of spots) {
    const score = cost(spot[1], spot[2]);
    if (score < low) {
      low = score;
      best = spot;
    }
  }
  return best[0];
}

let casesSeen = new Set<string>();
let casesUntil = 0;
let casesScope = '';

/** A series the stock known-issue list flags comes on screen: the Overwatch case rings its points once. */
function watchCases(layer: HTMLElement, host: HTMLElement, svg: SVGSVGElement, seats: Seat[]) {
  const scope = scopeOf(svg);
  if (scope !== casesScope) {
    casesScope = scope;
    casesSeen = new Set();
    casesUntil = 0;
  }
  const flagged = new Map<string, Case>();
  for (const seat of seats) {
    const flag = caseOf(seat);
    if (flag) flagged.set(`${flag.hwKey}#${flag.num}`, flag);
  }
  for (const [id, flag] of flagged) {
    if (casesSeen.has(id)) continue;
    casesSeen.add(id);
    casesUntil = Date.now() + 4500;
    const hit = flaggedSeats(seats, flag)[0];
    pushKill(fanCopy().owFeed(flag.num, callName(hit?.name ?? flag.hwKey)));
    playClip('click');
  }
  if (plant?.flag) return;
  const live = Date.now() < casesUntil;
  drawFlagRings(
    layer,
    host,
    live ? [...flagged.values()].flatMap((flag) => flaggedSeats(seats, flag)) : [],
  );
}

/** Slides the C4 chip sideways so it lies inside the plot and the screen at every pin. */
/** The line labels and tick words the eye is reading right now: a label that is faded out is not one of them. */
function readingBoxes(svg: SVGSVGElement): DOMRect[] {
  const out: DOMRect[] = [];
  for (const group of svg.querySelectorAll('g.line-label')) {
    let seen = 1;
    for (
      let node: Element | null = group;
      node && node !== document.body;
      node = node.parentElement
    ) {
      const css = getComputedStyle(node);
      if (css.display === 'none' || css.visibility === 'hidden') seen = 0;
      seen *= Number(css.opacity);
    }
    if (seen < 0.3) continue;
    const box = (group.querySelector('.ll-bg') ?? group).getBoundingClientRect();
    if (box.width > 4 && box.height > 4) out.push(box);
  }
  for (const text of svg.querySelectorAll(
    '.x-axis text, .y-axis text, .x-axis-label, .y-axis-label',
  )) {
    const box = text.getBoundingClientRect();
    if (box.width > 2 && box.height > 2) out.push(box);
  }
  return out;
}

function keepChipInside(bomb: HTMLElement, svg: SVGSVGElement) {
  const chip = bomb.querySelector<HTMLElement>('.csgo-c4');
  if (!chip) return;
  const edge = plotBox(svg);
  const shown = Number(chip.dataset.shift ?? 0) || 0;
  const raised = Number(chip.dataset.lift ?? 0) || 0;
  const rect = chip.getBoundingClientRect();
  const natural = rect.left - shown;
  const naturalTop = rect.top - raised;
  const lo = Math.max(2, edge ? edge.left + 2 : 2);
  const hi = Math.min(document.documentElement.clientWidth - 2, edge ? edge.right - 2 : Infinity);
  let next = 0;
  if (rect.width >= hi - lo || natural < lo) next = lo - natural;
  if (natural + rect.width + next > hi && rect.width < hi - lo) next = hi - rect.width - natural;
  next = Math.round(next);
  // The chip also keeps off the line labels and the tick words, and inside the plot's top and bottom.
  const words = readingBoxes(svg);
  const clash = (dx: number, dy: number) => {
    const left = natural + dx;
    const top = naturalTop + dy;
    let cost = 0;
    if (edge && (top < edge.top + 2 || top + rect.height > edge.bottom - 2)) cost += 3;
    if (left < lo - 0.5 || left + rect.width > hi + 0.5) cost += 3;
    for (const box of words)
      if (
        Math.min(box.right, left + rect.width) - Math.max(box.left, left) > 1 &&
        Math.min(box.bottom, top + rect.height) - Math.max(box.top, top) > 1
      )
        cost += 1;
    return cost;
  };
  let lift = raised;
  if (clash(next, raised) > 0) {
    let best = { cost: clash(next, raised), dx: next, dy: raised, dist: Infinity };
    for (const dy of [0, -20, 20, -40, 40, -60, 60, -80, 80, -100, 100]) {
      for (const step of [0, -34, 34, -68, 68, -102, 102]) {
        const dx = next + step;
        const cost = clash(dx, dy);
        const dist = Math.abs(dx - next) + Math.abs(dy) * 1.4;
        if (cost < best.cost || (cost === best.cost && dist < best.dist))
          best = { cost, dx, dy, dist };
      }
    }
    next = best.dx;
    lift = best.dy;
  }
  if (Math.abs(next - shown) >= 1) {
    chip.dataset.shift = String(next);
    chip.style.marginLeft = `${next}px`;
  }
  if (Math.abs(lift - raised) >= 1) {
    chip.dataset.lift = String(lift);
    chip.style.marginTop = `${lift}px`;
  }
}

function placeBomb(layer: HTMLElement, host: HTMLElement, svg: SVGSVGElement, seats: Seat[]) {
  if (!plant) {
    layer.querySelector('[data-chart-cast="c4"]')?.remove();
    layer.querySelector('.csgo-wire')?.remove();
    return;
  }
  // The chip belongs to the pin: once the stock panel and ring are gone (close, Reset, a new filter), it goes too.
  if (
    !plant.fake &&
    Date.now() - plant.at > 900 &&
    // A click on the plot closes the stock panel before the click's own defuse is read: the pin stays for that read.
    Date.now() - chartClickAt > 600 &&
    !document.querySelector('[data-testid="chart-pin-ring"], [data-testid="point-details-panel"]')
  ) {
    plant = null;
    clearMoments(layer);
    layer.querySelector('.csgo-wire')?.remove();
    layer.querySelector('[data-chart-cast="c4"]')?.remove();
    return;
  }
  const tracked = plant.key ? seats.find((seat) => seat.key === plant!.key) : undefined;
  if (tracked) {
    plant.clientX = tracked.clientX;
    plant.clientY = tracked.clientY;
    plant.site = siteOf(svg, tracked.clientX, tracked.clientY);
  }
  const left = plant.fuse - (Date.now() - plant.at);
  const box = host.getBoundingClientRect();
  // The fuse reads 0.00 for a short beat before the bomb goes off: a defuse that lands in it is a defuse with 0.00.
  if (left > -ZERO_HOLD) {
    const words = fanCopy();
    const live = plant;
    const kitText = live.kit === null ? '' : `${words.kit(formatHoverValue(live.kit))}s`;
    const statText = live.st > 0 ? `ST™ ${live.st}` : '';
    const flagText = live.flag === null ? '' : words.owChip(live.flag.num);
    const bomb = actor(
      layer,
      'c4',
      () => [
        htmlEl('span', { class: 'csgo-c4-ring' }),
        htmlEl(
          'span',
          { class: 'csgo-c4' },
          htmlEl('b', { class: 'csgo-led' }),
          htmlEl('img', {
            class: 'csgo-c4-model',
            'data-testid': 'csgo-c4-model',
            src: `${DECOR}c4-planted.svg`,
            width: 24,
            height: 24,
            alt: '',
            draggable: 'false',
          }),
          'C4 ',
          htmlEl('em', { 'data-fuse': '' }),
          live.kit === null
            ? null
            : htmlEl(
                'u',
                { class: 'csgo-kit' },
                htmlEl('img', {
                  class: 'csgo-kit-icon',
                  'data-testid': 'csgo-kit-icon',
                  src: `${DECOR}defuse-kit.svg`,
                  width: 24,
                  height: 24,
                  alt: '',
                  draggable: 'false',
                }),
                kitText,
              ),
          live.st > 0
            ? htmlEl(
                'u',
                { class: 'csgo-st', 'data-testid': 'csgo-st', 'data-count': live.st },
                statText,
              )
            : null,
          live.flag === null ? null : htmlEl('u', { class: 'csgo-ow' }, flagText),
        ),
      ],
      `${live.at}|${live.key ?? live.name}|${kitText}|${statText}|${flagText}`,
    );
    const fuse = bomb.querySelector('[data-fuse]');
    const text = left > 0 ? `${(left / 1000).toFixed(1)}` : '0.00';
    if (fuse && fuse.textContent !== text) fuse.textContent = text;
    bomb.dataset.zero = left > 0 ? '0' : '1';
    bomb.dataset.late = left < 5000 ? '1' : '0';
    bomb.dataset.last = left < 1000 ? '1' : '0';
    const tag = bombTag(
      svg,
      seats,
      plant.clientX,
      plant.clientY,
      plant.kit === null ? 0 : 1,
      plant.flag === null ? 0 : 1,
      plant.st > 0 ? 1 : 0,
      bomb.querySelector('.csgo-c4')?.getBoundingClientRect().width ?? 0,
    );
    if (bomb.dataset.tag !== tag) bomb.dataset.tag = tag;
    placeActor(bomb, plant.clientX - box.left - 23, plant.clientY - box.top - 30);
    keepChipInside(bomb, svg);
    if (plant.kit !== null && tracked) {
      const yLow = lowerBetter(axisText(svg, '.y-axis-label'));
      const partner = wirePartner(tracked, seats, yLow);
      drawWire(
        layer,
        host,
        { x: tracked.clientX, y: tracked.clientY },
        partner && { x: partner.clientX, y: partner.clientY },
      );
    }
    drawFlagRings(layer, host, plant.flag === null ? [] : flaggedSeats(seats, plant.flag));
    return;
  }
  layer.querySelector('.csgo-wire')?.remove();
  clearMoments(layer);
  if (!plant.fake)
    pushKill(zh() ? `${callName(plant.name)} [C4] 爆炸` : `${callName(plant.name)} [C4] boom`);
  blast(layer, host, plant.clientX, plant.clientY);
  say('terwin', 'terwin');
  flashWin(zh() ? '恐怖分子胜利' : 'Terrorists win');
  addRound('t');
  announceScore();
  plant = null;
  window.setTimeout(() => {
    const now = primarySeats();
    const mvpLayer = now.svg ? ensureLayer(now.svg) : null;
    if (now.svg && mvpLayer && now.svg.parentElement)
      mvpStar(mvpLayer, now.svg.parentElement, now.svg, now.seats);
    // The win card is seated again once the star and its plate are down, as after a defuse.
    seatWinCard();
  }, 1700);
  layer.querySelector('[data-chart-cast="c4"]')?.remove();
}

interface Wanted {
  x: number;
  y: number;
}

function besideSeat(host: DOMRect, anchor: Seat, width: number, height: number): Wanted {
  return {
    x: anchor.clientX - host.left - width - 12,
    y: anchor.clientY - host.top - height + 8,
  };
}

/** A figure standing on the point itself, feet on the marker. */
function onSeat(host: DOMRect, anchor: Seat, width: number, height: number): Wanted {
  return { x: anchor.clientX - host.left - width / 2, y: anchor.clientY - host.top - height + 8 };
}

function seated(node: HTMLElement): { x: number; y: number } | null {
  const x = Number(node.dataset.sx);
  const y = Number(node.dataset.sy);
  return node.dataset.sx !== undefined && Number.isFinite(x) && Number.isFinite(y)
    ? { x, y }
    : null;
}

/** Seats a figure on the nearest free rectangle, remembers it and tells the field. */
function seatActor(
  field: Field,
  node: HTMLElement,
  width: number,
  height: number,
  want: Wanted,
  options: {
    inPlot?: boolean;
    region?: Rect | null;
    stay?: number;
    fresh?: boolean;
    fallback?: Rect | null;
  } = {},
): { x: number; y: number } {
  // While a play is on the chart, the figure's nametag is part of what must stay clear of the play.
  const up = document.querySelector(
    '.csgo-cast-layer .csgo-moment-fig, .csgo-cast-layer .csgo-moment-tag',
  )
    ? 22
    : 0;
  const prior = options.fresh ? null : seated(node);
  let spot = seatFor(field, width, height + 2 + up, want.x, want.y - up, {
    prev: prior && { x: prior.x, y: prior.y - up },
    stay: options.stay ?? 150,
    region: options.region ?? null,
    inPlot: options.inPlot ?? true,
  });
  if (!spot.free && options.fallback !== undefined) {
    spot = seatFor(field, width, height + 2 + up, want.x, want.y - up, {
      prev: null,
      region: options.fallback,
      inPlot: options.fallback === null,
    });
  }
  spot = { ...spot, y: spot.y + up };
  node.dataset.sx = String(spot.x);
  node.dataset.sy = String(spot.y);
  node.dataset.seat = spot.free ? 'free' : 'crowded';
  reserve(field, { left: spot.x, top: spot.y, right: spot.x + width, bottom: spot.y + height });
  placeActor(node, spot.x, spot.y);
  return spot;
}

const ECO_TAG = 'csgo-eco-tag';

/** Lines the crew up on the x-axis when nothing is in view to stand on or shoot at. */
function stageEco(
  layer: HTMLElement,
  svg: SVGSVGElement,
  field: Field,
  view: { left: number; right: number; top: number; bottom: number },
  phone: boolean,
  crew: (HTMLElement | null)[],
) {
  const nodes = crew.filter((node): node is HTMLElement => node instanceof HTMLElement);
  const axis = svg.querySelector('.x-axis')?.getBoundingClientRect();
  const baseY = (axis ? axis.top : view.bottom) - field.host.top;
  const gap = 8;
  const room = view.right - view.left - 16;
  let x = view.left - field.host.left + 8;
  let tallest = 0;
  const widths = nodes.map((node) =>
    node.dataset.chartCast === 'chicken-line' || node.dataset.chartCast === 'chicken'
      ? phone
        ? 48
        : 64
      : phone
        ? 48
        : 72,
  );
  const total = widths.reduce((sum, w) => sum + w + gap, 0);
  const squeeze = total > room ? room / total : 1;
  nodes.forEach((node, index) => {
    const w = (widths[index] ?? 48) * squeeze;
    const jump = node.classList.contains('csgo-jump');
    const h =
      node.dataset.chartCast === 'chicken-line' || node.dataset.chartCast === 'chicken'
        ? phone
          ? 56
          : 72
        : phone
          ? 96
          : 128;
    tallest = Math.max(tallest, h);
    node.dataset.eco = '1';
    delete node.dataset.rail;
    if (jump) {
      node.style.transition = 'none';
      node.style.transform = 'none';
      node.style.visibility = 'visible';
      node.style.left = `${Math.round(x)}px`;
      node.style.top = `${Math.round(baseY - h + 4)}px`;
    } else {
      placeActor(node, x, baseY - h + 4);
    }
    reserve(field, { left: x, top: baseY - h, right: x + w + gap, bottom: baseY + 4 });
    x += w + gap;
  });
  let tag = layer.querySelector<HTMLElement>(`.${ECO_TAG}`);
  if (!tag) {
    tag = document.createElement('div');
    tag.className = ECO_TAG;
    tag.dataset.testid = 'csgo-eco-tag';
    layer.append(tag);
  }
  const text = zh() ? '经济局 / 范围内无目标' : 'eco round / no targets in scope';
  if (tag.textContent !== text) tag.textContent = text;
  tag.style.left = `${Math.round(view.left - field.host.left + 8)}px`;
  tag.style.top = `${Math.max(2, Math.round(baseY - tallest - 26))}px`;
}

function clearEco(layer: HTMLElement, crew: (HTMLElement | null)[]) {
  layer.querySelector(`.${ECO_TAG}`)?.remove();
  for (const node of crew) if (node?.dataset.eco) delete node.dataset.eco;
}

interface Taken {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** True when a figure standing with its feet at (x, y) overlaps none of the seats already taken (inner 60% of each box). */
function seatClear(taken: Taken[], x: number, y: number, w: number, h: number): boolean {
  const l = x - w * 0.3;
  const r = x + w * 0.3;
  const t = y - h + 7;
  const b = y + 7;
  return !taken.some((o) => l < o.r && r > o.l && t < o.b && b > o.t);
}

function placeCast(svg: SVGSVGElement, primary: boolean) {
  const layer = ensureLayer(svg);
  if (!layer) return;
  const host = svg.parentElement;
  if (!host) return;
  const seats = pointsOf(svg);
  refreshZones(svg);
  if (primary) {
    remember(svg, seats);
    noteLead(layer, host, seats);
  }
  const order = ranked(seats);
  const leader = order[0];
  const second = order[1] ?? order[0];
  const field = buildField(svg, host, seats, pointer);
  const box = field.host;
  const phone = window.matchMedia('(max-width: 700px)').matches;
  const width = phone ? 48 : 72;
  const height = phone ? 96 : 128;
  const simpleW = phone ? 48 : 64;
  const simpleH = phone ? 72 : 96;
  const empty = document.querySelector('[data-testid="scatter-empty-state"]');
  const view = plotBox(svg);
  const dropped = [...smoked.values()][0]?.find((seat) =>
    view ? inView(view, seat.clientX, seat.clientY) : true,
  );
  const rest = (): Seat => ({
    clientX: box.left + box.width * 0.62,
    clientY: box.top + box.height * 0.42,
    name: 'site',
    color: '',
  });
  const leadSeat: Seat = leader ?? rest();
  const secondSeat: Seat = dropped ?? second ?? { ...rest(), clientX: box.left + box.width * 0.38 };
  // After half-time the two operators have crossed over: each stands on the other's line.
  const crossed = readScore().swapped;
  const ctAnchor: Seat = crossed ? secondSeat : leadSeat;
  const tAnchor: Seat = crossed ? leadSeat : secondSeat;

  const ct = actor(
    layer,
    'ct',
    () => cutout('/decorative/csgo/fig-ct-solid.webp', 'CT', 'ct'),
    'ct',
  );
  const t = actor(layer, 't', () => cutout('/decorative/csgo/fig-t-solid.webp', 'T', 't'), 't');
  const bird = actor(layer, 'chicken', chickenSvg, `chicken|${zh() ? 'zh' : 'en'}`);
  const simple = actor(layer, 's1mple', s1mpleSvg, 's1mple');

  const jump = host.querySelector(':scope > .csgo-jump');
  const jumpLanded = jump instanceof HTMLElement && jump.dataset.settled === '1' ? jump : null;
  // The operators, the hen and coldzera live on the series lines the chart draws.
  const rails = railsOf(svg, view);
  // A zoom or an isolated series can leave no line and no point inside the plot. The crew then lines up
  // on the x-axis and says so; it returns to the lines as soon as one is back in view.
  const ecoNow = !empty && Boolean(view) && seats.length === 0 && rails.length === 0 && !dropped;
  // After a reset the eco row stays until the restored frame, so it never clears before the points are back.
  const eco = ecoNow || (resetting && layer.querySelector(`.${ECO_TAG}`) !== null);
  const used: string[] = [];
  const taken: Taken[] = [];
  const stand = (node: HTMLElement, p: Placed, w: number, h: number) => {
    taken.push({ l: p.x - w * 0.3, r: p.x + w * 0.3, t: p.y - h + 7, b: p.y + 7 });
    // A play's figure that lands on a rider moves it off at once, not after a slow walk under the play.
    if (node.dataset.hop !== '1' && node.style.transition !== 'none' && playRects.length > 0) {
      const now = node.getBoundingClientRect();
      const under = playRects.some((r) => {
        const wide = Math.min(now.right, r.right) - Math.max(now.left, r.left);
        const high = Math.min(now.bottom, r.bottom) - Math.max(now.top, r.top);
        return wide > 0 && high > 0 && wide * high > 0.25 * now.width * now.height;
      });
      if (under) {
        node.dataset.hop = '1';
        node.style.transition = 'none';
        placeActor(node, p.x - box.left - w / 2, p.y - box.top - h + 7);
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(() => {
            if (node.dataset.hop === '1') {
              delete node.dataset.hop;
              node.style.transition = '';
            }
          }),
        );
      }
    }
    placeActor(node, p.x - box.left - w / 2, p.y - box.top - h + 7);
    // While a play is on, the others seat around the riders too, nametag included.
    if (layer.querySelector('.csgo-moment-fig, .csgo-moment-tag'))
      reserve(field, {
        left: p.x - box.left - w * 0.3,
        right: p.x - box.left + w * 0.3,
        top: p.y - box.top - h - 18,
        bottom: p.y - box.top + 7,
      });
    node.dataset.rail = '1';
    node.dataset.face = String(p.face);
    node.dataset.state = p.state;
    used.push(p.rail);
  };
  const still = calm();
  // The figure and its nametag stay inside the plot: the feet never stand higher than the plot's top plus the figure's height.
  const floorFor = (h: number) => (view ? view.top + h + 15 : undefined);
  // While a play is on the chart, the riders step off the play's pieces along their lines and come back after.
  // A figure grows into its place: the box it grows into counts as well as the one drawn this frame.
  const playRects = [...layer.querySelectorAll<HTMLElement>('.csgo-moment-fig, .csgo-moment-tag')]
    .map((node) => {
      const drawn = node.getBoundingClientRect();
      const parent = node.offsetParent?.getBoundingClientRect();
      if (!parent || node.offsetWidth < 4) return drawn;
      const left = parent.left + node.offsetLeft;
      const top = parent.top + node.offsetTop;
      return new DOMRect(
        Math.min(drawn.left, left),
        Math.min(drawn.top, top),
        Math.max(drawn.right, left + node.offsetWidth) - Math.min(drawn.left, left),
        Math.max(drawn.bottom, top + node.offsetHeight) - Math.min(drawn.top, top),
      );
    })
    .filter((r) => r.width > 4 && r.height > 4);
  const stepAside =
    (w: number, h: number) =>
    (x: number, y: number, soft = false): boolean => {
      // Full margins keep the nametag clear too; the soft pass only keeps the figure itself clear.
      const side = soft ? 0 : 8;
      const up = soft ? 0 : 22;
      return playRects.some(
        (r) =>
          x + w * 0.3 > r.left - side &&
          x - w * 0.3 < r.right + side &&
          y + 7 > r.top - side * 0.75 &&
          y - h - up < r.bottom + side * 0.75,
      );
    };
  const coreRects = [
    ...layer.querySelectorAll<HTMLElement>('.csgo-moment-fig:not(.csgo-moment-icon)'),
  ].map((node) => {
    const drawn = node.getBoundingClientRect();
    const parent = node.offsetParent?.getBoundingClientRect();
    if (!parent || node.offsetWidth < 4) return drawn;
    const left = parent.left + node.offsetLeft;
    const top = parent.top + node.offsetTop;
    return new DOMRect(left, top, node.offsetWidth, node.offsetHeight);
  });
  const stepOffCore =
    (w: number, h: number) =>
    (x: number, y: number): boolean =>
      coreRects.some(
        (r) => x + w * 0.3 > r.left && x - w * 0.3 < r.right && y + 7 > r.top && y - h < r.bottom,
      );
  const ctRide = ride(ct, rails, {
    speed: 34,
    start: 0.2,
    anchor: ctAnchor.name,
    stops: seats,
    still,
    snap: snapping,
    pick: (rs) => railNear(rs, ctAnchor.clientX, ctAnchor.clientY, used),
    avoid: playRects.length > 0 ? stepAside(width, height) : undefined,
    core: coreRects.length > 0 ? stepOffCore(width, height) : undefined,
    floor: floorFor(height),
  });
  const goal = plant ? { x: plant.clientX, y: plant.clientY } : null;
  const tRide = ride(t, rails, {
    speed: 28,
    start: 0.75,
    anchor: `${tAnchor.name}|${goal ? 'plant' : 'walk'}`,
    stops: seats,
    goal,
    reach: 190,
    still,
    snap: snapping,
    pick: (rs) => railNear(rs, tAnchor.clientX, tAnchor.clientY, used),
    clear: (x, y) =>
      !ctRide ||
      seatClear(
        [
          {
            l: ctRide.x - width * 0.3,
            r: ctRide.x + width * 0.3,
            t: ctRide.y - height + 7,
            b: ctRide.y + 7,
          },
        ],
        x,
        y,
        width,
        height,
      ),
    avoid: playRects.length > 0 ? stepAside(width, height) : undefined,
    core: coreRects.length > 0 ? stepOffCore(width, height) : undefined,
    floor: floorFor(height),
  });
  if (ctRide && tRide) {
    stand(ct, ctRide, width, height);
    stand(t, tRide, width, height);
    ct.dataset.pose = ctRide.state === 'hold' ? 'hold' : 'plant';
    t.dataset.pose = goal && tRide.state === 'hold' ? 'plant' : 'idle';
  } else {
    seatActor(field, ct, width, height, besideSeat(box, ctAnchor, width, height));
    seatActor(field, t, width, height, besideSeat(box, tAnchor, width, height));
    ct.dataset.pose = dropped && tAnchor === dropped ? 'hold' : 'plant';
    t.dataset.pose = dropped ? 'plant' : 'idle';
    delete ct.dataset.rail;
    delete t.dataset.rail;
  }

  // The settled jump figure joins the lines like the other riders: it follows the series it landed on
  // through zoom, legend changes and model changes instead of staying where the jump ended. It keeps
  // its own seat: it slides along its line off any spot where an operator or the hen already stands.
  const jumpRails = jumpLanded ? railsOf(svg, plotBox(svg)) : [];
  if (jumpLanded && jumpRails.length > 0) {
    const jw = jumpLanded.offsetWidth || width;
    const jh = jumpLanded.offsetHeight || height;
    const landX = Number(jumpLanded.dataset.landX ?? box.left + jumpLanded.offsetLeft + jw / 2);
    const landY = Number(jumpLanded.dataset.landY ?? box.top + jumpLanded.offsetTop + jh);
    const landRail = railNear(jumpRails, landX, landY);
    const jumpRide = ride(jumpLanded, jumpRails, {
      speed: 40,
      start: landRail ? nearOn(landRail, landX, landY).u : 0.5,
      anchor: `jump|${leader?.hw ?? leader?.name ?? ''}`,
      stops: seats,
      hopEvery: 9000,
      still: calm(),
      snap: snapping,
      clear: (x, y) => seatClear(taken, x, y, jw, jh),
      avoid: playRects.length > 0 ? stepAside(jw, jh) : undefined,
      core: coreRects.length > 0 ? stepOffCore(jw, jh) : undefined,
      floor: floorFor(jh),
      // The jump lands on the leader's line; after a model change it follows the new leader's.
      pick: (rs) =>
        leader ? railNear(rs, leader.clientX, leader.clientY) : railNear(rs, landX, landY),
    });
    if (jumpRide) {
      jumpLanded.style.transition = 'none';
      jumpLanded.style.transform = 'none';
      jumpLanded.style.left = `${Math.round(jumpRide.x - box.left - jw / 2)}px`;
      jumpLanded.style.top = `${Math.round(jumpRide.y - box.top - jh + 7)}px`;
      jumpLanded.dataset.rail = '1';
      jumpLanded.dataset.face = String(jumpRide.face);
      taken.push({
        l: jumpRide.x - jw * 0.3,
        r: jumpRide.x + jw * 0.3,
        t: jumpRide.y - jh + 7,
        b: jumpRide.y + 7,
      });
      reserve(field, {
        left: jumpRide.x - box.left - jw / 2,
        top: jumpRide.y - box.top - jh + 7,
        right: jumpRide.x - box.left + jw / 2,
        bottom: jumpRide.y - box.top + 7,
      });
    }
  }

  const land = order.at(-1) ?? ctAnchor;
  const top = order[0] ?? ctAnchor;
  const fallId = `${location.pathname}|${top.name}`;
  let fall = falls.get(svg);
  if (!fall || fall.id !== fallId) {
    fall = { id: fallId, start: performance.now() };
    falls.set(svg, fall);
    if (primary && order.length > 0 && !top.fake) {
      pushKill(
        zh() ? `s1mple [AWP] 空投 ${short(top.name)}` : `s1mple [AWP] drop ${short(top.name)}`,
      );
      say('go', 'awp');
    }
  }
  const elapsed = performance.now() - fall.start;
  const falling = !calm() && elapsed < 3200 && order.length > 0;
  const from = onSeat(box, top, simpleW, simpleH);
  const to = onSeat(box, land, simpleW, simpleH);
  const tNorm = falling ? Math.min(1, elapsed / 3200) : 1;
  seatActor(
    field,
    simple,
    simpleW,
    simpleH,
    { x: from.x + (to.x - from.x) * tNorm, y: from.y + (to.y - from.y) * tNorm },
    { fresh: falling, stay: 170 },
  );
  simple.dataset.pose = falling ? 'fall' : 'rest';

  if (host.querySelector(':scope > .csgo-jump')) {
    layer.querySelector('[data-chart-cast="coldzera"]')?.remove();
  } else {
    const cold = actor(
      layer,
      'coldzera',
      () => cutout('/decorative/csgo/fig-ct-solid.webp', 'coldzera', 'ct'),
      'coldzera',
    );
    const mid = order[Math.min(2, Math.max(0, order.length - 1))] ?? ctAnchor;
    const coldRide = ride(cold, rails, {
      speed: 40,
      start: 0.5,
      anchor: mid.name,
      stops: seats,
      hopEvery: 9000,
      still,
      snap: snapping,
      pick: (rs) => railNear(rs, mid.clientX, mid.clientY, used),
      clear: (x, y) => seatClear(taken, x, y, width, height),
      avoid: playRects.length > 0 ? stepAside(width, height) : undefined,
      core: coreRects.length > 0 ? stepOffCore(width, height) : undefined,
      floor: floorFor(height),
    });
    if (coldRide) {
      stand(cold, coldRide, width, height);
    } else {
      seatActor(field, cold, width, height, besideSeat(box, mid, width, height));
      delete cold.dataset.rail;
    }
  }
  const hen = actor(layer, 'chicken-line', chickenSvg, `chicken|${zh() ? 'zh' : 'en'}`);
  const henRide = ride(hen, rails, {
    speed: 52,
    start: 0.4,
    anchor: 'hen',
    stops: [],
    hopEvery: 14000,
    still,
    snap: snapping,
    pauseFor: [500, 1200],
    pick: (rs: Rail[]) => rs.find((r) => !used.includes(r.key)) ?? rs[0] ?? null,
    clear: (x, y) => seatClear(taken, x, y, phone ? 48 : 64, phone ? 56 : 72),
    avoid: playRects.length > 0 ? stepAside(phone ? 48 : 64, phone ? 56 : 72) : undefined,
    core: coreRects.length > 0 ? stepOffCore(phone ? 48 : 64, phone ? 56 : 72) : undefined,
    floor: floorFor(phone ? 56 : 72),
  });
  if (henRide) stand(hen, henRide, phone ? 48 : 64, phone ? 56 : 72);
  else hen.remove();

  const crew = [
    ct,
    t,
    simple,
    jumpLanded ??
      (jump instanceof HTMLElement ? jump : null) ??
      layer.querySelector<HTMLElement>('[data-chart-cast="coldzera"]'),
    hen,
    bird,
  ];
  if (eco && view) stageEco(layer, svg, field, view, phone, crew);
  else clearEco(layer, crew);
  placeChicken(field, svg, bird, phone);
  placeSmoke(layer, host);
  if (primary) {
    placeBomb(layer, host, svg, seats);
    if (primary) watchCases(layer, host, svg, seats);
    syncBurn(host, burnPlan(seats, axisText(svg, '.x-axis-label'), axisText(svg, '.y-axis-label')));
    placeSites(layer, host, svg, seats, plant ? plant.site : null, field);
    placeScope(layer, host, zoomK, pointer, svg);
  } else if (!plant) {
    layer.querySelector('[data-chart-cast="c4"]')?.remove();
  }

  if (empty) {
    say('clear', 'voclear');
    pushKill(zh() ? '区域安全' : 'Sector clear');
  }

  ensureGutter(svg, seats);
  maybeRadial(layer, host, svg, seats);
}

/**
 * The chicken keeps to the x-axis. It stands on a free stretch of the line and, every couple of
 * seconds or when the pointer comes near, dashes to the next free stretch in about a second.
 */
function placeChicken(field: Field, svg: SVGSVGElement, bird: HTMLElement, phone: boolean) {
  // In an empty window the hen stands in the eco row with the crew.
  if (bird.dataset.eco === '1') return;
  const birdW = phone ? 48 : 64;
  const birdH = phone ? 56 : 72;
  const axis = svg.querySelector('.x-axis')?.getBoundingClientRect();
  const baseY = axis ? axis.top - field.host.top - birdH + 4 : field.host.height - birdH - 18;
  const region = {
    left: 2,
    top: Math.max(2, baseY - 40),
    right: field.host.width - birdW - 2,
    bottom: Math.max(2, baseY + 2),
  };
  const now = Date.now();
  let wantX = Number(bird.dataset.walk ?? 12);
  const here = seated(bird);
  const near =
    pointer.y > field.host.top &&
    pointer.y < field.host.bottom &&
    Math.abs(pointer.x - (field.host.left + (here?.x ?? wantX) + birdW / 2)) < 90;
  const due = now - Number(bird.dataset.moved ?? 0) > 2600;
  if (!calm() && document.visibilityState !== 'hidden' && (due || near)) {
    wantX = (here?.x ?? wantX) + (near ? 150 : 110);
    if (wantX > region.right) wantX = 8;
    bird.dataset.walk = String(wantX);
    bird.dataset.moved = String(now);
    bird.dataset.dash = '1';
    window.setTimeout(() => {
      bird.dataset.dash = '0';
    }, 1000);
  }
  const wasAt = here;
  const spot = seatActor(
    field,
    bird,
    birdW,
    birdH,
    { x: wantX, y: baseY },
    {
      region,
      inPlot: false,
      stay: 600,
      fresh: false,
      fallback: null,
    },
  );
  // A dash that lands on the same stretch is not a dash.
  if (wasAt && Math.abs(wasAt.x - spot.x) < 4) bird.dataset.dash = '0';
  bird.dataset.hop = spot.y < baseY - 6 ? '1' : '0';
  if (
    Math.hypot(
      pointer.x - (field.host.left + spot.x + birdW / 2),
      pointer.y - (field.host.top + spot.y + birdH / 2),
    ) < 36
  ) {
    say('chicken', 'click');
  }
}

function ensureGutter(svg: SVGSVGElement, seats: Seat[]) {
  const figure = svg.closest('[data-testid="chart-figure"]');
  if (!(figure instanceof HTMLElement)) return;
  const found = takeHtml(figure.querySelector('.csgo-gutter[data-dock="axis"]'));
  const gutter = found ?? document.createElement('div');
  // The first paint holds this strip's room as a pseudo-element after the plot (globals.css); the strip takes over exactly that height.
  let held = 0;
  if (!found) {
    const column = svg.parentElement?.parentElement;
    held = column ? parseFloat(getComputedStyle(column, '::after').height) || 0 : 0;
    gutter.className = 'csgo-gutter no-export';
    gutter.dataset.dock = 'axis';
    gutter.setAttribute('aria-hidden', 'true');
    figure.append(gutter);
  }
  const plot = svg.parentElement;
  if (plot && figure.contains(plot) && gutter.previousElementSibling !== plot) plot.after(gutter);
  const column = svg.parentElement?.parentElement;
  if (column instanceof HTMLElement && gutter.parentElement === column)
    column.dataset.csgoGutter = '1';
  const medals = Object.keys(readSave().medals);
  const map = document.documentElement.dataset.csgoMap || 'Dust II';
  const radio = zh() ? '电台' : 'RADIO';
  const radioFound = readFound();
  const lines = feed(plant !== null);
  const lead = lines[0] || (zh() ? '就位' : 'In position');
  const meme =
    seats.length > 0
      ? zh()
        ? `前沿之下有点。${seats.length} 个点。`
        : `${seats.length} points on the board.`
      : '';
  const text = [
    lead,
    lines[1] ?? meme,
    map,
    `${radio} ${radioFound}/${RADIO_IDS.size}`,
    ...(medals.length > 0 ? [medals.slice(0, 3).join(' ')] : []),
  ]
    .filter(Boolean)
    .join('  ·  ');
  const changed = gutter.textContent !== text;
  if (changed) gutter.textContent = text;
  holdGutterHeight(gutter, held);
}

/**
 * The strip holds the height of its longest possible text at this width from the moment it exists, so the legend
 * below it never changes places while kill lines come and go. The longest text is two of the longest kill lines
 * the feed can print, the longest map name, the radio count and three medals; it is measured in a hidden clone
 * that has the strip's own box, so the wrap is the real one.
 */
const gutterReserve = new WeakMap<
  HTMLElement,
  { width: number; height: number; zh: boolean; fonts: string }
>();

function worstGutterText(): string {
  const name = 'MI355X-DISAGG';
  const lines = zh()
    ? [
        `${name} [电击枪 x27] 并发 1024 峰值 -> -99.9% @ 并发 1024`,
        `监督 · 案件 #1234 已标记（准确度）· ${name}`,
      ]
    : [
        `${name} [ZEUS x27] conc 1024 peak -> -99.9% @ conc 1024`,
        `OVERWATCH · Case #1234 flagged (accuracy) · ${name}`,
      ];
  const radio = zh() ? '电台' : 'RADIO';
  return `${lines[0]}  ·  ${lines[1]}  ·  Overpass  ·  ${radio} 99/99  ·  silver defuse global`;
}

function fontsState(): string {
  return document.documentElement.dataset.csgoFonts ?? '';
}

function holdGutterHeight(gutter: HTMLElement, held0 = 0) {
  const width = gutter.clientWidth;
  if (width <= 0) return;
  const held = gutterReserve.get(gutter);
  if (held && held.width === width && held.zh === zh() && held.fonts === fontsState()) {
    gutter.style.minHeight = `${held.height}px`;
    return;
  }
  const probe = gutter.cloneNode(false) as HTMLElement;
  const own = getComputedStyle(gutter);
  probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;min-height:0;width:${gutter.getBoundingClientRect().width}px;box-sizing:border-box`;
  probe.textContent = worstGutterText();
  gutter.parentElement?.append(probe);
  const total = Math.max(probe.getBoundingClientRect().height, held0);
  probe.remove();
  const pad =
    own.boxSizing === 'content-box'
      ? parseFloat(own.paddingTop) + parseFloat(own.paddingBottom)
      : 0;
  const height = Math.max(0, total - pad);
  gutterReserve.set(gutter, { width, height, zh: zh(), fonts: fontsState() });
  gutter.style.minHeight = `${height}px`;
}

/** The radio calls the home page index lists; the count is only ever of these. */
const RADIO_IDS = new Set<string>(
  CSGO_LINES.filter((row) => row.id !== 'coldzera').map((row) => row.id),
);

function readFound(): number {
  try {
    const raw = sessionStorage.getItem('csgo-lines-found') ?? '';
    return raw ? raw.split(',').filter((id) => RADIO_IDS.has(id)).length : 0;
  } catch {
    return 0;
  }
}

/* ---------- buy wheel ---------- */

function legendRows(svg: SVGSVGElement): { id: string; text: string }[] {
  const root = svg.closest('[data-testid="chart-figure"]') ?? document;
  const rows: { id: string; text: string }[] = [];
  for (const label of root.querySelectorAll('[data-testid="chart-legend"] label')) {
    const text = label.textContent?.replaceAll(/\s+/g, ' ').trim() ?? '';
    const id = label instanceof HTMLLabelElement ? label.htmlFor : '';
    if (text && id && !rows.some((row) => row.id === id)) rows.push({ id, text });
  }
  return rows.slice(0, 8);
}

function legendNames(svg: SVGSVGElement): string[] {
  return legendRows(svg).map((row) => row.text);
}

/** Two short lines for a wedge: the chip and then the serving stack, so rows never read alike. */
function wedgeLines(text: string): [string, string] {
  const open = text.indexOf('(');
  const chip = (open > 0 ? text.slice(0, open) : text).replace(/\s*NVL72/, '').trim();
  const stack = (open > 0 ? text.slice(open + 1).replace(/\)\s*$/, '') : '')
    .replaceAll('Dynamo ', 'D·')
    .replaceAll('TRTLLM', 'TRT')
    .replaceAll('SGLang', 'SGL')
    .replaceAll(', MTP', '+MTP')
    .replaceAll(/[¹²³]/g, '');
  return [chip.slice(0, 9), stack.slice(0, 11)];
}

function norm(text: string): string {
  return text.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
}

function polar(r: number, a: number): string {
  return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
}

function wedge(index: number, count: number): string {
  const r0 = 50;
  const r1 = 142;
  const half = Math.PI / count - 0.02;
  const mid = (index / count) * Math.PI * 2 - Math.PI / 2;
  const large = half * 2 > Math.PI ? 1 : 0;
  return `M${polar(r0, mid - half)}L${polar(r1, mid - half)}A${r1} ${r1} 0 ${large} 1 ${polar(r1, mid + half)}L${polar(r0, mid + half)}A${r0} ${r0} 0 ${large} 0 ${polar(r0, mid - half)}Z`;
}

function maybeRadial(layer: HTMLElement, host: HTMLElement, svg: SVGSVGElement, seats: Seat[]) {
  const found = takeHtml(layer.querySelector('.csgo-radial'));
  if (!buyHeld) {
    found?.remove();
    return;
  }
  const rows = legendRows(svg);
  const names = rows.map((row) => row.text);
  if (names.length === 0) return;
  buyNames = names;
  buyIds = rows.map((row) => row.id);
  const radial = found ?? document.createElement('div');
  if (!found) {
    radial.className = 'csgo-radial';
    radial.dataset.testid = 'csgo-radial';
    radial.setAttribute('aria-hidden', 'true');
    layer.append(radial);
  }
  let box = host.getBoundingClientRect();
  const seen = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
  if (!found && seen < Math.min(240, box.height * 0.5)) {
    // The chart is mostly off screen (page at the top): bring it into view so the wheel opens where the visitor looks.
    host.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    box = host.getBoundingClientRect();
  }
  const top = Math.max(box.top, 0);
  const bottom = Math.min(box.bottom, window.innerHeight);
  const left = Math.max(box.left, 0);
  const right = Math.min(box.right, window.innerWidth);
  const size = Math.round(Math.max(180, Math.min(300, right - left - 8, bottom - top - 8)));
  const cx = (left + right) / 2;
  const cy = Math.max(
    size / 2 + 4,
    Math.min(window.innerHeight - size / 2 - 4, (top + bottom) / 2),
  );
  radial.style.width = `${size}px`;
  radial.style.height = `${size}px`;
  radial.style.left = `${Math.round(cx - box.left - size / 2)}px`;
  radial.style.top = `${Math.round(cy - box.top - size / 2)}px`;
  buyCenter = { x: cx, y: cy };
  const prices = readPrices();
  const skin = `${buyIds.join('|')}#${buyIds.map((id) => prices.get(chipOf(id)) ?? 0).join(',')}#${zh() ? 'zh' : 'en'}`;
  if (radial.dataset.skin !== skin) {
    const count = names.length;
    const parts = names.map((name, index) => {
      const mid = (index / count) * Math.PI * 2 - Math.PI / 2;
      const x = (Math.cos(mid) * 96).toFixed(1);
      const y = Math.sin(mid) * 96;
      const [chip, stack] = wedgeLines(name);
      const econ = econOf(chipOf(buyIds[index]), prices);
      const price = econ
        ? [
            svgEl('tspan', { class: 'csgo-tier', x, dy: 10 }, econ.name),
            svgEl('tspan', { class: 'csgo-econ', x, dy: 10 }, econ.short),
          ]
        : [];
      return svgEl(
        'g',
        { class: 'csgo-wedge', 'data-i': index, 'data-tier': econ?.tier ?? '' },
        svgEl('path', { d: wedge(index, count) }),
        svgEl(
          'text',
          { x, y: (y - (econ ? 12 : 1)).toFixed(1), 'text-anchor': 'middle' },
          svgEl('tspan', { x }, chip),
          svgEl('tspan', { x, dy: 10 }, stack),
          ...price,
        ),
      );
    });
    radial.replaceChildren(
      svgEl(
        'svg',
        { viewBox: '-150 -150 300 300', width: '100%', height: '100%' },
        ...parts,
        svgEl('circle', { class: 'csgo-hub', r: 44 }),
        svgEl(
          'text',
          { class: 'csgo-hub-text', y: 5, 'text-anchor': 'middle' },
          zh() ? '购买' : 'BUY',
        ),
      ),
    );
    radial.dataset.skin = skin;
  }
  for (const node of radial.querySelectorAll('.csgo-wedge')) {
    const hot = Number((node as SVGGElement).dataset.i) === buyHot ? '1' : '0';
    if ((node as SVGGElement).dataset.hot !== hot) (node as SVGGElement).dataset.hot = hot;
  }
  void seats;
}

/**
 * Shows only the chosen series. The legend isolates a row when an active row is pressed while others
 * are active, and adds a row that is off, so: add if needed, then press it once more until it is alone.
 */
function isolateSeries(index: number) {
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  if (!(svg instanceof SVGSVGElement)) return;
  const root = svg.closest('[data-testid="chart-figure"]') ?? document;
  const chosen = buyIds[index];
  if (!chosen) return;
  let tries = 0;
  const press = () => {
    tries += 1;
    const input = document.querySelector(`#${CSS.escape(chosen)}`);
    if (!(input instanceof HTMLInputElement) || tries > 3) return;
    const active = [...root.querySelectorAll('[data-testid="chart-legend"] label')].filter(
      (label) =>
        label instanceof HTMLLabelElement &&
        label.control instanceof HTMLInputElement &&
        label.control.checked,
    );
    if (input.checked && active.length <= 1) return;
    input.click();
    window.setTimeout(press, 260);
  };
  press();
}

function ringSeries(index: number) {
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  if (!(svg instanceof SVGSVGElement)) return;
  const layer = ensureLayer(svg);
  const host = svg.parentElement;
  const name = buyNames[index];
  if (!layer || !host || !name) return;
  const wanted = norm(name);
  const key = (buyIds[index] ?? '').replace(/^checkbox-/, '');
  const seats = pointsOf(svg).filter((seat) => {
    const hwKey = (seat.datum as { hwKey?: unknown } | undefined)?.hwKey;
    if (key && typeof hwKey === 'string') return hwKey === key;
    const hw = norm(seat.name);
    return hw && (wanted.startsWith(hw) || hw.startsWith(wanted) || wanted.includes(hw));
  });
  if (seats.length === 0) return;
  layer.querySelector('.csgo-rings')?.remove();
  const box = host.getBoundingClientRect();
  const rings = document.createElement('div');
  rings.className = 'csgo-rings';
  rings.dataset.testid = 'csgo-rings';
  rings.setAttribute('aria-hidden', 'true');
  rings.replaceChildren(
    ...seats.slice(0, 14).map((seat) =>
      htmlEl('i', {
        style: `left:${Math.round(seat.clientX - box.left)}px;top:${Math.round(seat.clientY - box.top)}px`,
      }),
    ),
  );
  layer.append(rings);
  const econ = econOf(chipOf(buyIds[index]));
  pushKill(
    econ
      ? fanCopy().buy(
          callName(name),
          econ.name,
          econ.weapon,
          `$${econ.price.toFixed(2)}${fanCopy().hour}`,
        )
      : zh()
        ? `购买 ${callName(name)}`
        : `Buy ${callName(name)}`,
  );
  playClip('accept');
  isolateSeries(index);
  window.setTimeout(() => rings.remove(), 2400);
}

function hotFromPointer() {
  if (!buyHeld || buyNames.length === 0) return;
  const dx = pointer.x - buyCenter.x;
  const dy = pointer.y - buyCenter.y;
  if (Math.hypot(dx, dy) < 24) return;
  const count = buyNames.length;
  const turn = (Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2);
  buyHot = ((Math.round(turn * count) % count) + count) % count;
  const radial = document.querySelector('.csgo-radial');
  if (!radial) return;
  for (const node of radial.querySelectorAll('.csgo-wedge')) {
    const hot = Number((node as SVGGElement).dataset.i) === buyHot ? '1' : '0';
    if ((node as SVGGElement).dataset.hot !== hot) (node as SVGGElement).dataset.hot = hot;
  }
}

function holdBuy(ms: number) {
  buyHeld = true;
  buyUntil = Date.now() + ms;
  window.setTimeout(() => {
    // The Buy wheel button has no key to release: when the taps stop, the hot wedge is bought.
    if (buyHeld && Date.now() >= buyUntil) releaseBuy();
  }, ms + 40);
}

/* ---------- jump, sound, events ---------- */

function armJump() {
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  if (!(svg instanceof SVGSVGElement)) return;
  const path = svg.querySelector('path');
  if (!(path instanceof SVGPathElement)) return;
  const heading = document.querySelector('[data-testid="chart-figure"] h2')?.textContent ?? '';
  const stamp = `${location.pathname}|${heading}|${Math.round(zoomK * 20)}`;
  if (stamp === armedJump) return;
  armedJump = stamp;
  document.documentElement.dataset.csgoJump = String(Date.now());
  window.dispatchEvent(new CustomEvent('csgo-jump'));
  say('coldzera', 'volets');
}

let idleTicked = false;

function tickAudio(seats: Seat[]) {
  const now = Date.now();
  if (now < nextBeep) return;
  // The idle tick is part of the Music bed; only a live plant sounds with Music off.
  if (!plant && (!musicOn() || Date.now() - lastCsgoInput() > 8000)) {
    idleTicked = false;
    return;
  }
  // With nothing planted the bed ticks once after an input, not on and on: only a live fuse beeps again and again.
  if (!plant) {
    if (idleTicked) return;
    idleTicked = true;
    nextBeep = now + 1700;
    playClip('tick');
    return;
  }
  const left = plant ? plant.fuse - (now - plant.at) : 0;
  const planted = plant !== null && left > 0;
  const pull = seats.length > 0 ? leadGap(seats) : 0.1;
  const progress = plant ? Math.max(0, Math.min(1, 1 - left / plant.fuse)) : 0;
  const wait = planted
    ? Math.round(Math.max(150, 980 - progress * 830))
    : Math.round(1700 - pull * 1300);
  nextBeep = now + wait;
  playClip(planted ? 'beep' : 'tick');
}

function announceScore() {
  const now = readScore();
  window.setTimeout(() => pushKill(fanCopy().score(now.ct, now.t, now.round)), 900);
}

let halfAt = 0;
let axesKey = '';
let axesPath = '';
let axesSince = 0;

/** Half-time: the sides swap, the operators cross over, the strip keeps each team's rounds. */
function halftime(what: 'axis' | 'log') {
  if (Date.now() - halfAt < 6000) return;
  halfAt = Date.now();
  swapHalf();
  const root = document.documentElement;
  if (root.dataset.csgoSide === 'ct') root.dataset.csgoSide = 't';
  else if (root.dataset.csgoSide === 't') root.dataset.csgoSide = 'ct';
  const words = fanCopy();
  pushKill(words.half(what === 'axis' ? words.halfAxis : words.halfLog));
  playClip('horn');
  flashWin(words.halfCard);
  window.dispatchEvent(new CustomEvent('csgo-jump'));
  soon();
}

/** Switching either axis metric is a new half. The page's own language switch is not. */
function watchAxes(svg: SVGSVGElement) {
  const key = `${zh() ? 'zh' : 'en'}|${axisText(svg, '.x-axis-label')}|${axisText(svg, '.y-axis-label')}`;
  const bare = key.split('|').slice(1).join('');
  if (!bare) return;
  const now = Date.now();
  if (axesPath !== location.pathname || axesKey.split('|')[0] !== key.split('|')[0]) {
    axesPath = location.pathname;
    axesKey = key;
    axesSince = now;
    return;
  }
  if (key === axesKey) return;
  axesKey = key;
  if (now - axesSince > 3000) halftime('axis');
  axesSince = now;
}

function flashWin(text: string) {
  const found = takeHtml(document.querySelector('.csgo-win-card'));
  const card = found ?? document.createElement('div');
  if (!found) {
    card.className = 'csgo-win-card no-export';
    card.setAttribute('aria-hidden', 'true');
  }
  // The words sit on a plate of their own, so they read over any line, label or marker below them.
  const words = document.createElement('span');
  words.textContent = text;
  card.replaceChildren(words);
  // The call is made over the plot it refers to, as a child of the chart's own layer: it scrolls with
  // the plot and never sits over a dropdown, the legend or the axis. One line, inside the plot.
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  const layer = svg instanceof SVGSVGElement ? ensureLayer(svg) : null;
  const host = svg instanceof SVGSVGElement ? svg.parentElement : null;
  const area = svg instanceof SVGSVGElement ? plotBox(svg) : null;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  if (layer && host && area) {
    if (card.parentElement !== layer) layer.append(card);
    card.dataset.anchor = 'plot';
    const box = host.getBoundingClientRect();
    const left = area.left - box.left;
    const right = area.right - box.left;
    // Only the part of the plot that is on screen below the sticky header carries the call.
    const header = document.querySelector('header')?.getBoundingClientRect();
    const floor = Math.max(0, header ? header.bottom : 0);
    const top = Math.max(area.top, floor) - box.top;
    const bottom = Math.min(area.bottom, vh) - box.top;
    if (right - left > 80 && bottom - top > 30) {
      card.style.inset = 'auto';
      card.style.left = `${Math.round(left)}px`;
      card.style.top = `${Math.round(top)}px`;
      card.style.width = `${Math.round(right - left)}px`;
      card.style.height = `${Math.round(bottom - top)}px`;
    }
  } else {
    if (card.parentElement !== document.body) document.body.append(card);
    delete card.dataset.anchor;
    card.style.removeProperty('left');
    card.style.removeProperty('top');
    card.style.removeProperty('width');
    card.style.removeProperty('height');
    card.style.removeProperty('inset');
  }
  const room = Math.max(120, (card.style.width ? Number.parseFloat(card.style.width) : vw) - 16);
  let size = vw <= 700 ? 16 : 26;
  card.style.fontSize = `${size}px`;
  // The plate is measured, not the card: the card is always as wide as the plot.
  while (size > 11 && words.getBoundingClientRect().width > room) {
    size -= 1;
    card.style.fontSize = `${size}px`;
  }
  card.dataset.on = '1';
  seatWinCard();
  window.setTimeout(() => {
    if (card instanceof HTMLElement) card.dataset.on = '0';
  }, 4200);
}

/**
 * The round call is seated on the first row of the plot that no play plate, figure, prop or C4 chip is on.
 * It is called when the call is made and again when the MVP card lands in the same turn, before either paints.
 */
function seatWinCard() {
  const card = document.querySelector('.csgo-cast-layer > .csgo-win-card[data-on="1"]');
  const words = card?.firstElementChild;
  if (!(card instanceof HTMLElement) || !(words instanceof HTMLElement) || !card.parentElement)
    return;
  const room = card.clientHeight;
  const step = 6;
  const hits = (): number => {
    const mine = words.getBoundingClientRect();
    let hit = 0;
    for (const node of card.parentElement!.querySelectorAll(
      '.csgo-moment-tag, .csgo-moment-fig, .csgo-play, .csgo-c4',
    )) {
      const r = node.getBoundingClientRect();
      const w = Math.min(mine.right, r.right) - Math.max(mine.left, r.left);
      const h = Math.min(mine.bottom, r.bottom) - Math.max(mine.top, r.top);
      if (w > 0 && h > 0) hit += w * h;
    }
    return hit;
  };
  let best = { top: 8, hit: Infinity };
  for (let top = 8; top <= Math.max(8, room - words.offsetHeight - 4); top += step) {
    card.style.paddingTop = `${top}px`;
    const hit = hits();
    if (hit < best.hit) best = { top, hit };
    if (hit === 0) break;
  }
  card.style.paddingTop = `${best.top}px`;
}

/**
 * After a reset the whiteout, the scope and the eco row all end on the same frame: the first one in
 * which every plotted point is back in the plot. Checked per frame, so none of them lingers.
 */
function watchRestore() {
  resetting = true;
  window.cancelAnimationFrame(resetFrame);
  const started = performance.now();
  let gap = false;
  const step = () => {
    resetFrame = 0;
    const svg = document.querySelector('[data-testid="d3-chart-svg"]');
    if (!(svg instanceof SVGSVGElement) || !document.documentElement.classList.contains('csgo')) {
      resetting = false;
      return;
    }
    const layer = svg.querySelector('.canvas-point-layer') as {
      scatterPoints?: () => { opacity: number; faded?: boolean }[];
    } | null;
    const total = (layer?.scatterPoints?.() ?? []).filter((p) => p.opacity > 0.5).length;
    const view = plotBox(svg);
    const here = pointsOf(svg).length;
    const back = total > 0 && view !== null && here >= total;
    if (!back) gap = true;
    const age = performance.now() - started;
    // Nothing was out of the plot: there is nothing to restore, the whiteout runs its own course.
    if (back && !gap && age > 900) {
      resetting = false;
      return;
    }
    const late = age > 4200;
    if ((back && gap) || late) {
      resetting = false;
      const veil = takeHtml(document.querySelector('.csgo-flash'));
      if (veil) veil.dataset.on = '0';
      const host = svg.parentElement;
      const scopeLayer = ensureLayer(svg);
      if (host && scopeLayer) placeScope(scopeLayer, host, 1, pointer, svg);
      zoomK = 1;
      sweep();
      return;
    }
    resetFrame = window.requestAnimationFrame(step);
  };
  resetFrame = window.requestAnimationFrame(step);
}

function flashbang() {
  const found = takeHtml(document.querySelector('.csgo-flash'));
  const veil = found ?? document.createElement('div');
  if (!found) {
    veil.className = 'csgo-flash';
    veil.setAttribute('aria-hidden', 'true');
    document.body.append(veil);
  }
  // The flash whites out the plot only: the controls, legend and header stay readable and clickable.
  const chart = document.querySelector('[data-testid="d3-chart-svg"]');
  const area = chart instanceof SVGSVGElement ? shownBox(chart) : null;
  if (veil instanceof HTMLElement && area) {
    veil.style.inset = 'auto';
    veil.style.left = `${Math.round(area.left)}px`;
    veil.style.top = `${Math.round(area.top)}px`;
    veil.style.width = `${Math.round(area.right - area.left)}px`;
    veil.style.height = `${Math.round(area.bottom - area.top)}px`;
  }
  veil.dataset.on = '0';
  void (veil as HTMLElement).offsetWidth;
  veil.dataset.on = area ? '1' : '0';
  window.setTimeout(() => {
    if (veil instanceof HTMLElement) veil.dataset.on = '0';
  }, 1700);
  pushKill(zh() ? '闪光弹' : 'FLASH');
  say('clear', 'voclear');
}

function exportSweep() {
  const found = takeHtml(document.querySelector('.csgo-ace-sweep'));
  const bar = found ?? document.createElement('div');
  if (!found) {
    bar.className = 'csgo-ace-sweep';
    bar.setAttribute('aria-hidden', 'true');
    bar.replaceChildren(htmlEl('i'), htmlEl('b', {}, zh() ? '五杀' : 'ACE'));
    document.body.prepend(bar);
  }
  const label = bar.querySelector('b');
  if (label) label.textContent = zh() ? '五杀' : 'ACE';
  bar.dataset.on = '0';
  void bar.offsetWidth;
  bar.dataset.on = '1';
  window.setTimeout(() => {
    if (bar instanceof HTMLElement) bar.dataset.on = '0';
  }, 2800);
  pushKill(zh() ? 'ACE [漂亮]' : 'ACE [NICE]');
  say('nice', 'nice');
  emitCsgoLine('nice');
}

/** The screen rows the page's own text takes right now (the theme's own art and text are left out), padded a little. */
function stockTextBands(): [number, number][] {
  const bands: [number, number][] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim()) continue;
    let own = false;
    for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
      if (
        /\bcsgo-|^(?:SCRIPT|STYLE|NOSCRIPT)$/.test(
          `${el.getAttribute('class') ?? ''} ${el.tagName}`,
        )
      ) {
        own = true;
        break;
      }
    }
    if (own) continue;
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      if (box.width < 2 || box.height < 2 || box.bottom <= 0 || box.top >= window.innerHeight)
        continue;
      bands.push([box.top - 6, box.bottom + 6]);
    }
  }
  return bands;
}

/** The top of a screen row the runner can cross without passing over the page's own text, nearest the usual lane. */
function entranceLane(height: number): number | null {
  const bands = stockTextBands().sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const band of bands) {
    const last = merged.at(-1);
    if (last && band[0] <= last[1]) last[1] = Math.max(last[1], band[1]);
    else merged.push([band[0], band[1]]);
  }
  const gaps: [number, number][] = [];
  let from = 0;
  for (const [top, bottom] of merged) {
    if (top > from) gaps.push([from, top]);
    from = Math.max(from, bottom);
  }
  if (from < window.innerHeight) gaps.push([from, window.innerHeight]);
  const want = window.innerHeight * 0.14;
  let best: number | null = null;
  for (const [top, bottom] of gaps) {
    if (bottom - top < height) continue;
    const at = Math.min(Math.max(want, top), bottom - height);
    if (best === null || Math.abs(at - want) < Math.abs(best - want)) best = at;
  }
  return best;
}

function playEntrance() {
  if (!document.documentElement.classList.contains('csgo')) return;
  if (document.querySelector('.csgo-entrance')) return;
  const path = location.pathname;
  const chart = /inference|historical|ubench|overview/i.test(path);
  if (chart) {
    // On a chart the s1mple on the plot is the entrance (it drops from the leader to the last point),
    // so no second figure crosses the page over the plot.
    playVoice('ez');
    return;
  }
  const home = /^\/(?:[a-z]{2}(?:-[A-Za-z]+)?)?\/?$/.test(path);
  const node = document.createElement('div');
  node.className = 'csgo-entrance';
  node.dataset.kind = home ? 'home' : 'page';
  node.setAttribute('aria-hidden', 'true');
  node.replaceChildren(
    htmlEl(
      'div',
      { class: 'csgo-run' },
      ...cutout('/decorative/csgo/fig-ct-solid.webp', 'CT', 'ct'),
    ),
  );
  const lane = entranceLane(104);
  if (lane !== null) node.style.setProperty('--csgo-lane', `${Math.round(lane)}px`);
  document.body.append(node);
  // The home pass keeps its full length; any other page gets a quick pass so it never lingers over text.
  window.setTimeout(() => node.remove(), home ? (calm() ? 3000 : 4600) : 1800);
  playVoice('ez');
}

function soon() {
  window.clearTimeout(sweepSoon);
  sweepSoon = window.setTimeout(sweep, 140);
  window.setTimeout(sweep, 520);
}

function onClick(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (buyLatched && buyHeld) {
    releaseBuy();
    return;
  }
  if (target.closest('[data-testid="chart-legend"], [data-slot="chart-legend-wrapper"]')) soon();
  // These clicks always redraw the chart: the riders step out before the first changed frame.
  if (
    target.closest(
      '[data-testid="chart-legend"] label, [data-testid="scatter-log-scale"], [data-testid="scatter-hide-non-optimal"]',
    ) &&
    document.documentElement.classList.contains('csgo')
  )
    holdRiders();
  if (target.closest('[data-testid="export-png-button"]')) {
    exportSweep();
    return;
  }
  if (target.closest('[data-testid="scatter-log-scale"]'))
    window.setTimeout(() => halftime('log'), 350);
  if (target.closest('[data-testid="scatter-hide-non-optimal"]')) {
    // The Molotov belongs to switching Optimal Only on; switching it off shows the dominated points again.
    const throwIfOn = () => {
      const switchEl = document.querySelector('[data-testid="scatter-hide-non-optimal"]');
      if (switchEl?.getAttribute('aria-checked') === 'true') throwMolotov();
    };
    window.setTimeout(throwIfOn, 520);
    window.setTimeout(throwIfOn, 1300);
  }
  if (target.closest('[data-testid="zoom-reset-button"], [data-testid="scatter-reset-filter"]')) {
    flashbang();
    blindReset(stageNow);
    watchRestore();
    followZoom(2200);
    soon();
    return;
  }
  const hit = target.closest('[data-testid="d3-chart-svg"]');
  if (!(hit instanceof SVGSVGElement)) return;
  chartClickAt = Date.now();
  // Reading the points and laying the pin's pieces measures the page: that happens after the click's own turn, so the stock handlers answer first.
  const clickX = event.clientX;
  const clickY = event.clientY;
  window.setTimeout(() => onChartClick(hit, clickX, clickY), 0);
}

// The pin's pieces wait for the click's own frame (the panel appears in it) to paint before they are laid.
const PIN_LAG = 45;

function onChartClick(svg: SVGSVGElement, clickX: number, clickY: number) {
  const seats = pointsOf(svg);
  let nearest: Seat | null = null;
  let best = 42;
  for (const seat of seats) {
    const dist = Math.hypot(seat.clientX - clickX, seat.clientY - clickY);
    if (dist < best) {
      best = dist;
      nearest = seat;
    }
  }
  const stage = ensureLayer(svg);
  if (nearest) {
    // The newest pin wins: whatever the last pin put on the chart is cleared before the new one speaks.
    if (stage) {
      clearMoments(stage);
      stage.querySelector('.csgo-wire')?.remove();
      // The last pin's chip leaves with it, so its KIT and StatTrak values never show on the new point.
      stage.querySelector('[data-chart-cast="c4"]')?.remove();
    }
    const site = siteOf(svg, nearest.clientX, nearest.clientY);
    const fuse = fuseOf(nearest);
    plant = {
      name: nearest.name,
      key: nearest.key,
      clientX: nearest.clientX,
      clientY: nearest.clientY,
      at: Date.now(),
      fuse,
      e2el: num(nearest.datum?.median_e2el),
      site,
      kit: kitOf(nearest),
      st: nearest.fake ? 0 : bumpStatTrak(statTrakOf(nearest)),
      flag: caseOf(nearest),
      fake: nearest.fake,
    };
    const pinned = plant;
    // The pin's theme work (kill lines, props, plays, chip) runs after the stock handlers, off the click's own turn.
    window.setTimeout(() => {
      if (plant !== pinned) return;
      const where = site === 'mid' ? (zh() ? '中路' : 'mid') : site;
      pushKill(
        zh() ? `炸弹已安放 ${where}` : `Bomb planted ${site === 'mid' ? 'mid' : `at ${site}`}`,
      );
      // Only a series the chart shows is named in a kill line.
      if (!nearest.fake)
        pushKill(
          `${callName(nearest.name)} [C4] ${(fuse / 1000).toFixed(1)}s${pinned.e2el === null ? '' : ' E2EL'}`,
        );
      if (pinned.st > 0)
        pushKill(
          zh()
            ? `${callName(nearest.name)} [StatTrak™] 第 ${pinned.st} 次标记`
            : `${callName(nearest.name)} [StatTrak™] ${pinned.st} ${pinned.st === 1 ? 'pin' : 'pins'}`,
        );
      say('planted', 'bombpl');
      const momentLayer = ensureLayer(svg);
      const momentHost = svg.parentElement;
      if (momentLayer && momentHost) {
        const ctNode = momentLayer.querySelector('[data-chart-cast="ct"]');
        const tNode = momentLayer.querySelector('[data-chart-cast="t"]');
        if (ctNode instanceof HTMLElement) delete ctNode.dataset.toss;
        if (tNode instanceof HTMLElement) delete tNode.dataset.zap;
        const ctBox = ctNode instanceof HTMLElement ? ctNode.getBoundingClientRect() : null;
        const thrower = ctBox
          ? { x: ctBox.left + ctBox.width / 2, y: ctBox.top + ctBox.height * 0.35 }
          : null;
        // One moment at a time: a wallbang, the door or a noscope speaks first, the AWP drop next, the Zeus last.
        const played = pinPlay(
          { svg, layer: momentLayer, host: momentHost },
          {
            seat: nearest,
            shooter: thrower,
            // The zoom as it is at the pin, not the last one the cast noted: the plate prints what the chart is at.
            zoom: (svg as SVGSVGElement & { __zoom?: { k?: number } }).__zoom?.k ?? zoomK,
            pins: pinned.st,
          },
        );
        const dropped = awpDrop(momentLayer, momentHost, svg, nearest, thrower, played);
        if (dropped && !played && ctNode instanceof HTMLElement) {
          ctNode.dataset.toss = '1';
          window.setTimeout(() => delete ctNode.dataset.toss, 1400);
        }
        const zeus = zeusOf(svg, nearest, seats);
        if (zeus) {
          zeusArc(momentLayer, momentHost, svg, nearest, zeus, played || dropped);
          if (!played && !dropped && tNode instanceof HTMLElement) {
            tNode.dataset.zap = '1';
            window.setTimeout(() => delete tNode.dataset.zap, 1600);
          }
        }
      }
      const words = fanCopy();
      const planted = pinned;
      if (planted.kit !== null) {
        const ttft = formatHoverValue(planted.kit);
        window.setTimeout(() => {
          if (plant !== planted) return;
          pushKill(words.kitFeed(callName(planted.name), ttft));
          playClip('kit');
        }, 1500);
      }
      if (planted.flag !== null) {
        const caseNum = planted.flag.num;
        window.setTimeout(
          () => {
            if (plant !== planted) return;
            pushKill(words.owFeed(caseNum, callName(planted.name)));
            playClip('click');
          },
          planted.kit === null ? 1500 : 3000,
        );
      }
      emitCsgoLine('spotted');
      nextBeep = 0;
      // Everything bound to the pin (chip, kit, fuse, wires, plant ring) is read from this pin right now.
      const pinHost = svg.parentElement;
      if (stage && pinHost) placeBomb(stage, pinHost, svg, seats);
    }, PIN_LAG);
    soon();
    return;
  }
  if (plant) {
    if (stage) {
      clearMoments(stage);
      stage.querySelector('.csgo-wire')?.remove();
    }
    const left = Math.max(0, plant.fuse - (Date.now() - plant.at)) / 1000;
    const hostNode = svg.parentElement;
    const played =
      stage && hostNode && !plant.fake
        ? defuseMoment(
            stage,
            hostNode,
            svg,
            { x: plant.clientX, y: plant.clientY },
            { left, burning: burningNow(hostNode) },
            callName(plant.name),
          )
        : false;
    pushKill(
      plant.kit === null
        ? zh()
          ? `拆包 [CT] 剩 ${left.toFixed(1)}秒`
          : `Defuse [CT] ${left.toFixed(1)}s left`
        : fanCopy().kitDefuse(left.toFixed(1)),
    );
    say('defusing', 'bombdef');
    if (plant.kit !== null) window.setTimeout(() => playClip('kitequip'), 420);
    plant = null;
    if (stage && hostNode) placeBomb(stage, hostNode, svg, seats);
    window.setTimeout(() => {
      const words = fanCopy();
      addRound('ct');
      flashWin(words.ctRound);
      pushKill(words.ctRound);
      playClip('ctwin');
      announceScore();
    }, 1700);
    // The star waits until a ninja or Olofpass play has been named and has left the chart.
    window.setTimeout(
      () => {
        const now = primarySeats();
        const mvpLayer = now.svg ? ensureLayer(now.svg) : null;
        if (now.svg && mvpLayer && now.svg.parentElement)
          mvpStar(mvpLayer, now.svg.parentElement, now.svg, now.seats);
        seatWinCard();
      },
      played ? SCENE_HOLD + SCENE_LIFE + 300 : 1700,
    );
    soon();
  }
}

let burnAt = 0;

/** The T side tosses a molotov onto the points the frontier dominates, read from what is plotted now. */
function throwMolotov() {
  if (Date.now() - burnAt < 5200) return;
  const { svg, seats } = primarySeats();
  const host = svg?.parentElement;
  if (!svg || !host) return;
  const burn = burnPlan(seats, axisText(svg, '.x-axis-label'), axisText(svg, '.y-axis-label'));
  if (!burn) return;
  burnAt = Date.now();
  const node = lightBurn(host, burn);
  const words = fanCopy();
  pushKill(words.molotov(String(burn.pct), burn.seats.length));
  say('go');
  playClip('molotov');
  window.setTimeout(() => {
    // A burning defuse keeps the fire up until its scene has left the chart.
    if (node.dataset.hold !== '1') node.remove();
  }, 5000);
}

function onDouble(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (!target.closest('[data-testid="d3-chart-svg"]')) return;
  flashbang();
  followZoom(2200);
}

function primarySeats(): { svg: SVGSVGElement | null; seats: Seat[] } {
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  return svg instanceof SVGSVGElement ? { svg, seats: pointsOf(svg) } : { svg: null, seats: [] };
}

function toggleBoard(autoHide: boolean) {
  if (boardOpen()) {
    hideBoard();
    return;
  }
  const { svg, seats } = primarySeats();
  // A plate from the last time must not sit under the board.
  // One that has not had its own time on screen yet leaves when it has, not before.
  for (const node of document.querySelectorAll<HTMLElement>(
    '[data-chart-cast^="csgo-ace"], .csgo-ace-tag, .csgo-ace-ct, .csgo-ace-kill',
  ))
    retire(node);
  showBoard(svg, seats, autoHide);
  if (!stageNow()) return;
  // The board covers a good part of the plot, so the ACE plate and the CT step onto the chart once the board has left.
  // On a phone the chart can be below the screen then; it is brought into view first, as the visitor asked for the board.
  const watch = window.setInterval(() => {
    if (boardOpen()) return;
    window.clearInterval(watch);
    const lateSvg = primarySeats().svg;
    let wait = 0;
    if (lateSvg && window.matchMedia('(max-width: 700px)').matches) {
      const rect = lateSvg.getBoundingClientRect();
      const seen = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
      if (seen < rect.height * 0.6) {
        lateSvg.scrollIntoView({
          block: 'center',
          behavior: calm() ? 'auto' : 'smooth',
        });
        wait = 700;
      }
    }
    window.setTimeout(() => {
      const later = stageNow();
      if (later) aceMoment(later, primarySeats().seats);
    }, wait);
  }, 250);
  window.setTimeout(() => window.clearInterval(watch), 60_000);
}

function onKey(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]'))
    return;
  if (event.key === 'Escape') {
    hideBoard();
    if (buyHeld) {
      buyHeld = false;
      buyLatched = false;
      buyHot = -1;
      buyUntil = 0;
      document.querySelector('.csgo-radial')?.remove();
    }
    return;
  }
  // Holding Tab past its first repeat shows the scoreboard. A plain Tab still moves focus.
  if (event.key === 'Tab') {
    if (event.repeat && !boardOpen() && document.querySelector('[data-testid="d3-chart-svg"]')) {
      toggleBoard(false);
    }
    return;
  }
  if (event.key.toLowerCase() !== 'b') return;
  if (event.repeat) return;
  if (buyLatched) {
    // A second tap of B closes a latched wheel.
    releaseBuy();
    return;
  }
  buyHeld = true;
  buyDown = Date.now();
  buyUntil = Date.now() + 60000;
}

function releaseBuy() {
  const pick = buyHot;
  buyLatched = false;
  buyHeld = false;
  buyUntil = 0;
  document.querySelector('.csgo-radial')?.remove();
  if (pick >= 0) ringSeries(pick);
  buyHot = -1;
}

function onKeyUp(event: KeyboardEvent) {
  if (event.key === 'Tab') {
    hideBoard();
    return;
  }
  if (event.key.toLowerCase() !== 'b') return;
  // A quick tap with no wedge chosen latches the wheel open; holding B and letting go closes it.
  if (buyHeld && buyHot < 0 && Date.now() - buyDown < 280) {
    buyLatched = true;
    return;
  }
  if (buyLatched) return;
  releaseBuy();
}

function onBoardEvent() {
  toggleBoard(true);
}

/** Phone and recipe path to the scope: zoom in on the leading point the way a wheel would, or reset when already zoomed. */
function onScopeEvent() {
  const { svg } = primarySeats();
  if (!svg) return;
  if (zoomK > 1.1) {
    const reset = document.querySelector('[data-testid="zoom-reset-button"]');
    if (reset instanceof HTMLElement) reset.click();
    return;
  }
  const hostBox = (svg.parentElement ?? svg).getBoundingClientRect();
  const seen = Math.min(hostBox.bottom, window.innerHeight) - Math.max(hostBox.top, 0);
  const away = seen < Math.min(240, hostBox.height * 0.5);
  // The chart is mostly off screen (a tap on the phone drawer): bring it into view, then zoom where the visitor looks.
  if (away) (svg.parentElement ?? svg).scrollIntoView({ block: 'center', behavior: 'auto' });
  window.setTimeout(
    () => {
      // The zoom keeps the point under it fixed only away from the plot's edges: aim at the best point that is not near one.
      const all = pointsOf(svg);
      const plot = plotBox(svg);
      const roomX = plot ? (plot.right - plot.left) * 0.25 : 0;
      const roomY = plot ? (plot.bottom - plot.top) * 0.25 : 0;
      const inner = plot
        ? all.filter(
            (seat) =>
              seat.clientX >= plot.left + roomX &&
              seat.clientX <= plot.right - roomX &&
              seat.clientY >= plot.top + roomY &&
              seat.clientY <= plot.bottom - roomY,
          )
        : all;
      const lead = ranked(inner.length > 0 ? inner : all)[0];
      const box = svg.getBoundingClientRect();
      // The chart zooms about the wheel's point measured from the plot's corner, so the point sits one margin further on.
      const marginX = plot ? plot.left - box.left : 0;
      const marginY = plot ? plot.top - box.top : 0;
      const x = (lead ? lead.clientX : box.left + box.width / 2) - marginX;
      const y = (lead ? lead.clientY : box.top + box.height / 2) - marginY;
      for (let step = 0; step < 3; step += 1) {
        window.setTimeout(() => {
          svg.dispatchEvent(
            new WheelEvent('wheel', {
              bubbles: true,
              cancelable: true,
              shiftKey: true,
              deltaY: -300,
              clientX: x,
              clientY: y,
            }),
          );
        }, step * 140);
      }
    },
    away ? 260 : 0,
  );
  followZoom(2200);
}

function onBuyEvent() {
  const count =
    buyNames.length > 0
      ? buyNames.length
      : legendNames(document.querySelector('[data-testid="d3-chart-svg"]') as SVGSVGElement).length;
  if (count === 0) return;
  buyHot = (buyHot + 1) % count;
  holdBuy(4200);
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  if (svg instanceof SVGSVGElement) {
    const layer = ensureLayer(svg);
    const host = svg.parentElement;
    if (layer && host) maybeRadial(layer, host, svg, []);
  }
  ringSeries(buyHot);
}

/** Reads the live zoom scale. True when the scale moved enough to matter. */
function readZoom(first: SVGSVGElement): boolean {
  const zoom = (first as SVGSVGElement & { __zoom?: { k?: number } }).__zoom?.k ?? 1;
  const crossed = zoom < 1.03 !== zoomK < 1.03;
  if (Math.abs(zoom - zoomK) <= 0.08 && !crossed) return false;
  zoomK = zoom;
  // Points that leave the view through zoom or pan are not dropped series.
  smoked = new Map();
  lastGroups = new Map();
  armedJump = '';
  say('coldzera', 'volets');
  return true;
}

let burstUntil = 0;
let burstFrame = 0;

/** After a wheel, pinch, tap or a reset the scale keeps moving for a second: follow it per frame. */
function followZoom(ms = 1800) {
  burstUntil = Math.max(burstUntil, Date.now() + ms);
  if (burstFrame) return;
  const step = () => {
    burstFrame = 0;
    if (Date.now() > burstUntil || document.visibilityState === 'hidden') return;
    const svg = document.querySelector('[data-testid="d3-chart-svg"]');
    if (svg instanceof SVGSVGElement) {
      const live = (svg as SVGSVGElement & { __zoom?: { k?: number } }).__zoom?.k ?? 1;
      const layer = ensureLayer(svg);
      const host = svg.parentElement;
      if (layer && host) {
        readZoom(svg);
        const showing = layer.querySelector(':scope > .csgo-scope') !== null;
        if (showing || live > 1.1) placeScope(layer, host, live, pointer, svg);
      }
    }
    burstFrame = window.requestAnimationFrame(step);
  };
  burstFrame = window.requestAnimationFrame(step);
}

function onWheel(event: WheelEvent) {
  noteFocus(event.clientX, event.clientY);
  followZoom();
}

function onTouch(event: TouchEvent) {
  if (event.touches.length >= 2) {
    const a = event.touches[0]!;
    const b = event.touches[1]!;
    noteFocus((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  }
  followZoom();
}

let radarAt = 0;
let radarSeat: { x: number; y: number } | null = null;

/** The corner radar picture follows the free space on the screen instead of a fixed corner. */
function placeRadar(svg: SVGSVGElement) {
  const now = Date.now();
  if (now - radarAt < 700) return;
  radarAt = now;
  const inset = document.querySelector('.csgo-radar-inset');
  if (!(inset instanceof HTMLElement)) return;
  const box = inset.getBoundingClientRect();
  if (box.width < 20) return;
  const spot = seatRadar(
    svg,
    pointsOf(svg),
    Math.round(box.width),
    Math.round(box.height),
    radarSeat,
  );
  radarSeat = { x: spot.x, y: spot.y };
  inset.style.setProperty('--radar-x', `${Math.round(spot.x)}px`);
  inset.style.setProperty('--radar-y', `${Math.round(spot.y)}px`);
  inset.dataset.seated = spot.free ? 'free' : 'tight';
}

/* ---------- redraw gate: riders are never seen off the lines ---------- */

let snapping = false;
let gateSvg: SVGSVGElement | null = null;
let gateSig = '';
let gateTimer = 0;
let gateTries = 0;
let gateObserver: MutationObserver | null = null;
const RIDERS =
  '.csgo-actor[data-chart-cast="ct"], .csgo-actor[data-chart-cast="t"], .csgo-actor[data-chart-cast="coldzera"], .csgo-actor[data-chart-cast="chicken-line"], .csgo-jump';

/** What the lines look like right now: every drawn path, whether it is shown, and the plot size. */
function lineSig(svg: SVGSVGElement): string {
  const parts: string[] = [svg.getAttribute('width') ?? '', svg.getAttribute('height') ?? ''];
  const layer = svg.querySelector('.rooflines-layer');
  for (let node: Element | null = layer; node && node !== svg; node = node.parentElement)
    parts.push(node.getAttribute('transform') ?? '');
  for (const node of svg.querySelectorAll('.rooflines-layer path.roofline-path')) {
    const shown = (node as SVGElement).style.opacity === '0' ? 0 : 1;
    parts.push(`${shown}${node.getAttribute('d') ?? ''}`);
  }
  return parts.join('|');
}

function holdRiders() {
  const root = document.documentElement;
  if (root.dataset.csgoReseat !== '1') {
    root.dataset.csgoReseat = '1';
  }
  window.clearTimeout(gateTimer);
  gateTries = 0;
  gateTimer = window.setTimeout(reseatRiders, 170);
}

/** Every rider is put back on a line the chart shows now, and only then shown again. */
function reseatRiders() {
  const root = document.documentElement;
  const nodes = [...document.querySelectorAll<HTMLElement>(RIDERS)];
  for (const node of nodes) node.style.transition = 'none';
  snapping = true;
  try {
    sweep();
  } finally {
    snapping = false;
  }
  const placed = [...document.querySelectorAll<HTMLElement>(RIDERS)];
  // A rider with no line in view and no eco row is not shown yet: the lines may still be settling.
  const adrift = placed.filter(
    (node) =>
      node.dataset.rail !== '1' &&
      node.dataset.eco !== '1' &&
      !(node.classList.contains('csgo-jump') && node.dataset.settled !== '1'),
  );
  if (adrift.length > 0 && gateTries < 18) {
    gateTries += 1;
    gateTimer = window.setTimeout(reseatRiders, 140);
    return;
  }
  gateTries = 0;
  for (const node of placed) void node.offsetWidth;
  delete root.dataset.csgoReseat;
  window.requestAnimationFrame(() => {
    for (const node of placed) node.style.removeProperty('transition');
  });
}

let plotSig = '';

/** Marks the chart as moving whenever the set of visible points changes (a model switch swaps them without a line redraw). */
function notePlotted(svg: SVGSVGElement) {
  const seats = pointsOf(svg);
  const sig = `${seats.length}|${seats
    .slice(0, 6)
    .map((seat) => `${Math.round(seat.clientX)},${Math.round(seat.clientY)}`)
    .join(';')}`;
  if (sig !== plotSig) {
    plotSig = sig;
    chartState.changedAt = Date.now();
  }
}

function onRedraw() {
  const svg = gateSvg;
  if (!svg || !document.documentElement.classList.contains('csgo')) return;
  const sig = lineSig(svg);
  if (sig === gateSig) return;
  gateSig = sig;
  chartState.changedAt = Date.now();
  holdRiders();
}

/** Watches the first chart's lines. A redraw hides the riders the moment it happens (before the next paint). */
function watchRedraw(svg: SVGSVGElement) {
  if (gateSvg === svg) return;
  gateObserver?.disconnect();
  const first = gateSvg !== null;
  gateSvg = svg;
  gateSig = lineSig(svg);
  gateObserver = new MutationObserver(onRedraw);
  gateObserver.observe(svg, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['d', 'style', 'width', 'height', 'transform'],
  });
  const host = svg.parentElement;
  if (host) gateObserver.observe(host, { childList: true });
  if (first) holdRiders();
}

function unwatchRedraw() {
  gateObserver?.disconnect();
  gateObserver = null;
  gateSvg = null;
  gateSig = '';
  window.clearTimeout(gateTimer);
  delete document.documentElement.dataset.csgoReseat;
}

function sweep() {
  if (!document.documentElement.classList.contains('csgo')) return;
  if (document.visibilityState === 'hidden') return;
  const charts = [...document.querySelectorAll('[data-testid="d3-chart-svg"]')].filter(
    (node): node is SVGSVGElement => node instanceof SVGSVGElement,
  );
  const has = charts.length > 0 ? '1' : '0';
  if (document.documentElement.dataset.csgoChart !== has)
    document.documentElement.dataset.csgoChart = has;
  if (charts.length === 0) return;
  const first = charts[0];
  if (!first) return;
  watchRedraw(first);
  notePlotted(first);
  readZoom(first);
  watchAxes(first);
  const here = pointsOf(first);
  watchStatistic(first, here);
  armJump();
  charts.forEach((svg, index) => {
    placeCast(svg, index === 0);
  });
  tickAudio(here);
  placeRadar(first);
  if (here.length > 0 && chartSettled(1200)) {
    const seen = stageNow();
    if (seen)
      rememberFullView(
        seen,
        here.filter((seat) => !seat.fake),
      );
  }
  if (!plant && here.length > 0 && chartSettled(1200)) {
    const play = stageNow();
    // The knife round and Rush B hold the chart for their length; the clutch badge waits its turn.
    if (play && chartSettled(1500) && !playsBusy() && !knifeRound(play, here)) rushB(play, here);
    const stage = ensureLayer(first);
    const host = first.parentElement;
    if (stage && host && !playsBusy()) clutchBadge(stage, host, first, here);
  }
  if (!memeSent && chartSettled(900) && here.length > 0) {
    memeSent = true;
    window.dispatchEvent(new CustomEvent('csgo-meme', { detail: 'shots' }));
    if (!document.querySelector("[data-testid='csgo-line']")) say('position', 'vopos');
  }
}

function scrub() {
  unwatchRedraw();
  for (const node of document.querySelectorAll(
    `.${LAYER}, .csgo-behind, .csgo-gutter[data-dock="axis"], .csgo-entrance, .csgo-flash, .csgo-win-card, .csgo-ace-sweep, .csgo-board`,
  ))
    node.remove();
  for (const column of document.querySelectorAll<HTMLElement>('[data-csgo-gutter]'))
    delete column.dataset.csgoGutter;
  delete document.documentElement.dataset.csgoChart;
  plant = null;
  smoked = new Map();
  lastGroups = new Map();
  scopeKey = '';
  resetClutch();
  resetStatTrak();
  resetPlays();
  delete document.documentElement.dataset.csgoClip;
  delete document.documentElement.dataset.csgoClips;
  leaderName = '';
  leaderSeat = null;
  buyHeld = false;
  buyHot = -1;
  clearFeed();
  clearSetPieces();
}

let moveFrame = 0;

function onMove(event: PointerEvent) {
  pointer = { x: event.clientX, y: event.clientY };
  if (moveFrame) return;
  moveFrame = window.requestAnimationFrame(() => {
    moveFrame = 0;
    trackScope(pointer.x, pointer.y);
    hotFromPointer();
  });
}

function onClass() {
  if (document.documentElement.classList.contains('csgo')) playEntrance();
  else {
    for (const wait of [120, 900]) {
      window.setTimeout(() => {
        if (!document.documentElement.classList.contains('csgo')) scrub();
      }, wait);
    }
  }
}

export function mountCsgoCast(): () => void {
  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('click', onClick, true);
  document.addEventListener('dblclick', onDouble, true);
  document.addEventListener('wheel', onWheel, { passive: true, capture: true });
  document.addEventListener('touchstart', onTouch, { passive: true, capture: true });
  document.addEventListener('touchmove', onTouch, { passive: true, capture: true });
  document.addEventListener('touchend', onTouch, { passive: true, capture: true });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('csgo-board', onBoardEvent);
  window.addEventListener('csgo-buy', onBuyEvent);
  window.addEventListener('csgo-scope', onScopeEvent);
  const observer = new MutationObserver(onClass);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  onClass();
  const timer = window.setInterval(sweep, 280);
  const unplays = mountPlays(stageNow);
  sweep();
  return () => {
    unplays();
    window.clearInterval(timer);
    window.clearTimeout(sweepSoon);
    observer.disconnect();
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('dblclick', onDouble, true);
    document.removeEventListener('wheel', onWheel, true);
    document.removeEventListener('touchstart', onTouch, true);
    document.removeEventListener('touchmove', onTouch, true);
    document.removeEventListener('touchend', onTouch, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('csgo-board', onBoardEvent);
    window.removeEventListener('csgo-buy', onBuyEvent);
    window.removeEventListener('csgo-scope', onScopeEvent);
    scrub();
  };
}
