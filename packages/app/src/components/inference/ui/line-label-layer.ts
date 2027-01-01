import * as d3 from 'd3';

import { pointNearestX } from '@/components/inference/ui/line-label-anchor';
import { whiteTextFill } from '@/lib/charts/dynamic-colors';
import { setAttrIfChanged, setStyleIfChanged, writeAttrs } from '@/lib/d3-chart/chart-update';
import { POINT_LABEL_ANCHOR_CLASS } from '@/lib/d3-chart/layers/canvas-point-registry';
import { childPointLabel } from '@/lib/d3-chart/layers/scatter-points';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import { plotClipSize } from '@/lib/d3-chart/plot-bounds';
import { svgBBox } from '@/lib/d3-chart/svg-measure';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import {
  drawEngineLogos,
  engineLogoWidthDelta,
  reserveEngineLogos,
} from '@/lib/d3-chart/engine-logos';

export interface CartesianPoint {
  x: number;
  y: number;
}

export interface LineLabelSeries<TPoint extends CartesianPoint> {
  key: string;
  seriesId: string;
  label: string;
  color: string;
  points: readonly TPoint[];
  /** Anchor at the rightmost point first, as a flat reference line labels its value. */
  anchorEnd?: boolean;
}

export interface LineLabelPlacement {
  key: string;
  seriesId: string;
  label: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
  /** A flat reference line, labeled at its right end and always named: its pill is the value. */
  anchorEnd?: boolean;
}

