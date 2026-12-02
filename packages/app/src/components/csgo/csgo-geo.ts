/**
 * Chart geometry the cast and the set pieces share. Reads only; nothing here writes to the page.
 */
import type { ScatterPointSnapshot } from '@/lib/d3-chart/layers/canvas-points';

/**
 * A point on a path by fraction of its length, or null when the path is empty, has no length or the
 * browser refuses (a zoomed chart can leave a series path as an empty string).
 */
export function pathPointAt(path: SVGPathElement, t: number): { x: number; y: number } | null {
  try {
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return null;
    const point = path.getPointAtLength(length * t);
    return Number.isFinite(point.x) && Number.isFinite(point.y) ? { x: point.x, y: point.y } : null;
  } catch {
    return null;
  }
}

export interface PointDatum {
  hw?: unknown;
  x?: unknown;
  y?: unknown;
  median_e2el?: unknown;
  p99_ttft?: unknown;
  median_ttft?: unknown;
  conc?: unknown;
}

export interface Seat {
  clientX: number;
  clientY: number;
  name: string;
  /** Stable series identity: the hardware key, which does not change when labels appear. */
  hw?: string;
  color: string;
  key?: string;
  datum?: PointDatum;
  /** The name is a placeholder, not a series the chart shows: nothing prints it in a kill line. */
  fake?: boolean;
}

/** When the chart's lines last changed. A count printed before it is steady is not a count of the settled chart. */
export const chartState = { changedAt: 0, holdUntil: 0 };

export function chartSettled(ms = 450): boolean {
  return Date.now() - chartState.changedAt > ms;
}

export function zh(): boolean {
  return document.documentElement.dataset.csgoLocale === 'zh';
}

export function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** True when a client point lies inside the plotting area, with a few pixels of grace for markers on the edge. */
export function inView(view: PlotBox, x: number, y: number): boolean {
  return x >= view.left - 4 && x <= view.right + 4 && y >= view.top - 4 && y <= view.bottom + 4;
}

/**
 * `dim` keeps the points a legend hover has dimmed: they are still the series' markers. `outside` keeps the
 * points a zoom has scrolled out of the window, to tell which series are shown from which are hidden.
 */
export function pointsOf(svg: SVGSVGElement, dim = false, outside = false): Seat[] {
  const layer = svg.querySelector('.canvas-point-layer') as
    | (SVGGElement & { scatterPoints?: () => ScatterPointSnapshot[] })
    | null;
  const raw = layer?.scatterPoints?.() ?? [];
  const seats: Seat[] = [];
  // A zoomed chart keeps the points that scrolled out of the window; only those inside the plot count.
  const view = plotBox(svg);
  for (const point of raw) {
    if (!dim && point.opacity <= 0.5 && !point.faded) continue;
    if (!Number.isFinite(point.clientX) || !Number.isFinite(point.clientY)) continue;
    if (view && !outside && !inView(view, point.clientX, point.clientY)) continue;
    const datum = point.datum as PointDatum | null;
    const hw = datum && typeof datum.hw === 'string' ? datum.hw : '';
    seats.push({
      clientX: point.clientX,
      clientY: point.clientY,
      name: (point.label || hw || 'series').replaceAll(/\s+/g, ' ').trim(),
      fake: !point.label && !hw ? true : undefined,
      hw: hw || undefined,
      color: point.color || '',
      key: point.key,
      datum: datum ?? undefined,
    });
  }
  // A scatter chart with every point out of the window is empty: it has no bars, dots or lines to stand in.
  if (seats.length > 0 || raw.length > 0) return seats;
  for (const bar of svg.querySelectorAll('rect.bar, rect[class*="bar"]')) {
    const box = bar.getBoundingClientRect();
    if (box.width < 4 || box.height < 8) continue;
    if (view && !inView(view, box.left + box.width / 2, box.top)) continue;
    seats.push({
      clientX: box.left + box.width / 2,
      clientY: box.top,
      name: bar.getAttribute('aria-label') || 'bar',
      fake: bar.getAttribute('aria-label') ? undefined : true,
      color: bar.getAttribute('fill') || '',
    });
  }
  if (seats.length > 0) return seats;
  for (const node of svg.querySelectorAll('.dot-group > .visible-shape, circle')) {
    const box = node.getBoundingClientRect();
    if (box.width < 3 || box.width > 36 || box.height < 3) continue;
    if (view && !inView(view, box.left + box.width / 2, box.top + box.height / 2)) continue;
    seats.push({
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2,
      name: node.getAttribute('aria-label') || 'point',
      fake: node.getAttribute('aria-label') ? undefined : true,
      color: '',
    });
  }
  if (seats.length > 0) return seats;
  for (const path of svg.querySelectorAll('path')) {
    if (!(path instanceof SVGPathElement)) continue;
    // The axis rules and grid are strokes too, but they are never a series line.
    if (path.closest('.x-axis, .y-axis, .grid, defs, clipPath')) continue;
    const stroke = path.getAttribute('stroke') || '';
    if (!stroke || stroke === 'none') continue;
    let length: number;
    try {
      length = path.getTotalLength();
    } catch {
      continue;
    }
    if (length < 24 || length > 8000) continue;
    const name = path.getAttribute('aria-label') || path.dataset.series || 'line';
    const matrix = path.getScreenCTM();
    if (!matrix) continue;
    for (const t of [0.2, 0.55, 0.85]) {
      const point = pathPointAt(path, t);
      if (!point) continue;
      const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix);
      if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) continue;
      if (view && !inView(view, screen.x, screen.y)) continue;
      seats.push({
        clientX: screen.x,
        clientY: screen.y,
        name,
        fake: path.getAttribute('aria-label') || path.dataset.series ? undefined : true,
        color: stroke,
      });
    }
    if (seats.length > 12) break;
  }
  return seats;
}

