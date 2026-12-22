/**
 * The Pareto frontier of what a scatter chart shows right now, read from the chart's own point
 * layer: the stock global frontier over the measured points on screen. The train, the chase
 * route and the tow slip come from here, so whatever the theme calls the frontier is true of the
 * points on screen after a legend change, a zoom or a model change.
 *
 * Which way is better on each axis comes from the stock chart's goals for the page's controls
 * (components/effects/chart-goals), never from the drawn lines or the axis text. A page without
 * those controls has no frontier.
 */
import { readStockGoals, type StockGoals } from '@/components/effects/chart-goals';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { CANVAS_POINT_LAYER_SELECTOR } from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { getDisplayLabel } from '@/lib/shared/utils';

import { frontierPoints } from './gta-goals';

export interface FrontierPoint {
  /** Viewport position of the point's centre. */
  x: number;
  y: number;
  /** The series (hardware key) the point belongs to. */
  key: string;
  /** The datum the chart drew the point from. */
  datum: unknown;
  /** The colour the chart drew it in. */
  color: string;
}

export interface Frontier {
  /** Frontier points, left to right on screen. */
  points: FrontierPoint[];
  /** Series that hold the frontier, left to right, each once. */
  series: string[];
  /** The stock chart's goals the frontier was read under. */
  goals: StockGoals;
  /** Every visible point, for callers that need the rest. */
  all: FrontierPoint[];
}

const EXPORT_SELECTOR = "[id$='-export']";

/** Visible points of the scatter chart drawn in `svg`, in viewport coordinates. */
export function visiblePoints(svg: SVGSVGElement): FrontierPoint[] {
  if (svg.closest(EXPORT_SELECTOR)) return [];
  const layer = svg.querySelector<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR);
  const list = layer?.scatterPoints?.() ?? [];
  const bounds = plotBounds(svg);
  if (!bounds) return [];
  const out: FrontierPoint[] = [];
  for (const point of list) {
    if (point.opacity <= 0.5 || point.faded) continue;
    const { clientX: x, clientY: y } = point;
    if (x < bounds.left - 1 || x > bounds.right + 1 || y < bounds.top - 1 || y > bounds.bottom + 1)
      continue;
    const datum = point.datum as { hwKey?: unknown } | null;
    const key = typeof datum?.hwKey === 'string' ? datum.hwKey : point.color;
    out.push({ x, y, key, datum: point.datum, color: point.color });
  }
  return out;
}

/**
 * The frontier of the scatter chart drawn in `svg`, or null when it shows no points or the page
 * has no stock goals to read "better" from.
 */
export function chartFrontier(svg: SVGSVGElement): Frontier | null {
  const goals = readStockGoals();
  if (!goals) return null;
  const all = visiblePoints(svg);
  if (all.length === 0) return null;
  const points = frontierPoints(all, goals).toSorted((a, b) => a.x - b.x);
  const series: string[] = [];
  for (const p of points) if (!series.includes(p.key)) series.push(p.key);
  return { points, series, goals, all };
}

/** A cheap fingerprint of the frontier, to notice when a toggle, zoom or model change moves it. */
export function frontierSignature(frontier: Frontier | null): string {
  if (!frontier) return '';
  return frontier.points.map((p) => `${p.key}@${Math.round(p.x)},${Math.round(p.y)}`).join('|');
}

/**
 * The name the stock legend gives a series key: the hardware's display label with its framework
 * suffix. A point without a hardware key is keyed by its colour, which has no name to give.
 */
export function seriesName(key: string, datum?: unknown): string {
  if (key.startsWith('#') || key.startsWith('rgb')) return key;
  const model = (datum as { model?: unknown } | null | undefined)?.model;
  return getDisplayLabel(getHardwareConfig(key, typeof model === 'string' ? model : undefined));
}

/** The stock label of the precision a run was drawn from, or '' when it has none. */
export function precisionName(datum: unknown): string {
  const precision = (datum as { precision?: unknown } | null | undefined)?.precision;
  return typeof precision === 'string' ? getPrecisionLabel(precision as Precision) : '';
}

/** A run's name as the dock writes it: series · precision · concurrency. */
export function runName(key: string, datum: unknown, concWord: string): string {
  const conc = (datum as { conc?: unknown } | null | undefined)?.conc;
  return [
    seriesName(key, datum),
    precisionName(datum),
    concWord.replaceAll('{n}', String(conc ?? '–')),
  ]
    .filter(Boolean)
    .join(' · ');
}