export interface RectBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function rectsOverlap(a: RectBounds, b: RectBounds): boolean {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

export function rectsStrictlyOverlap(a: RectBounds, b: RectBounds): boolean {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

export function firstNonCollidingRect(
  candidates: readonly RectBounds[],
  placed: readonly RectBounds[],
): number | null {
  for (let i = 0; i < candidates.length; i++) {
    if (!placed.some((other) => rectsOverlap(candidates[i], other))) return i;
  }
  return null;
}

export function horizontalShiftIntoBounds(rect: RectBounds, bounds: RectBounds): number | null {
  if (rect.right - rect.left > bounds.right - bounds.left) return null;
  if (rect.left < bounds.left) return bounds.left - rect.left;
  if (rect.right > bounds.right) return bounds.right - rect.right;
  return 0;
}

export function verticalShiftIntoBounds(rect: RectBounds, bounds: RectBounds): number | null {
  if (rect.bottom - rect.top > bounds.bottom - bounds.top) return null;
  if (rect.top < bounds.top) return bounds.top - rect.top;
  if (rect.bottom > bounds.bottom) return bounds.bottom - rect.bottom;
  return 0;
}

export function fitsVertically(rect: RectBounds, bounds: RectBounds): boolean {
  return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
}

export function pillShiftIntoBounds(rect: RectBounds, bounds: RectBounds): CartesianPoint {
  return {
    x: horizontalShiftIntoBounds(rect, bounds) ?? bounds.left - rect.left,
    y: verticalShiftIntoBounds(rect, bounds) ?? bounds.top - rect.top,
  };
}

function pillLocalBox(node: SVGGElement): RectBounds | null {
  const background = node.querySelector<SVGRectElement>('.ll-bg, .pl-bg');
  if (!background) return null;
  const x = Number(background.getAttribute('x'));
  const y = Number(background.getAttribute('y'));
  const width = Number(background.getAttribute('width'));
  const height = Number(background.getAttribute('height'));
  if (![x, y, width, height].every((value) => Number.isFinite(value))) return null;
  if (!(width > 0) || !(height > 0)) return null;
  return { left: x, top: y, right: x + width, bottom: y + height };
}

function pillBoxAt(local: RectBounds, tx: number, ty: number): RectBounds {
  return {
    left: tx + local.left,
    right: tx + local.right,
    top: ty + local.top,
    bottom: ty + local.bottom,
  };
}

interface PillLayoutItem {
  node: SVGGElement;
  label: LineLabelPlacement;
  anchors?: CartesianPoint[];
}

export interface PillOccluder {
  key: string;
  points: readonly CartesianPoint[];
  /** Give a selected curve the first choice of free label space. */
  preferred?: boolean;
  /** A notice's arrow, which no pill can seem to name, so pills may stand right beside it. */
  isArrow?: boolean;
}

const NARROW_PLOT_WIDTH = 360;
/** A phone-width plot names at most this many curves. */
export const NARROW_PILL_LIMIT = 3;
const WIDE_ACCELERATOR_LIMIT = 5;
const NARROW_PILL_FONT_SIZE = 11;
const NARROW_PILL_SHARE = 0.45;

export function pillWidthBudget(plotWidth: number, seriesCount = 0): number {
  if (plotWidth < NARROW_PLOT_WIDTH) return plotWidth * NARROW_PILL_SHARE;
  // On a busy dashboard, wrap the framework beneath the chip instead of
  // requiring a free horizontal strip the width of a long engine name.
  return seriesCount > WIDE_ACCELERATOR_LIMIT ? 124 : Infinity;
}

const MAX_PILL_LINES = 3;

type FittedSegment<TSegment> = TSegment & { lineBreak?: true };

type PillText = d3.Selection<SVGTextElement, LineLabelPlacement, null, undefined>;

const pillTextSize = (text: PillText) => Number.parseFloat(text.attr('font-size'));

/** Measure the same engine names or wordmarks that will be drawn. */
export function pillTextMeasure(
  text: PillText,
  withLogos = true,
): (value: string, weight: string) => number {
  const fontSize = pillTextSize(text);
  return (value, weight) => {
    const font = chartFont(fontSize, weight);
    const plain = (part: string) => measureTextWidth(part, font, { whiteSpace: 'pre-wrap' });
    return plain(value) + (withLogos ? engineLogoWidthDelta(value, fontSize, plain) : 0);
  };
}

/**
 * Fits a pill's segments into `maxWidth`, or the width of the longest word, on up to three lines.
 * The first segment always stays whole. A segment that overflows moves whole to the next line, or
 * breaks between words when it is wider than a line, so a framework such as "(Dynamo SGLang)"
 * keeps every word. Only what still does not fit on the last line is shortened. Pieces after a
 * break carry `lineBreak`; the second and later pieces of one segment get an `ll-cont<n>` class so
 * each piece keeps a distinct class.
 */
export function fitPillSegments<
  TSegment extends { className: string; text: string; weight: string },
>(
  segments: readonly TSegment[],
  maxWidth: number,
  measure: (text: string, weight: string) => number,
): FittedSegment<TSegment>[] {
  if (segments.length === 0 || !Number.isFinite(maxWidth)) return [...segments];
  const [first, ...others] = segments;
  const firstWidth = measure(first.text, first.weight);
  const words = others.flatMap(({ text, weight }) =>
    (text.match(WORD) ?? []).map((word) => measure(word, weight)),
  );
  const limit = Math.max(maxWidth, firstWidth, ...words);
  const fitted: FittedSegment<TSegment>[] = [first];
  const state = { used: firstWidth, line: 1, atLineStart: false };
  const newLine = () => {
    state.line += 1;
    state.used = 0;
    state.atLineStart = true;
  };
  for (const segment of others) {
    let rest = segment.text;
    let piece = 0;
    while (rest) {
      const text = state.atLineStart ? rest.trimStart() : rest;
      const room = limit - state.used;
      const canWrap = state.line < MAX_PILL_LINES;
      let placed = '';
      if (measure(text, segment.weight) <= room) placed = text;
      else if (canWrap && state.used > 0 && measure(text.trimStart(), segment.weight) <= limit) {
        newLine();
        continue;
      } else if (canWrap) placed = wordPrefix(text, room, segment.weight, measure);
      if (!placed && canWrap && state.used > 0) {
        newLine();
        continue;
      }
      const last = !placed;
      if (last) placed = shortenText(text, room, segment.weight, measure);
      if (placed) {
        fitted.push({
          ...segment,
          text: placed,
          ...(state.atLineStart ? { lineBreak: true as const } : {}),
          ...(piece > 0 ? { className: `${segment.className} ll-cont${piece}` } : {}),
        });
        piece += 1;
        state.atLineStart = false;
        state.used += measure(placed, segment.weight);
      }
      if (last) return fitted;
      rest = text.slice(placed.length);
      if (rest) newLine();
    }
  }
  return fitted;
}

// The end of each word a pill may wrap after; a no-break space joins its neighbours.
const BREAK_AFTER = /(?:\S|\u00A0)(?=[^\S\u00A0])/gu;
const WORD = /(?:\S|\u00A0)+/gu;

const hasWord = (text: string) => /[\p{L}\p{N}]/u.test(text);

/** The longest run of whole words from the start of `text` that fits in `room`. */
function wordPrefix(
  text: string,
  room: number,
  weight: string,
  measure: (text: string, weight: string) => number,
): string {
  const ends = [...text.matchAll(BREAK_AFTER)].map((match) => match.index + 1).toReversed();
  for (const end of ends) {
    const head = text.slice(0, end);
    if (hasWord(head) && measure(head, weight) <= room) return head;
  }
  return '';
}

/** Ellipsizes `text` into `room`, at a word when one fits, keeping a wrapping bracket. */
function shortenText(
  text: string,
  room: number,
  weight: string,
  measure: (text: string, weight: string) => number,
): string {
  const lead = /^\s*\(/u.exec(text)?.[0] ?? '';
  const close = text.endsWith(')') ? ')' : '';
  const body = text.slice(lead.length, text.length - close.length);
  const wordEnds = [...body.matchAll(BREAK_AFTER)].map((match) => match.index + 1).toReversed();
  const charEnds = Array.from({ length: body.length - 1 }, (_, index) => body.length - 1 - index);
  for (const length of [...wordEnds, ...charEnds]) {
    const prefix = body.slice(0, length).trimEnd();
    if (!hasWord(prefix)) continue;
    const shortened = `${lead}${prefix}…${close}`;
    if (measure(shortened, weight) <= room) return shortened;
  }
  return '';
}

function segmentHitsRect(a: CartesianPoint, b: CartesianPoint, rect: RectBounds): boolean {
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return (
    clip(-dx, a.x - rect.left) &&
    clip(dx, rect.right - a.x) &&
    clip(-dy, a.y - rect.top) &&
    clip(dy, rect.bottom - a.y)
  );
}

interface BoundedOccluder extends PillOccluder {
  bounds: RectBounds;
}

function boundOccluder(occluder: PillOccluder): BoundedOccluder {
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const { x, y } of occluder.points) {
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.bottom = Math.max(bounds.bottom, y);
  }
  return { ...occluder, bounds };
}

function coversPath(
  box: RectBounds,
  { points, bounds }: BoundedOccluder,
  allowForBend = false,
): boolean {
  if (!rectsOverlap(box, bounds)) return false;
  if (points.length === 1) return true;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    // A monotone spline stays inside the rectangle between consecutive points.
    if (allowForBend && points.length > 2) {
      const span = {
        left: Math.min(a.x, b.x),
        right: Math.max(a.x, b.x),
        top: Math.min(a.y, b.y),
        bottom: Math.max(a.y, b.y),
      };
      if (rectsOverlap(box, span)) return true;
    } else if (segmentHitsRect(a, b, box)) return true;
  }
  return false;
}

const LEADER_MIN_SHIFT = 12;
const LEADER_MIN_GAP = 6;
const LEADER_MAX_LENGTH = 40;
const NARROW_LEADER_MAX_LENGTH = 32;
const LEADER_OPACITY = 0.8;

/** A pill off its own curve stays this far from the others, or it reads as naming one of them. */
const OTHER_CURVE_GAP = 24;
const OTHER_CURVE_ROOM = 60;
/** What makes a spot worse, in pixels of a longer leader. */
const MISLEADING_COST = 1000;
const COVERED_CURVE_COST = 120;
const CLOSE_CURVE_COST = 80;
const COVERED_OWN_CURVE_COST = 30;
const CROSSED_PILL_COST = 40;
/** While zoomed in, a pill whose cheapest spot costs this much is left out. */
const ZOOMED_COST_LIMIT = 300;

function turn(p: CartesianPoint, q: CartesianPoint, r: CartesianPoint): number {
  return Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
}

function segmentsCross(
  a: CartesianPoint,
  b: CartesianPoint,
  c: CartesianPoint,
  d: CartesianPoint,
): boolean {
  return turn(c, d, a) * turn(c, d, b) < 0 && turn(a, b, c) * turn(a, b, d) < 0;
}

function leaderCrossesOtherPath(
  anchor: CartesianPoint,
  end: CartesianPoint,
  key: string,
  occluders: readonly BoundedOccluder[],
): boolean {
  const reach = {
    left: Math.min(anchor.x, end.x),
    right: Math.max(anchor.x, end.x),
    top: Math.min(anchor.y, end.y),
    bottom: Math.max(anchor.y, end.y),
  };
  for (const { key: occluderKey, points, bounds } of occluders) {
    if (occluderKey === key || !rectsOverlap(reach, bounds)) continue;
    for (let i = 1; i < points.length; i++) {
      if (segmentsCross(anchor, end, points[i - 1], points[i])) return true;
    }
  }
  return false;
}

function syncLeader(
  node: SVGGElement,
  anchor: CartesianPoint,
  local: RectBounds,
  tx: number,
  ty: number,
  show: boolean,
): void {
  const leader = node.querySelector<SVGLineElement>('.ll-leader');
  if (!leader) return;
  const ax = anchor.x - tx;
  const ay = anchor.y - ty;
  const ex = Math.min(Math.max(ax, local.left), local.right);
  const ey = Math.min(Math.max(ay, local.top), local.bottom);
  if (!show || Math.hypot(ax - ex, ay - ey) < LEADER_MIN_GAP) {
    leader.setAttribute('display', 'none');
    return;
  }
  leader.setAttribute('x1', String(ax));
  leader.setAttribute('y1', String(ay));
  leader.setAttribute('x2', String(ex));
  leader.setAttribute('y2', String(ey));
  leader.removeAttribute('display');
}

const ALTERNATE_ANCHORS = 4;

function alternateAnchors(
  key: string,
  primary: CartesianPoint,
  lines: readonly BoundedOccluder[],
  bounds: RectBounds,
  points = lines.filter((line) => line.key === key).flatMap((line) => line.points),
  crowded = false,
): CartesianPoint[] {
  const inside = points.filter(
    (point) =>
      point.x >= bounds.left &&
      point.x <= bounds.right &&
      point.y >= bounds.top &&
      point.y <= bounds.bottom &&
      (point.x !== primary.x || point.y !== primary.y),
  );
  const step = Math.max(1, inside.length / ALTERNATE_ANCHORS);
  const picked: CartesianPoint[] = [];
  for (let index = step / 2; index < inside.length; index += step) {
    picked.push(inside[Math.floor(index)]);
  }
  // Endpoint measurements often have open space above or below a cluster.
  // Keep the regular samples bounded and include both ends on wide plots.
  if (crowded && bounds.right - bounds.left >= 720 && inside.length > picked.length) {
    for (const point of [inside[0], inside.at(-1)!]) {
      if (!picked.includes(point)) picked.push(point);
    }
  }
  return picked.sort(
    (a, b) =>
      Math.hypot(a.x - primary.x, a.y - primary.y) - Math.hypot(b.x - primary.x, b.y - primary.y),
  );
}

interface PillSpot {
  tx: number;
  ty: number;
  box: RectBounds;
  anchor: CartesianPoint;
  moved: boolean;
}

type Leader = readonly [from: CartesianPoint, to: CartesianPoint];

/** Each pill's spot and the index of its anchor on the curve, for `keepSpots`. */
const lastSpots = new WeakMap<SVGGElement, PillSpot & { point: number }>();

const isInside = ({ x, y }: CartesianPoint, rect: RectBounds): boolean =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

const growRect = (rect: RectBounds, by: number): RectBounds => ({
  left: rect.left - by,
  right: rect.right + by,
  top: rect.top - by,
  bottom: rect.bottom + by,
});

const nearestInRect = ({ x, y }: CartesianPoint, rect: RectBounds): CartesianPoint => ({
  x: Math.min(Math.max(x, rect.left), rect.right),
  y: Math.min(Math.max(y, rect.top), rect.bottom),
});

/**
 * Where the pill stood before the zoom: beside its point, or at a fixed place on a leader. Once
 * its point has left the plot, the leader goes to the nearest one still in it.
 */
function heldSpot(
  node: SVGGElement,
  own: BoundedOccluder | undefined,
  bounds: RectBounds,
): Omit<PillSpot, 'box'> | undefined {
  const last = lastSpots.get(node);
  const point = last && own?.points[last.point];
  if (!point) return undefined;
  const { tx, ty, box, anchor, moved } = last;
  if (!isInside(point, bounds)) {
    const nearest = d3.least(
      own.points.filter((candidate) => isInside(candidate, bounds)),
      (candidate) => {
        const end = nearestInRect(candidate, box);
        return Math.hypot(end.x - candidate.x, end.y - candidate.y);
      },
    );
    return nearest && { tx, ty, anchor: nearest, moved: true };
  }
  if (moved) return { tx, ty, anchor: point, moved };
  return { tx: point.x + tx - anchor.x, ty: point.y + ty - anchor.y, anchor: point, moved };
}

interface PillScene {
  local: RectBounds;
  bounds: RectBounds;
  own: BoundedOccluder | undefined;
  others: readonly BoundedOccluder[];
  placed: readonly RectBounds[];
  leaders: readonly Leader[];
}

/** The pill at (x, y), slid into the plot, unless it is on another pill or costs `limit`. */
function rateSpot(
  { local, bounds, own, others, placed, leaders }: PillScene,
  anchor: CartesianPoint,
  x: number,
  y: number,
  besideAnchor: boolean,
  limit: number,
): (PillSpot & { cost: number }) | undefined {
  const shift = pillShiftIntoBounds(pillBoxAt(local, x, y), bounds);
  const tx = x + shift.x;
  const ty = y + shift.y;
  const box = pillBoxAt(local, tx, ty);
  const end = nearestInRect(anchor, box);
  const length = Math.hypot(end.x - anchor.x, end.y - anchor.y);
  let cost = besideAnchor ? 0 : length;
  if (cost >= limit || placed.some((pill) => rectsStrictlyOverlap(box, pill))) return undefined;

  const moved = length >= LEADER_MIN_GAP;
  if (!besideAnchor && own && coversPath(box, own)) cost += COVERED_OWN_CURVE_COST;
  const gap = moved ? growRect(box, OTHER_CURVE_GAP) : box;
  const room = growRect(box, OTHER_CURVE_ROOM);
  for (const curve of others) {
    const mistakable = moved && !curve.isArrow;
    if (coversPath(mistakable ? gap : box, curve)) {
      cost += mistakable ? MISLEADING_COST : COVERED_CURVE_COST;
    } else if (mistakable && coversPath(room, curve)) cost += CLOSE_CURVE_COST;
    if (cost >= limit) return undefined;
  }
  for (const [from, to] of leaders) {
    if (segmentHitsRect(from, to, box)) cost += CROSSED_PILL_COST;
  }
  if (moved) {
    for (const pill of placed) if (segmentHitsRect(anchor, end, pill)) cost += CROSSED_PILL_COST;
  }
  return cost < limit ? { tx, ty, box, anchor, moved, cost } : undefined;
}

/** The cheapest spot in the whole plot for a pill that has to be shown, near any of `anchors`. */
function cheapestSpot(
  scene: PillScene,
  anchors: readonly CartesianPoint[],
  offset: CartesianPoint,
  limit: number,
): PillSpot | undefined {
  const { local, bounds } = scene;
  const columnStep = (local.right - local.left) / 2;
  const rowHeight = local.bottom - local.top + 4;
  let best: ReturnType<typeof rateSpot>;
  const consider = (anchor: CartesianPoint, x: number, y: number, besideAnchor = false) => {
    best = rateSpot(scene, anchor, x, y, besideAnchor, best?.cost ?? limit) ?? best;
  };

  const slots = anchors.map((anchor) => {
    const x = anchor.x + offset.x;
    const y = anchor.y + offset.y;
    const mirrorX = 2 * anchor.x - x - local.left - local.right;
    const mirrorY = 2 * anchor.y - y - local.top - local.bottom;
    for (const cx of [x, mirrorX]) {
      for (const cy of [y, mirrorY]) consider(anchor, cx, cy, true);
    }
    return { anchor, x, y };
  });
  for (const { anchor, x, y } of slots) {
    const right = bounds.right - local.right + columnStep;
    const bottom = bounds.bottom - local.bottom + rowHeight;
    const left = x - Math.ceil((x + local.left - bounds.left) / columnStep) * columnStep;
    const top = y - Math.ceil((y + local.top - bounds.top) / rowHeight) * rowHeight;
    for (let cx = left; cx < right; cx += columnStep) {
      for (let cy = top; cy < bottom; cy += rowHeight) consider(anchor, cx, cy);
    }
  }
  return best;
}

interface LineLabelDensity {
  /** A redraw or PNG starts with fresh positions even when the view is zoomed. */
  zoom?: number;
  /** Keep every series named when space runs out on a small comparison. */
  labelEverySeries?: boolean;
  /** A phone chart normally shows three names. */
  narrowPillLimit?: number;
  /** With a full legend, dense plots can name one curve per accelerator near its line. */
  acceleratorFor?: (seriesId: string) => string;
}

function layoutPills(
  items: readonly PillLayoutItem[],
  offsetX: number,
  offsetY: number,
  bounds: RectBounds | null,
  obstacles: readonly RectBounds[],
  occluders: readonly PillOccluder[],
  {
    labelEverySeries,
    narrowPillLimit = NARROW_PILL_LIMIT,
    acceleratorFor,
    zoom = 1,
  }: LineLabelDensity,
  keepSpots = false,
): void {
  const placed: RectBounds[] = [...obstacles];
  const leaders: Leader[] = [];
  const narrow = bounds !== null && bounds.right - bounds.left < NARROW_PLOT_WIDTH;
  const acceleratorLimit = narrow ? narrowPillLimit : WIDE_ACCELERATOR_LIMIT;
  // A second engine on the same chip should not displace an entire accelerator.
  // Count only visible lines. A filter or legend selection restores the full comparison.
  const named = new Set<string>();
  if (acceleratorFor && items.length > acceleratorLimit) {
    for (const { label } of items) {
      if (label.visible) named.add(acceleratorFor(label.seriesId));
      if (named.size > acceleratorLimit) break;
    }
  }
  const crowded = named.size > acceleratorLimit;
  named.clear();
  const limit = narrow || crowded ? acceleratorLimit : Infinity;
  const maxLeader = narrow ? NARROW_LEADER_MAX_LENGTH : LEADER_MAX_LENGTH;
  const lines = occluders.filter((occluder) => occluder.points.length > 0).map(boundOccluder);
  const preferred = new Set(lines.filter((line) => line.preferred).map((line) => line.key));
  const ordered =
    preferred.size === 0
      ? items
      : items.toSorted(
          (a, b) => Number(preferred.has(b.label.key)) - Number(preferred.has(a.label.key)),
        );
  let shown = 0;
  // Entries sharing a row (e.g. multiple precisions) must not all light up together.
  const focusLabels = new Map<string, SVGGElement>();

  const sceneFor = (key: string, local: RectBounds, plot: RectBounds): PillScene => ({
    local,
    bounds: plot,
    own: lines.find((line) => line.key === key),
    others: lines.filter((line) => line.key !== key),
    placed,
    leaders,
  });
  const occupy = ({ box, anchor, moved }: PillSpot) => {
    placed.push(box);
    if (moved) leaders.push([anchor, nearestInRect(anchor, box)]);
  };

  // A pill keeps its spot through a zoom until the spot is taken or gets too costly.
  const zoomed = keepSpots || zoom > 1.001;
  const costLimit = zoomed ? ZOOMED_COST_LIMIT : Infinity;
  const kept = new Map<SVGGElement, PillSpot>();
  if (keepSpots && bounds && !crowded) {
    for (const { node, label } of items) {
      const local = label.visible ? pillLocalBox(node) : null;
      if (!local) continue;
      const scene = sceneFor(label.key, local, bounds);
      const held = heldSpot(node, scene.own, bounds);
      const spot = held && rateSpot(scene, held.anchor, held.tx, held.ty, !held.moved, costLimit);
      if (!spot) continue;
      kept.set(node, spot);
      occupy(spot);
    }
  }

  for (const { node, label, anchors } of ordered) {
    delete node.dataset.focusLabel;
    const primary = { x: label.x, y: label.y };
    const tx0 = label.x + offsetX;
    const ty0 = label.y + offsetY;
    const local = bounds ? pillLocalBox(node) : null;
    if (!bounds || !local || !label.visible) {
      node.setAttribute('transform', `translate(${tx0},${ty0})`);
      if (local) syncLeader(node, primary, local, tx0, ty0, false);
      continue;
    }

    const rowHeight = local.bottom - local.top + 4;
    const clampAt = ([cx, cy]: [number, number]) => {
      const shift = pillShiftIntoBounds(pillBoxAt(local, cx, cy), bounds);
      const tx = cx + shift.x;
      const ty = cy + shift.y;
      return { tx, ty, box: pillBoxAt(local, tx, ty) };
    };
    const ownCurve = (anchors || crowded) && lines.find((line) => line.key === label.key);
    let acrossOwnCurve: ReturnType<typeof placeNear>;
    const placeNear = (anchor: CartesianPoint) => {
      const ax = anchor.x + offsetX;
      const ay = anchor.y + offsetY;
      const mirrorX = 2 * anchor.x - ax - local.left - local.right;
      const mirrorY = 2 * anchor.y - ay - local.top - local.bottom;
      const candidates: [number, number][] = [
        [ax, ay],
        [ax, mirrorY],
        [mirrorX, ay],
        [mirrorX, mirrorY],
      ];
      for (let row = 1; row <= 3; row++) {
        for (const cx of [ax, mirrorX]) {
          candidates.push([cx, ay - row * rowHeight], [cx, ay + row * rowHeight]);
        }
      }
      const farSlots = () => {
        const columnStep = (local.right - local.left) / 2;
        const colReach = Math.ceil((maxLeader + local.right - local.left) / columnStep);
        const rowReach = Math.ceil((maxLeader + local.bottom - local.top) / rowHeight);
        const colMin = Math.max(
          -colReach,
          Math.floor((bounds.left - ax - local.left) / columnStep),
        );
        const colMax = Math.min(
          colReach,
          Math.ceil((bounds.right - ax - local.right) / columnStep),
        );
        const rowMin = Math.max(-rowReach, Math.floor((bounds.top - ay - local.top) / rowHeight));
        const rowMax = Math.min(
          rowReach,
          Math.ceil((bounds.bottom - ay - local.bottom) / rowHeight),
        );
        const far: { slot: [number, number]; distance: number }[] = [];
        for (let col = colMin; col <= colMax; col++) {
          for (let row = rowMin; row <= rowMax; row++) {
            far.push({
              slot: [ax + col * columnStep, ay + row * rowHeight],
              distance: Math.hypot(col * columnStep, row * rowHeight),
            });
          }
        }
        return far.sort((a, b) => a.distance - b.distance).map(({ slot }) => slot);
      };
      const firstClean = (slots: readonly [number, number][]) => {
        for (const slot of slots) {
          const candidate = clampAt(slot);
          const { box } = candidate;
          const end = nearestInRect(anchor, box);
          const length = Math.hypot(end.x - anchor.x, end.y - anchor.y);
          if (length > maxLeader) continue;
          if (placed.some((other) => rectsStrictlyOverlap(box, other))) continue;
          if (crowded && leaders.some(([from, to]) => segmentHitsRect(from, to, box))) continue;
          const crossesOwn = ownCurve && coversPath(box, ownCurve);
          if (lines.some((line) => line.key !== label.key && coversPath(box, line, crossesOwn))) {
            continue;
          }
          const moved = Math.hypot(candidate.tx - ax, candidate.ty - ay) > LEADER_MIN_SHIFT;
          if (moved && length >= LEADER_MIN_GAP) {
            if (leaderCrossesOtherPath(anchor, end, label.key, lines)) continue;
            if (crowded && leaders.some(([from, to]) => segmentsCross(anchor, end, from, to)))
              continue;
            if (crowded && placed.some((other) => segmentHitsRect(anchor, end, other))) continue;
          }
          // A caption may cover its own curve as a last resort.
          if (crossesOwn) {
            acrossOwnCurve ??= { ...candidate, anchor, moved };
            continue;
          }
          return { ...candidate, anchor, moved };
        }
        return undefined;
      };
      return firstClean(candidates) ?? firstClean(farSlots());
    };

    let chosen: PillSpot | undefined;
    const alternates = alternateAnchors(label.key, primary, lines, bounds, anchors, crowded);
    const accelerator = crowded ? acceleratorFor?.(label.seriesId) : undefined;
    const selected = preferred.has(label.key);
    // At the overview scale, prefer an unlabelled series to a long line
    // through unrelated curves. A zoomed comparison can use open space
    // beside its points, still subject to the zoomed collision limit.
    if (
      shown < limit &&
      ((selected && zoomed) || (!crowded && (labelEverySeries || label.anchorEnd)))
    ) {
      // Curves with no point inside the plot (zoomed out of view) are left unlabeled.
      const primaryInside = isInside(primary, bounds);
      const scene = sceneFor(label.key, local, bounds);
      chosen =
        kept.get(node) ??
        cheapestSpot(
          scene,
          primaryInside ? [primary, ...alternates] : alternates,
          { x: offsetX, y: offsetY },
          costLimit,
        );
      // Only when every spot is taken does a pill overlap another one.
      if (!chosen && primaryInside && !zoomed) {
        chosen = { ...clampAt([tx0, ty0]), anchor: primary, moved: false };
      }
      if (chosen) {
        const { anchor } = chosen;
        const point =
          scene.own?.points.findIndex(({ x, y }) => x === anchor.x && y === anchor.y) ?? -1;
        lastSpots.set(node, { ...chosen, point });
      }
    } else if (shown < limit && (accelerator === undefined || !named.has(accelerator))) {
      if (!crowded || isInside(primary, bounds)) chosen = placeNear(primary);
      for (const anchor of alternates) chosen ??= placeNear(anchor);
      if (!crowded || selected) chosen ??= acrossOwnCurve;
    }
    const hw = crowded && node.dataset.hwKey;
    if (!chosen) {
      // A crowded overview can omit a caption. Never let a different engine
      // consume the selected chip's only caption when it didn't supply its value.
      if (selected && accelerator !== undefined) named.add(accelerator);
      lastSpots.delete(node);
      let fallback = clampAt([tx0, ty0]);
      // The other line labels disappear during legend focus. Reserve a nearby
      // spot for one otherwise unnamed series, clear of its curve and the guide.
      if (hw && !focusLabels.has(hw) && isInside(primary, bounds)) {
        const spot = [primary.x + 8 - local.left, primary.x - 8 - local.right]
          .flatMap((x) => [
            clampAt([x, primary.y - 8 - local.bottom]),
            clampAt([x, primary.y + 8 - local.top]),
          ])
          .find(
            ({ box }) =>
              !(ownCurve && coversPath(box, ownCurve)) &&
              !obstacles.some((other) => rectsStrictlyOverlap(box, other)) &&
              !obstacles.some((other) =>
                segmentHitsRect(primary, nearestInRect(primary, box), other),
              ),
          );
        if (spot) {
          fallback = spot;
          node.dataset.focusLabel = '1';
          focusLabels.set(hw, node);
        }
      }
      node.setAttribute('transform', `translate(${fallback.tx},${fallback.ty})`);
      node.style.opacity = '0';
      node.dataset.visible = '0';
      node.setAttribute(PLACEMENT_HIDDEN_ATTR, '');
      syncLeader(node, primary, local, fallback.tx, fallback.ty, node.dataset.focusLabel === '1');
      continue;
    }
    if (hw) {
      const prior = focusLabels.get(hw);
      if (prior) delete prior.dataset.focusLabel;
      focusLabels.set(hw, node);
    }
    if (node.hasAttribute(PLACEMENT_HIDDEN_ATTR)) {
      node.removeAttribute(PLACEMENT_HIDDEN_ATTR);
      node.dataset.visible = '1';
    }

    node.setAttribute('transform', `translate(${chosen.tx},${chosen.ty})`);
    syncLeader(node, chosen.anchor, local, chosen.tx, chosen.ty, chosen.moved);
    if (!kept.has(node)) occupy(chosen);
    if (accelerator !== undefined) named.add(accelerator);
    shown++;
  }
}

export function plotAreaBounds(
  zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
): RectBounds | null {
  const node = zoomGroup.node();
  const size = node ? plotClipSize(node) : null;
  return size ? { left: 0, top: 0, right: size.width, bottom: size.height } : null;
}

export interface GradientSegment extends LineLabelPlacement {
  curveKey: string;
  precision: string;
  points: readonly CartesianPoint[];
}

/** Keep GPU names in place and anchor each caption to its own configuration segment. */
export function placeGradientLabels(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  xScale: (value: number) => number,
  yScale: (value: number) => number,
  { obstacles, occluders }: { obstacles: RectBounds[]; occluders: PillOccluder[] },
): void {
  const bounds = plotAreaBounds(group);
  const items: PillLayoutItem[] = [];
  group.selectAll<SVGGElement, GradientSegment>('.parallelism-label').each(function (segment) {
    const anchors = segment.points
      .map(({ x, y }) => ({ x: xScale(x), y: yScale(y) }))
      .filter(
        ({ x, y }) => !bounds || (x >= 0 && x <= bounds.right && y >= 0 && y <= bounds.bottom),
      );
    const local = pillLocalBox(this);
    const middle = anchors[Math.floor(anchors.length / 2)];
    const fits =
      segment.visible && middle && (!bounds || (local && local.right - local.left <= bounds.right));
    this.dataset.visible = fits ? '1' : '0';
    this.style.opacity = fits ? '1' : '0';
    if (fits)
      items.push({ node: this, label: { ...segment, key: segment.curveKey, ...middle }, anchors });
  });
  layoutPills(
    items,
    0,
    14,
    bounds,
    [...pillObstacles(group, '.line-label'), ...obstacles],
    occluders,
    { narrowPillLimit: Infinity },
  );
}

export interface PlacedBox {
  x: number;
  y: number;
  halfW: number;
}

export function parallelismLabelBoxes(root: SVGGElement | null): PlacedBox[] {
  const boxes: PlacedBox[] = [];
  if (!root) return boxes;
  for (const node of root.querySelectorAll<SVGGElement>('.parallelism-label')) {
    if (node.style.opacity === '0') continue;
    const match = /translate\((?<tx>[^,]+),(?<ty>[^)]+)\)/u.exec(
      node.getAttribute('transform') ?? '',
    );
    if (!match?.groups) continue;
    const x = Number(match.groups.tx);
    const y = Number(match.groups.ty);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const width = Number(node.querySelector('.pl-bg')?.getAttribute('width') ?? 0);
    boxes.push({ x, y, halfW: (Number.isFinite(width) ? width : 0) / 2 });
  }
  return boxes;
}

