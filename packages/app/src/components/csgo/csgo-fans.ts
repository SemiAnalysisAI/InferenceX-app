/**
 * Chart-bound fan moments: the round economy read from the $/chip/hr table, the defuse kit read from
 * median TTFT, the Overwatch case read from the stock known-issue list, and the molotov read from the
 * points the frontier dominates. Reads only; the cast decides when to draw.
 */
import { KNOWN_CONFIG_ISSUES, pointMatchesIssue } from '@/lib/benchmarks/known-issues';

import { htmlEl } from './csgo-dom';
import { lowerBetter, num, type Seat, zh } from './csgo-geo';
import { FAN_COPY } from './csgo-strings';

export function fanCopy() {
  return zh() ? FAN_COPY.zh : FAN_COPY.en;
}

/* ---------- round economy ---------- */

/** Chip name from a legend row id (`checkbox-b300_dynamo-trt_mtp`) or a hardware key. */
export function chipOf(source: string | undefined): string {
  return (source ?? '')
    .replace(/^checkbox-/, '')
    .split('_')[0]!
    .toLowerCase();
}

/** Last price seen per chip: the table only lists the chips plotted now, so a series that was just switched off keeps its tier. */
const priceMemo = new Map<string, number>();
/** The text each price input shows, so a label prints what the table prints and never a recomputed figure. */
const priceText = new Map<string, string>();
let priceContext = '';

/** The visitor's own $/chip/hr table, so editing a price moves the tier. */
export function readPrices(): Map<string, number> {
  // A price remembered under another model or cost tier is not this table's price.
  const context = `${location.pathname}|${new URLSearchParams(location.search).get('g_model') ?? ''}|${document.querySelector('[data-testid="cost-tier-selector"]')?.textContent ?? ''}`;
  if (context !== priceContext) {
    priceContext = context;
    priceMemo.clear();
    priceText.clear();
  }
  for (const input of document.querySelectorAll('input[data-testid^="cost-input-"]')) {
    if (!(input instanceof HTMLInputElement)) continue;
    const chip = (input.dataset.testid ?? '').slice('cost-input-'.length).toLowerCase();
    const value = Number.parseFloat(input.value);
    if (chip && Number.isFinite(value) && value > 0) {
      priceMemo.set(chip, value);
      const raw = input.value.trim();
      priceText.set(chip, /^\d+\.\d{3,}$/.test(raw) ? raw : value.toFixed(2));
    }
  }
  return new Map(priceMemo);
}

export interface Econ {
  price: number;
  tier: string;
  name: string;
  weapon: string;
  short: string;
}

const LIMITS = [1.15, 1.55, 2];

export function econOf(chip: string, prices: Map<string, number> = readPrices()): Econ | null {
  const price = prices.get(chip);
  if (price === undefined) return null;
  const tiers = fanCopy().tiers;
  const index = LIMITS.findIndex((limit) => price <= limit);
  const tier = tiers[index === -1 ? 3 : index]!;
  return {
    price,
    tier: tier.id,
    name: tier.name,
    weapon: tier.weapon,
    short: `$${priceText.get(chip) ?? price.toFixed(2)} ${tier.weapon}`,
  };
}

/* ---------- defuse kit ---------- */

export const KIT_TTFT = 1.5;

export function kitOf(seat: Seat): number | null {
  const ttft = num(seat.datum?.median_ttft);
  return ttft !== null && ttft < KIT_TTFT ? ttft : null;
}

/** The nearest point of the same series that does better on the y axis: the wire goes there. */
const stackOf = (item: Seat) => (item.datum as { hwKey?: unknown } | undefined)?.hwKey ?? item.hw;

export function wirePartner(seat: Seat, seats: Seat[], yLow: boolean): Seat | null {
  const y = num(seat.datum?.y);
  if (y === null) return null;
  let best: Seat | null = null;
  let gap = Infinity;
  for (const other of seats) {
    if (other === seat || stackOf(other) !== stackOf(seat)) continue;
    const oy = num(other.datum?.y);
    if (oy === null || (yLow ? oy >= y : oy <= y)) continue;
    const dist = Math.hypot(other.clientX - seat.clientX, other.clientY - seat.clientY);
    if (dist < gap) {
      gap = dist;
      best = other;
    }
  }
  return best;
}

