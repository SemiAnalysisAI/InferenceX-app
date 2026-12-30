import type * as d3 from 'd3';

import { CHART_TYPE, px } from '@/lib/d3-chart/typography';

type GroupSelection = d3.Selection<SVGGElement, unknown, null, undefined>;

export interface PerfRulerEndInput {
  py: number;
  rawY: number;
}

export interface PerfRulerGeometry {
  x: number;
  y1: number;
  y2: number;
  ratio: number;
  ratioLabel: string;
}

export function formatPerfRatio(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '';
  if (ratio >= 100) return `${Math.round(ratio)}x`;
  if (ratio >= 10) return `${ratio.toFixed(1)}x`;
  return `${ratio.toFixed(2)}x`;
}

export interface PerfRulerPathLike {
  getTotalLength: () => number;
  getPointAtLength: (length: number) => { x: number; y: number };
}

export function intersectPathAtX(
  path: PerfRulerPathLike,
  x: number,
  opts?: { tolerance?: number; maxIterations?: number },
): { x: number; y: number } | null {
  if (!Number.isFinite(x)) return null;
  const total = path.getTotalLength();
  if (!Number.isFinite(total) || total <= 0) return null;

  const start = path.getPointAtLength(0);
  const end = path.getPointAtLength(total);
  const ascending = end.x >= start.x;
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const slack = 0.5;
  if (x < minX - slack || x > maxX + slack) return null;

  const tolerance = opts?.tolerance ?? 0.001;
  const maxIterations = opts?.maxIterations ?? 48;
  let lo = 0;
  let hi = total;
  let best = Math.abs(start.x - x) <= Math.abs(end.x - x) ? start : end;
  for (let i = 0; i < maxIterations; i++) {
    const mid = (lo + hi) / 2;
    const p = path.getPointAtLength(mid);
    if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
    if (Math.abs(p.x - x) <= tolerance) return { x: p.x, y: p.y };
    if (ascending === p.x < x) lo = mid;
    else hi = mid;
  }
  return { x: best.x, y: best.y };
}

export function computeIsoXRulerGeometry(
  x: number,
  a: PerfRulerEndInput,
  b: PerfRulerEndInput,
): PerfRulerGeometry | null {
  const inputs = [x, a.py, a.rawY, b.py, b.rawY];
  if (!inputs.every((value) => Number.isFinite(value))) return null;
  if (a.rawY <= 0 || b.rawY <= 0) return null;

  const hi = Math.max(a.rawY, b.rawY);
  const lo = Math.min(a.rawY, b.rawY);
  const ratio = hi / lo;

  return {
    x,
    y1: Math.min(a.py, b.py),
    y2: Math.max(a.py, b.py),
    ratio,
    ratioLabel: formatPerfRatio(ratio),
  };
}

export function isPerfRulerCurveVisible(opacity: string | null | undefined): boolean {
  if (opacity === null || opacity === undefined) return true;
  const trimmed = opacity.trim();
  if (trimmed === '') return true;
  const value = Number(trimmed);
  return Number.isNaN(value) ? true : value > 0;
}

export interface PerfRulerXRange {
  min: number;
  max: number;
}

export function pathXExtent(path: PerfRulerPathLike): PerfRulerXRange | null {
  const total = path.getTotalLength();
  if (!Number.isFinite(total) || total <= 0) return null;
  const start = path.getPointAtLength(0);
  const end = path.getPointAtLength(total);
  if (!Number.isFinite(start.x) || !Number.isFinite(end.x)) return null;
  return { min: Math.min(start.x, end.x), max: Math.max(start.x, end.x) };
}

export function clampIsoX(
  x: number,
  a: PerfRulerXRange,
  b?: PerfRulerXRange | null,
): number | null {
  if (!Number.isFinite(x)) return null;
  const min = b ? Math.max(a.min, b.min) : a.min;
  const max = b ? Math.min(a.max, b.max) : a.max;
  if (min > max) return null;
  return Math.min(Math.max(x, min), max);
}

export interface PerfRulerCurveClick {
  curve: string;
  isoX: number;
}

export interface PerfRulerMeasurement {
  id: number;
  curveA: string;
  curveB: string;
  isoX: number;
}

