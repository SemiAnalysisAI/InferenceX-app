/**
 * Free-space seating for the on-chart cast. One field is built per sweep from what is really on
 * screen: plotted markers, visible line labels, tick text, axis titles, controls, tooltips, toasts
 * and every seat already handed out. Figures take the free rectangle nearest the spot they want
 * and keep it until it is no longer free, so nothing rests on a marker, a label or a control.
 */
import { type Seat, visibleLabels } from './csgo-geo';

const CELL = 6;
const UI_SELECTOR =
  'button, [role="button"], a[href], input, select, textarea, label, summary, [role="dialog"], [role="status"], [role="listbox"], [data-chart-tooltip], [data-testid="chart-legend"], [data-slot="chart-legend-wrapper"], [data-testid="point-details-panel"], [data-sonner-toast], [data-testid="csgo-board"]';
const TEXT_SELECTOR = '.x-axis text, .y-axis text, .tick text, .x-axis-label, .y-axis-label';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Field {
  /** Client rectangle of the cast host; every other rectangle here is in host coordinates. */
  host: DOMRect;
  cols: number;
  rows: number;
  blocked: Uint8Array;
  sum: Int32Array;
  plot: Rect | null;
}

function visible(node: Element): boolean {
  const style = getComputedStyle(node);
  return (
    style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || '1') > 0.2
  );
}

function mark(field: Field, rect: Rect, pad = 0) {
  const l = Math.max(0, Math.floor((rect.left - pad) / CELL));
  const r = Math.min(field.cols - 1, Math.floor((rect.right + pad) / CELL));
  const t = Math.max(0, Math.floor((rect.top - pad) / CELL));
  const b = Math.min(field.rows - 1, Math.floor((rect.bottom + pad) / CELL));
  for (let row = t; row <= b; row += 1) {
    for (let col = l; col <= r; col += 1) field.blocked[row * field.cols + col] = 1;
  }
}

function rebuild(field: Field) {
  const stride = field.cols + 1;
  for (let row = 0; row < field.rows; row += 1) {
    let run = 0;
    for (let col = 0; col < field.cols; col += 1) {
      run += field.blocked[row * field.cols + col]!;
      field.sum[(row + 1) * stride + col + 1] = field.sum[row * stride + col + 1]! + run;
    }
  }
}

function hostRect(field: Field, box: DOMRect): Rect {
  return {
    left: box.left - field.host.left,
    top: box.top - field.host.top,
    right: box.right - field.host.left,
    bottom: box.bottom - field.host.top,
  };
}

export function buildField(
  svg: SVGSVGElement,
  host: HTMLElement,
  seats: Seat[],
  pointer: { x: number; y: number },
  viewport = false,
): Field {
  const box = viewport
    ? new DOMRect(0, 0, window.innerWidth, window.innerHeight)
    : host.getBoundingClientRect();
  const cols = Math.max(1, Math.ceil(box.width / CELL));
  const rows = Math.max(1, Math.ceil(box.height / CELL));
  const field: Field = {
    host: box,
    cols,
    rows,
    blocked: new Uint8Array(cols * rows),
    sum: new Int32Array((cols + 1) * (rows + 1)),
    plot: null,
  };
  const xAxis = svg.querySelector('.x-axis')?.getBoundingClientRect();
  const yAxis = svg.querySelector('.y-axis')?.getBoundingClientRect();
  if (xAxis && yAxis && xAxis.width > 20 && yAxis.height > 20) {
    field.plot = hostRect(field, new DOMRect(xAxis.left, yAxis.top, xAxis.width, xAxis.height));
    field.plot.bottom = xAxis.top - box.top;
    field.plot.top = yAxis.top - box.top;
  }
  for (const seat of seats) {
    const x = seat.clientX - box.left;
    const y = seat.clientY - box.top;
    mark(field, { left: x - 12, right: x + 12, top: y - 12, bottom: y + 12 });
  }
  for (const label of visibleLabels(svg)) mark(field, hostRect(field, label), 3);
  for (const node of svg.querySelectorAll(TEXT_SELECTOR)) {
    const text = node.getBoundingClientRect();
    if (text.width > 3 && text.height > 3) mark(field, hostRect(field, text), 2);
  }
  for (const node of document.querySelectorAll(UI_SELECTOR)) {
    if (!(node instanceof HTMLElement) || node.closest('.csgo-cast-layer')) continue;
    const ui = node.getBoundingClientRect();
    if (ui.width < 8 || ui.height < 8) continue;
    if (ui.right < box.left || ui.left > box.right || ui.bottom < box.top || ui.top > box.bottom)
      continue;
    if (!visible(node)) continue;
    mark(field, hostRect(field, ui), 2);
  }
  const words = viewport
    ? 'p, h1, h2, h3, h4, li, th, td, figcaption, a, button, [data-testid="csgo-theme-banner"], [data-testid="unofficial-domain-notice"], .csgo-gutter, .csgo-scope-tag, .csgo-killcam-tag, .csgo-c4'
    : 'p, .csgo-scope-tag, .csgo-killcam-tag, .csgo-c4, .csgo-moment-tag, .csgo-moment-fig';
  for (const node of host.querySelectorAll(words)) {
    if (viewport && node.closest('.csgo-scene, .csgo-cast-layer')) continue;
    const text = node.getBoundingClientRect();
    if (text.width > 8 && text.height > 6) mark(field, hostRect(field, text), 2);
  }
  if (
    pointer.x > box.left - 30 &&
    pointer.x < box.right + 30 &&
    pointer.y > box.top - 30 &&
    pointer.y < box.bottom + 30
  ) {
    mark(field, {
      left: pointer.x - box.left - 36,
      right: pointer.x - box.left + 36,
      top: pointer.y - box.top - 36,
      bottom: pointer.y - box.top + 36,
    });
  }
  rebuild(field);
  return field;
}

