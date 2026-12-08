import type * as d3 from 'd3';

import type { Locale } from '@/lib/i18n/i18n';

import type { CustomLayerConfig, RenderContext } from '../D3Chart/types';
import { svgBBox } from '../svg-measure';
import type { ContinuousScale } from '../types';
import { CHART_TYPE, px } from '../typography';

/** Which way each axis improves. */
export interface BetterDirection {
  maximizeX: boolean;
  maximizeY: boolean;
}

const LABEL: Record<Locale, string> = { en: 'Better', zh: '更优' };
const INSET = 10;
const CHIP_H = 20;
const PAD_X = 8;
const ICON = 8;
const GAP = 5;

/**
 * Room to leave below the plot's top edge for notes stacked in its top-right corner, which on
 * ascending axes is where the arrow sits when both axes improve upward.
 */
export function betterCornerTopInset(direction: BetterDirection | null): number {
  return direction?.maximizeX && direction.maximizeY ? INSET + CHIP_H : 0;
}

function preferredEnd(scale: ContinuousScale, maximize: boolean): number {
  const [a, b] = scale.domain();
  return scale(maximize === b > a ? b : a);
}

/** Plot coordinates of the corner where both axes improve; a reversed domain moves it. */
export function betterCornerPoint(
  xScale: ContinuousScale,
  yScale: ContinuousScale,
  direction: BetterDirection,
): { x: number; y: number } {
  return {
    x: preferredEnd(xScale, direction.maximizeX),
    y: preferredEnd(yScale, direction.maximizeY),
  };
}

/**
 * A fixed "Better" chip whose arrow points into that corner, drawn under the data; null draws
 * nothing.
 * Add it last: it lowers itself, and tooltips address layers by `attachToLayer` index.
 */
export function betterCornerLayer(
  direction: BetterDirection | null,
  locale: Locale,
): CustomLayerConfig {
  const render = (
    zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
    ctx: RenderContext,
  ) => {
    const corner =
      direction &&
      betterCornerPoint(ctx.xScale as ContinuousScale, ctx.yScale as ContinuousScale, direction);
    const group = zoomGroup
      .selectAll<SVGGElement, { x: number; y: number }>('g.better-corner')
      .data(corner ? [corner] : [])
      .join('g')
      .attr('class', 'better-corner')
      .attr('pointer-events', 'none')
      .lower();
    if (!corner) return;
    // +1 toward the right or bottom edge, so the arrow always points out of the plot.
    const sx = corner.x > ctx.width / 2 ? 1 : -1;
    const sy = corner.y > ctx.height / 2 ? 1 : -1;
    group.attr('data-corner', `${sy < 0 ? 'upper' : 'lower'}_${sx > 0 ? 'right' : 'left'}`);

    // Everything is placed from the chip's corner-side edge; only its far edge needs the label's
    // width, read back from the rendered text the way line-label pills are.
    const edge = Math.round(corner.x - sx * INSET);
    const y0 = Math.round(sy < 0 ? corner.y + INSET : corner.y - INSET - CHIP_H);
    const cx = edge - sx * (PAD_X + ICON / 2);
    const cy = y0 + CHIP_H / 2;
    const h = ICON / 2;
    const tip = { x: cx + sx * h, y: cy + sy * h };
    const chip = group.selectAll('g.better-corner-chip').data([null]).join('g');
    chip.attr('class', 'better-corner-chip');
    // The arrow is Lucide's arrow-up-right, mirrored toward the corner.
    group
      .selectAll('path')
      .data([null])
      .join('path')
      .attr(
        'd',
        `M${cx - sx * h},${cy - sy * h}L${tip.x},${tip.y}` +
          `M${cx - sx * h},${tip.y}L${tip.x},${tip.y}L${tip.x},${cy - sy * h}`,
      )
      .attr('fill', 'none')
      .attr('stroke-width', 1.5)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .style('stroke', 'var(--foreground)');
    const text = group
      .selectAll<SVGTextElement, string>('text')
      .data([LABEL[locale]])
      .join('text')
      .attr('x', cx - sx * (h + GAP))
      .attr('y', cy)
      .attr('text-anchor', sx > 0 ? 'end' : 'start')
      .attr('dominant-baseline', 'central')
      .attr('font-size', px(CHART_TYPE.annotation))
      .attr('font-weight', 600)
      .style('fill', 'var(--foreground)')
      .text((label) => label);

    const box = svgBBox(text.node());
    const far = box && Math.round(sx > 0 ? box.x - PAD_X : box.x + box.width + PAD_X);
    // The base hides the gridlines and the foreground tints it, so the chip fits every theme. It
    // has no outline, which would make it look like a button.
    chip
      .selectAll('rect')
      .data(far === null ? [] : ['base', 'tint'])
      .join('rect')
      .attr('x', Math.min(edge, far ?? edge))
      .attr('y', y0)
      .attr('width', Math.abs(edge - (far ?? edge)))
      .attr('height', CHIP_H)
      .attr('rx', CHIP_H / 2)
      .style('fill', (layer) => (layer === 'base' ? 'var(--card)' : 'var(--foreground)'))
      .attr('fill-opacity', (layer) => (layer === 'base' ? 1 : 0.1));
  };
  return {
    type: 'custom',
    key: 'better-corner',
    displayIdentity: JSON.stringify([direction, locale]),
    render,
    onDisplayUpdate: render,
  };
}