export function seriesOf(seats: Seat[]): Map<string, Seat> {
  const grouped = new Map<string, Seat>();
  for (const seat of seats) {
    const id = seat.hw ?? `${seat.color}|${seat.name}`;
    const current = grouped.get(id);
    if (!current || seat.clientY < current.clientY) grouped.set(id, seat);
  }
  return grouped;
}

export function ranked(seats: Seat[]): Seat[] {
  return [...seriesOf(seats).values()].sort((a, b) => a.clientY - b.clientY);
}

/** Line labels that are drawn right now. Hidden ones keep a box but must not block anything. */
export function visibleLabels(svg: SVGSVGElement): DOMRect[] {
  const out: DOMRect[] = [];
  for (const group of svg.querySelectorAll('g.line-label')) {
    const inline = (group as SVGGElement).style.opacity;
    if (inline !== '' && Number(inline) < 0.2) continue;
    const bg = group.querySelector('.ll-bg') ?? group;
    const box = bg.getBoundingClientRect();
    if (box.width > 4 && box.height > 4) out.push(box);
  }
  return out;
}

export function labelsOf(svg: SVGSVGElement): DOMRect[] {
  const text = [
    ...svg.querySelectorAll('.x-axis text, .y-axis text, .tick text, .x-axis-label, .y-axis-label'),
  ]
    .map((node) => node.getBoundingClientRect())
    .filter((box) => box.width > 4 && box.height > 4);
  return [...visibleLabels(svg), ...text];
}

export function groupsOf(seats: Seat[]): Map<string, Seat[]> {
  const grouped = new Map<string, Seat[]>();
  for (const seat of seats) {
    const id = seat.hw ?? `${seat.color}|${seat.name}`;
    const list = grouped.get(id);
    if (list) list.push(seat);
    else grouped.set(id, [seat]);
  }
  return grouped;
}

export interface PlotBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The plotting area in client pixels, read from the two axis groups. */
export function plotBox(svg: SVGSVGElement): PlotBox | null {
  const xAxis = svg.querySelector('.x-axis')?.getBoundingClientRect();
  const yAxis = svg.querySelector('.y-axis')?.getBoundingClientRect();
  if (!xAxis || !yAxis || xAxis.width < 20 || yAxis.height < 20) return null;
  return { left: xAxis.left, right: xAxis.right, top: yAxis.top, bottom: xAxis.top };
}

/**
 * The part of the plotting area a visitor can see right now: the plot cut by the sticky header above
 * and the window below. A piece or plate that must be read lands inside it; when too little of the
 * plot is on screen the whole plot is used.
 */
export function shownBox(svg: SVGSVGElement): PlotBox | null {
  const plot = plotBox(svg);
  if (!plot) return null;
  const header = document.querySelector('header');
  let floor = 0;
  if (header instanceof HTMLElement) {
    const position = getComputedStyle(header).position;
    const rect = header.getBoundingClientRect();
    if ((position === 'sticky' || position === 'fixed') && rect.bottom > 0) floor = rect.bottom + 4;
  }
  const top = Math.max(plot.top, floor);
  const bottom = Math.min(plot.bottom, window.innerHeight - 4);
  return bottom - top < 90 ? plot : { left: plot.left, right: plot.right, top, bottom };
}

export function axisText(svg: SVGSVGElement, selector: string): string {
  return svg.querySelector(selector)?.textContent?.replaceAll(/\s+/g, ' ').trim() ?? '';
}

export function lowerBetter(label: string): boolean {
  return /cost|latency|ttft|joule|time to|seconds|\(s\)|\bms\b/i.test(label);
}

export interface FrontierRead {
  /** Frontier points on the chart now. */
  total: number;
  /** Frontier points each series holds, keyed as groupsOf keys them. */
  held: Map<string, number>;
  /** Series that has the best single point, or null. */
  leader: string | null;
  /** Two or more series are plotted and the leader holds every frontier point. */
  outright: boolean;
}

const better = (a: number, b: number, low: boolean) => (low ? a <= b : a >= b);

/** The frontier of what is plotted now, split by series, read from the drawn points. */
export function frontierRead(svg: SVGSVGElement): FrontierRead {
  const xLow = lowerBetter(axisText(svg, '.x-axis-label'));
  const yLow = lowerBetter(axisText(svg, '.y-axis-label'));
  const dots = pointsOf(svg)
    .filter((seat) => !seat.fake)
    .map((seat) => ({ seat, x: num(seat.datum?.x), y: num(seat.datum?.y) }))
    .filter((dot): dot is { seat: Seat; x: number; y: number } => dot.x !== null && dot.y !== null);
  const beaten = (dot: { x: number; y: number }) =>
    dots.some(
      (o) =>
        o !== dot &&
        better(o.x, dot.x, xLow) &&
        better(o.y, dot.y, yLow) &&
        (o.x !== dot.x || o.y !== dot.y),
    );
  const held = new Map<string, number>();
  let total = 0;
  let leader: string | null = null;
  let lead: number | null = null;
  const groups = groupsOf(dots.map((dot) => dot.seat));
  const lookup = new Map(dots.map((dot) => [dot.seat, dot]));
  for (const [id, list] of groups) {
    let count = 0;
    for (const seat of list) {
      const dot = lookup.get(seat);
      if (!dot) continue;
      if (lead === null || (yLow ? dot.y < lead : dot.y > lead)) {
        lead = dot.y;
        leader = id;
      }
      if (!beaten(dot)) count += 1;
    }
    held.set(id, count);
    total += count;
  }
  const outright = groups.size >= 2 && leader !== null && total > 0 && held.get(leader) === total;
  return { total, held, leader, outright };
}