export function drawWire(
  layer: HTMLElement,
  host: HTMLElement,
  from: { x: number; y: number } | null,
  to: { x: number; y: number } | null,
) {
  const found = layer.querySelector('.csgo-wire');
  if (!from || !to) {
    found?.remove();
    return;
  }
  const box = host.getBoundingClientRect();
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 28) {
    found?.remove();
    return;
  }
  const trim = 11;
  const ax = from.x - box.left + (dx / len) * trim;
  const ay = from.y - box.top + (dy / len) * trim;
  const bx = to.x - box.left - (dx / len) * trim;
  const by = to.y - box.top - (dy / len) * trim;
  const svg = (found ??
    (() => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      node.setAttribute('class', 'csgo-wire');
      node.dataset.testid = 'csgo-wire';
      node.setAttribute('aria-hidden', 'true');
      node.innerHTML = '<line class="csgo-wire-line"/><circle r="3"/><circle r="3"/>';
      layer.append(node);
      return node;
    })()) as SVGSVGElement;
  svg.setAttribute('width', String(Math.round(box.width)));
  svg.setAttribute('height', String(Math.round(box.height)));
  const line = svg.querySelector('line');
  const [c1, c2] = svg.querySelectorAll('circle');
  line?.setAttribute('x1', ax.toFixed(1));
  line?.setAttribute('y1', ay.toFixed(1));
  line?.setAttribute('x2', bx.toFixed(1));
  line?.setAttribute('y2', by.toFixed(1));
  c1?.setAttribute('cx', ax.toFixed(1));
  c1?.setAttribute('cy', ay.toFixed(1));
  c2?.setAttribute('cx', bx.toFixed(1));
  c2?.setAttribute('cy', by.toFixed(1));
}

/* ---------- overwatch ---------- */

export interface Case {
  num: string;
  hwKey: string;
}

export function caseOf(seat: Seat): Case | null {
  const datum = seat.datum as
    | { hwKey?: unknown; precision?: unknown; run_url?: unknown }
    | undefined;
  if (!datum || typeof datum.hwKey !== 'string') return null;
  const point = {
    hwKey: datum.hwKey,
    precision: typeof datum.precision === 'string' ? datum.precision : '',
    run_url: typeof datum.run_url === 'string' ? datum.run_url : undefined,
  };
  const issue = KNOWN_CONFIG_ISSUES.find((entry) => pointMatchesIssue(entry, point));
  if (!issue) return null;
  return { num: issue.issueRef.split('#')[1] ?? issue.issueRef, hwKey: issue.hwKey };
}

export function flaggedSeats(seats: Seat[], flag: Case): Seat[] {
  return seats.filter((seat) => {
    const other = caseOf(seat);
    return other !== null && other.hwKey === flag.hwKey && other.num === flag.num;
  });
}

export function drawFlagRings(layer: HTMLElement, host: HTMLElement, seats: Seat[]) {
  const found = layer.querySelector('.csgo-ow-rings');
  if (seats.length === 0) {
    found?.remove();
    return;
  }
  const box = host.getBoundingClientRect();
  const styles = seats
    .slice(0, 16)
    .map(
      (seat) =>
        `left:${Math.round(seat.clientX - box.left)}px;top:${Math.round(seat.clientY - box.top)}px`,
    );
  const node = (found as HTMLElement | null) ?? document.createElement('div');
  if (!found) {
    node.className = 'csgo-ow-rings';
    node.dataset.testid = 'csgo-ow-rings';
    node.setAttribute('aria-hidden', 'true');
    layer.append(node);
  }
  paintDots(node, styles);
}

/* ---------- molotov ---------- */

function beats(a: number, b: number, low: boolean): boolean {
  return low ? a <= b : a >= b;
}

export interface Burn {
  seats: Seat[];
  /** Median shortfall of the burning points against the frontier, as a signed percent. */
  pct: number;
}

function strictly(a: number, b: number, low: boolean): boolean {
  return low ? a < b : a > b;
}

export interface Split {
  front: { seat: Seat; x: number; y: number }[];
  dominated: { seat: Seat; x: number; y: number }[];
}

/** Every plotted point, split into the frontier and the points another point beats on both axes. */
export function splitFront(seats: Seat[], xLow: boolean, yLow: boolean): Split {
  const dots = seats
    .map((seat) => ({ seat, x: num(seat.datum?.x), y: num(seat.datum?.y) }))
    .filter((dot): dot is { seat: Seat; x: number; y: number } => dot.x !== null && dot.y !== null);
  const beaten = (dot: { x: number; y: number }) =>
    dots.some(
      (other) =>
        other !== dot &&
        beats(other.x, dot.x, xLow) &&
        beats(other.y, dot.y, yLow) &&
        (strictly(other.x, dot.x, xLow) || strictly(other.y, dot.y, yLow)),
    );
  const front: Split['front'] = [];
  const dominated: Split['dominated'] = [];
  for (const dot of dots) (beaten(dot) ? dominated : front).push(dot);
  return { front, dominated };
}

