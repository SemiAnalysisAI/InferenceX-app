'use client';

import * as d3 from 'd3';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { UbenchxDataTable, useUbenchxChartView } from '@/components/ubenchx/chart-view';
import { useSeriesLegend } from '@/components/ubenchx/use-series-legend';
import ChartLegend from '@/components/ui/chart-legend';
import { ChartSection } from '@/components/ui/chart-section';
import { track } from '@/lib/analytics/analytics';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, LayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import type { Trainium3Row } from './dataset';
import { coincidentTrainium3Points, insideTrainium3Plot } from './coincident';
import { trainium3LegendName } from './legend-name';
import { trainium3LogAxis } from './log-axis';
import { TRAINIUM3_MOTION_MS, trainium3MotionFrame, trainium3MotionStart } from './motion';
import { gapSpacedTrainium3Ticks, spacedTrainium3Ticks } from './tick-spacing';
import { useTrainium3Theme } from './use-trainium3-theme';

export interface Trn3Point {
  x: number;
  y: number;
  seriesKey: string;
  /** A measurement that carries a caveat; drawn with a ring and explained in its tooltip. */
  flagged?: boolean;
  /** The upper edge of the series' band at this point: the band is filled from `y` up to it. */
  bandTo?: number;
  /**
   * The lowest and the highest value measured at this point: a whisker with a cap at each end,
   * in the series colour under the marker, counted in the y range.
   */
  spread?: readonly [number, number];
  /**
   * Tells this point from the others of its series at the same x. The points of a series' line
   * have one x each; its `scatter` usually does not.
   */
  id?: string;
  row: Trainium3Row;
}

export interface Trn3Series {
  key: string;
  label: string;
  /**
   * The small heading this series is listed under in the legend. Series that share a heading
   * form one group, in the order given, and `label` then names the series within its group.
   */
  section?: string;
  color: string;
  /** SVG dash pattern; solid when absent. */
  dash?: string;
  /** `false` draws the markers without a connecting line. */
  line?: boolean;
  /**
   * `open` draws a ring in the series colour instead of a filled dot. A series whose points lie
   * on another series' points stays visible that way: the ring surrounds the other series' dot.
   * `none` draws the line alone, for a series sampled so densely that its markers would hide the
   * dash pattern; every point still answers to the pointer and has its tooltip.
   */
  marker?: 'open' | 'none';
  points: readonly Trn3Point[];
  /**
   * Measurements of the series that lie off its line, such as every configuration behind an
   * envelope: faint dots in the series colour under the lines, each with its own tooltip. They
   * share the series' legend entry and count towards both axis ranges. Give each an `id` where
   * several share an x.
   */
  scatter?: readonly Trn3Point[];
}

export interface Trn3ReferenceLine {
  key: string;
  value: number;
  label: string;
  /** `y` (default): a horizontal line at a y value. `x`: a vertical line at an x value. */
  axis?: 'x' | 'y';
  /**
   * Which side carries the label. On a horizontal line: `end` (default, the right) or `start`,
   * for a chart whose series reach the line at the right. On a vertical line: `end` (default,
   * just left of the line) or `start`, just right of it, to keep two nearby labels apart.
   */
  labelAnchor?: 'start' | 'end';
  /**
   * Drawn, and included in the y range, only while at least one of these series is visible;
   * always when omitted.
   */
  series?: readonly string[];
}

/** A line of text at a point of the plot, for a mark the legend alone would not explain. */
export interface Trn3Annotation {
  key: string;
  /** Where the text sits, in the units of the axes; it moves with a zoom, as the marks do. */
  x: number;
  y: number;
  text: string;
  /** Which side of `x` the text takes: `end` (default, its left) or `start`, its right. */
  anchor?: 'start' | 'end';
  /** The text colour; the muted foreground when omitted. */
  color?: string;
  /** Drawn only while at least one of these series is visible; always when omitted. */
  series?: readonly string[];
}

const CURVES = {
  monotone: d3.curveMonotoneX,
  linear: d3.curveLinear,
  step: d3.curveStepAfter,
} as const;

export interface Trn3TooltipContent {
  title: string;
  subtitle?: string;
  metrics: { label: string; value: string }[];
  summary?: string;
}

export interface Trn3Csv {
  headers: string[];
  rows: (string | number | boolean | null)[][];
  notes?: string[];
}

/** Axis tick text: whole numbers above 100, three significant digits below 1. */
export function formatTrainium3Tick(value: number): string {
  if (value === 0) return '0';
  const magnitude = Math.abs(value);
  if (magnitude >= 10000) return `${Number((value / 1000).toFixed(0))}k`;
  if (magnitude >= 100) return String(Number(value.toFixed(0)));
  if (magnitude >= 10) return String(Number(value.toFixed(1)));
  if (magnitude >= 1) return String(Number(value.toFixed(2)));
  return String(Number(value.toPrecision(3)));
}

