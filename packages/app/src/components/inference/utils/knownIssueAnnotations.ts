import * as d3 from 'd3';

import { MOBILE_VIEWPORT_QUERY } from '@/hooks/useMediaQuery';
import type { KnownConfigIssue } from '@/lib/benchmarks/known-issues';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import { drawnCurves, drawnRects, rectsOverlap, type Rect } from '@/lib/d3-chart/plot-obstacles';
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

export function createKnownIssueLayer(
  resolveOptions: () => KnownIssueLayerOptions,
  displayIdentity?: string,
): CustomLayerConfig {
  const draw = (ctx: RenderContext, xScale: ContinuousScale, yScale: ContinuousScale): void => {
    const options = resolveOptions();
    // A phone's plot is too narrow for the boxes, so `PhoneChartNotices` lists them above it.
    const offPlot = window.matchMedia?.(MOBILE_VIEWPORT_QUERY).matches;
    const annotations = offPlot ? [] : options.annotations;
    renderKnownIssueAnnotations(ctx.layout.g, ctx.layout.defs, {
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
    });
  };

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
const BOX_GAP = 8;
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
): number {
  let chars = full.length;
  let width = measureTextWidth(full, font);
  while (chars > 1 && width > maxWidth) {
    const ratio = maxWidth / width;
    chars = Math.max(1, Math.min(chars - 1, Math.floor(chars * ratio)));
    const text = `${full.slice(0, chars).trimEnd()}…`;
    target.text(text);
    width = measureTextWidth(text, font);
  }
  return Math.min(width, maxWidth);
}

/** The first height at or below the box where it covers no obstacle, or null if there is none. */
export function clearBoxTop(
  box: Rect,
  plotHeight: number,
  obstacles: readonly Rect[],
): number | null {
  // Clear heights start at the top or just below an obstacle.
  const tops = [box.y, ...obstacles.map((o) => o.y + o.h + OBSTACLE_GAP)]
    .filter((y) => y >= box.y && y + box.h <= plotHeight)
    .toSorted((a, b) => a - b);
  return (
    tops.find((y) => obstacles.every((o) => !rectsOverlap({ ...box, y }, o, OBSTACLE_GAP))) ?? null
  );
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

  const dismissSpace = opts.onDismiss ? DISMISS_SPACE : 0;
  const layer = g.append('g').attr('class', 'known-issue-annotations');
  const arrowGroup = (opts.arrowParent ?? layer)
    .insert('g', '.line-label')
    .attr('class', 'known-issue-arrows');

  const labels = drawnRects(
    g,
    '.line-label, .ssd-offload-callout > text, .ssd-offload-callout > circle',
  );
  const curves = drawnCurves(
    g,
    '.roofline-path, .overflow-continuation, .ssd-offload-callout > path',
    { width, height },
  );
  let yCursor = BOX_TOP + (opts.topInset ?? 0);
  annotations.forEach((annotation, index) => {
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

    const detail =
      issue === undefined
        ? `${preview!.summary}: ${preview!.detail}`
        : `${issue.summary}: filed since ${issue.filed} · `;
    const text1 = anchor
      .append('text')
      .attr('font-size', LINE1_SIZE)
      .attr('font-weight', 600)
      .attr('fill', opts.foreground)
      .text(label);
    const text2 = anchor.append('text').attr('font-size', LINE2_SIZE);
    text2.append('tspan').attr('fill', opts.mutedForeground).text(detail);
    if (issue !== undefined) {
      text2
        .append('tspan')
        .attr('fill', opts.foreground)
        .attr('text-decoration', 'underline')
        .text(issue.issueRef);
    }

    const boxRight = width - BOX_RIGHT_GAP - (opts.rightInset ?? 0);
    const maxTextW = Math.max(0, boxRight - 2 - PAD_X * 2 - dismissSpace);
    const line1Font = chartFont(LINE1_SIZE, 600);
    const line2Font = chartFont(LINE2_SIZE);
    // Engine logos are drawn over stretched slots, so their width is added to the plain text's.
    const logoDelta = (text: string) =>
      engineLogoWidthDelta(text, LINE1_SIZE, (part) => measureTextWidth(part, line1Font));
    const labelLogoDelta = logoDelta(label);
    let w1 = measureTextWidth(label, line1Font) + labelLogoDelta + SWATCH_SPACE;
    if (w1 > maxTextW) {
      const room = maxTextW - SWATCH_SPACE - labelLogoDelta;
      w1 = fitTextToWidth(text1, label, room, line1Font) + SWATCH_SPACE;
      w1 += logoDelta(text1.text());
    }
    let w2 = measureTextWidth(detail + (issue?.issueRef ?? ''), line2Font);
    if (w2 > maxTextW && issue === undefined) {
      const detailTspan = text2.select<SVGTSpanElement>('tspan');
      const summary = preview!.summary;
      detailTspan.text(summary);
      w2 = measureTextWidth(summary, line2Font);
      if (w2 > maxTextW) w2 = fitTextToWidth(detailTspan, summary, maxTextW, line2Font);
    }
    const boxW = Math.max(w1, w2) + PAD_X * 2 + dismissSpace;
    const boxH = PAD_Y * 2 + LINE1_H + LINE2_H;
    const bx = Math.max(2, boxRight - boxW);
    const pointRects = points.map((p) => ({
      x: xScale(p.x) - POINT_R,
      y: yScale(p.y) - POINT_R,
      w: POINT_R * 2,
      h: POINT_R * 2,
    }));
    const box = { x: bx, y: yCursor, w: boxW, h: boxH };
    const solid = [...labels, ...pointRects];
    // A busy plot may have no height clear of every curve; labels and points matter more.
    const by =
      clearBoxTop(box, height, [...solid, ...curves]) ?? clearBoxTop(box, height, solid) ?? yCursor;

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
    text2.attr('x', bx + PAD_X).attr('y', by + PAD_Y + LINE1_H + LINE2_H - 4);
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

    // The arrow leaves the edge that faces the point: the box can sit below its own curve.
    const startOf = (p: { px: number; py: number }) => ({
      x: clamp(p.px, bx + 12, bx + boxW - 12),
      y: p.py < by ? by - 2 : by + boxH + 2,
    });
    const onScreen = points
      .map((p) => ({ px: xScale(p.x), py: yScale(p.y) }))
      .filter((p) => p.px >= 0 && p.px <= width && p.py >= 0 && p.py <= height);
    if (onScreen.length > 0) {
      const target = onScreen.reduce((best, p) => {
        const length = (q: typeof p) => Math.hypot(q.px - startOf(q).x, q.py - startOf(q).y);
        return length(p) < length(best) ? p : best;
      });
      const start = startOf(target);
      const dx = target.px - start.x;
      const dy = target.py - start.y;
      const len = Math.hypot(dx, dy);
      if (len >= MIN_ARROW_LEN) {
        const endX = target.px - (dx / len) * ARROW_STANDOFF;
        const endY = target.py - (dy / len) * ARROW_STANDOFF;
        const midX = (start.x + endX) / 2 + (dy > 0 ? -dx * 0.12 : dx * 0.12);
        const midY = (start.y + endY) / 2;
        const d = `M ${start.x} ${start.y} Q ${midX} ${midY} ${endX} ${endY}`;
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
    }

    yCursor = by + boxH + BOX_GAP;
  });
}