/**
 * Every dominated point that is plotted now, worst first, with how far the burning points trail the
 * frontier at their x. The count is recomputed from what is drawn, never from a sample of it.
 */
export function burnPlan(seats: Seat[], xLabel: string, yLabel: string): Burn | null {
  const xLow = lowerBetter(xLabel);
  const yLow = lowerBetter(yLabel);
  const { front, dominated } = splitFront(seats, xLow, yLow);
  if (dominated.length < 3) return null;
  const rated = dominated.map((dot) => {
    const reach = front.filter((f) => beats(f.x, dot.x, xLow)).map((f) => f.y);
    const best = reach.length === 0 ? NaN : yLow ? Math.min(...reach) : Math.max(...reach);
    const short =
      best > 0 && dot.y > 0 ? (yLow ? (dot.y - best) / dot.y : (best - dot.y) / best) : NaN;
    return { seat: dot.seat, short };
  });
  rated.sort(
    (a, b) => (Number.isNaN(b.short) ? -1 : b.short) - (Number.isNaN(a.short) ? -1 : a.short),
  );
  const known = rated.filter((entry) => !Number.isNaN(entry.short) && entry.short > 0);
  const mid = known.length > 0 ? known[Math.floor(known.length / 2)]!.short : 0;
  return { seats: rated.map((entry) => entry.seat), pct: -Math.round(mid * 100) };
}

/** The inline styles of the flames: where each burning point sits on the host, and when its flame starts. */
function burnStyles(burn: Burn, box: DOMRect): string[] {
  return burn.seats.map(
    (seat, index) =>
      `left:${Math.round(seat.clientX - box.left)}px;top:${Math.round(seat.clientY - box.top)}px;animation-delay:${(index % 6) * 70}ms`,
  );
}

/** One dot per style, rebuilt only when the list differs from what the node holds. */
function paintDots(node: HTMLElement, styles: string[]) {
  const held = [...node.children].map((child) => child.getAttribute('style'));
  if (held.length === styles.length && held.every((style, index) => style === styles[index]))
    return;
  node.replaceChildren(...styles.map((style) => htmlEl('i', { style })));
}

/** Burn nodes are repositioned from what the chart draws now, so a redraw never leaves a flame on empty plot. */
export function syncBurn(host: HTMLElement, burn: Burn | null) {
  const node = host.querySelector(':scope > .csgo-behind > .csgo-burn');
  if (!(node instanceof HTMLElement)) return;
  if (!burn) {
    node.remove();
    return;
  }
  const box = host.getBoundingClientRect();
  const styles = burnStyles(burn, box);
  const key = styles.join('|');
  if (node.dataset.count !== String(burn.seats.length) || node.dataset.pos !== key) {
    node.dataset.count = String(burn.seats.length);
    node.dataset.pos = key;
    node.replaceChildren(...styles.map((style) => htmlEl('i', { style })));
  }
}

/** A layer under the chart svg: glow drawn here sits behind every marker. */
export function behindLayer(host: HTMLElement): HTMLElement {
  const found = host.querySelector(':scope > .csgo-behind');
  if (found instanceof HTMLElement) return found;
  // Outside the theme nothing is added to the page: hand back a node that is never attached.
  if (!document.documentElement.classList.contains('csgo')) return document.createElement('div');
  host.style.isolation = 'isolate';
  const node = document.createElement('div');
  node.className = 'csgo-behind no-export';
  node.setAttribute('aria-hidden', 'true');
  host.prepend(node);
  return node;
}

export function lightBurn(host: HTMLElement, burn: Burn): HTMLElement {
  const behind = behindLayer(host);
  behind.querySelector('.csgo-burn')?.remove();
  const box = host.getBoundingClientRect();
  const node = document.createElement('div');
  node.className = 'csgo-burn';
  node.dataset.testid = 'csgo-burn';
  node.dataset.count = String(burn.seats.length);
  node.replaceChildren(...burnStyles(burn, box).map((style) => htmlEl('i', { style })));
  behind.append(node);
  return node;
}
