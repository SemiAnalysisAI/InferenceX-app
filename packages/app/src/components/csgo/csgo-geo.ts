/**
 * Chart geometry the cast and the set pieces share. Reads only, nothing here writes to the page.
 */
import { readStockGoals, type StockGoals } from '@/components/effects/chart-goals';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import type { ScatterPointSnapshot } from '@/lib/d3-chart/layers/canvas-points';
import { getDisplayLabel } from '@/lib/shared/utils';

import { type FrontierShare, frontierShare, rankBest } from './csgo-rank';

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
  hwKey?: unknown;
  precision?: unknown;
  model?: unknown;
  run_url?: unknown;
  router_name?: unknown;
  powerVariant?: unknown;
  x?: unknown;
  y?: unknown;
  median_e2el?: unknown;
  p99_ttft?: unknown;
  median_ttft?: unknown;
  conc?: unknown;
}

/** The stock series key (hardware key, precision and power variant), as the chart groups its lines. */
export function seriesKeyOf(datum: PointDatum): string | null {
  if (typeof datum.hwKey !== 'string' || !datum.hwKey) return null;
  return scatterSeriesKey({
    hwKey: datum.hwKey,
    precision: typeof datum.precision === 'string' ? datum.precision : '',
    powerVariant: datum.powerVariant as { id: string } | undefined,
  } as Parameters<typeof scatterSeriesKey>[0]);
}

interface SeriesNames {
  /** The series as the stock line labels print it with precision: "B200 (Dynamo TRT) FP4". */
  name: string;
  /** Just the hardware: "GB300 NVL72". */
  gpu: string;
}

const namesMemo = new Map<string, SeriesNames>();

/** The series' names from the stock hardware catalogue, or null for a point without a hardware key. */
function seriesNames(datum: PointDatum): SeriesNames | null {
  if (typeof datum.hwKey !== 'string' || !datum.hwKey) return null;
  const model = typeof datum.model === 'string' ? datum.model : undefined;
  const precision = typeof datum.precision === 'string' ? datum.precision : '';
  const run_url = typeof datum.run_url === 'string' ? datum.run_url : null;
  const router_name = typeof datum.router_name === 'string' ? datum.router_name : null;
  const memo = `${datum.hwKey}|${model}|${precision}|${run_url}|${router_name}`;
  const known = namesMemo.get(memo);
  if (known) return known;
  const config = getInferenceHardwareConfig(datum.hwKey, model, [{ run_url, router_name }]);
  const names = {
    name: [getDisplayLabel(config), precision ? getPrecisionLabel(precision as Precision) : '']
      .filter(Boolean)
      .join(' '),
    gpu: config.label,
  };
  namesMemo.set(memo, names);
  return names;
}

export interface Seat {
  clientX: number;
  clientY: number;
  name: string;
  /** The hardware alone, for tight captions. */
  gpu?: string;
  /** Stable series identity: the stock series key (hardware key and precision). */
  series?: string;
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
    const series = datum ? seriesKeyOf(datum) : null;
    const names = datum ? seriesNames(datum) : null;
    const name = names?.name || hw;
    seats.push({
      clientX: point.clientX,
      clientY: point.clientY,
      name: (name || 'series').replaceAll(/\s+/g, ' ').trim(),
      gpu: names?.gpu,
      fake: name ? undefined : true,
      series: series ?? (hw || undefined),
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

/** The key groupsOf files a seat under: its stock series, or its colour and name off the scatter layer. */
export function seatId(seat: Seat): string {
  return seat.series ?? `${seat.color}|${seat.name}`;
}

export interface Dot {
  seat: Seat;
  x: number;
  y: number;
}

/** The real plotted points, with the data coordinates the stock chart plots them at. */
export function dotsOf(seats: Seat[]): Dot[] {
  const dots: Dot[] = [];
  for (const seat of seats) {
    if (seat.fake) continue;
    const x = num(seat.datum?.x);
    const y = num(seat.datum?.y);
    if (x !== null && y !== null) dots.push({ seat, x, y });
  }
  return dots;
}

const dotId = (dot: Dot) => seatId(dot.seat);

/**
 * One seat per series, each series' best point first, by the stock chart's goals. Without goals (no
 * inference chart controls on the page, or a metric with no roofline) nothing is ranked: the series
 * come in drawing order and callers must not call the first one a leader.
 */
export function ranked(seats: Seat[], goals: StockGoals | null = readStockGoals()): Seat[] {
  if (goals) {
    const best = rankBest(dotsOf(seats), dotId, goals);
    if (best.length > 0) return best.map((dot) => dot.seat);
  }
  return [...groupsOf(seats).values()].map((list) => list[0]!);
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
    const id = seatId(seat);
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

/** The stock frontier of what is plotted now, split by series. Null when the chart's goals are unknown. */
export function frontierRead(
  svg: SVGSVGElement,
  goals: StockGoals | null = readStockGoals(),
): FrontierShare | null {
  return goals ? frontierShare(dotsOf(pointsOf(svg)), dotId, goals) : null;
}