export function pillObstacles(
  zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  selector = '.line-label, .parallelism-label',
): RectBounds[] {
  const boxes: RectBounds[] = [];
  // Even when laying out just one class of labels, reserve the shared speed badge.
  // The dashed guide can cross labels. Its text needs the full rectangle.
  zoomGroup.selectAll<SVGGElement, unknown>(`${selector}, .comparison-guide`).each(function () {
    if (this.style.opacity === '0' || this.style.display === 'none') return;
    const match = /translate\((?<tx>[^,]+),(?<ty>[^)]+)\)/u.exec(
      this.getAttribute('transform') ?? '',
    );
    const background = this.querySelector<SVGRectElement>(
      '.ll-bg, .pl-bg, .comparison-guide > rect',
    );
    if (!match?.groups || !background) return;
    const tx = Number(match.groups.tx);
    const ty = Number(match.groups.ty);
    const x = Number(background.getAttribute('x'));
    const y = Number(background.getAttribute('y'));
    const width = Number(background.getAttribute('width'));
    const height = Number(background.getAttribute('height'));
    if (![tx, ty, x, y, width, height].every((value) => Number.isFinite(value))) return;
    boxes.push({ left: tx + x, top: ty + y, right: tx + x + width, bottom: ty + y + height });
  });
  return boxes;
}

