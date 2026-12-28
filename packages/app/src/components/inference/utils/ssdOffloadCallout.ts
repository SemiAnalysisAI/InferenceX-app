import type { InferenceData } from '@/components/inference/types';
import { MOBILE_VIEWPORT_QUERY } from '@/hooks/useMediaQuery';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import { drawnCurves, drawnRects, rectsOverlap, type Rect } from '@/lib/d3-chart/plot-obstacles';
import { CHART_TYPE } from '@/lib/d3-chart/typography';
import type { Locale } from '@/lib/i18n/i18n';

/** MiniMax M4 AgentX concurrencies served with KV on SSD, and the store each engine used. */
const SSD_OFFLOAD_RUNS: Readonly<
  Record<string, { engine: string; store: string; concurrencies: readonly number[] }>
> = {
  sglang: { engine: 'SGLang', store: 'Mooncake', concurrencies: [960, 1800, 2432] },
  'dynamo-vllm': { engine: 'vLLM', store: 'MFlashKV', concurrencies: [1600] },
};

const COPY: Record<Locale, (engine: string, store: string) => string> = {
  en: (engine, store) => `${engine} at high concurrency with ${store} SSD offload`,
  zh: (engine, store) => `${engine} 高并发下使用 ${store} SSD 卸载`,
};

export interface SsdOffloadCallout {
  label: string;
  points: { x: number; y: number }[];
}

/** The callout for the SSD offload points on a chart, or null when it plots none. */
export function ssdOffloadCallout(
  points: readonly Pick<
    InferenceData,
    'model' | 'framework' | 'conc' | 'x' | 'y' | 'benchmark_type'
  >[],
  model: string,
  locale: Locale,
): SsdOffloadCallout | null {
  if (model !== 'MiniMax-M4') return null;
  for (const [framework, { engine, store, concurrencies }] of Object.entries(SSD_OFFLOAD_RUNS)) {
    const matched = points.filter(
      (point) =>
        point.framework === framework &&
        point.benchmark_type === 'agentic_traces' &&
        concurrencies.includes(point.conc),
    );
    if (matched.length === 0) continue;
    return {
      label: COPY[locale](engine, store),
      points: matched.map(({ x, y }) => ({ x, y })),
    };
  }
  return null;
}

const FONT_SIZE = CHART_TYPE.annotation;
const LINE_H = 14;
const LABEL_PAD = 4;
const CLEARANCE = 6;
const EDGE = 4;
const RING_R = 8;
const LINE_W = 1.25;
const MIN_LEADER = 14;
const STEP = 6;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

interface Point {
  x: number;
  y: number;
}

export interface Placement {
  box: Rect;
  /** From the text to a ring. */
  leader: [Point, Point];
}

/** The line from a text box to the ring around `target`. */
function leaderTo(box: Rect, target: Point): [Point, Point] {
  const from = {
    x: clamp(target.x, box.x - 3, box.x + box.w + 3),
    y: clamp(target.y, box.y - 1, box.y + box.h + 1),
  };
  // Beside the text, meet its middle.
  if (from.x !== target.x && from.y > box.y && from.y < box.y + box.h) from.y = box.y + box.h / 2;
  const length = Math.hypot(target.x - from.x, target.y - from.y) || 1;
  const reach = Math.max(0, length - RING_R) / length;
  return [
    from,
    { x: from.x + (target.x - from.x) * reach, y: from.y + (target.y - from.y) * reach },
  ];
}

const lengthOf = ([a, b]: [Point, Point]) => Math.hypot(b.x - a.x, b.y - a.y);

function leaderIsClear(leader: [Point, Point], obstacles: readonly Rect[]) {
  const [a, b] = leader;
  const length = lengthOf(leader);
  // The end of the line meets the target's own point and curve.
  for (let d = 0; d < length - 8; d += 3) {
    const x = a.x + ((b.x - a.x) * d) / length - 1;
    const y = a.y + ((b.y - a.y) * d) / length - 1;
    if (obstacles.some((o) => rectsOverlap({ x, y, w: 2, h: 2 }, o))) return false;
  }
  return true;
}

/** The free spot for the text with the shortest clear line to a target, or null without one. */
export function placeCallout(
  size: { w: number; h: number },
  plot: { width: number; height: number },
  targets: readonly Point[],
  obstacles: readonly Rect[],
): Placement | null {
  const candidates: (Placement & { length: number })[] = [];
  for (let y = EDGE; y + size.h <= plot.height - EDGE; y += STEP) {
    for (let x = EDGE; x + size.w <= plot.width - EDGE; x += STEP) {
      const box = { x, y, ...size };
      for (const target of targets) {
        const leader = leaderTo(box, target);
        const length = lengthOf(leader);
        if (length >= MIN_LEADER) candidates.push({ box, leader, length });
      }
    }
  }
  candidates.sort((a, b) => a.length - b.length);
  const found = candidates.find(
    ({ box, leader }) =>
      !obstacles.some((o) => rectsOverlap(box, o, CLEARANCE)) && leaderIsClear(leader, obstacles),
  );
  return found ? { box: found.box, leader: found.leader } : null;
}