export interface PerfRulerState {
  rulers: PerfRulerMeasurement[];
  draft: PerfRulerCurveClick | null;
  nextId: number;
}

export const MAX_PERF_RULERS = 8;

export const EMPTY_PERF_RULER_STATE: PerfRulerState = { rulers: [], draft: null, nextId: 1 };

export function nextPerfRulerState(
  prev: PerfRulerState,
  click: PerfRulerCurveClick,
  clampToOverlap?: (curveA: string, curveB: string, isoX: number) => number | null,
): PerfRulerState {
  if (!Number.isFinite(click.isoX)) return prev;
  if (!prev.draft) return { ...prev, draft: { curve: click.curve, isoX: click.isoX } };
  if (click.curve === prev.draft.curve) {
    return prev.draft.isoX === click.isoX
      ? prev
      : { ...prev, draft: { curve: prev.draft.curve, isoX: click.isoX } };
  }
  let isoX = prev.draft.isoX;
  if (clampToOverlap) {
    const clamped = clampToOverlap(prev.draft.curve, click.curve, isoX);
    if (clamped === null || !Number.isFinite(clamped)) return prev;
    isoX = clamped;
  }
  const measurement: PerfRulerMeasurement = {
    id: prev.nextId,
    curveA: prev.draft.curve,
    curveB: click.curve,
    isoX,
  };
  const rulers = [...prev.rulers, measurement];
  while (rulers.length > MAX_PERF_RULERS) rulers.shift();
  return { rulers, draft: null, nextId: prev.nextId + 1 };
}

export function movePerfRulerIsoX(prev: PerfRulerState, id: number, isoX: number): PerfRulerState {
  if (!Number.isFinite(isoX)) return prev;
  const index = prev.rulers.findIndex((ruler) => ruler.id === id);
  if (index === -1 || prev.rulers[index].isoX === isoX) return prev;
  const rulers = [...prev.rulers];
  rulers[index] = { ...rulers[index], isoX };
  return { ...prev, rulers };
}

export function deletePerfRuler(prev: PerfRulerState, id: number): PerfRulerState {
  const rulers = prev.rulers.filter((ruler) => ruler.id !== id);
  return rulers.length === prev.rulers.length ? prev : { ...prev, rulers };
}

export function clearPerfRulers(prev: PerfRulerState): PerfRulerState {
  if (prev.rulers.length === 0 && prev.draft === null) return prev;
  return { rulers: [], draft: null, nextId: prev.nextId };
}

export function prunePerfRulers(
  prev: PerfRulerState,
  curveExists: (curve: string) => boolean,
): PerfRulerState {
  const rulers = prev.rulers.filter(
    (ruler) => curveExists(ruler.curveA) && curveExists(ruler.curveB),
  );
  const draft = prev.draft && curveExists(prev.draft.curve) ? prev.draft : null;
  if (rulers.length === prev.rulers.length && draft === prev.draft) return prev;
  return { ...prev, rulers, draft };
}

const PERF_RULER_URL_RULER_SEPARATOR = ';';
const PERF_RULER_URL_FIELD_SEPARATOR = '|';
const PERF_RULER_CURVE_ID = /^(?:overlay-)?roofline-(?!path$)[\w%.~-]+$/u;

export function serializePerfRulers(state: PerfRulerState): string {
  return state.rulers
    .map((ruler) =>
      [Number(ruler.isoX.toPrecision(4)), ruler.curveA, ruler.curveB].join(
        PERF_RULER_URL_FIELD_SEPARATOR,
      ),
    )
    .join(PERF_RULER_URL_RULER_SEPARATOR);
}

export function parsePerfRulers(raw: string | null | undefined): PerfRulerState {
  if (!raw) return EMPTY_PERF_RULER_STATE;
  const parsed: Omit<PerfRulerMeasurement, 'id'>[] = [];
  for (const entry of raw.split(PERF_RULER_URL_RULER_SEPARATOR)) {
    const fields = entry.split(PERF_RULER_URL_FIELD_SEPARATOR);
    if (fields.length !== 3) continue;
    const [isoXField, curveA, curveB] = fields;
    if (isoXField.trim() === '' || curveA === curveB) continue;
    if (!PERF_RULER_CURVE_ID.test(curveA) || !PERF_RULER_CURVE_ID.test(curveB)) continue;
    const isoX = Number(isoXField);
    if (!Number.isFinite(isoX)) continue;
    parsed.push({ curveA, curveB, isoX });
  }
  if (parsed.length === 0) return EMPTY_PERF_RULER_STATE;
  const kept = parsed.slice(-MAX_PERF_RULERS);
  return {
    rulers: kept.map((ruler, index) => ({ id: index + 1, ...ruler })),
    draft: null,
    nextId: kept.length + 1,
  };
}

