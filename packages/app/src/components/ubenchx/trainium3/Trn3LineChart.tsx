'use client';

import * as d3 from 'd3';
import { type ReactNode, useMemo, useState, useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';

import ChartLegend from '@/components/ui/chart-legend';
import { ChartSection } from '@/components/ui/chart-section';
import { track } from '@/lib/analytics/analytics';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, LayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import { isDarkTheme } from '@/lib/themes/themes';
import { cn } from '@/lib/shared/utils';
import { useResponsiveChartDimensions } from '@/hooks/useResponsiveChartDimensions';

import type { Trainium3Row } from './dataset';
import { coincidentTrainium3Points, insideTrainium3Plot } from './coincident';
import { stackTrainium3Labels } from './end-labels';
import { trainium3LegendName } from './legend-name';
import { trainium3LogAxis } from './log-axis';
import type { Trainium3Theme } from './palette';

export interface Trn3Point {
  x: number;
  y: number;
  seriesKey: string;
  /** A measurement that carries a caveat; drawn with a ring and explained in its tooltip. */
  flagged?: boolean;
  /** The upper edge of the series' band at this point: the band is filled from `y` up to it. */
  bandTo?: number;
  row: Trainium3Row;
}

/** A direct label at the right end of a series: its text, then a short line in its colour. */
export interface Trn3EndLabel {
  /** The y value the label sits above. */
  y: number;
  text: string;
  /** Drawn in place of `text` where `text` is wider than the series' panel. */
  short?: string;
}

/** A titled stretch of the x axis, for a chart that draws several conditions side by side. */
export interface Trn3Panel {
  key: string;
  title: string;
  from: number;
  to: number;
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
  /**
   * Series with the same group are one legend entry, that of the first of them, and are shown
   * and hidden together: one quantity drawn in each panel of the chart.
   */
  group?: string;
  endLabel?: Trn3EndLabel;
  points: readonly Trn3Point[];
}

export interface Trn3ReferenceLine {
  key: string;
  value: number;
  label: string;
  /** `y` (default): a horizontal line at a y value. `x`: a vertical line at an x value. */
  axis?: 'x' | 'y';
  /**
   * Which end of a horizontal line carries the label: `end` (default, the right) or `start`, for
   * a chart whose series reach the line at the right.
   */
  labelAnchor?: 'start' | 'end';
  /**
   * Drawn, and included in the y range, only while at least one of these series is visible;
   * always when omitted.
   */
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

const subscribeNoop = () => () => {};

/** `light` until hydrated, then the resolved theme; picks the palette column. */
export function useTrainium3Theme(): Trainium3Theme {
  const { resolvedTheme } = useTheme();
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  return hydrated && isDarkTheme(resolvedTheme) ? 'dark' : 'light';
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

const DENSE_SERIES_POINTS = 64;
const MARKER_RADIUS = 4;
const OPEN_MARKER_RADIUS = 6;
/** The unpainted hover target of a point whose series draws no marker. */
const UNMARKED_HIT_RADIUS = 4;
/** A direct label: the gap above its series, one line of labels, and its line in the series colour. */
const END_LABEL_GAP = 4;
const END_LABEL_LINE = 13;
const END_LABEL_SWATCH = 14;
/** The name a series has in the legend and in the set of hidden entries. */
const legendName = (entry: Trn3Series) => entry.group ?? entry.key;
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
  tooltip,
  caption,
  footer,
  csv,
  instructions,
  height = 440,
  curve = 'monotone',
  panels,
  legendKey,
  scrollable,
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
    tickValues?: readonly number[];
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
  tooltip: (point: Trn3Point, series: Trn3Series) => Trn3TooltipContent;
  caption: ReactNode;
  footer?: ReactNode;
  /** Builds the table behind the chart for the CSV export. */
  csv?: () => Trn3Csv;
  instructions?: string;
  height?: number;
  /** How a line joins its points: a smooth monotone curve, straight segments, or steps. */
  curve?: keyof typeof CURVES;
  /** Titled stretches of the x axis. Two or more are named inside the plot and set apart. */
  panels?: readonly Trn3Panel[];
  /** What the marks mean, under the legend's entries. */
  legendKey?: ReactNode;
  /**
   * The least width the plot is drawn at, and the hint shown when it scrolls. The plot scrolls
   * sideways wherever the chart has less room than that, at any screen size.
   */
  scrollable?: { minWidth: number; label: string };
}) {
  const locale = useLocale();
  const theme = useTrainium3Theme();
  // The room the chart has, measured outside the plot so that a plot held at its least width does
  // not count as room.
  const { dimensions: chartRoom, setContainerRef: setRoomRef } = useResponsiveChartDimensions();
  const scrolls =
    scrollable !== undefined && chartRoom.width > 0 && scrollable.minWidth > chartRoom.width;
  const [legendExpanded, setLegendExpanded] = useState(true);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());

  const seriesByKey = useMemo(() => new Map(series.map((entry) => [entry.key, entry])), [series]);
  const allPoints = useMemo(() => series.flatMap((entry) => entry.points), [series]);
  const visibleSeries = useMemo(
    () => series.filter((entry) => !hidden.has(legendName(entry))),
    [series, hidden],
  );
  const visiblePoints = useMemo(
    () => visibleSeries.flatMap((entry) => entry.points),
    [visibleSeries],
  );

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
      ...shownReferences.filter((r) => r.axis !== 'x').map((r) => r.value),
    ];
    const [min, max] = d3.extent(values);
    if (y.scale === 'log') return trainium3LogAxis(min ?? Number.NaN, max ?? Number.NaN);
    if (min === undefined || max === undefined) return { domain: [0, 1], ticks };
    return { domain: [Math.min(0, min), Math.max(y.max ?? 0, max * 1.08)], ticks };
  }, [visiblePoints, shownReferences, y.scale, y.max, y.domain, y.tickValues]);

  const denseKeys = useMemo(
    () =>
      new Set(
        series
          .filter((entry) => entry.points.length > DENSE_SERIES_POINTS)
          .map((entry) => entry.key),
      ),
    [series],
  );
  // Densely sampled series go first, so their markers sit underneath the others.
  const drawnPoints = useMemo(
    () => [
      ...visiblePoints.filter((point) => denseKeys.has(point.seriesKey)),
      ...visiblePoints.filter((point) => !denseKeys.has(point.seriesKey)),
    ],
    [visiblePoints, denseKeys],
  );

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
      const atStart = (reference: Trn3ReferenceLine) =>
        !vertical(reference) && reference.labelAnchor === 'start';
      rows
        .select('text')
        .attr('text-anchor', (reference) => (atStart(reference) ? 'start' : 'end'))
        .attr('x', (reference) => {
          if (vertical(reference)) return xScale(reference.value) - 4;
          return atStart(reference) ? 4 : width - 4;
        })
        .attr('y', (reference) => (vertical(reference) ? top + 10 : yScale(reference.value) - 5))
        .text((reference) => reference.label);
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

  // Two or more panels: a title at the top left of each, and a rule between neighbours.
  const panelLayer = useMemo<CustomLayerConfig>(() => {
    const titled = panels && panels.length > 1 ? panels : [];
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      const [top, bottom] = [...yScale.range()].toSorted((a, b) => a - b);
      const container = group
        .selectAll<SVGGElement, null>('g.trn3-panels')
        .data([null])
        .join('g')
        .attr('class', 'trn3-panels')
        .attr('pointer-events', 'none');
      const rows = container
        .selectAll<SVGGElement, Trn3Panel>('g.trn3-panel')
        .data(titled, (panel) => panel.key)
        .join((enter) => {
          const row = enter.append('g').attr('class', 'trn3-panel');
          row.append('line').attr('stroke', 'var(--border)').attr('stroke-width', 1);
          row
            .append('text')
            .attr('fill', 'var(--foreground)')
            .attr('font-size', px(CHART_TYPE.annotation))
            .attr('font-weight', 600)
            .attr('paint-order', 'stroke')
            .attr('stroke', 'var(--card)')
            .attr('stroke-width', 3)
            .attr('stroke-linejoin', 'round');
          return row;
        })
        .attr('data-panel', (panel) => panel.key);
      // The rule stands in the middle of the gap to the panel before; the first panel has none.
      const ruleX = (panel: Trn3Panel) => {
        const index = titled.indexOf(panel);
        return index > 0 ? xScale((titled[index - 1].to + panel.from) / 2) : null;
      };
      rows
        .select('line')
        .attr('visibility', (panel) => (ruleX(panel) === null ? 'hidden' : 'visible'))
        .attr('x1', (panel) => ruleX(panel) ?? 0)
        .attr('x2', (panel) => ruleX(panel) ?? 0)
        .attr('y1', top)
        .attr('y2', bottom);
      rows
        .select('text')
        .attr('x', (panel) => xScale(panel.from) + 6)
        .attr('y', top + 12)
        .text((panel) => panel.title);
    };
    return {
      type: 'custom',
      key: `trn3-panels-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [panels, chartId]);

  // The direct labels: right-aligned at the end of their series, above the place the series
  // names, and moved apart where two of one panel would overlap.
  const endLabelLayer = useMemo<CustomLayerConfig>(() => {
    const labelled = visibleSeries.filter(
      (entry) => entry.endLabel !== undefined && entry.points.length > 0,
    );
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: Scale,
      yScale: Scale,
    ) => {
      const container = group
        .selectAll<SVGGElement, null>('g.trn3-end-labels')
        .data([null])
        .join('g')
        .attr('class', 'trn3-end-labels')
        .attr('pointer-events', 'none');
      const rows = container
        .selectAll<SVGGElement, Trn3Series>('g.trn3-end-label')
        .data(labelled, (entry) => entry.key)
        .join((enter) => {
          const row = enter.append('g').attr('class', 'trn3-end-label');
          row
            .append('text')
            .attr('text-anchor', 'end')
            .attr('x', -(END_LABEL_SWATCH + 4))
            .attr('fill', 'var(--foreground)')
            .attr('font-size', px(CHART_TYPE.annotationSub))
            .attr('font-weight', 600)
            .attr('paint-order', 'stroke')
            .attr('stroke', 'var(--card)')
            .attr('stroke-width', 3)
            .attr('stroke-linejoin', 'round');
          row
            .append('line')
            .attr('x1', -END_LABEL_SWATCH)
            .attr('x2', 0)
            .attr('y1', -3.5)
            .attr('y2', -3.5)
            .attr('stroke-width', 3)
            .attr('stroke-linecap', 'round');
          return row;
        })
        .attr('data-end-label', (entry) => entry.key);
      rows.select('line').attr('stroke', (entry) => entry.color);
      const [plotLeft] = [...xScale.range()].toSorted((a, b) => a - b);
      // The labels of a panel end at one place, the end of its longest line, so they stack as one
      // column even when a run is a sample shorter than the others.
      const spans = new Map(
        labelled.map((entry) => {
          const [first, last] = d3.extent(entry.points, (point) => point.x) as [number, number];
          const panel = panels?.find(
            (candidate) => first >= candidate.from && last <= candidate.to,
          );
          return [entry.key, { last, panel }] as const;
        }),
      );
      const panelEnd = new Map<string, number>();
      for (const { last, panel } of spans.values())
        if (panel) panelEnd.set(panel.key, Math.max(panelEnd.get(panel.key) ?? last, last));
      const anchors: { key: string; right: number; y: number }[] = [];
      rows.each(function place(entry) {
        const label = entry.endLabel!;
        const { last, panel } = spans.get(entry.key)!;
        const right = xScale(panel ? panelEnd.get(panel.key)! : last) - 4;
        const room = right - (panel ? xScale(panel.from) : plotLeft) - END_LABEL_SWATCH - 12;
        const text = d3.select(this).select<SVGTextElement>('text').text(label.text);
        const node = text.node();
        // Where the browser measures text, a label wider than its panel gives way to its short form.
        const width =
          node && typeof node.getComputedTextLength === 'function'
            ? node.getComputedTextLength()
            : 0;
        if (label.short !== undefined && width > room) text.text(label.short);
        anchors.push({ key: entry.key, right, y: yScale(label.y) - END_LABEL_GAP });
      });
      const baselines = stackTrainium3Labels(anchors, END_LABEL_LINE, Math.min(...yScale.range()));
      const rightOf = new Map(anchors.map((anchor) => [anchor.key, anchor.right]));
      rows.attr(
        'transform',
        (entry) => `translate(${rightOf.get(entry.key)},${baselines.get(entry.key)})`,
      );
    };
    return {
      type: 'custom',
      key: `trn3-end-labels-${chartId}`,
      render: (group, ctx: RenderContext) => draw(group, ctx.xScale as Scale, ctx.yScale as Scale),
      onZoom: (group, ctx) => draw(group, ctx.newXScale as Scale, ctx.newYScale as Scale),
    };
  }, [visibleSeries, panels, chartId]);

  // When a dash pattern carries meaning, or a series is a line with a band, every legend swatch
  // is a line sample, not a dot.
  const lineSwatches = series.some(
    (entry) => entry.dash !== undefined || entry.points.some((point) => point.bandTo !== undefined),
  );
  // One legend entry per series, or per group of series: the first of a group stands for it.
  const legendSeries = useMemo(() => {
    const seen = new Set<string>();
    return series.filter((entry) => {
      const name = legendName(entry);
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }, [series]);

  /** Shows or hides a legend entry: a series, or every series of a group. */
  const toggleSeries = (name: string) => {
    const next = new Set(hidden);
    if (!next.delete(name)) next.add(name);
    setHidden(next);
    track('ubenchx_series_toggled', { test, series: name });
  };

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
        openKeys.has(point.seriesKey) || unmarkedKeys.has(point.seriesKey)
          ? 'transparent'
          : (seriesByKey.get(point.seriesKey)?.color ?? '#888'),
      getRadius: (point) => {
        if (openKeys.has(point.seriesKey)) return OPEN_MARKER_RADIUS;
        if (unmarkedKeys.has(point.seriesKey)) return UNMARKED_HIT_RADIUS;
        return denseKeys.has(point.seriesKey) ? 1.75 : MARKER_RADIUS;
      },
      stroke: 'var(--card)',
      getStrokeWidth: (point) =>
        denseKeys.has(point.seriesKey) ||
        openKeys.has(point.seriesKey) ||
        unmarkedKeys.has(point.seriesKey)
          ? 0
          : 1.5,
      keyFn: (point) => `${point.seriesKey}-${point.x}`,
      maxPoints: Infinity,
    },
  };
  const layers: LayerConfig<Trn3Point>[] = [
    referenceLayer,
    bandLayer,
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
    panelLayer,
    endLabelLayer,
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
      instructions={instructions}
      scrollablePlot={scrollable && { ...scrollable, enabled: scrolls }}
      xScale={{ type: x.scale, domain: xDomain, nice: false }}
      yScale={{
        type: y.scale,
        domain: yDomain,
        nice: y.scale === 'linear' && y.domain === undefined,
      }}
      xAxis={{
        label: x.label,
        tickCount: 8,
        tickValues: x.tickValues ? [...x.tickValues] : undefined,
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
          const self = placed.find(
            (marker) => marker.point.seriesKey === point.seriesKey && marker.point.x === point.x,
          );
          const under = (
            self ? coincidentTrainium3Points(self, placed, COINCIDENT_RADIUS) : []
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
        <ChartLegend
          variant="sidebar"
          disableActiveSort
          isLegendExpanded={legendExpanded}
          onExpandedChange={setLegendExpanded}
          legendItems={legendSeries.map((entry) => ({
            name: legendName(entry),
            label: entry.label,
            // The same label can stand under two headings; the heading tells them apart.
            accessibleLabel: trainium3LegendName(locale, entry.label, entry.section),
            section: entry.section,
            color: entry.color,
            lineDasharray: entry.dash ?? 'none',
            forceLineSwatch: lineSwatches,
            isActive: !hidden.has(legendName(entry)),
            onClick: toggleSeries,
          }))}
          onItemRemove={toggleSeries}
          keyIndicators={legendKey}
          reset={{
            id: `${chartId}-reset-filter`,
            disabled: hidden.size === 0,
            onClick: () => {
              setHidden(new Set());
              track('ubenchx_legend_filter_reset');
            },
          }}
        />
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
      {scrollable ? (
        // `contain` keeps the plot's least width from widening the chart's own box, so the room
        // measured here is the card's. While the plot scrolls, a sideways swipe on the drawing pans
        // the scroller: the drawing itself only asks the browser for vertical panning.
        <div
          ref={setRoomRef}
          data-testid={`${chartId}-room`}
          data-scrolls={scrolls}
          className={cn(
            '[contain:inline-size]',
            scrolls && '[&_[data-testid=d3-chart-svg]]:[touch-action:pan-x_pan-y]!',
          )}
        >
          {chart}
        </div>
      ) : (
        chart
      )}
    </ChartSection>
  );
}
