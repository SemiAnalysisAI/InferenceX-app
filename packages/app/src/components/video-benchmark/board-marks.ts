import { select, type ScaleContinuousNumeric } from 'd3';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';

/** The plot's current scales, zoom applied. */
export interface PlotScales {
  x: ScaleContinuousNumeric<number, number>;
  y: ScaleContinuousNumeric<number, number>;
}

export interface BoardGuides {
  /** Interactivity's reference at 1×, and its label. */
  realTime: string | null;
  /** The GPU count the board ranks at, banded where the x axis is GPUs. */
  band: number | null;
}

/** A row's compute limit, a dashed line in the row's color. */
export interface LimitMark {
  key: string;
  color: string;
  /** × real time at an x value. */
  at: (x: number) => number;
  /** The x values it spans; null spans the plot's x domain. */
  span: readonly [number, number] | null;
  /** The text for its value at the right end; only the row looked at is labelled. */
  label: ((value: number) => string) | null;
}

/** What the race board asks the chart to bring forward. */
export interface FocusMarks {
  /** Series of the selected row, of the hovered row and of the hovered point, with or without a row. */
  asked: ReadonlySet<string>;
  /** Series named while nothing is asked, each tier leader's; null names every series. */
  named: ReadonlySet<string> | null;
  /** While a race runs, the series whose row has finished; the others wait faded. */
  finished: ReadonlySet<string> | null;
  /** The deployment each asked row is ranked at. */
  rings: readonly { point: string; color: string; dashed: boolean }[];
  limits: readonly LimitMark[];
}

export const QUIET: FocusMarks = {
  asked: new Set(),
  named: null,
  finished: null,
  rings: [],
  limits: [],
};

const GUIDES = 'board-guides';
const FOCUS = 'board-focus';
const RING_RADIUS = 9;

/** How visible a series is: asked ones stay, the rest fade; in a race, until their row finishes. */
export function seriesOpacity(marks: FocusMarks, series: string): number {
  if (marks.finished) return marks.finished.has(series) ? 1 : 0.14;
  return marks.asked.size === 0 || marks.asked.has(series) ? 1 : 0.22;
}

/** Whether a series' line-end pill shows: the tier leaders' and the asked ones, never mid-race. */
export const pillShown = (marks: FocusMarks, series: string): boolean =>
  marks.finished === null &&
  (marks.named === null || marks.named.has(series) || marks.asked.has(series));

/** The plot box of each point's marker, which no line label may cover. */
export const markerBoxes = (points: readonly { x: number; y: number }[], radius: number) =>
  points.map(({ x, y }) => ({
    left: x - radius,
    right: x + radius,
    top: y - radius,
    bottom: y + radius,
  }));

/** Drops the guides and focus marks of the last draw, wherever the plot left them. */
export function clearBoardMarks(root: Element) {
  for (const layer of root.querySelectorAll(`.${GUIDES}, .${FOCUS}`)) layer.remove();
}

/** Real time and the ranked GPU count, behind every series; follows each render and zoom frame. */
export function drawGuides(
  host: Element,
  scales: PlotScales | null,
  size: { width: number; height: number },
  guides: BoardGuides,
) {
  if (!scales || (guides.realTime === null && guides.band === null)) return;
  const layer = select(host)
    .insert('g', ':first-child')
    .attr('class', GUIDES)
    .attr('pointer-events', 'none');
  if (guides.band !== null) {
    const x = scales.x(guides.band);
    if (Number.isFinite(x))
      layer
        .append('rect')
        .attr('data-guide', 'band')
        .attr('x', x - 20)
        .attr('width', 40)
        .attr('height', size.height)
        .attr('rx', 6)
        .attr('fill', 'var(--muted-foreground)')
        .attr('fill-opacity', 0.12);
  }
  const y = scales.y(1);
  if (guides.realTime === null || !(y >= 0 && y <= size.height)) return;
  layer
    .append('line')
    .attr('data-guide', 'real-time')
    .attr('x2', size.width)
    .attr('y1', y)
    .attr('y2', y)
    .attr('stroke', 'var(--destructive)')
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '4 3');
  const text = layer
    .append('text')
    .attr('x', 8)
    .attr('y', y - 5)
    .attr('font-size', px(CHART_TYPE.annotation));
  text
    .append('tspan')
    .attr('font-weight', 600)
    .attr('fill', 'var(--destructive)')
    .text(guides.realTime);
  text.append('tspan').attr('fill', 'var(--muted-foreground)').text(' · 1×');
}

/**
 * Rings the deployment each asked row is ranked at and draws the asked rows' compute limits, over
 * the points. Returns the plot box of each ring, which no line label may cover.
 */
export function drawFocus(
  host: Element,
  /** A point's group by its key. */
  nodeOf: (pointKey: string) => SVGGElement | undefined,
  /** The plot position a point's group was moved to. */
  positionOf: (node: SVGGElement) => { x: number; y: number } | null | undefined,
  scales: PlotScales | null,
  marks: FocusMarks,
): { left: number; right: number; top: number; bottom: number }[] {
  if (marks.rings.length === 0 && marks.limits.length === 0) return [];
  const layer = select(host).append('g').attr('class', FOCUS).attr('pointer-events', 'none');
  for (const limit of marks.limits) {
    if (!scales) break;
    const [from, to] = limit.span ?? (scales.x.domain() as [number, number]);
    const ends = [from, to].map((x) => ({ x, y: limit.at(x) }));
    layer
      .append('line')
      .attr('data-limit', limit.key)
      .attr('x1', scales.x(ends[0].x))
      .attr('y1', scales.y(ends[0].y))
      .attr('x2', scales.x(ends[1].x))
      .attr('y2', scales.y(ends[1].y))
      .attr('stroke', limit.color)
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '5 4')
      .attr('opacity', 0.95);
    if (limit.label)
      layer
        .append('text')
        .attr('data-limit-label', limit.key)
        .attr('x', scales.x(ends[1].x) - 4)
        .attr('y', scales.y(ends[1].y) - 6)
        .attr('text-anchor', 'end')
        .attr('font-size', px(CHART_TYPE.annotation))
        .attr('font-weight', 600)
        .attr('fill', limit.color)
        .attr('paint-order', 'stroke')
        .attr('stroke', 'var(--card)')
        .attr('stroke-width', 3)
        .text(limit.label(ends[1].y));
  }
  return marks.rings.flatMap((ring) => {
    const node = nodeOf(ring.point);
    if (!node) return [];
    layer
      .append('circle')
      .attr('data-ring', ring.point)
      .attr('transform', node.getAttribute('transform'))
      .attr('r', RING_RADIUS)
      .attr('fill', 'none')
      .attr('stroke', ring.color)
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', ring.dashed ? '3 2' : null);
    const at = positionOf(node);
    return at
      ? [
          {
            left: at.x - RING_RADIUS - 1,
            right: at.x + RING_RADIUS + 1,
            top: at.y - RING_RADIUS - 1,
            bottom: at.y + RING_RADIUS + 1,
          },
        ]
      : [];
  });
}
