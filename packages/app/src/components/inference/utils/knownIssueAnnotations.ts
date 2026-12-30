import * as d3 from 'd3';

import { MOBILE_VIEWPORT_QUERY } from '@/hooks/useMediaQuery';
import type { KnownConfigIssue } from '@/lib/benchmarks/known-issues';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import {
  drawnCurves,
  drawnRects,
  rectsOverlap,
  type Point,
  type Rect,
} from '@/lib/d3-chart/plot-obstacles';
import { CHART_TYPE } from '@/lib/d3-chart/typography';
import {
  drawEngineLogos,
  engineLogoWidthDelta,
  reserveEngineLogos,
} from '@/lib/d3-chart/engine-logos';

interface AnnotationBase {
  label: string;
  color: string;
  points: { x: number; y: number }[];
}

export type KnownIssueAnnotation = AnnotationBase &
  (
    | { issue: KnownConfigIssue; preview?: never }
    | {
        issue?: never;
        preview: {
          id: string;
          summary: string;
          detail: string;
        };
      }
  );

export interface AnnotationRenderOptions {
  chartId: string;
  width: number;
  height: number;
  xScale: (value: number) => number;
  yScale: (value: number) => number;
  annotations: KnownIssueAnnotation[];
  background: string;
  foreground: string;
  mutedForeground: string;
  rightInset?: number;
  /** Space kept free above the first box, e.g. for the chart's Better arrow. */
  topInset?: number;
  onLinkClick?: (annotation: KnownIssueAnnotation) => void;
  /** When set, each box gets a close button that calls this with its annotation. */
  onDismiss?: (annotation: KnownIssueAnnotation) => void;
  /** Accessible label for the close button. */
  dismissLabel?: string;
  /** Group that holds the arrows, so they sit below its line labels. Defaults to the annotation layer. */
  arrowParent?: d3.Selection<SVGGElement, unknown, null, undefined>;
}

export type KnownIssueLayerOptions = Omit<
  AnnotationRenderOptions,
  'width' | 'height' | 'xScale' | 'yScale' | 'rightInset' | 'arrowParent'
>;

function plotOptions(
  options: KnownIssueLayerOptions,
  ctx: RenderContext,
  xScale: ContinuousScale,
  yScale: ContinuousScale,
): AnnotationRenderOptions {
  // A phone's plot is too narrow for the boxes, so `PhoneChartNotices` lists them above it.
  const offPlot = window.matchMedia?.(MOBILE_VIEWPORT_QUERY).matches;
  const annotations = offPlot ? [] : options.annotations;
  return {
    ...options,
    annotations,
    onDismiss: ctx.surface === 'export' ? undefined : options.onDismiss,
    width: ctx.width,
    height: ctx.height,
    xScale,
    yScale,
    arrowParent: ctx.layout.zoomGroup,
    rightInset:
      annotations.length === 0
        ? 0
        : measureLegendRightInset(
            options.chartId,
            ctx.layout.svg.node(),
            ctx.layout.margin.left,
            ctx.width,
          ),
  };
}

/** The boxes the notices take when no label is in their way, so that labels can leave them free. */
export function noticeRoom(...args: Parameters<typeof plotOptions>): Rect[] {
  const options = plotOptions(...args);
  if (options.annotations.length === 0) return [];
  const [, ctx] = args;
  return layoutNotices(ctx.layout.g, options, []).notices;
}

export function createKnownIssueLayer(
  resolveOptions: () => KnownIssueLayerOptions,
  displayIdentity?: string,
): CustomLayerConfig {
  const draw = (ctx: RenderContext, xScale: ContinuousScale, yScale: ContinuousScale): void =>
    renderKnownIssueAnnotations(
      ctx.layout.g,
      ctx.layout.defs,
      plotOptions(resolveOptions(), ctx, xScale, yScale),
    );

  return {
    type: 'custom',
    key: 'known-issues',
    displayIdentity,
    render: (_zoomGroup, ctx) =>
      draw(ctx, ctx.xScale as ContinuousScale, ctx.yScale as ContinuousScale),
    onDisplayUpdate: (_zoomGroup, ctx) => {
      const svg = ctx.layout.svg.node();
      if (!svg) return;
      const transform = d3.zoomTransform(svg);
      draw(
        ctx,
        transform.rescaleX(ctx.xScale as ContinuousScale),
        transform.rescaleY(ctx.yScale as ContinuousScale),
      );
    },
    onZoom: (_zoomGroup, ctx) =>
      draw(ctx, ctx.newXScale as ContinuousScale, ctx.newYScale as ContinuousScale),
  };
}