const ANCHOR_SLOTS = [0.25, 0.5, 0.75, 1] as const;

function lineCandidates<TPoint extends CartesianPoint>(
  points: readonly TPoint[],
  seriesIndex: number,
  anchorEnd = false,
): TPoint[] {
  const last = points.length - 1;
  if (last <= 0) return [points[0]];
  if (anchorEnd) {
    const end = points.reduce((right, point) => (point.x > right.x ? point : right));
    return [end, ...lineCandidates(points, seriesIndex).filter((point) => point !== end)];
  }
  const at = (fraction: number) => points[Math.max(1, Math.min(last, Math.round(fraction * last)))];
  const candidates: TPoint[] = [];
  for (let slot = 0; slot < ANCHOR_SLOTS.length; slot++) {
    const point = at(ANCHOR_SLOTS[(slot + seriesIndex) % ANCHOR_SLOTS.length]);
    if (!candidates.includes(point)) candidates.push(point);
  }
  return candidates;
}

export function placeLineLabels<TPoint extends CartesianPoint>(
  series: readonly LineLabelSeries<TPoint>[],
  xScale: (value: number) => number,
  yScale: (value: number) => number,
  options: {
    collisionWidth: number;
    collisionHeight?: number;
    anchors?: Map<string, number>;
    pinAnchors?: boolean;
    obstacles?: readonly PlacedBox[];
  },
): LineLabelPlacement[] {
  const collisionHeight = options.collisionHeight ?? CHART_TYPE.lineLabel + 8;
  const placed: PlacedBox[] = [...(options.obstacles ?? [])];
  const result: LineLabelPlacement[] = [];
  const sorted = [...series].toSorted(
    (a, b) => yScale(a.points[0]?.y ?? 0) - yScale(b.points[0]?.y ?? 0),
  );

  const labelHalfWidth = options.collisionWidth / 2;
  const collides = (x: number, y: number) =>
    placed.some(
      (other) =>
        Math.abs(other.y - y) < collisionHeight &&
        Math.abs(other.x - x) < other.halfW + labelHalfWidth,
    );
  const collisionCost = (x: number, y: number) =>
    placed.reduce((cost, other) => {
      const dx = other.halfW + labelHalfWidth - Math.abs(other.x - x);
      const dy = collisionHeight - Math.abs(other.y - y);
      return dx > 0 && dy > 0 ? cost + dx * dy : cost;
    }, 0);

  const emit = (entry: LineLabelSeries<TPoint>, point: TPoint) => {
    const x = xScale(point.x);
    const y = yScale(point.y);
    placed.push({ x, y, halfW: labelHalfWidth });
    result.push({
      key: entry.key,
      seriesId: entry.seriesId,
      label: entry.label,
      color: entry.color,
      x,
      y,
      visible: true,
      ...(entry.anchorEnd ? { anchorEnd: true } : {}),
    });
  };

  const crowded: { entry: LineLabelSeries<TPoint>; candidates: TPoint[] }[] = [];

  for (const [seriesIndex, entry] of sorted.entries()) {
    if (entry.points.length === 0) continue;
    const candidates = lineCandidates(entry.points, seriesIndex, entry.anchorEnd);

    if (options.pinAnchors && options.anchors) {
      let anchorX = options.anchors.get(entry.key);
      if (anchorX === undefined) {
        const candidate = candidates.find((point) => !collides(xScale(point.x), yScale(point.y)));
        anchorX = (candidate ?? candidates.at(-1)!).x;
        options.anchors.set(entry.key, anchorX);
      }
      const point = pointNearestX(entry.points, anchorX);
      const x = xScale(point.x);
      const y = yScale(point.y);
      placed.push({ x, y, halfW: labelHalfWidth });
      result.push({
        key: entry.key,
        seriesId: entry.seriesId,
        label: entry.label,
        color: entry.color,
        x,
        y,
        visible: true,
        ...(entry.anchorEnd ? { anchorEnd: true } : {}),
      });
      continue;
    }

    const candidate = candidates.find((point) => !collides(xScale(point.x), yScale(point.y)));
    if (candidate) {
      emit(entry, candidate);
      continue;
    }

    crowded.push({ entry, candidates });
  }

  for (const { entry, candidates } of crowded) {
    emit(
      entry,
      candidates.reduce((best, point) =>
        collisionCost(xScale(point.x), yScale(point.y)) <
        collisionCost(xScale(best.x), yScale(best.y))
          ? point
          : best,
      ),
    );
  }

  return result;
}