type Scale = d3.ScaleContinuousNumeric<number, number>;

/** One series on its way from the values it had to the values it has now. */
interface Trn3Motion {
  /** The eased share of the way, 0 to 1. */
  progress: number;
  paint: () => void;
  timer: d3.Timer;
}

/** What the motion layer keeps between two draws of a chart. */
interface Trn3MotionState {
  /** The points last drawn of every visible series: as given, and sorted by x. */
  drawn: Map<string, { source: readonly Trn3Point[]; sorted: Trn3Point[] }>;
  running: Map<string, Trn3Motion>;
  /** The scales and the plot of the latest draw or zoom, which a running motion paints with. */
  scales: { x: Scale; y: Scale } | null;
  group: d3.Selection<SVGGElement, unknown, null, undefined> | null;
  /** How many times a change of the series has started a motion, for tests. */
  runs: number;
}

const DENSE_SERIES_POINTS = 64;
const MARKER_RADIUS = 4;
const OPEN_MARKER_RADIUS = 6;
/** The unpainted hover target of a point whose series draws no marker. */
const UNMARKED_HIT_RADIUS = 4;
/** A scatter dot is smaller and fainter than a marker, so the line over it reads first. */
const SCATTER_RADIUS = 3;
const SCATTER_OPACITY = 0.4;
/** The unpainted hover target over a scatter dot. */
const SCATTER_HIT_RADIUS = 4;
/** Half the width of the cap at each end of a point's whisker. */
const SPREAD_CAP = 5;
const pointKey = (point: Trn3Point) => `${point.seriesKey}-${point.id ?? point.x}`;
const PLOT_MARGIN = { top: 24, right: 20, bottom: 62, left: 78 };
/**
 * How close, in pixels, another series' point must be to count as under the hovered one: within
 * this distance most of its marker is covered, so the pointer cannot reach it.
 */
const COINCIDENT_RADIUS = 3;