const BOX_TOP = 8;
const BOX_RIGHT_GAP = 10;
const PAD_X = 10;
const PAD_Y = 7;
const LINE1_SIZE = CHART_TYPE.annotation;
const LINE2_SIZE = CHART_TYPE.annotationSub;
const LINE1_H = 14;
const LINE2_H = 13;
const SWATCH_R = 4;
const SWATCH_SPACE = 14;
const ARROW_STANDOFF = 9;
const MIN_ARROW_LEN = 24;
const OBSTACLE_GAP = 6;
/** How much longer an arrow may be to avoid running under one label. */
const LABEL_DETOUR = 120;
const POINT_R = 5;
const DISMISS_SPACE = 16;
const DISMISS_HALF = 3.5;
const DISMISS_SIZE = 14;

function fitTextToWidth(
  target:
    | d3.Selection<SVGTextElement, unknown, null, undefined>
    | d3.Selection<SVGTSpanElement, unknown, null, undefined>,
  full: string,
  maxWidth: number,
  font: string,
): void {
  let chars = full.length;
  let width = measureTextWidth(full, font);
  while (chars > 1 && width > maxWidth) {
    const ratio = maxWidth / width;
    chars = Math.max(1, Math.min(chars - 1, Math.floor(chars * ratio)));
    const text = `${full.slice(0, chars).trimEnd()}…`;
    target.text(text);
    width = measureTextWidth(text, font);
  }
}

/** A notice's text below its label, widest first: on one line, on two, or without the detail. */
function detailLayouts({ issue, preview }: KnownIssueAnnotation): string[][] {
  if (issue) return [[`${issue.summary}: filed since ${issue.filed} · ${issue.issueRef}`]];
  const { summary, detail } = preview!;
  return [[`${summary}: ${detail}`], [summary, detail], [summary]];
}

/** The first height at or below the box where it covers no obstacle, or null if there is none. */
export function clearBoxTop(
  box: Rect,
  plotHeight: number,
  obstacles: readonly Rect[],
): number | null {
  const column = { ...box, y: 0, h: plotHeight };
  const inColumn = obstacles.filter((o) => rectsOverlap(column, o, OBSTACLE_GAP));
  // Clear heights start at the top or just below an obstacle.
  const tops = [box.y, ...inColumn.map((o) => o.y + o.h + OBSTACLE_GAP)]
    .filter((y) => y >= box.y && y + box.h <= plotHeight)
    .toSorted((a, b) => a - b);
  return (
    tops.find((y) => inColumn.every((o) => !rectsOverlap({ ...box, y }, o, OBSTACLE_GAP))) ?? null
  );
}

/**
 * Right-aligned boxes for all notices, in the first layout that fits them all clear of the first
 * possible set of obstacles.
 */
