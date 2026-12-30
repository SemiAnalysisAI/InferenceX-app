import * as d3 from 'd3';

import { chartFont, measureTextWidth } from './dynamic-margins';
import { splitLabel, type LabelSplitMode } from './label-split';
import { CHART_TYPE, px } from './typography';

export interface TwoRowLabelOptions {
  split?: LabelSplitMode;
  yOffset?: number;
  primarySize?: string;
  secondarySize?: string;
}

type AxisGroup = d3.Selection<SVGGElement, unknown, null, undefined>;

/** Whether the widest tick label of an x axis is wider than the space between two ticks. */
export function xTickLabelsCrowd(axisGroup: AxisGroup): boolean {
  const ticks = axisGroup.selectAll<SVGGElement, unknown>('.tick').nodes();
  const xs = ticks.map((tick) =>
    Number(/translate\((?<x>[^,]+)/u.exec(tick.getAttribute('transform') ?? '')?.groups?.x),
  );
  const font = chartFont(CHART_TYPE.axisLabel);
  const widest = Math.max(
    0,
    ...ticks.map((tick) => measureTextWidth(tick.textContent ?? '', font)),
  );
  return xs.some((x, i) => i > 0 && Math.abs(x - xs[i - 1]) < widest + 8);
}

/** Writes the names under a band axis one word per line where they would run into each other. */
export function stackCrowdedXAxisNames(axisGroup: AxisGroup): void {
  if (!xTickLabelsCrowd(axisGroup)) return;
  axisGroup.selectAll<SVGTextElement, unknown>('.tick text').each(function () {
    const name = d3.select(this);
    const words = name.text().split(/\s+|(?=（)/u);
    name.text(null);
    for (const [line, word] of words.entries())
      name
        .append('tspan')
        .attr('x', 0)
        .attr('dy', line === 0 ? null : '1.2em')
        .text(word);
  });
}

export function twoRowYAxisLabels(options: TwoRowLabelOptions | number = {}) {
  const opts = typeof options === 'number' ? { yOffset: options } : options;
  const {
    split = 'last-space',
    yOffset = 0,
    primarySize = px(CHART_TYPE.axisLabel),
    secondarySize = px(CHART_TYPE.axisLabel),
  } = opts;

  return (axisGroup: d3.Selection<SVGGElement, unknown, null, undefined>) => {
    axisGroup.selectAll('.tick text').each(function () {
      const el = d3.select(this as SVGTextElement);
      const fullLabel = el.text();
      const [primary, secondary] = splitLabel(fullLabel, split);
      el.text(null);
      if (yOffset !== 0) {
        el.attr('transform', `translate(0, ${yOffset})`);
      }
      if (secondary) {
        el.append('tspan')
          .text(primary)
          .attr('x', -8)
          .attr('dy', '-0.4em')
          .attr('font-size', primarySize)
          .attr('font-weight', '500');
        el.append('tspan')
          .text(secondary)
          .attr('x', -8)
          .attr('dy', '1.2em')
          .attr('font-size', secondarySize)
          .style('fill', 'var(--muted-foreground)');
      } else {
        el.append('tspan')
          .text(primary)
          .attr('x', -8)
          .attr('font-size', primarySize)
          .attr('font-weight', '500');
      }
      el.attr('text-anchor', 'end');
    });
  };
}