export interface LineLabelIconSpec {
  href: string;
  width: number;
  height: number;
}

const ICON_TEXT_GAP = 4;

function iconSpace(icon: LineLabelIconSpec | undefined): number {
  return icon ? icon.width + ICON_TEXT_GAP : 0;
}

/** Draws fitted pill segments as tspans, starting a new line at each break. */
export function renderPillSegments<
  TSegment extends { className: string; text: string; weight: string; fill: string },
>(
  text: PillText,
  fitted: readonly FittedSegment<TSegment>[],
  maxLineWidth: number,
  measure: (text: string, weight: string) => number,
): void {
  const textX = Number(text.attr('x') ?? 0);
  const lineHeight = pillTextSize(text) + 3;
  // Translators can insert tspans without bound data; those match no key and exit.
  text
    .selectAll<SVGTSpanElement, FittedSegment<TSegment> | undefined>('tspan')
    .data(fitted, (segment) => segment?.className ?? '')
    .join('tspan')
    .attr('class', (segment) => segment.className)
    .attr('fill', (segment) => segment.fill)
    .attr('font-weight', (segment) => segment.weight)
    .attr('x', null)
    .attr('dy', null)
    .text((segment) => segment.text);
  let lineWidth = 0;
  text.selectAll<SVGTSpanElement, FittedSegment<TSegment>>('tspan').each(function (segment) {
    const width = measure(segment.text, segment.weight);
    if (lineWidth > 0 && (segment.lineBreak === true || lineWidth + width > maxLineWidth)) {
      d3.select(this).attr('x', textX).attr('dy', lineHeight);
      lineWidth = 0;
    }
    lineWidth += width;
  });
}