export function perfRulerCurveSet(state: PerfRulerState): Set<string> {
  const curves = new Set<string>();
  for (const ruler of state.rulers) {
    curves.add(ruler.curveA);
    curves.add(ruler.curveB);
  }
  if (state.draft) curves.add(state.draft.curve);
  return curves;
}

export interface PerfRulerRenderOptions {
  color: string;
  halo?: string;
  capHalfWidth?: number;
  labelFontSize?: number;
  onDelete?: (id: number) => void;
}

export const DEFAULT_LABEL_FONT_SIZE = 32;
/** Ratio label size on phone-width charts, where 32px labels pile up over the curves. */
export const NARROW_LABEL_FONT_SIZE = 14;
/** Charts narrower than this get the narrow label size. */
export const NARROW_CHART_WIDTH = 500;
/** Label offset from the ruler, per pixel of font size (46px at the default 32px). */
const LABEL_OFFSET_PER_FONT_PX = 46 / DEFAULT_LABEL_FONT_SIZE;

/** Ratio label font size for a chart of this width. */
export function perfRulerLabelFontSize(
  chartWidth: number | undefined,
  wide: number = DEFAULT_LABEL_FONT_SIZE,
): number {
  return chartWidth !== undefined && chartWidth < NARROW_CHART_WIDTH
    ? NARROW_LABEL_FONT_SIZE
    : wide;
}
const ARROW_TIP_GAP = 5;
const ARROW_HEAD_LENGTH = 9;
const ARROW_HEAD_HALF_WIDTH = 4.5;
const DELETE_GAP = 18;
const LABEL_CLEARANCE = 8;

interface LabelBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PerfRulerLabelLayoutOptions {
  chartWidth?: number;
  chartHeight?: number;
  fontSize?: number;
  obstacles?: readonly LabelBounds[];
}

export interface PerfRulerLabelLayout {
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'end';
  side: 1 | -1;
  arrowPath: string;
  arrowHeadPath: string;
  deleteX: number;
  deleteY: number;
}

function estimateLabelWidth(label: string, fontSize: number): number {
  return label.length * fontSize * 0.6;
}

function buildLabelLayout(
  geometry: Pick<PerfRulerGeometry, 'x' | 'y1' | 'y2' | 'ratioLabel'>,
  side: 1 | -1,
  labelY: number,
  fontSize: number,
): PerfRulerLabelLayout {
  const midY = (geometry.y1 + geometry.y2) / 2;
  const labelX = geometry.x + side * fontSize * LABEL_OFFSET_PER_FONT_PX;
  const above = labelY < midY;
  const startX = labelX + side * 4;
  const startY = labelY + (above ? 1 : -1) * (fontSize / 2 + 6);
  const tipX = geometry.x + side * ARROW_TIP_GAP;
  const backX = tipX + side * ARROW_HEAD_LENGTH;
  const arrowPath = `M ${startX} ${startY} Q ${startX} ${midY} ${backX} ${midY}`;
  const arrowHeadPath =
    `M ${tipX} ${midY} ` +
    `L ${backX} ${midY - ARROW_HEAD_HALF_WIDTH} ` +
    `L ${backX} ${midY + ARROW_HEAD_HALF_WIDTH} Z`;
  const estimatedWidth = estimateLabelWidth(geometry.ratioLabel, fontSize);
  return {
    labelX,
    labelY,
    textAnchor: side === 1 ? 'start' : 'end',
    side,
    arrowPath,
    arrowHeadPath,
    deleteX: labelX + side * (estimatedWidth + DELETE_GAP),
    deleteY: labelY,
  };
}

