import { zoomTransform } from 'd3';

import type { CustomLayerConfig } from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';

/**
 * Carry the comparison's speed across the change in scale. Draw a guide behind
 * the measurements, never a synthetic point on any hardware's actual curve.
 */
export function comparisonSpeedGuide(speed?: number): CustomLayerConfig {
  const draw: NonNullable<CustomLayerConfig['render']> = (group, ctx) => {
    const scale = (ctx.renderedXScale ?? ctx.xScale) as ContinuousScale;
    const x = speed ? scale(speed) : NaN;
    const visible = x >= 0 && x <= ctx.width;
    const guide = group
      .selectAll<SVGGElement, number>('g.comparison-guide')
      .data(visible ? [x] : [])
      .join('g')
      .attr('class', 'comparison-guide')
      .attr('pointer-events', 'none')
      .attr('aria-hidden', 'true')
      .attr('transform', `translate(${x},0)`)
      .lower();
    guide
      .selectAll('line')
      .data((d) => [d])
      .join('line')
      .attr('y2', ctx.height)
      .attr('stroke', 'var(--brand)')
      .attr('stroke-dasharray', '4 3')
      .attr('stroke-opacity', 0.75);
    // Match the speed readout. Keep the "Better" corner clear.
    const half = Math.max(18, String(speed).length * 4 + 6);
    const mid = Math.max(half, Math.min(ctx.width - half, x)) - x;
    const top = x < half + 90 || ctx.width - x < half + 90 ? 36 : 6;
    guide
      .selectAll('rect')
      .data((d) => [d])
      .join('rect')
      .attr('x', mid - half)
      .attr('y', top)
      .attr('rx', 6)
      .attr('width', half * 2)
      .attr('height', 20)
      .attr('fill', 'var(--brand)');
    guide
      .selectAll('text')
      .data((d) => [d])
      .join('text')
      .attr('text-anchor', 'middle')
      .attr('x', mid)
      .attr('y', top + 14)
      .attr('fill', '#fff')
      .attr('font-size', 12)
      .attr('font-weight', 600)
      .text(speed ?? '');
  };
  return {
    type: 'custom',
    key: 'comparison-speed-guide',
    displayIdentity: String(speed ?? ''),
    render: draw,
    // Display updates use the original scale. Drag, pan and PNG renders
    // already pass the visible domain, so rescale only on this path.
    onDisplayUpdate: (group, ctx) => {
      const transform = zoomTransform(ctx.layout.svg.node()!);
      draw(group, { ...ctx, renderedXScale: transform.rescaleX(ctx.xScale as ContinuousScale) });
    },
    onZoom: (group, ctx) => draw(group, { ...ctx, renderedXScale: ctx.newXScale }),
  };
}
