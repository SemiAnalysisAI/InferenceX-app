import type * as d3 from 'd3';

import type { InferenceData } from '@/components/inference/types';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import { drawnCurves, drawnRects, type Rect } from '@/lib/d3-chart/plot-obstacles';
import { CHART_TYPE } from '@/lib/d3-chart/typography';
import type { Locale } from '@/lib/i18n/i18n';

/** MiniMax M4 AgentX concurrencies served with KV on SSD through MFlashKV, per engine team. */
const MFLASHKV_RUNS: Readonly<
  Record<string, { engine: string; concurrencies: readonly number[] }>
> = {
  sglang: { engine: 'SGLang', concurrencies: [960, 1800, 2432] },
  'dynamo-vllm': { engine: 'vLLM', concurrencies: [1600] },
};

const COPY: Record<Locale, { title: (engine: string) => string; detail: string }> = {
  en: {
    title: (engine) => `Congrats to ${engine}`,
    detail: 'on running MFlashKV SSD offload at high concurrency',
  },
  zh: {
    title: (engine) => `祝贺 ${engine}`,
    detail: '在高并发下跑通 MFlashKV SSD 卸载',
  },
};

export interface MFlashKvCallout {
  title: string;
  detail: string;
  points: { x: number; y: number }[];
}

/** The callout for the MFlashKV points on a chart, or null when it plots none. */
export function mflashKvCallout(
  points: readonly Pick<
    InferenceData,
    'model' | 'framework' | 'conc' | 'x' | 'y' | 'benchmark_type'
  >[],
  model: string,
  locale: Locale,
): MFlashKvCallout | null {
  if (model !== 'MiniMax-M4') return null;
  for (const [framework, { engine, concurrencies }] of Object.entries(MFLASHKV_RUNS)) {
    const matched = points.filter(
      (point) =>
        point.framework === framework &&
        point.benchmark_type === 'agentic_traces' &&
        concurrencies.includes(point.conc),
    );
    if (matched.length === 0) continue;
    const copy = COPY[locale];
    return {
      title: copy.title(engine),
      detail: copy.detail,
      points: matched.map(({ x, y }) => ({ x, y })),
    };
  }
  return null;
}

const PAD_X = 12;
const PAD_Y = 9;
const TITLE_SIZE = CHART_TYPE.annotation + 2;
const DETAIL_SIZE = CHART_TYPE.annotation;
const LINE_H = 17;
const LABEL_PAD = 4;
const CLEARANCE = 7;
const EDGE = 4;
const RING_R = 10;
const ARROW_W = 7;
const HEAD_LEN = 20;
const HEAD_HALF = 12;
const MIN_ARROW = 44;
const STEP = 8;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** The point of a box's edge nearest to `p`, away from the rounded corners. */
const nearestEdge = (box: Rect, p: { x: number; y: number }) =>
  p.y >= box.y && p.y <= box.y + box.h
    ? {
        x: clamp(p.x, box.x, box.x + box.w),
        y: clamp(p.y, box.y + 12, box.y + box.h - 12),
      }
    : {
        x: clamp(p.x, box.x + 14, box.x + box.w - 14),
        y: clamp(p.y, box.y, box.y + box.h),
      };

interface Point {
  x: number;
  y: number;
}

export interface Placement {
  box: Rect;
  /** From the box to its tip: straight, or with one right-angle turn. Empty when none is clear. */
  arrow: Point[];
}

const CELL = 2;

/** Whether a box overlaps an obstacle, answered in constant time from a summed grid of the plot. */
export type Occupancy = (box: Rect, gap?: number) => boolean;

/** `obstacles` are the points, curves, labels and boxes already drawn. */
export function occupancy(
  plot: { width: number; height: number },
  obstacles: readonly Rect[],
): Occupancy {
  const cols = Math.ceil(plot.width / CELL);
  const rows = Math.ceil(plot.height / CELL);
  const stride = cols + 1;
  const sums = new Int32Array(stride * (rows + 1));
  const cells = (r: Rect, gap: number) => ({
    x0: clamp(Math.floor((r.x - gap) / CELL), 0, cols),
    x1: clamp(Math.ceil((r.x + r.w + gap) / CELL), 0, cols),
    y0: clamp(Math.floor((r.y - gap) / CELL), 0, rows),
    y1: clamp(Math.ceil((r.y + r.h + gap) / CELL), 0, rows),
  });
  for (const obstacle of obstacles) {
    const { x0, x1, y0, y1 } = cells(obstacle, 0);
    for (let y = y0; y < y1; y++)
      sums.fill(1, (y + 1) * stride + x0 + 1, (y + 1) * stride + x1 + 1);
  }
  for (let y = 1; y <= rows; y++) {
    for (let x = 1; x <= cols; x++) {
      const i = y * stride + x;
      sums[i] += sums[i - 1] + sums[i - stride] - sums[i - stride - 1];
    }
  }
  return (box, gap = 0) => {
    const { x0, x1, y0, y1 } = cells(box, gap);
    return (
      sums[y1 * stride + x1] -
        sums[y0 * stride + x1] -
        sums[y1 * stride + x0] +
        sums[y0 * stride + x0] >
      0
    );
  };
}