export function computePerfRulerLabelLayout(
  geometry: Pick<PerfRulerGeometry, 'x' | 'y1' | 'y2' | 'ratioLabel'>,
  opts?: PerfRulerLabelLayoutOptions,
): PerfRulerLabelLayout {
  const fontSize = opts?.fontSize ?? perfRulerLabelFontSize(opts?.chartWidth);
  const midY = (geometry.y1 + geometry.y2) / 2;
  const estimatedWidth = estimateLabelWidth(geometry.ratioLabel, fontSize);
  const offset = fontSize * LABEL_OFFSET_PER_FONT_PX;
  const requiredRoom = offset + estimatedWidth + 8;

  let side: 1 | -1 = 1;
  if (opts?.chartWidth !== undefined) {
    const roomRight = opts.chartWidth - geometry.x;
    if (roomRight < requiredRoom && geometry.x > roomRight) side = -1;
  }

  let labelY = midY - offset;
  if (labelY - fontSize / 2 < 4) {
    labelY = midY + offset;
    if (opts?.chartHeight !== undefined && labelY + fontSize / 2 > opts.chartHeight - 4) {
      labelY = Math.max(fontSize / 2 + 4, midY - offset);
    }
  }

  return buildLabelLayout(geometry, side, labelY, fontSize);
}

function clampLabelY(y: number, fontSize: number, chartHeight?: number): number {
  const min = fontSize / 2 + 4;
  const max = chartHeight === undefined ? Number.POSITIVE_INFINITY : chartHeight - 4 - fontSize / 2;
  return Math.max(Math.min(y, max), min);
}

function labelBounds(layout: PerfRulerLabelLayout, label: string, fontSize: number): LabelBounds {
  const width = estimateLabelWidth(label, fontSize);
  return {
    left: layout.textAnchor === 'start' ? layout.labelX : layout.labelX - width,
    right: layout.textAnchor === 'start' ? layout.labelX + width : layout.labelX,
    top: layout.labelY - fontSize / 2,
    bottom: layout.labelY + fontSize / 2,
  };
}

export function computePerfRulerLabelLayouts(
  geometries: (Pick<PerfRulerGeometry, 'x' | 'y1' | 'y2' | 'ratioLabel'> | null)[],
  opts?: PerfRulerLabelLayoutOptions,
): (PerfRulerLabelLayout | null)[] {
  const fontSize = opts?.fontSize ?? perfRulerLabelFontSize(opts?.chartWidth);
  const occupied = [...(opts?.obstacles ?? [])];
  return geometries.map((geometry) => {
    if (!geometry) return null;
    const preferred = computePerfRulerLabelLayout(geometry, opts);
    let layout = preferred;
    let closest = Infinity;

    const oppositeSide = preferred.side === 1 ? -1 : 1;
    for (const side of [preferred.side, oppositeSide] as const) {
      const anchor = buildLabelLayout(geometry, side, preferred.labelY, fontSize);
      const { left, right } = labelBounds(anchor, geometry.ratioLabel, fontSize);
      if (left < LABEL_CLEARANCE || right > (opts?.chartWidth ?? Infinity) - LABEL_CLEARANCE)
        continue;

      // The closest clear center is either the preferred position or an edge of a blocked interval.
      const blocked = occupied
        .filter((box) => left < box.right + LABEL_CLEARANCE && right > box.left - LABEL_CLEARANCE)
        .map((box) => ({
          top: box.top - fontSize / 2 - LABEL_CLEARANCE,
          bottom: box.bottom + fontSize / 2 + LABEL_CLEARANCE,
        }));

      for (const y of [preferred.labelY, ...blocked.flatMap(({ top, bottom }) => [top, bottom])]) {
        const labelY = clampLabelY(y, fontSize, opts?.chartHeight);
        if (blocked.some(({ top, bottom }) => labelY > top && labelY < bottom)) continue;
        const distance = Math.hypot(anchor.labelX - preferred.labelX, labelY - preferred.labelY);
        if (distance >= closest) continue;
        closest = distance;
        layout = buildLabelLayout(geometry, side, labelY, fontSize);
      }
    }

    occupied.push(labelBounds(layout, geometry.ratioLabel, fontSize));
    return layout;
  });
}

export interface PerfRulerRenderEntry {
  id: number;
  geometry: PerfRulerGeometry;
  layout: PerfRulerLabelLayout;
}

const DELETE_HIDE_DELAY_MS = 250;
const hideTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

