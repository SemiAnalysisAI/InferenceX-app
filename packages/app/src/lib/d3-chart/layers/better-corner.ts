import type * as d3 from 'd3';

import type { Locale } from '@/lib/i18n/i18n';

import type { CustomLayerConfig, RenderContext } from '../D3Chart/types';
import type { ContinuousScale } from '../types';
import { CHART_TYPE, px } from '../typography';

/** Which way each axis improves. */
export interface BetterDirection {
  maximizeX: boolean;
  maximizeY: boolean;
}

const LABEL: Record<Locale, string> = { en: 'Better', zh: '更优' };
const INSET = 10;
const ARROW = 14;
const HEAD = 5;
const GAP = 4;

/**
 * Room to leave below the plot's top edge for notes stacked in its top-right corner, which on
 * ascending axes is where the arrow sits when both axes improve upward.
 */
export function betterCornerTopInset(direction: BetterDirection | null): number {
  return direction?.maximizeX && direction.maximizeY ? INSET + ARROW + 8 : 0;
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
 * A fixed "Better" arrow pointing into that corner, drawn under the data; null draws nothing.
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
    const tip = { x: corner.x - sx * INSET, y: corner.y - sy * INSET };
    const tail = { x: tip.x - sx * ARROW, y: tip.y - sy * ARROW };
    group.attr('data-corner', `${sy < 0 ? 'upper' : 'lower'}_${sx > 0 ? 'right' : 'left'}`);
    group
      .selectAll('path')
      .data([null])
      .join('path')
      .attr(
        'd',
        `M${tail.x},${tail.y}L${tip.x},${tip.y}` +
          `M${tip.x - sx * HEAD},${tip.y}L${tip.x},${tip.y}L${tip.x},${tip.y - sy * HEAD}`,
      )
      .attr('fill', 'none')
      .attr('stroke-width', 1.5)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .style('stroke', 'var(--muted-foreground)');
    group
      .selectAll('text')
      .data([LABEL[locale]])
      .join('text')
      .attr('x', tail.x - sx * GAP)
      .attr('y', tail.y)
      .attr('text-anchor', sx > 0 ? 'end' : 'start')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', px(CHART_TYPE.annotation))
      .attr('font-weight', 600)
      .style('fill', 'var(--muted-foreground)')
      .text((label) => label);
  };
  return {
    type: 'custom',
    key: 'better-corner',
    displayIdentity: JSON.stringify([direction, locale]),
    render,
    onDisplayUpdate: render,
  };
}