export function placeNotices<T extends { w: number; h: number }>(
  layouts: readonly (readonly T[])[],
  column: { right: number; top: number; height: number },
  obstacleSets: readonly (readonly Rect[])[],
): (T & Rect)[] {
  for (const obstacles of obstacleSets) {
    for (const notices of layouts) {
      const placed: (T & Rect)[] = [];
      for (const notice of notices) {
        const box = { ...notice, x: Math.max(2, column.right - notice.w), y: column.top };
        const y = clearBoxTop(box, column.height, [...obstacles, ...placed]);
        if (y !== null) placed.push({ ...box, y });
      }
      if (placed.length === notices.length) return placed;
    }
  }
  return [];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function measureLegendRightInset(
  chartId: string,
  svgNode: SVGSVGElement | null,
  marginLeft: number,
  width: number,
): number {
  if (!svgNode || typeof document === 'undefined') return 0;
  const legend = document.querySelector(`#${chartId} .legend-container`);
  if (!legend) return 0;
  const innerRight = svgNode.getBoundingClientRect().left + marginLeft + width;
  const overlap = innerRight - legend.getBoundingClientRect().left;
  return clamp(overlap, 0, width * 0.4);
}

function layoutNotices(
  g: d3.Selection<SVGGElement, unknown, null, undefined>,
  opts: AnnotationRenderOptions,
  labels: readonly Rect[],
) {
  const { width, height, xScale, yScale, annotations } = opts;
  const dismissSpace = opts.onDismiss ? DISMISS_SPACE : 0;
  const curves = drawnCurves(
    g,
    '.roofline-path, .overflow-continuation, .ssd-offload-callout > path',
    { width, height },
  );
  const solid = [
    ...labels,
    ...annotations.flatMap(({ points }) =>
      points.map((p) => ({
        x: xScale(p.x) - POINT_R,
        y: yScale(p.y) - POINT_R,
        w: POINT_R * 2,
        h: POINT_R * 2,
      })),
    ),
  ];

  const boxRight = width - BOX_RIGHT_GAP - (opts.rightInset ?? 0);
  const maxTextW = Math.max(0, boxRight - 2 - PAD_X * 2 - dismissSpace);
  const line1Font = chartFont(LINE1_SIZE, 600);
  const line2Font = chartFont(LINE2_SIZE);
  // Engine logos are drawn over stretched slots, so their width is added to the plain text's.
  const logoDelta = (text: string) =>
    engineLogoWidthDelta(text, LINE1_SIZE, (part) => measureTextWidth(part, line1Font));
  const detailWidth = (lines: string[]) =>
    Math.max(...lines.map((line) => measureTextWidth(line, line2Font)));
  const layoutFrom = (widest: number) =>
    annotations.map((annotation) => {
      const options = detailLayouts(annotation);
      const lines =
        options.slice(widest).find((option) => detailWidth(option) <= maxTextW) ?? options.at(-1)!;
      const labelWidth =
        measureTextWidth(annotation.label, line1Font) + logoDelta(annotation.label) + SWATCH_SPACE;
      const textW = Math.min(maxTextW, Math.max(labelWidth, detailWidth(lines)));
      return {
        annotation,
        lines,
        w: textW + PAD_X * 2 + dismissSpace,
        h: PAD_Y * 2 + LINE1_H + LINE2_H * lines.length,
      };
    });
  const notices = placeNotices(
    [layoutFrom(0), layoutFrom(1)],
    { right: boxRight, top: BOX_TOP + (opts.topInset ?? 0), height },
    // A busy plot may have no room clear of every curve; labels and points matter more.
    [[...solid, ...curves], solid, []],
  );
  return { notices, maxTextW, line1Font, line2Font, logoDelta };
}

interface Arrow {
  start: Point;
  mid: Point;
  end: Point;
  length: number;
}

/** The arrow from a box to a point of its curve. */
function arrowTo(target: Point, box: Rect): Arrow {
  // It leaves the edge that faces the point: the box can sit below its own curve.
  const start = {
    x: clamp(target.x, box.x + 12, box.x + box.w - 12),
    y: target.y < box.y ? box.y - 2 : box.y + box.h + 2,
  };
  const dx = target.x - start.x;
  const dy = target.y - start.y;
  const length = Math.hypot(dx, dy);
  const end = {
    x: target.x - (dx / length) * ARROW_STANDOFF,
    y: target.y - (dy / length) * ARROW_STANDOFF,
  };
  const mid = {
    x: (start.x + end.x) / 2 + (dy > 0 ? -dx * 0.12 : dx * 0.12),
    y: (start.y + end.y) / 2,
  };
  return { start, mid, end, length };
}

function labelsUnder({ start, mid, end }: Arrow, labels: readonly Rect[]): number {
  const bend = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const at = (axis: 'x' | 'y') =>
      (1 - t) ** 2 * start[axis] + 2 * (1 - t) * t * mid[axis] + t ** 2 * end[axis];
    return { x: at('x'), y: at('y'), w: 0, h: 0 };
  });
  return labels.filter((label) => bend.some((point) => rectsOverlap(point, label))).length;
}