function setPerfRulerHover(node: Element, hovered: boolean): void {
  const deleteButton = node.querySelector<SVGGElement>('.pr-delete');
  if (deleteButton) deleteButton.style.display = hovered ? '' : 'none';
  const line = node.querySelector<SVGLineElement>('.pr-line');
  line?.setAttribute('stroke-width', hovered ? '3' : '2');
}

export function renderPerfRulers(
  group: GroupSelection,
  entries: PerfRulerRenderEntry[],
  opts: PerfRulerRenderOptions,
): void {
  const selection = group
    .selectAll<SVGGElement, PerfRulerRenderEntry>('.perf-ruler')
    .data(entries, (entry) => String(entry.id));

  selection
    .exit()
    .each(function () {
      clearTimeout(hideTimers.get(this as Element));
      hideTimers.delete(this as Element);
    })
    .remove();

  const entered = selection.enter().append('g').attr('class', 'perf-ruler');
  entered
    .append('line')
    .attr('class', 'pr-line')
    .attr('stroke-width', 2)
    .attr('stroke-dasharray', '5 4');
  entered.append('line').attr('class', 'pr-cap pr-cap-top').attr('stroke-width', 2);
  entered.append('line').attr('class', 'pr-cap pr-cap-bottom').attr('stroke-width', 2);
  entered
    .append('path')
    .attr('class', 'pr-arrow')
    .attr('fill', 'none')
    .attr('stroke-width', 2.5)
    .attr('stroke-linecap', 'round');
  entered.append('path').attr('class', 'pr-arrow-head').attr('stroke', 'none');
  entered
    .append('text')
    .attr('class', 'pr-text pr-text-ratio')
    .attr('dominant-baseline', 'central')
    .attr('font-weight', '800')
    .attr('paint-order', 'stroke')
    .attr('stroke-linejoin', 'round')
    .style('pointer-events', 'auto')
    .style('cursor', 'default');
  entered
    .append('line')
    .attr('class', 'pr-drag')
    .attr('stroke', 'transparent')
    .attr('stroke-width', 16)
    .style('pointer-events', 'stroke')
    .style('cursor', 'ew-resize');
  const enteredDelete = entered
    .append('g')
    .attr('class', 'pr-delete no-export')
    .style('display', 'none')
    .style('pointer-events', 'all')
    .style('cursor', 'pointer');
  enteredDelete.append('circle').attr('class', 'pr-delete-bg').attr('r', 10);
  enteredDelete
    .append('text')
    .attr('class', 'pr-delete-x')
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', '12px')
    .attr('font-weight', '700')
    .text('×');

  const merged = entered.merge(selection).style('pointer-events', 'none');

  const capHalfWidth = opts.capHalfWidth ?? 6;
  const fontSize = opts.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE;

  merged
    .select<SVGLineElement>('.pr-line')
    .attr('x1', (entry) => entry.geometry.x)
    .attr('x2', (entry) => entry.geometry.x)
    .attr('y1', (entry) => entry.geometry.y1)
    .attr('y2', (entry) => entry.geometry.y2)
    .attr('stroke', opts.color);
  merged
    .select<SVGLineElement>('.pr-cap-top')
    .attr('x1', (entry) => entry.geometry.x - capHalfWidth)
    .attr('x2', (entry) => entry.geometry.x + capHalfWidth)
    .attr('y1', (entry) => entry.geometry.y1)
    .attr('y2', (entry) => entry.geometry.y1)
    .attr('stroke', opts.color);
  merged
    .select<SVGLineElement>('.pr-cap-bottom')
    .attr('x1', (entry) => entry.geometry.x - capHalfWidth)
    .attr('x2', (entry) => entry.geometry.x + capHalfWidth)
    .attr('y1', (entry) => entry.geometry.y2)
    .attr('y2', (entry) => entry.geometry.y2)
    .attr('stroke', opts.color);
  merged
    .select<SVGLineElement>('.pr-drag')
    .attr('x1', (entry) => entry.geometry.x)
    .attr('x2', (entry) => entry.geometry.x)
    .attr('y1', (entry) => entry.geometry.y1)
    .attr('y2', (entry) => entry.geometry.y2);

  merged
    .select<SVGPathElement>('.pr-arrow')
    .attr('d', (entry) => entry.layout.arrowPath)
    .attr('stroke', opts.color);
  merged
    .select<SVGPathElement>('.pr-arrow-head')
    .attr('d', (entry) => entry.layout.arrowHeadPath)
    .attr('fill', opts.color);
  merged
    .select<SVGTextElement>('.pr-text-ratio')
    .attr('x', (entry) => entry.layout.labelX)
    .attr('y', (entry) => entry.layout.labelY)
    .attr('text-anchor', (entry) => entry.layout.textAnchor)
    .attr('font-size', `${fontSize}px`)
    .attr('fill', opts.color)
    .attr('stroke', opts.halo ?? 'var(--background)')
    .attr('stroke-width', 5)
    .text((entry) => entry.geometry.ratioLabel);

  merged
    .select<SVGGElement>('.pr-delete')
    .attr('transform', (entry) => `translate(${entry.layout.deleteX}, ${entry.layout.deleteY})`)
    .on('click', (event: MouseEvent, entry: PerfRulerRenderEntry) => {
      event.stopPropagation();
      opts.onDelete?.(entry.id);
    });
  merged.select<SVGCircleElement>('.pr-delete-bg').attr('fill', opts.color);
  merged.select<SVGTextElement>('.pr-delete-x').attr('fill', opts.halo ?? 'var(--background)');

  merged
    .on('mouseenter', (event: MouseEvent) => {
      const node = event.currentTarget as Element;
      const timer = hideTimers.get(node);
      if (timer !== undefined) {
        clearTimeout(timer);
        hideTimers.delete(node);
      }
      setPerfRulerHover(node, true);
    })
    .on('mouseleave', (event: MouseEvent) => {
      const node = event.currentTarget as Element;
      const timer = setTimeout(() => {
        hideTimers.delete(node);
        setPerfRulerHover(node, false);
      }, DELETE_HIDE_DELAY_MS);
      hideTimers.set(node, timer);
    });
}