/** Wraps "GPU (engine) · date" on a phone-width plot, so the date is never cut off. */
export function wrapDateLabel(
  text: PillText,
  label: string,
  plotWidth: number,
  withLogos = true,
): void {
  const budget = pillWidthBudget(plotWidth) - 10;
  const parts = /^(?<gpu>.*?)(?<engine> \([^()]*\))?(?: · (?<date>[^·]*))?$/u.exec(label)?.groups;
  if (!Number.isFinite(budget) || !parts?.gpu) {
    text.text(label);
    return;
  }
  const { gpu, engine, date } = parts;
  const measure = pillTextMeasure(text, withLogos);
  const head = [
    { className: 'll-gpu', text: gpu, fill: 'white', weight: '700' },
    ...(engine ? [{ className: 'll-engine', text: engine, fill: 'white', weight: '400' }] : []),
  ];
  renderPillSegments(
    text,
    [
      ...fitPillSegments(head, budget, measure),
      ...(date
        ? [
            {
              className: 'll-date',
              text: date,
              fill: 'white',
              weight: '600',
              lineBreak: true as const,
            },
          ]
        : []),
    ],
    Infinity,
    measure,
  );
}

export function renderLineLabels(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  labels: readonly LineLabelPlacement[],
  options: LineLabelDensity & {
    seriesAttribute: string;
    /** Full controls uses ink on the plot with a short series-color rule. */
    direct?: boolean;
    opacity?: number;
    offsetX?: number;
    offsetY?: number;
    iconFor?: (label: LineLabelPlacement) => LineLabelIconSpec | undefined;
    configureText?: (
      text: d3.Selection<SVGTextElement, LineLabelPlacement, null, undefined>,
      label: LineLabelPlacement,
      withLogos: boolean,
    ) => void;
    configureGroup?: (
      labelGroup: d3.Selection<SVGGElement, LineLabelPlacement, null, undefined>,
      label: LineLabelPlacement,
    ) => void;
    bounds?: RectBounds | null;
    occluders?: readonly PillOccluder[];
    /** Boxes no pill may cover, besides the parallelism labels. */
    obstacles?: readonly RectBounds[];
  },
): void {
  const opacity = options.opacity ?? 1;
  const offsetX = options.offsetX ?? 8;
  const offsetY = options.offsetY ?? -14;
  const bounds = options.bounds === undefined ? plotAreaBounds(group) : options.bounds;
  const selection = group
    .selectAll<SVGGElement, LineLabelPlacement>('.line-label')
    .data(labels, (label) => label.key)
    .join(
      (enter) => {
        const labelGroup = enter
          .append('g')
          .attr('class', 'line-label')
          .style('pointer-events', 'none');
        labelGroup
          .append('line')
          .attr('class', 'll-leader')
          .attr('stroke-width', 1)
          .attr('stroke-opacity', LEADER_OPACITY)
          .attr('display', 'none');
        labelGroup.append('rect').attr('class', 'll-bg').attr('rx', 4).attr('ry', 4);
        labelGroup
          .append('text')
          .attr('class', 'll-text')
          .attr('text-anchor', 'start')
          // Firefox draws a tspan inside a tspan off the line when dominant-baseline is set.
          .attr('dy', '0.35em')
          .attr('fill', 'white')
          .attr('font-size', px(CHART_TYPE.lineLabel))
          .attr('font-weight', '600');
        return labelGroup;
      },
      (update) => update,
      (exit) => exit.remove(),
    )
    .attr('data-line-key', (label) => label.key)
    .attr(options.seriesAttribute, (label) => label.seriesId)
    .attr('transform', (label) => `translate(${label.x + offsetX},${label.y + offsetY})`)
    .style('transition', 'opacity 150ms ease')
    .style('opacity', (label) => (label.visible ? opacity : 0));

  // Phone-width plots get smaller pill text so the pills cover less of the curves.
  const narrow = bounds !== null && bounds.right - bounds.left < NARROW_PLOT_WIDTH;
  const pillFontSize = narrow ? NARROW_PILL_FONT_SIZE : CHART_TYPE.lineLabel;
  const direct = options.direct === true;
  const withLogos = !direct || !narrow;
  const ink = direct ? 'var(--foreground)' : 'white';
  selection.each(function (label) {
    const labelGroup = d3.select<SVGGElement, LineLabelPlacement>(this);
    options.configureGroup?.(labelGroup, label);
    const text = labelGroup.select<SVGTextElement>(':scope > text.ll-text');
    writeAttrs(text, { 'font-size': px(pillFontSize), fill: ink });
    const space = iconSpace(options.iconFor?.(label));
    if (space > 0) text.attr('x', space);
    else text.attr('x', null);
    if (options.configureText) options.configureText(text, label, withLogos);
    else text.text(label.label);
    if (direct) {
      text.selectAll<SVGTSpanElement, unknown>(':scope > tspan').each(function () {
        const secondary = this.matches('.ll-engine, .ll-date, .ll-run, .ll-variant');
        setAttrIfChanged(this, 'fill', secondary ? 'var(--muted-foreground)' : ink);
      });
    }
    const textNode = text.node();
    if (textNode && withLogos) reserveEngineLogos(textNode);
  });

  const measured: { node: SVGGElement; label: LineLabelPlacement; bbox: DOMRect }[] = [];
  selection.each(function (label) {
    const bbox = svgBBox(this.querySelector(':scope > text.ll-text'));
    if (bbox) measured.push({ node: this, label, bbox });
  });
  for (const { node, label, bbox } of measured) {
    const labelGroup = d3.select(node);
    const icon = options.iconFor?.(label);
    const space = iconSpace(icon);
    labelGroup.select('.ll-leader').attr('stroke', label.color);
    labelGroup
      .select('.ll-bg')
      .attr('x', bbox.x - space - (direct ? 7 : 5))
      .attr('y', bbox.y - (direct ? 2 : 3))
      .attr('width', bbox.width + space + 10)
      .attr('height', bbox.height + (direct ? 4 : 6))
      .attr('fill', direct ? 'var(--background)' : whiteTextFill(label.color));

    // Keep the key in the measured margin, aligned with the first line even when the
    // framework wraps. A short rule cannot be mistaken for another measured point.
    const rule = labelGroup
      .selectAll<SVGRectElement, LineLabelPlacement>('.ll-series')
      .data(direct ? [label] : [])
      .join((enter) => enter.append('rect').attr('class', 'll-series').attr('width', 2.5));
    writeAttrs(rule, {
      x: bbox.x - 7,
      y: -pillFontSize / 2,
      height: pillFontSize,
      fill: label.color,
    });

    labelGroup
      .selectAll<SVGImageElement, LineLabelIconSpec>('.ll-logo')
      .data(icon ? [icon] : [])
      .join('image')
      .attr('class', 'll-logo')
      .attr('href', (d) => d.href)
      .attr('preserveAspectRatio', 'xMidYMid meet')
      .attr('x', bbox.x - space)
      .attr('y', (d) => bbox.y + bbox.height / 2 - d.height / 2)
      .attr('width', (d) => d.width)
      .attr('height', (d) => d.height);

    // A phone-size rerender may reuse a wide chart's SVG, including its old marks.
    if (withLogos) {
      const textNode = node.querySelector<SVGTextElement>(':scope > text.ll-text');
      if (textNode) drawEngineLogos(node, textNode, ink, { onColor: true });
    } else labelGroup.selectAll(':scope > g.engine-logo').remove();
  }

  layoutPills(
    measured.map(({ node, label }) => ({ node, label })),
    offsetX,
    offsetY,
    bounds,
    bounds ? [...pillObstacles(group, '.parallelism-label'), ...(options.obstacles ?? [])] : [],
    options.occluders ?? [],
    options,
  );
}

