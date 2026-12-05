/**
 * Placement for the results chart's clip badges and point labels, in plot pixels.
 * Pure, so the rules the chart draws by can be tested without a browser.
 */

import { POINT_SIZE } from '@/lib/charts/chart-rendering';

/** Inset that keeps a label or badge off the plot edge. */
const EDGE = 2;

/**
 * Horizontal shift that keeps a label of `width`, centred on `x`, inside the plot, so a
 * label on a point near the left or right edge is not clipped.
 */
export function labelShift(x: number, width: number, plotWidth: number): number {
  const left = x - width / 2;
  if (left < EDGE) return EDGE - left;
  const right = x + width / 2;
  if (right > plotWidth - EDGE) return Math.max(plotWidth - EDGE - right, EDGE - left);
  return 0;
}

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export const boxesOverlap = (a: Box, b: Box): boolean =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

interface Spot {
  x: number;
  y: number;
}

/** Whether the straight line from `a` to `b` passes through `box` (Liang–Barsky clipping). */
function segmentCrosses(a: Spot, b: Spot, box: Box): boolean {
  let enter = 0;
  let leave = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [step, room] of [
    [-dx, a.x - box.x0],
    [dx, box.x1 - a.x],
    [-dy, a.y - box.y0],
    [dy, box.y1 - a.y],
  ]) {
    if (step === 0) {
      if (room <= 0) return false;
      continue;
    }
    const at = room / step;
    if (step < 0) enter = Math.max(enter, at);
    else leave = Math.min(leave, at);
    if (enter >= leave) return false;
  }
  return true;
}

/** Height of the Playing and Baseline badges. */
export const BADGE_HEIGHT = 16;

/** A mark's height and the gap between its point's centre and it. */
interface MarkShape {
  height: number;
  offset: number;
}
const BADGE: MarkShape = { height: BADGE_HEIGHT, offset: 12 };
/** One line of data-label text. */
export const POINT_LABEL: MarkShape = { height: 12, offset: 6 };

/** What a mark should not cover: earlier marks, the points, and the lines. */
interface MarkObstacles {
  boxes: readonly Box[];
  points: readonly Spot[];
  lines: readonly (readonly Spot[])[];
}

/** Half the side of the square a point's mark and its ring take on the plot. */
const POINT_REACH = 10;

const around = (point: Spot, reach: number): Box => ({
  x0: point.x - reach,
  x1: point.x + reach,
  y0: point.y - reach,
  y1: point.y + reach,
});

/** How much of `obstacles` a mark in `box` covers: a box counts most, then a point, then a line. */
function covered(box: Box, obstacles: MarkObstacles): number {
  const boxes = obstacles.boxes.filter((other) => boxesOverlap(other, box)).length;
  const points = obstacles.points.filter((point) =>
    boxesOverlap(box, around(point, POINT_REACH)),
  ).length;
  const lines = obstacles.lines.reduce(
    (sum, line) =>
      sum + line.slice(1).filter((spot, index) => segmentCrosses(line[index], spot, box)).length,
    0,
  );
  return boxes * 100 + points * 10 + lines;
}

/**
 * A badge, or a point label, for the point at `at`: centred above it and shifted sideways to stay
 * inside the plot. It goes below the point instead when the plot's top edge is in the way, or when
 * it would cover less of `obstacles` there: an earlier mark, another point or a line.
 */
export function markBox(
  at: Spot,
  width: number,
  plot: { width: number; height: number },
  obstacles: MarkObstacles,
  { height, offset }: MarkShape = BADGE,
): Box {
  const x0 = at.x - width / 2 + labelShift(at.x, width, plot.width);
  const above = { x0, x1: x0 + width, y0: at.y - offset - height, y1: at.y - offset };
  const below = { ...above, y0: at.y + offset, y1: at.y + offset + height };
  if (above.y0 < EDGE) return below;
  if (below.y1 > plot.height - EDGE) return above;
  return covered(below, obstacles) < covered(above, obstacles) ? below : above;
}

/** Whether a mark in `box` would lie on the dot of a point other than `own`. */
export const coversDot = (box: Box, own: Spot, points: readonly Spot[]): boolean =>
  points.some((point) => point !== own && boxesOverlap(box, around(point, POINT_SIZE)));

/** A point with a drawn label, and what the label says. */
export interface Labelled extends Spot {
  says: string;
}

/**
 * Whether a label would repeat the one on a point its own point touches. Two lines that measured
 * the same GPU count at the same place share one label: the second finds the near side taken and
 * would land across its point, where it reads as another line's.
 */
export const repeatsLabel = (at: Spot, says: string, drawn: readonly Labelled[]): boolean =>
  drawn.some(
    (other) =>
      other.says === says &&
      Math.abs(other.x - at.x) <= POINT_REACH &&
      Math.abs(other.y - at.y) <= POINT_REACH,
  );

/** How far from a point's centre a finger still picks it, in px: half a 44 px touch target. */
const TAP_RADIUS = 22;
/** Points whose distances from a tap differ by no more than this, in px, a finger cannot tell apart. */
const TAP_TIE = 8;

interface TapPoint {
  key: string;
  x: number;
  y: number;
}

/**
 * The point a tap picks: the nearest within `TAP_RADIUS`, or null when none is that close. Points a
 * finger cannot tell apart take turns, nearest first: a tap that would pick the point picked
 * `last` picks the next of them instead, so two overlapping points are both reachable.
 */
export function tapTarget(
  tap: { x: number; y: number },
  points: readonly TapPoint[],
  last: string | null,
): string | null {
  const near = points
    .map((point) => ({ key: point.key, distance: Math.hypot(point.x - tap.x, point.y - tap.y) }))
    .filter((point) => point.distance <= TAP_RADIUS)
    .toSorted((a, b) => a.distance - b.distance);
  if (near.length === 0) return null;
  const tied = near.filter((point) => point.distance - near[0].distance <= TAP_TIE);
  const picked = tied.findIndex((point) => point.key === last);
  return tied[(picked + 1) % tied.length].key;
}