/** Horizontal ruler between the right-most (max x) ends of two curves, e.g. max interactivity before vs after. */
export interface MaxXRuler {
  curveA: string;
  curveB: string;
}

export function parseMaxXRulers(raw: string | null | undefined): MaxXRuler[] {
  if (!raw) return [];
  const out: MaxXRuler[] = [];
  for (const entry of raw.split(PERF_RULER_URL_RULER_SEPARATOR)) {
    const [curveA, curveB, extra] = entry.split(PERF_RULER_URL_FIELD_SEPARATOR);
    if (extra !== undefined || !curveA || !curveB || curveA === curveB) continue;
    if (!PERF_RULER_CURVE_ID.test(curveA) || !PERF_RULER_CURVE_ID.test(curveB)) continue;
    out.push({ curveA, curveB });
  }
  return out.slice(0, 2);
}

export function serializeMaxXRulers(rulers: readonly MaxXRuler[]): string {
  return rulers
    .map((ruler) => [ruler.curveA, ruler.curveB].join(PERF_RULER_URL_FIELD_SEPARATOR))
    .join(PERF_RULER_URL_RULER_SEPARATOR);
}

export interface MaxXRulerGeometry {
  x1: number;
  x2: number;
  y: number;
  ratioLabel: string;
}

/** Ends are the pixel points at each curve's max-x end; rawX are the data-space x values. */
export function computeMaxXRulerGeometry(
  a: { px: number; py: number; rawX: number },
  b: { px: number; py: number; rawX: number },
): MaxXRulerGeometry | null {
  const values = [a.px, a.py, a.rawX, b.px, b.py, b.rawX];
  if (!values.every((value) => Number.isFinite(value))) return null;
  if (a.rawX <= 0 || b.rawX <= 0 || a.px === b.px) return null;
  const ratio = Math.max(a.rawX, b.rawX) / Math.min(a.rawX, b.rawX);
  return {
    x1: Math.min(a.px, b.px),
    x2: Math.max(a.px, b.px),
    // Start level with the lower curve end so the left cap touches where the old curve stops.
    y: Math.max(a.py, b.py),
    ratioLabel: formatPerfRatio(ratio),
  };
}