/** Whether an arrow clears the obstacles. The last stretch of a straight one meets its own curve. */
function arrowIsClear(arrow: readonly Point[], occupied: Occupancy, skipLast: number) {
  // From the tip back, where the points and labels are.
  for (let i = arrow.length - 1; i > 0; i--) {
    const [a, b] = [arrow[i - 1], arrow[i]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const isLast = i === arrow.length - 1;
    for (let d = isLast ? length - skipLast : length; d > 4; d -= 3) {
      // The head narrows to its tip.
      const toTip = length - d;
      const wide =
        isLast && toTip < HEAD_LEN
          ? Math.max(ARROW_W, (HEAD_HALF * 2 * toTip) / HEAD_LEN)
          : ARROW_W;
      const x = a.x + ((b.x - a.x) * d) / length - wide / 2;
      const y = a.y + ((b.y - a.y) * d) / length - wide / 2;
      if (occupied({ x, y, w: wide, h: wide })) return false;
    }
  }
  return true;
}

function straightArrow(box: Rect, target: Point): Point[] {
  const from = nearestEdge(box, target);
  const length = Math.hypot(target.x - from.x, target.y - from.y) || 1;
  const reach = (length - RING_R - 2) / length;
  return [
    from,
    { x: from.x + (target.x - from.x) * reach, y: from.y + (target.y - from.y) * reach },
  ];
}

interface ElbowEnd {
  tip: Point;
  side: number;
  /** How far the horizontal stretch can run from the tip before it meets an obstacle. */
  reach: number;
}

/** The clear ways into the target's ring from the left and right. */
function elbowEnds(target: Point, occupied: Occupancy, maxReach: number): ElbowEnd[] {
  const ends: ElbowEnd[] = [];
  for (const side of [1, -1]) {
    for (const dy of [0, -RING_R, RING_R, -RING_R - 3, RING_R + 3]) {
      const tip = {
        x: target.x + side * (Math.sqrt(Math.max(0, RING_R ** 2 - dy ** 2)) + 2),
        y: target.y + dy,
      };
      let reach = HEAD_LEN + 12;
      const isClear = (length: number) =>
        arrowIsClear([{ x: tip.x + side * length, y: tip.y }, tip], occupied, HEAD_HALF + 2);
      if (!isClear(reach)) continue;
      while (reach + 2 <= maxReach && isClear(reach + 2)) reach += 2;
      ends.push({ tip, side, reach });
    }
  }
  return ends;
}

/** Arrows that leave the box vertically and turn into the target's ring from the side. */
function elbowArrows(box: Rect, ends: readonly ElbowEnd[]): Point[][] {
  const arrows: Point[][] = [];
  for (const { tip, side, reach } of ends) {
    if (tip.y > box.y - 12 && tip.y < box.y + box.h + 12) continue;
    for (let x = box.x + 14; x <= box.x + box.w - 14; x += 2) {
      const run = (x - tip.x) * side;
      if (run < HEAD_LEN + 12 || run > reach) continue;
      arrows.push([{ x, y: tip.y < box.y ? box.y : box.y + box.h }, { x, y: tip.y }, tip]);
    }
  }
  return arrows;
}

const arrowLength = (arrow: readonly Point[]) =>
  arrow.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - arrow[i].x, p.y - arrow[i].y), 0);

/**
 * The free spot for the box with the shortest clear arrow to a target, or null when the plot has
 * none. An arrow turns a corner only when no straight one is clear. With `arrowless`, the box
 * nearest to a target.
 */