/** The label on one line, or on two of similar width. */
function wrapInTwo(text: string, font: string): string[] {
  const breaks = [...text.matchAll(/ /gu)].map(({ index }) => [
    text.slice(0, index),
    text.slice(index + 1),
  ]);
  const width = (lines: string[]) => Math.max(...lines.map((line) => measureTextWidth(line, font)));
  return breaks.toSorted((a, b) => width(a) - width(b))[0] ?? [text];
}

export function createSsdOffloadLayer(
  resolve: () => {
    callout: SsdOffloadCallout | null;
    /** Every plotted point, for the callout to stay clear of. */
    points: readonly { x: number; y: number }[];
  },
): CustomLayerConfig {
  const draw = (ctx: RenderContext, xScale: ContinuousScale, yScale: ContinuousScale) => {
    const g = ctx.layout.g;
    g.selectAll('.ssd-offload-callout').remove();
    const { callout, points } = resolve();
    if (!callout) return;
    const project = (list: readonly { x: number; y: number }[]) =>
      list
        .map((p) => ({ x: xScale(p.x), y: yScale(p.y) }))
        .filter((p) => p.x >= 0 && p.x <= ctx.width && p.y >= 0 && p.y <= ctx.height);
    const targets = project(callout.points);
    if (targets.length === 0) return;

    const layer = g
      .append('g')
      .attr('class', 'ssd-offload-callout')
      .attr('data-testid', 'ssd-offload-callout')
      .attr('role', 'note')
      .attr('aria-label', callout.label)
      .attr('pointer-events', 'none');
    for (const t of targets) {
      layer
        .append('circle')
        .attr('cx', t.x)
        .attr('cy', t.y)
        .attr('r', RING_R)
        .attr('fill', 'none')
        .attr('stroke', 'var(--muted-foreground)')
        .attr('stroke-width', LINE_W);
    }
    // A phone's plot is too narrow for the text, so `SsdOffloadKey` explains the rings above it.
    if (window.matchMedia?.(MOBILE_VIEWPORT_QUERY).matches) return;

    const font = chartFont(FONT_SIZE, 500);
    const solid = [
      ...drawnRects(g, '.line-label, .parallelism-label, .better-corner-chip rect').map((r) => ({
        x: r.x + LABEL_PAD,
        y: r.y + LABEL_PAD,
        w: Math.max(0, r.w - LABEL_PAD * 2),
        h: Math.max(0, r.h - LABEL_PAD * 2),
      })),
      ...project(points).map((p) => ({ x: p.x - 5, y: p.y - 5, w: 10, h: 10 })),
    ];
    const curves = drawnCurves(g, '.roofline-path, .overflow-continuation', ctx);
    // Rather cross a curve, as the curve labels do, than leave the rings unexplained.
    for (const obstacles of [[...solid, ...curves], solid]) {
      for (const lines of [[callout.label], wrapInTwo(callout.label, font)]) {
        const w = Math.max(...lines.map((line) => measureTextWidth(line, font)));
        const placed = placeCallout({ w, h: lines.length * LINE_H }, ctx, targets, obstacles);
        if (!placed) continue;
        const { box, leader } = placed;
        layer
          .append('path')
          .attr('d', `M${leader.map((p) => `${p.x},${p.y}`).join('L')}`)
          .attr('fill', 'none')
          .attr('stroke', 'var(--muted-foreground)')
          .attr('stroke-width', LINE_W);
        lines.forEach((line, i) => {
          layer
            .append('text')
            .attr('x', box.x)
            .attr('y', box.y + (i + 0.5) * LINE_H)
            .attr('dominant-baseline', 'central')
            .attr('font-size', FONT_SIZE)
            .attr('font-weight', 500)
            .attr('fill', 'var(--foreground)')
            // Keeps gridlines from running through the letters.
            .attr('stroke', 'var(--card)')
            .attr('stroke-width', 3)
            .attr('stroke-linejoin', 'round')
            .attr('paint-order', 'stroke')
            .text(line);
        });
        return;
      }
    }
  };
  return {
    type: 'custom',
    key: 'ssd-offload-callout',
    render: (_group, ctx) =>
      draw(ctx, ctx.xScale as ContinuousScale, ctx.yScale as ContinuousScale),
    onZoom: (_group, ctx) =>
      draw(ctx, ctx.newXScale as ContinuousScale, ctx.newYScale as ContinuousScale),
  };
}