export function updateRenderedLineLabels(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  labels: readonly LineLabelPlacement[],
  options: LineLabelDensity & {
    opacity?: number;
    offsetX?: number;
    offsetY?: number;
    bounds?: RectBounds | null;
    occluders?: readonly PillOccluder[];
    obstacles?: readonly RectBounds[];
  } = {},
): void {
  const byKey = new Map(labels.map((label) => [label.key, label]));
  const opacity = options.opacity ?? 1;
  const offsetX = options.offsetX ?? 8;
  const offsetY = options.offsetY ?? -14;
  const bounds = options.bounds === undefined ? plotAreaBounds(group) : options.bounds;
  const items: PillLayoutItem[] = [];
  group.selectAll<SVGGElement, unknown>('.line-label').each(function () {
    const element = d3.select(this);
    const label = byKey.get(element.attr('data-line-key'));
    if (!label) {
      delete this.dataset.focusLabel;
      element.style('opacity', 0);
      return;
    }
    element.style('opacity', label.visible ? opacity : 0);
    items.push({ node: this, label });
  });
  const order = new Map(labels.map((label, index) => [label.key, index]));
  items.sort((a, b) => (order.get(a.label.key) ?? 0) - (order.get(b.label.key) ?? 0));
  layoutPills(
    items,
    offsetX,
    offsetY,
    bounds,
    bounds ? [...pillObstacles(group, '.parallelism-label'), ...(options.obstacles ?? [])] : [],
    options.occluders ?? [],
    options,
    (options.zoom ?? Infinity) > 1.001,
  );
}

