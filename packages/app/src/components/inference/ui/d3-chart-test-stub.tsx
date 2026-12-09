// Unit-test stand-in for D3Chart: jsdom has no measured layout, so this runs the chart's
// layers against fixed scales.
// Use it with mock.module('@/lib/d3-chart/D3Chart', () => import('.../d3-chart-test-stub')).
import * as d3 from 'd3';
import { type ReactNode, useLayoutEffect, useRef } from 'react';

import { renderHorizontalBars } from '@/lib/d3-chart/layers/horizontal-bars';

const PLOT_WIDTH = 600;

interface StubLayer {
  type?: string;
  data?: unknown[];
  config?: unknown;
  render?: (group: unknown, ctx: unknown) => unknown;
}
interface StubProps {
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  xScale: { domain: [number, number] };
  yScale: {
    type?: string;
    domain: unknown[];
    padding?: number;
    paddingOuter?: number;
    align?: number;
  };
  layers: StubLayer[];
  legendElement?: ReactNode;
  watermark?: string;
  xAxis?: { tickValues?: (scale: unknown) => number[]; tickFormat?: (d: number) => string };
  tooltip?: { attachToLayer?: number; onPointClick?: (d: unknown) => void };
}

export function D3Chart(props: StubProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const svg = d3.select(svgRef.current!);
    let g = svg.select<SVGGElement>('g.root');
    if (g.empty()) {
      g = svg.append('g').attr('class', 'root');
      g.append('g').attr('class', 'zoom');
    }
    const zoomGroup = g.select<SVGGElement>('g.zoom');
    const width = PLOT_WIDTH - props.margin.left - props.margin.right;
    const height = props.height - props.margin.top - props.margin.bottom;
    const xScale = d3.scaleLinear().domain(props.xScale.domain).range([0, width]);
    // Bar charts use a band y scale, line charts a linear one.
    const yScale =
      props.yScale.type === 'band'
        ? d3
            .scaleBand<string>()
            .domain(props.yScale.domain as string[])
            .range([0, height])
            .padding(props.yScale.padding ?? 0)
            .paddingOuter(props.yScale.paddingOuter ?? props.yScale.padding ?? 0)
            .align(props.yScale.align ?? 0.5)
        : d3
            .scaleLinear()
            .domain(props.yScale.domain as [number, number])
            .range([height, 0])
            .nice();
    const ctx = {
      layout: { svg, g, zoomGroup, width, height, margin: props.margin },
      tooltipElement: tooltipRef.current!,
      xScale,
      yScale,
      width,
      height,
    };
    const { attachToLayer, onPointClick } = props.tooltip ?? {};
    for (const [index, layer] of props.layers.entries()) {
      if (layer.type === 'horizontalBar') {
        renderHorizontalBars(
          zoomGroup,
          layer.data ?? [],
          yScale as d3.ScaleBand<string>,
          xScale,
          layer.config as never,
        );
      } else {
        const drawn = layer.render?.(zoomGroup, ctx);
        // D3Chart's tooltip listener hands a click on its layer to the chart.
        if (index === attachToLayer && onPointClick) {
          (drawn as d3.Selection<Element, unknown, null, undefined>).on('click', (_event, d) =>
            onPointClick(d),
          );
        }
      }
    }
    // The x axis as D3Chart draws it: the tick values for this scale, then their format.
    const ticks = props.xAxis?.tickValues?.(xScale) ?? [];
    g.selectAll('g.x-axis-stub')
      .data([null])
      .join('g')
      .attr('class', 'x-axis-stub')
      .selectAll('text')
      .data(ticks)
      .join('text')
      .attr('data-testid', 'x-tick')
      .text((d) => props.xAxis?.tickFormat?.(d) ?? String(d));
  });
  return (
    <div>
      <svg ref={svgRef} data-testid="d3-chart-stub" data-watermark={props.watermark} />
      <div ref={tooltipRef} />
      {props.legendElement}
    </div>
  );
}
