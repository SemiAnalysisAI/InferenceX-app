import * as d3 from 'd3';
import { useLayoutEffect, useRef } from 'react';

import { HIT_AREA_RADIUS } from '@/lib/charts/chart-rendering';
import type { D3ChartHandle, RenderContext } from '@/lib/d3-chart/D3Chart';
import type { AnyScale } from '@/lib/d3-chart/chart-update';
import { CHART_TYPE } from '@/lib/d3-chart/typography';
import type { Locale } from '@/lib/i18n/i18n';

import { collectiveXRunDasharray } from './data';

// Only label measured X values. Recompute the visible endpoints and their spacing
// after zoom, when previously skipped rungs may fit.
export function measuredTicks(values: number[], format: (value: number) => string) {
  const ordered = [...new Set(values)].toSorted((a, b) => a - b);
  // Numeric labels and binary byte units use the axis font. Budget 0.7em per
  // glyph, including separators, so font loading cannot change tick selection.
  const halfWidths = ordered.map((v) => format(v).length * CHART_TYPE.axisLabel * 0.35);
  return (scale: AnyScale) => {
    const x = scale as d3.ScaleLogarithmic<number, number>;
    const [low, high] = x.domain();
    const last = ordered.findLastIndex((value) => value <= high);
    const result: number[] = [];
    let right = -Infinity;
    for (let i = 0; i <= last; i++) {
      if (ordered[i] < low) continue;
      const center = x(ordered[i]);
      if (center - halfWidths[i] < right + 10) continue;
      if (
        result.length > 0 &&
        i !== last &&
        center + halfWidths[i] + 10 > x(ordered[last]) - halfWidths[last]
      )
        continue;
      result.push(ordered[i]);
      right = center + halfWidths[i];
    }
    return result;
  };
}

export function logTicks(scale: AnyScale) {
  const y = scale as d3.ScaleLogarithmic<number, number>;
  const [low, high] = y.domain();
  let ticks = y.ticks(6);
  // A narrow domain can fall entirely between two integer multiples of a decade.
  if (ticks.length < 2) ticks = d3.ticks(low, high, 6);
  let last = Infinity;
  return ticks.filter((value) => {
    const pixel = y(value);
    if (Math.abs(pixel - last) < 28) return false;
    last = pixel;
    return true;
  });
}

// D3's log ticks are decimal multiples. Keep significant digits through zoom,
// including sub-unit rates and fractional steps above an SI threshold.
const decimal = d3.format('.6~g');
const compact = d3.format('.6~s');
export function formatTick(value: number) {
  return value < 1000 ? decimal(value) : compact(value);
}

export function usePlotLifecycle(
  data: { x: number; y: number }[],
  metric: string,
  resetEvent: string,
  xDomain?: number[],
) {
  const ref = useRef<D3ChartHandle>(null);
  const previous = useRef(metric);
  const lastDomain = useRef(xDomain);
  useLayoutEffect(() => {
    ref.current?.hideTooltip();
    const element = ref.current?.getSvgElement();
    if (element && data.length === 0) d3.select(element).on('click.collectivex-hit', null);
    const changed = previous.current !== metric;
    previous.current = metric;
    const moved = xDomain?.some((v, i) => v !== lastDomain.current?.[i]);
    lastDomain.current = xDomain;
    if (!element) return;
    const zoom = d3.zoomTransform(element);
    if (zoom.k === 1) return;
    const scales = ref.current?.getScales();
    if (
      changed ||
      (moved &&
        scales &&
        data.length > 0 &&
        !data.some(({ x, y }) => {
          const px = zoom.applyX((scales.xScale as d3.ScaleLogarithmic<number, number>)(x));
          const py = zoom.applyY((scales.yScale as d3.ScaleLogarithmic<number, number>)(y));
          return (
            px >= 0 && px <= scales.xScale.range()[1] && py >= 0 && py <= scales.yScale.range()[0]
          );
        }))
    )
      window.dispatchEvent(new window.Event(resetEvent));
  }, [data, metric, resetEvent, xDomain]);
  return ref;
}

const activate = (point: SVGCircleElement) => {
  const bounds = point.getBoundingClientRect();
  point.dispatchEvent(
    new MouseEvent('click', {
      bubbles: true,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.top + bounds.height / 2,
    }),
  );
};

// Use the existing point click handlers so taps, keyboard activation and mouse
// clicks open exactly the same details and share the same dismissal logic.
export function pointAccess<T>(locale: Locale, label: (p: T) => string) {
  const help =
    locale === 'zh'
      ? '用方向键切换数据点，按 Enter 查看详情。'
      : 'Use arrow keys to move between points and Enter to inspect a point.';
  return ({ layout, width, height }: RenderContext) => {
    const group = layout.zoomGroup;
    const points = group.selectAll<SVGCircleElement, T>('circle.point');
    const nodes = points.nodes();
    points
      .attr('role', 'button')
      .attr('aria-label', label)
      .attr('aria-description', help)
      .attr('tabindex', (_, i) => (i ? -1 : 0))
      .on('focus.collectivex', function () {
        points.attr('tabindex', -1);
        this.tabIndex = 0;
      })
      .on('keydown.collectivex', function (event: KeyboardEvent) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate(this);
          return;
        }
        const delta =
          event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
              ? -1
              : 0;
        if (!delta) return;
        event.preventDefault();
        const next = nodes[(nodes.indexOf(this) + delta + nodes.length) % nodes.length];
        next.focus();
      });
    // The plot background is the chart root, outside the clipped zoom group.
    // Find the closest marker using its live coordinates, including during zoom.
    layout.svg.on('click.collectivex-hit', (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('.point')) return;
      const [mx, my] = d3.pointer(event, group.node());
      if (mx < 0 || my < 0 || mx > width || my > height) return;
      let nearest: SVGCircleElement | undefined;
      let distance = HIT_AREA_RADIUS;
      for (const node of nodes) {
        const x = Number(node.getAttribute('cx'));
        const y = Number(node.getAttribute('cy'));
        if (x < 0 || x > width || y < 0 || y > height) continue;
        const d = Math.hypot(mx - x, my - y);
        if (d <= distance) {
          nearest = node;
          distance = d;
        }
      }
      if (nearest) {
        event.stopPropagation();
        activate(nearest);
      }
    });
  };
}

// One dash pattern per run, shared by the line and its legend swatch. Series within a run stay solid.
export function seriesDash(_keys: string[], _key: string, run: number) {
  return collectiveXRunDasharray(run);
}