export function Trn3LineChart({
  chartId,
  test,
  series,
  x,
  y,
  references = [],
  annotations = [],
  tooltip,
  caption,
  footer,
  csv,
  height = 440,
  curve = 'monotone',
  legendKey,
  legend = true,
  motion = false,
}: {
  chartId: string;
  /** The Trainium3 test slug, for analytics. */
  test: string;
  series: readonly Trn3Series[];
  x: {
    label: string;
    scale: 'log' | 'linear';
    /** The whole range of the axis, in place of the range of the points. */
    domain?: readonly [number, number];
    /** The ticks, or a function that places them on the drawn scale. */
    tickValues?: readonly number[] | ((scale: Scale) => number[]);
    /**
     * Pixels a tick label needs. When the given ticks (a list, not a function) are drawn closer
     * than this, every second (third, …) one is kept, so the labels do not run together on a
     * narrow plot.
     */
    minTickSpacing?: number;
    /**
     * How `minTickSpacing` thins the ticks. `nth` (default) keeps every second (third, …) one,
     * for evenly spaced ticks. `gap` keeps each tick that is drawn far enough after the last one
     * kept, for ticks that are not evenly spaced.
     */
    tickThinning?: 'nth' | 'gap';
    tickFormat: (value: number) => string;
  };
  y: {
    label: string;
    scale: 'log' | 'linear';
    /** Upper bound of a linear axis when the data and references sit below it. */
    max?: number;
    /**
     * The whole range of a linear axis, in place of zero to the largest value: for a chart whose
     * series lie in a narrow range far from zero.
     */
    domain?: readonly [number, number];
    tickValues?: readonly number[];
    tickFormat?: (value: number) => string;
  };
  references?: readonly Trn3ReferenceLine[];
  /** Text drawn in the plot, beside the mark it names. */
  annotations?: readonly Trn3Annotation[];
  tooltip: (point: Trn3Point, series: Trn3Series) => Trn3TooltipContent;
  caption: ReactNode;
  footer?: ReactNode;
  /** Builds the table behind the chart for the CSV export. */
  csv?: () => Trn3Csv;
  height?: number;
  /** How a line joins its points: a smooth monotone curve, straight segments, or steps. */
  curve?: keyof typeof CURVES;
  /** What the marks mean, under the legend's entries. */
  legendKey?: ReactNode;
  /**
   * `false` leaves the legend out, for a chart of one series: its caption names the series and
   * there is nothing to tell apart or to hide.
   */
  legend?: boolean;
  /**
   * When the points of a series change while the chart stays on the page (another run of the same
   * thing on the same axes), its line and its band glide from the old values to the new ones in
   * half a second. For series drawn as a line without markers: markers are placed at once. A
   * reader who asks for reduced motion gets the new values at once, as without this.
   */
  motion?: boolean;
}) {
  const locale = useLocale();
  const theme = useTrainium3Theme();
  const [legendExpanded, setLegendExpanded] = useState(true);
  const { view, toggle } = useUbenchxChartView(chartId, test);
  const keys = useMemo(() => series.map((entry) => entry.key), [series]);
  const { hidden, select, remove, reset, onItemHover, onItemHoverEnd } = useSeriesLegend(
    keys,
    chartId,
    test,
  );

  const seriesByKey = useMemo(() => new Map(series.map((entry) => [entry.key, entry])), [series]);
  const allPoints = useMemo(
    () => series.flatMap((entry) => [...entry.points, ...(entry.scatter ?? [])]),
    [series],
  );
  const visibleSeries = useMemo(
    () => series.filter((entry) => !hidden.has(entry.key)),
    [series, hidden],
  );
  const visiblePoints = useMemo(
    () => visibleSeries.flatMap((entry) => entry.points),
    [visibleSeries],
  );
  const visibleScatter = useMemo(
    () => visibleSeries.flatMap((entry) => entry.scatter ?? []),
    [visibleSeries],
  );
  const scatterPoints = useMemo(() => new Set(visibleScatter), [visibleScatter]);

  // A reference that names its series leaves the chart and the y range once all of them are hidden.
  const shownReferences = useMemo(() => {
    const shown = references.filter(
      ({ series: owners }) =>
        owners === undefined || visibleSeries.some((entry) => owners.includes(entry.key)),
    );
    // The same array when nothing is filtered, so charts without such references redraw as before.
    return shown.length === references.length ? references : shown;
  }, [references, visibleSeries]);

  const lines = useMemo(() => {
    const result: Record<string, { x: number; y: number }[]> = {};
    for (const entry of visibleSeries)
      if (entry.points.length > 0 && entry.line !== false)
        result[entry.key] = entry.points
          .map((point) => ({ x: point.x, y: point.y }))
          .toSorted((a, b) => a.x - b.x);
    return result;
  }, [visibleSeries]);

  // The x range covers every series, so hiding one does not move the others.
  const xDomain = useMemo<[number, number]>(() => {
    if (x.domain) return [x.domain[0], x.domain[1]];
    const [min, max] = d3.extent(allPoints, (point) => point.x);
    if (min === undefined || max === undefined) return [1, 10];
    // A margin on both sides keeps the first and last markers inside the plot.
    if (x.scale === 'log') {
      const pad = (max / min) ** 0.02;
      return [min / pad, max * pad];
    }
    const pad = (max - min) * 0.02;
    return [min - pad, max + pad];
  }, [allPoints, x.scale, x.domain]);

  const { domain: yDomain, ticks: yTickValues } = useMemo<{
    domain: [number, number];
    ticks: number[] | undefined;
  }>(() => {
    const ticks = y.tickValues ? [...y.tickValues] : undefined;
    if (y.domain && y.scale === 'linear') return { domain: [y.domain[0], y.domain[1]], ticks };
    const values = [
      ...visiblePoints.flatMap((point) =>
        point.bandTo === undefined ? [point.y] : [point.y, point.bandTo],
      ),
      ...visibleScatter.map((point) => point.y),
      ...visiblePoints.flatMap((point) => point.spread ?? []),
      ...shownReferences.filter((r) => r.axis !== 'x').map((r) => r.value),
    ];
    const [min, max] = d3.extent(values);
    if (y.scale === 'log') return trainium3LogAxis(min ?? Number.NaN, max ?? Number.NaN);
    if (min === undefined || max === undefined) return { domain: [0, 1], ticks };
    return { domain: [Math.min(0, min), Math.max(y.max ?? 0, max * 1.08)], ticks };
  }, [visiblePoints, visibleScatter, shownReferences, y.scale, y.max, y.domain, y.tickValues]);

  const xTickValues = useMemo(() => {
    const { tickValues, minTickSpacing, tickThinning } = x;
    if (!tickValues) return undefined;
    // A function places its own ticks on the drawn scale.
    if (typeof tickValues === 'function') return (scale: unknown) => tickValues(scale as Scale);
    if (minTickSpacing === undefined) return [...tickValues];
    const thin = tickThinning === 'gap' ? gapSpacedTrainium3Ticks : spacedTrainium3Ticks;
    return (scale: unknown) => thin(tickValues, (value) => (scale as Scale)(value), minTickSpacing);
  }, [x.tickValues, x.minTickSpacing, x.tickThinning]);

  const denseKeys = useMemo(
    () =>
      new Set(
        series
          .filter((entry) => entry.points.length > DENSE_SERIES_POINTS)
          .map((entry) => entry.key),
      ),
    [series],
  );
  // Scatter dots and densely sampled series go first, so their markers sit underneath the others
  // and a marker on a line answers to the pointer before a dot under it.
  const drawnPoints = useMemo(
    () => [
      ...visibleScatter,
      ...visiblePoints.filter((point) => denseKeys.has(point.seriesKey)),
      ...visiblePoints.filter((point) => !denseKeys.has(point.seriesKey)),
    ],
    [visibleScatter, visiblePoints, denseKeys],
  );

  // The faint dots of each series' scatter. The point layer's own circle over each is an unpainted
  // hover target, as for an open marker.
  const scatterLayer = useMemo<CustomLayerConfig>(() => {
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      group
        .selectAll<SVGCircleElement, Trn3Point>('circle.trn3-scatter')
        .data(visibleScatter, pointKey)
        .join('circle')
        .attr('class', 'trn3-scatter')
        .attr('data-series', (point) => point.seriesKey)
        .attr('r', SCATTER_RADIUS)
        .attr('fill', (point) => seriesByKey.get(point.seriesKey)?.color ?? '#888')
        .attr('fill-opacity', SCATTER_OPACITY)
        .attr('pointer-events', 'none')
        .attr('cx', (point) => xScale(point.x))
        .attr('cy', (point) => yScale(point.y));
    };
    return {
      type: 'custom',
      key: `trn3-scatter-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [visibleScatter, seriesByKey, chartId]);

  const referenceLayer = useMemo<CustomLayerConfig>(() => {
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
      width: number,
    ) => {
      const vertical = (reference: Trn3ReferenceLine) => reference.axis === 'x';
      const rows = group
        .selectAll<SVGGElement, Trn3ReferenceLine>('g.trn3-reference')
        .data(shownReferences, (reference) => reference.key)
        .join((enter) => {
          const row = enter.append('g').attr('class', 'trn3-reference');
          row
            .append('line')
            .attr('stroke', 'var(--muted-foreground)')
            .attr('stroke-width', 1.25)
            .attr('stroke-dasharray', '2 4')
            .attr('pointer-events', 'none');
          row
            .append('text')
            .attr('fill', 'var(--muted-foreground)')
            .attr('font-size', px(CHART_TYPE.annotationSub))
            .attr('pointer-events', 'none');
          return row;
        });
      const [top, bottom] = [...yScale.range()].toSorted((a, b) => a - b);
      rows.attr('data-reference', (reference) => reference.key);
      rows
        .select('line')
        .attr('x1', (reference) => (vertical(reference) ? xScale(reference.value) : 0))
        .attr('x2', (reference) => (vertical(reference) ? xScale(reference.value) : width))
        .attr('y1', (reference) => (vertical(reference) ? top : yScale(reference.value)))
        .attr('y2', (reference) => (vertical(reference) ? bottom : yScale(reference.value)));
      const atStart = (reference: Trn3ReferenceLine) => reference.labelAnchor === 'start';
      rows
        .select('text')
        .attr('text-anchor', (reference) => (atStart(reference) ? 'start' : 'end'))
        .attr('x', (reference) => {
          if (vertical(reference)) {
            return atStart(reference) ? xScale(reference.value) + 4 : xScale(reference.value) - 4;
          }
          return atStart(reference) ? 4 : width - 4;
        })
        .attr('y', (reference) => (vertical(reference) ? top + 10 : yScale(reference.value) - 5))
        .text((reference) => reference.label);
      // Vertical lines carry their labels at the top; one that would run into another moves down.
      const placed: { left: number; right: number; row: number }[] = [];
      rows
        .filter(vertical)
        .select<SVGTextElement>('text')
        .attr('dy', function (reference) {
          const at = Number(this.getAttribute('x'));
          const length = this.getComputedTextLength?.() ?? 0;
          const left = (atStart(reference) ? at : at - length) - 2;
          const right = left + length + 4;
          let row = 0;
          while (
            placed.some((other) => other.row === row && left < other.right && other.left < right)
          )
            row += 1;
          placed.push({ left, right, row });
          return row * 13;
        });
    };
    return {
      type: 'custom',
      key: `trn3-references-${chartId}`,
      render: (group, ctx: RenderContext) =>
        draw(group, ctx.xScale as Scale, ctx.yScale as Scale, ctx.width),
      onZoom: (group, ctx) =>
        draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale, ctx.width),
    };
  }, [shownReferences, chartId]);

  // The text beside a mark. It names its series, as a reference line does, so hiding the mark
  // hides its label with it.
  const annotationLayer = useMemo<CustomLayerConfig>(() => {
    const shown = annotations.filter(
      ({ series: owners }) =>
        owners === undefined || visibleSeries.some((entry) => owners.includes(entry.key)),
    );
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      group
        .selectAll<SVGTextElement, Trn3Annotation>('text.trn3-annotation')
        .data(shown, (annotation) => annotation.key)
        .join('text')
        .attr('class', 'trn3-annotation')
        .attr('data-annotation', (annotation) => annotation.key)
        .attr('fill', (annotation) => annotation.color ?? 'var(--muted-foreground)')
        .attr('font-size', px(CHART_TYPE.annotationSub))
        .attr('pointer-events', 'none')
        .attr('text-anchor', (annotation) => annotation.anchor ?? 'end')
        .attr('dominant-baseline', 'middle')
        .attr('x', (annotation) =>
          annotation.anchor === 'start' ? xScale(annotation.x) + 6 : xScale(annotation.x) - 6,
        )
        .attr('y', (annotation) => yScale(annotation.y))
        .attr('stroke', 'var(--card)')
        .attr('stroke-width', 3)
        .attr('paint-order', 'stroke')
        .text((annotation) => annotation.text)
        .raise();
    };
    return {
      type: 'custom',
      key: `trn3-annotations-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [annotations, visibleSeries, chartId]);

  // The whiskers of the points that carry a spread, from the lowest to the highest value measured
  // there. They lie under the lines and the markers.
  const spreadLayer = useMemo<CustomLayerConfig>(() => {
    const spread = visiblePoints.filter((point) => point.spread !== undefined);
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      group
        .selectAll<SVGPathElement, Trn3Point>('path.trn3-spread')
        .data(spread, pointKey)
        .join('path')
        .attr('class', 'trn3-spread')
        .attr('data-series', (point) => point.seriesKey)
        .attr('fill', 'none')
        .attr('stroke', (point) => seriesByKey.get(point.seriesKey)?.color ?? '#888')
        .attr('stroke-width', 1.25)
        .attr('pointer-events', 'none')
        .attr('d', (point) => {
          const at = xScale(point.x);
          const [low, high] = point.spread!.map((value) => yScale(value));
          const cap = (level: number) => `M${at - SPREAD_CAP},${level}H${at + SPREAD_CAP}`;
          return `${cap(low)}${cap(high)}M${at},${low}V${high}`;
        });
    };
    return {
      type: 'custom',
      key: `trn3-spread-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [visiblePoints, seriesByKey, chartId]);

  const flagLayer = useMemo<CustomLayerConfig>(() => {
    const flagged = visiblePoints.filter((point) => point.flagged);
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      group
        .selectAll<SVGCircleElement, Trn3Point>('circle.trn3-flag')
        .data(flagged, (point) => `${point.seriesKey}-${point.x}`)
        .join('circle')
        .attr('class', 'trn3-flag')
        .attr('r', 7)
        .attr('fill', 'none')
        .attr('stroke', 'var(--foreground)')
        .attr('stroke-width', 1.5)
        .attr('pointer-events', 'none')
        .attr('cx', (point) => xScale(point.x))
        .attr('cy', (point) => yScale(point.y));
    };
    return {
      type: 'custom',
      key: `trn3-flags-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [visiblePoints, chartId]);

  const openKeys = useMemo(
    () => new Set(series.filter((entry) => entry.marker === 'open').map((entry) => entry.key)),
    [series],
  );
  // The rings of open-marker series. They sit under the point layer, so a filled dot of another
  // series at the same place shows inside the ring, and they mask the line that passes through.
  const openMarkerLayer = useMemo<CustomLayerConfig>(() => {
    const open = visiblePoints.filter((point) => openKeys.has(point.seriesKey));
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      group
        .selectAll<SVGCircleElement, Trn3Point>('circle.trn3-open-marker')
        .data(open, (point) => `${point.seriesKey}-${point.x}`)
        .join('circle')
        .attr('class', 'trn3-open-marker')
        .attr('r', OPEN_MARKER_RADIUS)
        .attr('fill', 'var(--card)')
        .attr('stroke', (point) => seriesByKey.get(point.seriesKey)?.color ?? '#888')
        .attr('stroke-width', 1.75)
        .attr('pointer-events', 'none')
        .attr('cx', (point) => xScale(point.x))
        .attr('cy', (point) => yScale(point.y));
    };
    return {
      type: 'custom',
      key: `trn3-open-markers-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [visiblePoints, openKeys, seriesByKey, chartId]);

  const unmarkedKeys = useMemo(
    () => new Set(series.filter((entry) => entry.marker === 'none').map((entry) => entry.key)),
    [series],
  );

  // The bands: filled from a series' line up to its `bandTo` values, with a thin upper edge.
  // They are kept as the first children of the plot, so they lie under every line and marker.
  const bandLayer = useMemo<CustomLayerConfig>(() => {
    const banded = visibleSeries
      .map((entry) => ({
        entry,
        points: entry.points
          .filter((point) => point.bandTo !== undefined)
          .toSorted((a, b) => a.x - b.x),
      }))
      .filter((band) => band.points.length > 1);
    type Band = (typeof banded)[number];
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      const area = d3
        .area<Trn3Point>()
        .x((point) => xScale(point.x))
        .y0((point) => yScale(point.y))
        .y1((point) => yScale(point.bandTo!))
        .curve(CURVES[curve]);
      const edge = d3
        .line<Trn3Point>()
        .x((point) => xScale(point.x))
        .y((point) => yScale(point.bandTo!))
        .curve(CURVES[curve]);
      const container = group
        .selectAll<SVGGElement, null>('g.trn3-bands')
        .data([null])
        .join((enter) =>
          enter
            .insert('g', ':first-child')
            .attr('class', 'trn3-bands')
            .attr('pointer-events', 'none'),
        );
      const rows = container
        .selectAll<SVGGElement, Band>('g.trn3-band')
        .data(banded, (band) => band.entry.key)
        .join((enter) => {
          const row = enter.append('g').attr('class', 'trn3-band');
          row.append('path').attr('class', 'trn3-band-fill').attr('stroke', 'none');
          row.append('path').attr('class', 'trn3-band-edge').attr('fill', 'none');
          return row;
        })
        .attr('data-band', (band) => band.entry.key);
      rows
        .select<SVGPathElement>('path.trn3-band-fill')
        .attr('fill', (band) => band.entry.color)
        .attr('fill-opacity', 0.26)
        .attr('d', (band) => area(band.points));
      rows
        .select<SVGPathElement>('path.trn3-band-edge')
        .attr('stroke', (band) => band.entry.color)
        .attr('stroke-width', 1)
        .attr('stroke-opacity', 0.8)
        .attr('d', (band) => edge(band.points));
    };
    return {
      type: 'custom',
      key: `trn3-bands-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [visibleSeries, curve, chartId]);

  // The motion of a series whose points were replaced. It is the last layer: the line and band
  // layers have written the new paths by then, and this one starts them again from the old values.
  const motionRef = useRef<Trn3MotionState>({
    drawn: new Map(),
    running: new Map(),
    scales: null,
    group: null,
    runs: 0,
  });
  useEffect(() => {
    const state = motionRef.current;
    return () => {
      for (const run of state.running.values()) run.timer.stop();
      state.running.clear();
    };
  }, []);
  const motionLayer = useMemo<CustomLayerConfig | null>(() => {
    if (!motion) return null;
    const next: Trn3MotionState['drawn'] = new Map(
      visibleSeries
        .filter((entry) => entry.line !== false && entry.points.length > 1)
        .map((entry) => [
          entry.key,
          { source: entry.points, sorted: entry.points.toSorted((a, b) => a.x - b.x) },
        ]),
    );
    const mark = (state: Trn3MotionState) =>
      state.group
        ?.attr('data-trn3-motion', state.running.size > 0 ? 'running' : 'idle')
        .attr('data-trn3-motion-runs', state.runs);
    const start = (
      state: Trn3MotionState,
      key: string,
      before: Trn3Point[],
      after: Trn3Point[],
    ) => {
      const from = trainium3MotionStart(before, after);
      const banded = after.some((point) => point.bandTo !== undefined);
      const run: Trn3Motion = {
        progress: 0,
        paint: () => {
          const { scales, group } = state;
          if (!scales || !group) return;
          // The last frame is the new points themselves, so it is the path the layers wrote.
          const frame = run.progress >= 1 ? after : trainium3MotionFrame(from, after, run.progress);
          const line = d3
            .line<Trn3Point>()
            .x((point) => scales.x(point.x))
            .y((point) => scales.y(point.y))
            .curve(CURVES[curve]);
          group
            .selectAll<SVGPathElement, unknown>('path.line-path')
            .filter(function () {
              return this.dataset.lineKey === key;
            })
            .attr('d', line(frame));
          if (!banded) return;
          const edges = frame.filter((_, index) => after[index].bandTo !== undefined);
          const band = group.selectAll<SVGGElement, unknown>('g.trn3-band').filter(function () {
            return this.dataset.band === key;
          });
          band.select('path.trn3-band-fill').attr(
            'd',
            d3
              .area<Trn3Point>()
              .x((point) => scales.x(point.x))
              .y0((point) => scales.y(point.y))
              .y1((point) => scales.y(point.bandTo!))
              .curve(CURVES[curve])(edges),
          );
          band.select('path.trn3-band-edge').attr(
            'd',
            d3
              .line<Trn3Point>()
              .x((point) => scales.x(point.x))
              .y((point) => scales.y(point.bandTo!))
              .curve(CURVES[curve])(edges),
          );
        },
        timer: d3.timer((elapsed) => {
          const share = Math.min(1, elapsed / TRAINIUM3_MOTION_MS);
          run.progress = d3.easeCubicInOut(share);
          run.paint();
          if (share < 1) return;
          run.timer.stop();
          if (state.running.get(key) === run) state.running.delete(key);
          mark(state);
        }),
      };
      state.running.get(key)?.timer.stop();
      state.running.set(key, run);
      // The first frame now, so the new paths are never on screen before they have moved.
      run.paint();
    };
    return {
      type: 'custom',
      key: `trn3-motion-${chartId}`,
      render: (group, ctx: RenderContext) => {
        const state = motionRef.current;
        state.group = group;
        state.scales = { x: ctx.xScale as Scale, y: ctx.yScale as Scale };
        const still =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let started = false;
        for (const [key, run] of state.running)
          if (!next.has(key)) {
            run.timer.stop();
            state.running.delete(key);
          }
        for (const [key, { source, sorted }] of next) {
          const before = state.drawn.get(key);
          if (before && before.source !== source && !still) {
            start(state, key, before.sorted, sorted);
            started = true;
          } else {
            // The same points drawn again (a resize, a theme change): a motion on its way goes
            // on from where it is, over the paths the layers have just rewritten.
            state.running.get(key)?.paint();
          }
        }
        state.drawn = next;
        if (started) state.runs += 1;
        mark(state);
      },
      onZoom: (_, ctx) => {
        const state = motionRef.current;
        state.scales = { x: ctx.newXScale as Scale, y: ctx.newYScale as Scale };
        for (const run of state.running.values()) run.paint();
      },
    };
  }, [motion, visibleSeries, curve, chartId]);

  // When a dash pattern carries meaning, or a series is a line with a band, every legend swatch
  // is a line sample, not a dot.
  const lineSwatches = series.some(
    (entry) => entry.dash !== undefined || entry.points.some((point) => point.bandTo !== undefined),
  );

  const pointLayer: LayerConfig<Trn3Point> = {
    type: 'point',
    key: `trn3-points-${chartId}`,
    data: drawnPoints,
    config: {
      getCx: () => 0,
      getCy: () => 0,
      getX: (point) => point.x,
      getY: (point) => point.y,
      // An open marker's own circle is an unpainted hover target over its ring, and so
      // is the circle of a series that draws no marker.
      getColor: (point) =>
        scatterPoints.has(point) ||
        openKeys.has(point.seriesKey) ||
        unmarkedKeys.has(point.seriesKey)
          ? 'transparent'
          : (seriesByKey.get(point.seriesKey)?.color ?? '#888'),
      getRadius: (point) => {
        if (scatterPoints.has(point)) return SCATTER_HIT_RADIUS;
        if (openKeys.has(point.seriesKey)) return OPEN_MARKER_RADIUS;
        if (unmarkedKeys.has(point.seriesKey)) return UNMARKED_HIT_RADIUS;
        return denseKeys.has(point.seriesKey) ? 1.75 : MARKER_RADIUS;
      },
      stroke: 'var(--card)',
      getStrokeWidth: (point) =>
        scatterPoints.has(point) ||
        denseKeys.has(point.seriesKey) ||
        openKeys.has(point.seriesKey) ||
        unmarkedKeys.has(point.seriesKey)
          ? 0
          : 1.5,
      keyFn: pointKey,
      maxPoints: Infinity,
    },
  };
  const layers: LayerConfig<Trn3Point>[] = [
    referenceLayer,
    bandLayer,
    scatterLayer,
    spreadLayer,
    {
      type: 'line',
      key: `trn3-line-${chartId}`,
      lines,
      config: {
        getColor: (key) => seriesByKey.get(key)?.color ?? '#888',
        getStrokeDasharray: (key) => seriesByKey.get(key)?.dash ?? 'none',
        strokeWidth: 2,
        curve: CURVES[curve],
      },
    },
    openMarkerLayer,
    pointLayer,
    flagLayer,
    annotationLayer,
    ...(motionLayer ? [motionLayer] : []),
  ];

  const chart = (
    <D3Chart<Trn3Point>
      chartId={chartId}
      caption={caption}
      footer={footer}
      displayIdentity={theme}
      data={visiblePoints}
      height={height}
      margin={PLOT_MARGIN}
      watermark="logo"
      grabCursor
      xScale={{ type: x.scale, domain: xDomain, nice: false }}
      yScale={{
        type: y.scale,
        domain: yDomain,
        nice: y.scale === 'linear' && y.domain === undefined,
      }}
      xAxis={{
        label: x.label,
        tickCount: 8,
        tickValues: xTickValues,
        tickFormat: (value) => x.tickFormat(Number(value)),
      }}
      yAxis={{
        label: y.label,
        tickCount: 6,
        tickValues: yTickValues,
        tickFormat: (value) => (y.tickFormat ?? formatTrainium3Tick)(Number(value)),
      }}
      layers={layers}
      zoom={{ enabled: true, resetEventName: `ubenchx_zoom_reset_${chartId}` }}
      tooltip={{
        rulerType: 'crosshair',
        getRulerX: (point, scale) => (scale as Scale)(point.x),
        getRulerY: (point, scale) => scale(point.y),
        // The tooltip belongs to the markers.
        attachToLayer: layers.indexOf(pointLayer),
        content: (point, isPinned) => {
          const entry = seriesByKey.get(point.seriesKey);
          if (!entry) return '';
          const card = chartHoverCard(
            { ...tooltip(point, entry), color: entry.color },
            { pinned: isPinned },
          );
          // Points of other series under this one cannot be reached by the pointer, so each
          // follows as a short card: its heading and its first value. The markers are read
          // where they are drawn, so the zoom level and the axis' rounding are accounted for.
          const circles = [
            ...document.querySelectorAll<SVGCircleElement>(`#${CSS.escape(chartId)} circle.point`),
          ];
          const frame = circles[0]?.ownerSVGElement?.getBoundingClientRect();
          const placed = circles
            .map((element) => {
              const box = element.getBoundingClientRect();
              return {
                point: (element as unknown as { __data__: Trn3Point }).__data__,
                x: box.left + box.width / 2,
                y: box.top + box.height / 2,
              };
            })
            // A marker that zoom moved out of the plot is clipped: it is not under anything.
            .filter((marker) => !frame || insideTrainium3Plot(marker, frame, PLOT_MARGIN));
          const self = placed.find((marker) => pointKey(marker.point) === pointKey(point));
          // A faint dot is covered as a marker is, so it is listed too. Each series is named
          // once: by its marker where that is under the pointer, else by its nearest dot.
          const under = (
            self
              ? coincidentTrainium3Points(self, placed, COINCIDENT_RADIUS, (other) =>
                  scatterPoints.has(other),
                )
              : []
          ).map((other) => {
            const owner = seriesByKey.get(other.seriesKey)!;
            const { title, subtitle, metrics } = tooltip(other, owner);
            return `<div data-coincident="${owner.key}" style="margin-top: 6px;">${chartHoverCard(
              { title, subtitle, color: owner.color, metrics: metrics.slice(0, 1) },
              { pinned: isPinned },
            )}</div>`;
          });
          return card + under.join('');
        },
      }}
      legendElement={
        legend ? (
          <ChartLegend
            variant="sidebar"
            disableActiveSort
            isLegendExpanded={legendExpanded}
            onExpandedChange={setLegendExpanded}
            legendItems={series.map((entry) => ({
              name: entry.key,
              label: entry.label,
              // The same label can stand under two headings; the heading tells them apart.
              accessibleLabel: trainium3LegendName(locale, entry.label, entry.section),
              section: entry.section,
              color: entry.color,
              lineDasharray: entry.dash ?? 'none',
              forceLineSwatch: lineSwatches,
              isActive: !hidden.has(entry.key),
              onClick: select,
            }))}
            onItemRemove={remove}
            onItemHover={onItemHover}
            onItemHoverEnd={onItemHoverEnd}
            keyIndicators={legendKey}
            reset={{
              id: `${chartId}-reset-filter`,
              disabled: hidden.size === 0,
              onClick: reset,
            }}
          />
        ) : undefined
      }
    />
  );

  return (
    <ChartSection
      chartId={chartId}
      analyticsPrefix="ubenchx"
      zoomResetEvent={`ubenchx_zoom_reset_${chartId}`}
      setIsLegendExpanded={setLegendExpanded}
      exportFileName={`InferenceX_${chartId}`}
      hideImageExport={view === 'table'}
      leadingControls={csv ? toggle : undefined}
      onExportCsv={
        csv
          ? () => {
              const table = csv();
              exportToCsv(`InferenceX_${chartId}`, table.headers, table.rows, table.notes);
              track('ubenchx_csv_exported', { test });
            }
          : undefined
      }
    >
      {view === 'table' && csv ? (
        <>
          <figcaption>{caption}</figcaption>
          <div className="mt-3">
            <UbenchxDataTable table={csv()} testId={`${chartId}-table`} />
          </div>
          {footer && <div data-slot="chart-footer">{footer}</div>}
        </>
      ) : (
        chart
      )}
    </ChartSection>
  );
}
