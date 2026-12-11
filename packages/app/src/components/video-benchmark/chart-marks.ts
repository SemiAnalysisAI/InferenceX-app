/**
 * Placement for the results chart's clip badges and point labels, in plot pixels.
 * Pure, so the rules the chart draws by can be tested without a browser.
 */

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

const boxesOverlap = (a: Box, b: Box): boolean =>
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
/** Gap between a point's centre and its badge. */
const BADGE_OFFSET = 12;

/** What a badge should not cover: earlier badges, the points, and the lines. */
interface MarkObstacles {
  boxes: readonly Box[];
  points: readonly Spot[];
  lines: readonly (readonly Spot[])[];
}

/** Half the side of the square a point's mark takes on the plot. */
export const MARK_REACH = 7;
/** Half the side of the square a point's mark and its pulse or badge ring take on the plot. */
export const RING_REACH = 11;

/** How much of `obstacles` a mark in `box` covers: a box counts most, then a point, then a line. */
function covered(box: Box, obstacles: MarkObstacles): number {
  const boxes = obstacles.boxes.filter((other) => boxesOverlap(other, box)).length;
  const points = obstacles.points.filter((point) =>
    boxesOverlap(box, {
      x0: point.x - RING_REACH,
      x1: point.x + RING_REACH,
      y0: point.y - RING_REACH,
      y1: point.y + RING_REACH,
    }),
  ).length;
  const lines = obstacles.lines.reduce(
    (sum, line) =>
      sum + line.slice(1).filter((spot, index) => segmentCrosses(line[index], spot, box)).length,
    0,
  );
  return boxes * 100 + points * 10 + lines;
}

/** Gap between two rows of badge slots. */
const ROW_GAP = 4;

/**
 * A badge for the point at `at`, in the first of the slots around it that covers least of
 * `obstacles` (an earlier badge, another point or a line): centred above it, then below, then
 * beside it, then shifted to either side above and below, then one row further out above and
 * below. Every slot stays inside the plot.
 */
export function badgeBox(
  at: Spot,
  width: number,
  plot: { width: number; height: number },
  obstacles: MarkObstacles,
): Box {
  const centred = at.x - width / 2;
  const right = at.x - BADGE_OFFSET / 2;
  const left = at.x + BADGE_OFFSET / 2 - width;
  const above = at.y - BADGE_OFFSET - BADGE_HEIGHT;
  const below = at.y + BADGE_OFFSET;
  const step = BADGE_HEIGHT + ROW_GAP;
  const beside = at.y - BADGE_HEIGHT / 2;
  const slots: [number, number][] = [
    [centred, above],
    [centred, below],
    [at.x + BADGE_OFFSET, beside],
    [at.x - BADGE_OFFSET - width, beside],
    [right, above],
    [left, above],
    [right, below],
    [left, below],
    [centred, above - step],
    [centred, below + step],
    [right, above - step],
    [left, above - step],
    [right, below + step],
    [left, below + step],
  ];
  let best: { box: Box; cost: number } | null = null;
  for (const [x, y0] of slots) {
    if (y0 < EDGE || y0 + BADGE_HEIGHT > plot.height - EDGE) continue;
    const x0 = Math.max(EDGE, Math.min(x, plot.width - EDGE - width));
    const box = { x0, x1: x0 + width, y0, y1: y0 + BADGE_HEIGHT };
    const cost = covered(box, obstacles);
    if (!best || cost < best.cost) best = { box, cost };
    if (cost === 0) break;
  }
  if (best) return best.box;
  const x0 = centred + labelShift(at.x, width, plot.width);
  return { x0, x1: x0 + width, y0: above, y1: above + BADGE_HEIGHT };
}