export function overlap(field: Field, rect: Rect): number {
  const stride = field.cols + 1;
  const l = Math.max(0, Math.floor(rect.left / CELL));
  const r = Math.min(field.cols, Math.ceil(rect.right / CELL));
  const t = Math.max(0, Math.floor(rect.top / CELL));
  const b = Math.min(field.rows, Math.ceil(rect.bottom / CELL));
  if (r <= l || b <= t) return 0;
  return (
    field.sum[b * stride + r]! -
    field.sum[t * stride + r]! -
    field.sum[b * stride + l]! +
    field.sum[t * stride + l]!
  );
}

/** Marks a rectangle as taken so the next figure seats around it. */
export function reserve(field: Field, rect: Rect, pad = 4) {
  mark(field, rect, pad);
  rebuild(field);
}

export interface SeatOptions {
  /** Where the figure was last seated. It is kept while it stays free and near the wanted spot. */
  prev?: { x: number; y: number } | null;
  /** How far from the wanted spot the previous seat may drift before the figure moves. */
  stay?: number;
  /** Search only inside this rectangle (host coordinates, top-left of the figure). */
  region?: Rect | null;
  /** Prefer to stay inside the plot. */
  inPlot?: boolean;
}

export interface Placed {
  x: number;
  y: number;
  free: boolean;
}

/**
 * Top-left of the free w by h rectangle nearest to (wantX, wantY). If nothing is free the least
 * covered rectangle wins and `free` is false so the caller can say so.
 */
export function seatFor(
  field: Field,
  w: number,
  h: number,
  wantX: number,
  wantY: number,
  options: SeatOptions = {},
): Placed {
  const maxX = Math.max(2, field.host.width - w - 2);
  const maxY = Math.max(2, field.host.height - h - 2);
  const area =
    options.region ??
    (options.inPlot && field.plot
      ? {
          left: field.plot.left + 2,
          top: field.plot.top + 2,
          right: field.plot.right - w - 2,
          bottom: field.plot.bottom - h - 2,
        }
      : { left: 2, top: 2, right: maxX, bottom: maxY });
  const left = Math.max(2, Math.min(maxX, area.left));
  const top = Math.max(2, Math.min(maxY, area.top));
  const right = Math.max(left, Math.min(maxX, area.right));
  const bottom = Math.max(top, Math.min(maxY, area.bottom));
  const fits = (x: number, y: number) =>
    overlap(field, { left: x, top: y, right: x + w, bottom: y + h });
  const prev = options.prev;
  if (prev && prev.x >= left && prev.x <= right && prev.y >= top && prev.y <= bottom) {
    const near = Math.hypot(prev.x - wantX, prev.y - wantY) <= (options.stay ?? 150);
    if (near && fits(prev.x, prev.y) === 0) return { x: prev.x, y: prev.y, free: true };
  }
  let best: Placed = {
    x: Math.round(Math.max(left, Math.min(right, wantX))),
    y: Math.round(Math.max(top, Math.min(bottom, wantY))),
    free: false,
  };
  let bestScore = Number.POSITIVE_INFINITY;
  for (let y = top; y <= bottom; y += CELL) {
    for (let x = left; x <= right; x += CELL) {
      const covered = fits(x, y);
      const dist = Math.hypot(x - wantX, y - wantY);
      const score = covered * 4000 + dist;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y, free: covered === 0 };
      }
    }
  }
  return best;
}

/**
 * Top-left (viewport pixels) of the free rectangle for the corner radar picture, nearest the
 * bottom-right corner. The picture sits behind the page, so it is seated where no control, text,
 * label or marker is.
 */
export function seatRadar(
  svg: SVGSVGElement | null,
  seats: Seat[],
  w: number,
  h: number,
  prev: { x: number; y: number } | null,
): Placed {
  const stub =
    svg ?? (document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement);
  const field = buildField(stub, document.body, seats, { x: -999, y: -999 }, true);
  const wantX = window.innerWidth - w - 14;
  const wantY = window.innerHeight - h - 14;
  const spot = seatFor(field, w, h, wantX, wantY, { prev, stay: 60 });
  if (spot.free) return spot;
  // Nothing on screen is free (a phone full of legend rows): slide the picture partly past the
  // screen edge, where the part that is out of view covers nothing.
  let best = spot;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let y = 6; y <= window.innerHeight - h - 6; y += CELL * 2) {
    for (let x = 6; x <= window.innerWidth - w - 6; x += CELL * 2) {
      const covered = overlap(field, { left: x, top: y, right: x + w, bottom: y + h });
      const score = covered * 4000 + Math.hypot(x - wantX, y - wantY);
      if (score < bestScore) {
        bestScore = score;
        best = { x: Math.round(x), y, free: covered === 0 };
      }
    }
  }
  return best;
}