export function placeCallout(
  size: { w: number; h: number },
  plot: { width: number; height: number },
  targets: readonly Point[],
  occupied: Occupancy,
  arrowless = false,
): Placement | null {
  const candidates: { box: Rect; distance: number }[] = [];
  for (let y = EDGE; y + size.h <= plot.height - EDGE; y += STEP) {
    for (let x = EDGE; x + size.w <= plot.width - EDGE; x += STEP) {
      const box = { x, y, ...size };
      if (occupied(box, CLEARANCE)) continue;
      const distance = Math.min(...targets.map((t) => arrowLength([nearestEdge(box, t), t])));
      candidates.push({ box, distance });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  if (arrowless) return candidates.length > 0 ? { box: candidates[0].box, arrow: [] } : null;
  const shortest = (arrowsFor: (box: Rect, target: Point) => Point[][], skipLast: number) => {
    let best: (Placement & { length: number }) | null = null;
    for (const { box, distance } of candidates) {
      // Nearest first, so no later box can have a shorter arrow.
      if (best && distance - RING_R - 6 >= best.length) break;
      for (const target of targets) {
        for (const arrow of arrowsFor(box, target)) {
          const length = arrowLength(arrow);
          if (length < MIN_ARROW || (best && length >= best.length)) continue;
          if (arrowIsClear(arrow, occupied, skipLast)) best = { box, arrow, length };
        }
      }
    }
    return best && { box: best.box, arrow: best.arrow };
  };
  const straight = shortest((box, target) => [straightArrow(box, target)], HEAD_LEN);
  if (straight) return straight;
  const ends = new Map(targets.map((t) => [t, elbowEnds(t, occupied, plot.width)]));
  return shortest((box, target) => elbowArrows(box, ends.get(target)!), HEAD_HALF + 2);
}

/** Breaks text to `maxWidth`: at spaces, or between any two characters in Chinese. */
function wrap(text: string, maxWidth: number, font: string, locale: Locale): string[] {
  const parts = locale === 'zh' ? text.match(/[\w ]+|./gu)! : text.split(/(?<= )/u);
  const lines = [''];
  for (const part of parts) {
    const next = lines.at(-1)! + part;
    if (lines.at(-1) && measureTextWidth(next.trimEnd(), font) > maxWidth) lines.push(part);
    else lines[lines.length - 1] = next;
  }
  return lines.map((line) => line.trim()).filter(Boolean);
}

type Layer = d3.Selection<SVGGElement, unknown, null, undefined>;

function drawBox(layer: Layer, box: Rect, title: readonly string[], detail: readonly string[]) {
  layer
    .append('rect')
    .attr('x', box.x)
    .attr('y', box.y)
    .attr('width', box.w)
    .attr('height', box.h)
    .attr('rx', 8)
    .attr('fill', 'var(--card)')
    .attr('stroke', 'var(--brand-fill)')
    .attr('stroke-width', 2);
  [...title, ...detail].forEach((line, i) => {
    const isTitle = i < title.length;
    layer
      .append('text')
      .attr('x', box.x + PAD_X)
      .attr('y', box.y + PAD_Y + i * LINE_H + LINE_H / 2)
      .attr('dominant-baseline', 'central')
      .attr('font-size', isTitle ? TITLE_SIZE : DETAIL_SIZE)
      .attr('font-weight', isTitle ? 700 : 500)
      .attr('fill', 'var(--foreground)')
      .text(line);
  });
}

function drawArrow(layer: Layer, arrow: readonly Point[]) {
  const tip = arrow.at(-1)!;
  const before = arrow.at(-2)!;
  const last = Math.hypot(tip.x - before.x, tip.y - before.y);
  const ux = (tip.x - before.x) / last;
  const uy = (tip.y - before.y) / last;
  const neck = { x: tip.x - ux * HEAD_LEN, y: tip.y - uy * HEAD_LEN };
  const shaft = [...arrow.slice(0, -1), neck].map((p) => `${p.x},${p.y}`).join('L');
  const head =
    `M${tip.x},${tip.y}L${neck.x - uy * HEAD_HALF},${neck.y + ux * HEAD_HALF}` +
    `L${neck.x + uy * HEAD_HALF},${neck.y - ux * HEAD_HALF}Z`;
  // The first pass is an outline in the card's color, so the arrow reads over gridlines.
  for (const outline of [true, false]) {
    const color = outline ? 'var(--card)' : 'var(--brand-fill)';
    layer
      .append('path')
      .attr('d', `M${shaft}`)
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-width', ARROW_W + (outline ? 3 : 0))
      .attr('stroke-linejoin', 'round');
    layer
      .append('path')
      .attr('data-testid', outline ? null : 'mflashkv-arrow')
      .attr('d', head)
      .attr('fill', color)
      .attr('stroke', color)
      .attr('stroke-width', outline ? 4 : 1)
      .attr('stroke-linejoin', 'round');
  }
}

export function createMFlashKvLayer(
  resolve: () => {
    callout: MFlashKvCallout | null;
    /** Every plotted point, for the callout to stay clear of. */
    points: readonly { x: number; y: number }[];
    locale: Locale;
  },
): CustomLayerConfig {
  const draw = (ctx: RenderContext, xScale: ContinuousScale, yScale: ContinuousScale) => {
    const g = ctx.layout.g;
    g.selectAll('.mflashkv-callout').remove();
    const { callout, points, locale } = resolve();
    if (!callout) return;
    const project = (list: readonly { x: number; y: number }[]) =>
      list
        .map((p) => ({ x: xScale(p.x), y: yScale(p.y) }))
        .filter((p) => p.x >= 0 && p.x <= ctx.width && p.y >= 0 && p.y <= ctx.height);
    const targets = project(callout.points);
    if (targets.length === 0) return;

    const layer: Layer = g
      .append('g')
      .attr('class', 'mflashkv-callout')
      .attr('data-testid', 'mflashkv-callout')
      .attr('role', 'note')
      .attr('aria-label', `${callout.title} ${callout.detail}`)
      .attr('pointer-events', 'none');
    for (const t of targets) {
      layer
        .append('circle')
        .attr('cx', t.x)
        .attr('cy', t.y)
        .attr('r', RING_R)
        .attr('fill', 'none')
        .attr('stroke', 'var(--brand-fill)')
        .attr('stroke-width', 2.5);
    }

    const titleFont = chartFont(TITLE_SIZE, 700);
    const detailFont = chartFont(DETAIL_SIZE, 500);
    const curves = drawnCurves(g, '.roofline-path, .overflow-continuation', ctx);
    const solid = [
      // An arrow may run over a label's padding, never its text.
      ...drawnRects(g, '.line-label, .parallelism-label, .better-corner-chip rect').map((r) => ({
        x: r.x + LABEL_PAD,
        y: r.y + LABEL_PAD,
        w: Math.max(0, r.w - LABEL_PAD * 2),
        h: Math.max(0, r.h - LABEL_PAD * 2),
      })),
      ...project(points).map((p) => ({ x: p.x - 6, y: p.y - 6, w: 12, h: 12 })),
    ];
    // Widest first; a narrow plot falls back to more, shorter lines.
    const sizes = [330, 200, 150, 130, 116, 100, 88]
      .filter((maxText) => maxText + PAD_X * 2 <= ctx.width * 0.75)
      .map((maxText) => {
        const title = wrap(callout.title, maxText, titleFont, locale);
        const detail = wrap(callout.detail, maxText, detailFont, locale);
        const text = Math.max(
          ...title.map((line) => measureTextWidth(line, titleFont)),
          ...detail.map((line) => measureTextWidth(line, detailFont)),
        );
        const h = (title.length + detail.length) * LINE_H + PAD_Y * 2;
        return { title, detail, size: { w: text + PAD_X * 2, h } };
      });
    // When no size fits, let the callout cross a curve, as the curve labels do, but never a point or
    // label; and only then go without the arrow.
    const clearOfPoints = occupancy(ctx, solid);
    for (const { occupied, arrowless } of [
      { occupied: occupancy(ctx, [...solid, ...curves]), arrowless: false },
      { occupied: clearOfPoints, arrowless: false },
      { occupied: clearOfPoints, arrowless: true },
    ]) {
      for (const { title, detail, size } of sizes) {
        const placed = placeCallout(size, ctx, targets, occupied, arrowless);
        if (!placed) continue;
        drawBox(layer, placed.box, title, detail);
        if (placed.arrow.length > 0) drawArrow(layer, placed.arrow);
        return;
      }
    }
  };
  return {
    type: 'custom',
    key: 'mflashkv-callout',
    render: (_group, ctx) =>
      draw(ctx, ctx.xScale as ContinuousScale, ctx.yScale as ContinuousScale),
    onZoom: (_group, ctx) =>
      draw(ctx, ctx.newXScale as ContinuousScale, ctx.newYScale as ContinuousScale),
  };
}