/** The shortest arrow to any of `targets`, or a longer one that runs under fewer labels. */
function clearestArrow(
  targets: readonly Point[],
  box: Rect,
  labels: readonly Rect[],
): Arrow | undefined {
  let best: Arrow | undefined;
  let bestCost = Infinity;
  for (const arrow of targets
    .map((target) => arrowTo(target, box))
    .toSorted((a, b) => a.length - b.length)) {
    if (arrow.length >= bestCost) break;
    const cost = arrow.length + LABEL_DETOUR * labelsUnder(arrow, labels);
    if (cost >= bestCost) continue;
    best = arrow;
    bestCost = cost;
  }
  return best;
}

export function renderKnownIssueAnnotations(
  g: d3.Selection<SVGGElement, unknown, null, undefined>,
  defs: d3.Selection<SVGDefsElement, unknown, null, undefined>,
  opts: AnnotationRenderOptions,
): void {
  const { chartId, width, height, xScale, yScale, annotations } = opts;

  g.selectAll('.known-issue-annotations').remove();
  opts.arrowParent?.selectAll('.known-issue-arrows').remove();
  defs.selectAll(`[id^="known-issue-arrowhead-${chartId}"]`).remove();
  if (annotations.length === 0) return;

  const layer = g.append('g').attr('class', 'known-issue-annotations');
  const arrowGroup = (opts.arrowParent ?? layer)
    .insert('g', '.line-label')
    .attr('class', 'known-issue-arrows');

  const labels = drawnRects(
    g,
    '.line-label, .ssd-offload-callout > text, .ssd-offload-callout > circle',
  );
  const { notices, maxTextW, line1Font, line2Font, logoDelta } = layoutNotices(g, opts, labels);
  notices.forEach(({ annotation, lines, x: bx, y: by, w: boxW, h: boxH }, index) => {
    const { issue, preview, label, color, points } = annotation;
    const markerId = `known-issue-arrowhead-${chartId}-${index}`;
    const outlineMarkerId = `${markerId}-outline`;
    for (const [id, isOutline] of [
      [markerId, false],
      [outlineMarkerId, true],
    ] as const) {
      const head = defs
        .append('marker')
        .attr('id', id)
        .attr('viewBox', '0 0 10 10')
        .attr('refX', 8)
        .attr('refY', 5)
        .attr('markerUnits', 'userSpaceOnUse')
        .attr('markerWidth', 12.25)
        .attr('markerHeight', 12.25)
        .attr('orient', 'auto')
        .style('overflow', 'visible')
        .append('path')
        .attr('d', 'M 0 0 L 10 5 L 0 10 z')
        .attr('fill', isOutline ? 'var(--background)' : color);
      if (isOutline) {
        head
          .attr('stroke', 'var(--background)')
          .attr('stroke-width', 1.65)
          .attr('stroke-linejoin', 'round');
      }
    }

    const anchor = layer
      .append(issue === undefined ? 'g' : 'a')
      .attr('class', 'known-issue-annotation')
      .attr(
        'data-testid',
        preview === undefined ? 'known-issue-annotation' : `${preview.id}-notice`,
      )
      .attr('cursor', issue === undefined ? 'default' : 'pointer');
    if (issue === undefined) {
      anchor
        .attr('role', 'note')
        .attr('aria-label', preview?.summary ?? null)
        .attr('data-preview-id', preview?.id ?? null);
    } else {
      anchor
        .attr('href', issue.url)
        .attr('target', '_blank')
        .attr('rel', 'noopener noreferrer')
        .on('click', () => opts.onLinkClick?.(annotation));
    }

    const text1 = anchor
      .append('text')
      .attr('font-size', LINE1_SIZE)
      .attr('font-weight', 600)
      .attr('fill', opts.foreground)
      .text(label);
    fitTextToWidth(text1, label, maxTextW - SWATCH_SPACE - logoDelta(label), line1Font);
    const text2 = anchor.append('text').attr('font-size', LINE2_SIZE);
    const ref = issue?.issueRef ?? '';
    lines.forEach((line, i) => {
      const tspan = text2
        .append('tspan')
        .attr('x', bx + PAD_X)
        .attr('dy', i * LINE2_H)
        .attr('fill', opts.mutedForeground)
        .text(line.slice(0, line.length - ref.length));
      if (issue === undefined) fitTextToWidth(tspan, line, maxTextW, line2Font);
    });
    if (issue !== undefined) {
      text2
        .append('tspan')
        .attr('fill', opts.foreground)
        .attr('text-decoration', 'underline')
        .text(ref);
    }

    anchor
      .insert('rect', 'text')
      .attr('x', bx)
      .attr('y', by)
      .attr('width', boxW)
      .attr('height', boxH)
      .attr('rx', 6)
      .attr('fill', opts.background)
      .attr('fill-opacity', 0.95)
      .attr('stroke', '#f59e0b')
      .attr('stroke-width', 1.5);

    anchor
      .append('circle')
      .attr('cx', bx + PAD_X + SWATCH_R)
      .attr('cy', by + PAD_Y + LINE1_H / 2)
      .attr('r', SWATCH_R)
      .attr('fill', color);
    text1.attr('x', bx + PAD_X + SWATCH_SPACE).attr('y', by + PAD_Y + LINE1_H - 4);
    text2.attr('y', by + PAD_Y + LINE1_H + LINE2_H - 4);
    const text1Node = text1.node();
    if (text1Node && reserveEngineLogos(text1Node) > 0) {
      drawEngineLogos(anchor.node()!, text1Node, opts.foreground);
    }

    if (opts.onDismiss) {
      const onDismiss = opts.onDismiss;
      const cx = bx + boxW - PAD_X - DISMISS_HALF;
      const cy = by + PAD_Y + LINE1_H / 2;
      const button = layer
        .append('g')
        .attr('class', 'known-issue-dismiss')
        .attr('data-testid', 'chart-notice-dismiss')
        .attr('role', 'button')
        .attr('tabindex', 0)
        .attr('aria-label', opts.dismissLabel ?? 'Dismiss notice')
        .attr('cursor', 'pointer')
        .on('mousedown pointerdown touchstart dblclick', (event: Event) => event.stopPropagation())
        .on('click', (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          onDismiss(annotation);
        })
        .on('keydown', (event: KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          onDismiss(annotation);
        });
      button.append('title').text(opts.dismissLabel ?? 'Dismiss notice');
      button
        .append('rect')
        .attr('x', cx - DISMISS_SIZE / 2)
        .attr('y', cy - DISMISS_SIZE / 2)
        .attr('width', DISMISS_SIZE)
        .attr('height', DISMISS_SIZE)
        .attr('rx', 3)
        .attr('fill', 'transparent');
      button
        .append('path')
        .attr(
          'd',
          `M ${cx - DISMISS_HALF} ${cy - DISMISS_HALF} L ${cx + DISMISS_HALF} ${cy + DISMISS_HALF} M ${cx + DISMISS_HALF} ${cy - DISMISS_HALF} L ${cx - DISMISS_HALF} ${cy + DISMISS_HALF}`,
        )
        .attr('stroke', opts.mutedForeground)
        .attr('stroke-width', 1.5)
        .attr('stroke-linecap', 'round')
        .attr('pointer-events', 'none');
    }

    const onScreen = points
      .map((p) => ({ x: xScale(p.x), y: yScale(p.y) }))
      .filter((p) => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
    const arrow = clearestArrow(onScreen, { x: bx, y: by, w: boxW, h: boxH }, labels);
    if (arrow && arrow.length >= MIN_ARROW_LEN) {
      const { start, mid, end } = arrow;
      const d = `M ${start.x} ${start.y} Q ${mid.x} ${mid.y} ${end.x} ${end.y}`;
      arrowGroup
        .append('path')
        .attr('class', 'known-issue-arrow-outline')
        .attr('d', d)
        .attr('fill', 'none')
        .attr('stroke', 'var(--background)')
        .attr('stroke-width', 3.75)
        .attr('stroke-linecap', 'round')
        .attr('marker-end', `url(#${outlineMarkerId})`)
        .attr('pointer-events', 'none');
      arrowGroup
        .append('path')
        .attr('class', 'known-issue-arrow')
        .attr('d', d)
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', 1.75)
        .attr('marker-end', `url(#${markerId})`)
        .attr('pointer-events', 'none');
    }
  });
}