export function renderMaxXRulers(
  group: GroupSelection,
  entries: MaxXRulerGeometry[],
  opts: PerfRulerRenderOptions & { caption?: string; chartWidth?: number; chartHeight?: number },
): void {
  const selection = group
    .selectAll<SVGGElement, MaxXRulerGeometry>('.perf-ruler-maxx')
    .data(entries);
  selection.exit().remove();
  const entered = selection.enter().append('g').attr('class', 'perf-ruler-maxx');
  entered
    .append('line')
    .attr('class', 'prh-line')
    .attr('stroke-width', 2)
    .attr('stroke-dasharray', '5 4');
  entered.append('line').attr('class', 'prh-cap prh-cap-left').attr('stroke-width', 2);
  entered.append('line').attr('class', 'prh-cap prh-cap-right').attr('stroke-width', 2);
  entered.append('path').attr('class', 'prh-arrow-head').attr('stroke', 'none');
  entered
    .append('text')
    .attr('class', 'prh-text')
    .attr('text-anchor', 'end')
    .attr('font-weight', '800')
    .attr('paint-order', 'stroke')
    .attr('stroke-linejoin', 'round');
  entered
    .append('text')
    .attr('class', 'prh-caption')
    .attr('text-anchor', 'start')
    .attr('font-weight', '600')
    .attr('paint-order', 'stroke')
    .attr('stroke-linejoin', 'round');
  const merged = entered.merge(selection).style('pointer-events', 'none');
  const cap = opts.capHalfWidth ?? 6;
  const fontSize = opts.labelFontSize ?? perfRulerLabelFontSize(opts.chartWidth, 24);
  const narrow = (opts.chartWidth ?? Infinity) < NARROW_CHART_WIDTH;
  // Label under the line when it fits above the x axis. A ruler on the x axis (the old curve
  // ends at y = 0) has no room below, and a label beside it would cross the axis and be clipped,
  // so the label goes above the line instead, still centered on it.
  const below = (e: MaxXRulerGeometry) =>
    opts.chartHeight === undefined || e.y + 6 + fontSize * 1.05 <= opts.chartHeight;
  const labelY = (e: MaxXRulerGeometry) =>
    below(e) ? e.y + 6 + fontSize * 0.8 : Math.max(fontSize * 0.8, e.y - cap - 4);
  const labelX = (e: MaxXRulerGeometry) => (e.x1 + e.x2) / 2;
  merged
    .select('.prh-line')
    .attr('x1', (e) => e.x1)
    .attr('x2', (e) => e.x2 - ARROW_HEAD_LENGTH)
    .attr('y1', (e) => e.y)
    .attr('y2', (e) => e.y)
    .attr('stroke', opts.color);
  merged
    .select('.prh-cap-left')
    .attr('x1', (e) => e.x1)
    .attr('x2', (e) => e.x1)
    .attr('y1', (e) => e.y - cap)
    .attr('y2', (e) => e.y + cap)
    .attr('stroke', opts.color);
  merged
    .select('.prh-cap-right')
    .attr('x1', (e) => e.x2)
    .attr('x2', (e) => e.x2)
    .attr('y1', (e) => e.y - cap)
    .attr('y2', (e) => e.y + cap)
    .attr('stroke', opts.color);
  merged
    .select('.prh-arrow-head')
    .attr(
      'd',
      (e) =>
        `M ${e.x2} ${e.y} L ${e.x2 - ARROW_HEAD_LENGTH} ${e.y - ARROW_HEAD_HALF_WIDTH} ` +
        `L ${e.x2 - ARROW_HEAD_LENGTH} ${e.y + ARROW_HEAD_HALF_WIDTH} Z`,
    )
    .attr('fill', opts.color);
  merged
    .select('.prh-text')
    .attr('x', labelX)
    .attr('y', labelY)
    .attr('font-size', `${fontSize}px`)
    .attr('fill', opts.color)
    .attr('stroke', opts.halo ?? 'var(--background)')
    .attr('stroke-width', 5)
    .text((e) => e.ratioLabel);
  merged
    .select('.prh-caption')
    .attr('x', (e) => labelX(e) + 6)
    .attr('y', labelY)
    .attr('font-size', px(CHART_TYPE.axisLabel))
    .attr('fill', opts.color)
    .attr('stroke', opts.halo ?? 'var(--background)')
    .attr('stroke-width', 4)
    .text(() => (narrow ? '' : (opts.caption ?? '')));
}