export const PLACEMENT_HIDDEN_ATTR = 'data-placement-hidden';

export interface PointLabelPlacementOptions {
  bounds?: RectBounds | null;
  avoidCollisions?: boolean;
  /** Boxes a label must also keep off, such as badges drawn outside the pill layers. */
  obstacles?: readonly RectBounds[];
  /** When set, every other point's mark, this many px around its centre, is an obstacle too. */
  markerReach?: number;
}

const POINT_LABEL_HOSTS = `.dot-group, .${POINT_LABEL_ANCHOR_CLASS}`;

export function placePointLabels(
  zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  options: PointLabelPlacementOptions = {},
): void {
  const bounds = options.bounds === undefined ? plotAreaBounds(zoomGroup) : options.bounds;
  const avoidCollisions = options.avoidCollisions ?? true;
  interface LabelInfo {
    host: Element;
    element: SVGTextElement;
    tspans: Element[];
    centerX: number;
    centerY: number;
    width: number;
    lineCount: number;
    defaultFirstY: number;
    placementHidden: boolean;
  }
  const pending: Omit<LabelInfo, 'width'>[] = [];
  const markers: { host: Element; box: RectBounds }[] = [];
  const reach = options.markerReach;
  const ascent = 9;
  const descent = 3;
  const lineHeight = 11;
  const padding = 2;

  zoomGroup.selectAll<SVGGElement, unknown>(POINT_LABEL_HOSTS).each(function () {
    if (reach !== undefined) {
      const at = /translate\((?<tx>[^,]+),(?<ty>[^)]+)\)/u.exec(
        this.getAttribute('transform') ?? '',
      );
      const x = Number(at?.groups?.tx);
      const y = Number(at?.groups?.ty);
      if (Number.isFinite(x) && Number.isFinite(y))
        markers.push({
          host: this,
          box: { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach },
        });
    }
    const label = childPointLabel(this);
    if (!label) return;
    const placementHidden = label.hasAttribute(PLACEMENT_HIDDEN_ATTR);
    const release = () => {
      if (!placementHidden) return;
      label.removeAttribute(PLACEMENT_HIDDEN_ATTR);
      label.style.opacity = '1';
    };
    if (
      label.style.display === 'none' ||
      label.style.visibility === 'hidden' ||
      (!placementHidden && label.style.opacity === '0') ||
      this.style.opacity === '0'
    ) {
      release();
      return;
    }
    const tspans: Element[] = [];
    for (let tspan = label.firstElementChild; tspan; tspan = tspan.nextElementSibling) {
      tspans.push(tspan);
    }
    const transform = this.getAttribute('transform') ?? '';
    const match = transform.match(/translate\((?<tx>[^,]+),(?<ty>[^)]+)\)/u);
    if (tspans.length === 0 || !match) {
      release();
      return;
    }
    const lineCount = tspans.length;
    pending.push({
      host: this,
      element: label,
      tspans,
      centerX: Number.parseFloat(match[1]),
      centerY: Number.parseFloat(match[2]),
      lineCount,
      defaultFirstY: -(8 + (lineCount - 1) * lineHeight),
      placementHidden,
    });
  });

  const labels: LabelInfo[] = [];
  for (const label of pending) {
    const bbox = svgBBox(label.element);
    if (bbox) labels.push({ ...label, width: bbox.width });
  }
  labels.sort((a, b) => a.centerX - b.centerX);
  const placed: RectBounds[] = avoidCollisions
    ? [...pillObstacles(zoomGroup), ...(options.obstacles ?? [])]
    : [];

  for (const label of labels) {
    const blockHeight = (label.lineCount - 1) * lineHeight + ascent + descent;
    const firstBaselines = [
      label.defaultFirstY,
      14,
      label.defaultFirstY - blockHeight - 2,
      14 + blockHeight + 2,
    ];
    const candidates: { firstY: number; dx: number; box: RectBounds }[] = [];
    for (const firstY of firstBaselines) {
      const box: RectBounds = {
        left: label.centerX - label.width / 2 - padding,
        right: label.centerX + label.width / 2 + padding,
        top: label.centerY + firstY - ascent - padding,
        bottom: label.centerY + firstY + (label.lineCount - 1) * lineHeight + descent + padding,
      };
      let dx = 0;
      if (bounds) {
        if (!fitsVertically(box, bounds)) continue;
        const shift = horizontalShiftIntoBounds(box, bounds);
        if (shift === null) continue;
        dx = shift;
      }
      candidates.push({
        firstY,
        dx,
        box: { left: box.left + dx, right: box.right + dx, top: box.top, bottom: box.bottom },
      });
    }
    const index = avoidCollisions
      ? firstNonCollidingRect(
          candidates.map((candidate) => candidate.box),
          markers.length > 0
            ? [...placed, ...markers.flatMap((mark) => (mark.host === label.host ? [] : mark.box))]
            : placed,
        )
      : candidates.length > 0
        ? 0
        : null;
    if (index === null) {
      setAttrIfChanged(label.tspans[0], 'dy', `${label.defaultFirstY}px`);
      for (const tspan of label.tspans) setAttrIfChanged(tspan, 'x', '0');
      setStyleIfChanged(label.element, 'opacity', '0');
      if (!label.placementHidden) label.element.setAttribute(PLACEMENT_HIDDEN_ATTR, '');
      continue;
    }
    const chosen = candidates[index];
    setAttrIfChanged(label.tspans[0], 'dy', `${chosen.firstY}px`);
    for (const tspan of label.tspans) setAttrIfChanged(tspan, 'x', String(chosen.dx));
    if (label.placementHidden) label.element.removeAttribute(PLACEMENT_HIDDEN_ATTR);
    setStyleIfChanged(label.element, 'opacity', '1');
    if (avoidCollisions) placed.push(chosen.box);
  }
}

export function avoidPointLabelCollisions(
  zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  bounds?: RectBounds | null,
): void {
  placePointLabels(zoomGroup, { bounds, avoidCollisions: true });
}

export function keepPointLabelsInPlot(
  zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  bounds?: RectBounds | null,
): void {
  placePointLabels(zoomGroup, { bounds, avoidCollisions: false });
}
