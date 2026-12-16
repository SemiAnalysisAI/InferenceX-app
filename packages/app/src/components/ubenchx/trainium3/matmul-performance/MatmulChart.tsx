'use client';

import * as d3 from 'd3';
import { type ReactNode, useMemo, useState } from 'react';

import { UbenchxDataTable, useUbenchxChartView } from '@/components/ubenchx/chart-view';
import { useSeriesLegend } from '@/components/ubenchx/use-series-legend';
import ChartLegend from '@/components/ui/chart-legend';
import { ChartSection } from '@/components/ui/chart-section';
import { track } from '@/lib/analytics/analytics';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  formatTrainium3Tick,
  type Trn3Csv,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { useTrainium3Theme } from '../use-trainium3-theme';
import { trainium3LegendName } from '../legend-name';

/**
 * A dotted model or ceiling line. `value` draws a horizontal line across the plot; `points` draws
 * a line that varies with x, such as cycles = N + 393.
 */
export interface MatmulReference {
  key: string;
  label: string;
  value?: number;
  points?: readonly { x: number; y: number }[];
  /** Drawn only while one of these series is visible; always drawn when absent. */
  seriesKeys?: readonly string[];
  /** The end of a `points` line that carries its label (default start). */
  labelAt?: 'start' | 'end';
  /** Which side of the line its label sits on (default above). */
  labelSide?: 'above' | 'below';
}

type Scale = d3.ScaleContinuousNumeric<number, number>;
type Group = d3.Selection<SVGGElement, unknown, null, undefined>;

const LABEL_GAP = 8;
/** Pixels an x tick label needs before its neighbour starts. */
const MIN_TICK_SPACING = 44;

/**
 * The Trainium3 line chart with two additions this view needs: reference lines that follow a
 * model over x, and references that leave with the series they belong to, so hiding a mode also
 * drops its ceiling from the y range.
 */
export function MatmulChart({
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
}: {
  chartId: string;
  /** The Trainium3 test slug, for analytics. */
  test: string;
  series: readonly Trn3Series[];
  x: {
    label: string;
    scale: 'log' | 'linear';
    tickValues: readonly number[];
    tickFormat: (value: number) => string;
  };
  y: {
    label: string;
    /** `log2` is a log axis with ticks at powers of two, for cycle counts. */
    scale: 'log2' | 'linear';
    /** Upper bound of a linear axis when the data and references sit below it. */
    max?: number;
    tickFormat?: (value: number) => string;
  };
  references?: readonly MatmulReference[];
  tooltip: (point: Trn3Point, series: Trn3Series) => Trn3TooltipContent;
  caption: ReactNode;
  footer?: ReactNode;
  /** Builds the table behind the chart for the CSV export. */
  csv: () => Trn3Csv;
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
  const allPoints = useMemo(() => series.flatMap((entry) => entry.points), [series]);
  const visibleSeries = useMemo(
    () => series.filter((entry) => !hidden.has(entry.key)),
    [series, hidden],
  );
  const visiblePoints = useMemo(
    () => visibleSeries.flatMap((entry) => entry.points),
    [visibleSeries],
  );
  const visibleReferences = useMemo(
    () =>
      references.filter(
        (reference) =>
          reference.seriesKeys === undefined ||
          reference.seriesKeys.some((key) => seriesByKey.has(key) && !hidden.has(key)),
      ),
    [references, seriesByKey, hidden],
  );

  const lines = useMemo(() => {
    const result: Record<string, { x: number; y: number }[]> = {};
    for (const entry of visibleSeries)
      if (entry.points.length > 0)
        result[entry.key] = entry.points
          .map((point) => ({ x: point.x, y: point.y }))
          .toSorted((a, b) => a.x - b.x);
    return result;
  }, [visibleSeries]);

  // The x range covers every series, so hiding one does not move the others.
  const xDomain = useMemo<[number, number]>(() => {
    const [min, max] = d3.extent(allPoints, (point) => point.x);
    if (min === undefined || max === undefined) return [1, 10];
    // A margin on both sides keeps the first and last markers inside the plot.
    if (x.scale === 'log') {
      const pad = (max / min) ** 0.02;
      return [min / pad, max * pad];
    }
    const pad = (max - min) * 0.04;
    return [min - pad, max + pad];
  }, [allPoints, x.scale]);

  const yDomain = useMemo<[number, number]>(() => {
    const values = [
      ...visiblePoints.map((point) => point.y),
      ...visibleReferences.flatMap((reference) =>
        reference.points ? reference.points.map((point) => point.y) : [reference.value!],
      ),
    ];
    const [min, max] = d3.extent(values);
    if (min === undefined || max === undefined) return y.scale === 'linear' ? [0, 1] : [1, 10];
    if (y.scale === 'log2') return min === max ? [min / 2, max * 2] : [min / 1.5, max * 1.6];
    return [Math.min(0, min), Math.max(y.max ?? 0, max * 1.08)];
  }, [visiblePoints, visibleReferences, y.scale, y.max]);

  const yTickValues = useMemo(() => {
    if (y.scale !== 'log2') return undefined;
    const ticks: number[] = [];
    for (let e = Math.ceil(Math.log2(yDomain[0])); e <= Math.floor(Math.log2(yDomain[1])); e++)
      ticks.push(2 ** e);
    return ticks.length >= 2 ? ticks : undefined;
  }, [y.scale, yDomain]);

  const referenceLayer = useMemo<CustomLayerConfig>(() => {
    const draw = (group: Group, xScale: Scale, yScale: Scale, width: number) => {
      const path = d3
        .line<{ x: number; y: number }>()
        .x((point) => xScale(point.x))
        .y((point) => yScale(point.y));
      // A horizontal line is labelled at the right edge; a model line at the end its caller picks.
      const atEnd = (reference: MatmulReference) =>
        reference.points === undefined || reference.labelAt === 'end';
      const anchor = (reference: MatmulReference) => {
        if (!reference.points) return { x: width - 4, y: yScale(reference.value!) };
        const point = reference.points.at(atEnd(reference) ? -1 : 0)!;
        return { x: xScale(point.x) + (atEnd(reference) ? -LABEL_GAP : 4), y: yScale(point.y) };
      };
      const rows = group
        .selectAll<SVGGElement, MatmulReference>('g.trn3-reference')
        .data(visibleReferences, (reference) => reference.key)
        .join((enter) => {
          const row = enter.append('g').attr('class', 'trn3-reference');
          row
            .append('path')
            .attr('fill', 'none')
            .attr('stroke', 'var(--muted-foreground)')
            .attr('stroke-width', 1.25)
            .attr('stroke-dasharray', '2 4')
            .attr('pointer-events', 'none');
          // The card-coloured outline keeps a label readable where a line or a marker passes under it.
          row
            .append('text')
            .attr('fill', 'var(--muted-foreground)')
            .attr('stroke', 'var(--card)')
            .attr('stroke-width', 3)
            .attr('stroke-linejoin', 'round')
            .attr('paint-order', 'stroke')
            .attr('font-size', px(CHART_TYPE.annotationSub))
            .attr('pointer-events', 'none');
          return row;
        });
      rows.attr('data-reference', (reference) => reference.key);
      rows.select('path').attr('d', (reference) =>
        path(
          reference.points ?? [
            { x: xScale.invert(0), y: reference.value! },
            { x: xScale.invert(width), y: reference.value! },
          ],
        ),
      );
      rows
        .select('text')
        .attr('text-anchor', (reference) => (atEnd(reference) ? 'end' : 'start'))
        .attr('x', (reference) => anchor(reference).x)
        .attr(
          'y',
          (reference) =>
            anchor(reference).y +
            (reference.labelSide === 'below' ? LABEL_GAP + CHART_TYPE.annotationSub : -LABEL_GAP),
        )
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
  }, [visibleReferences, chartId]);

  const flagLayer = useMemo<CustomLayerConfig>(() => {
    const flagged = visiblePoints.filter((point) => point.flagged);
    const draw = (group: Group, xScale: Scale, yScale: Scale) => {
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

  return (
    <ChartSection
      chartId={chartId}
      analyticsPrefix="ubenchx"
      zoomResetEvent={`ubenchx_zoom_reset_${chartId}`}
      setIsLegendExpanded={setLegendExpanded}
      exportFileName={`InferenceX_${chartId}`}
      hideImageExport={view === 'table'}
      leadingControls={toggle}
      onExportCsv={() => {
        const table = csv();
        exportToCsv(`InferenceX_${chartId}`, table.headers, table.rows, table.notes);
        track('ubenchx_csv_exported', { test });
      }}
    >
      {view === 'table' ? (
        <>
          <figcaption>{caption}</figcaption>
          <div className="mt-3">
            <UbenchxDataTable table={csv()} testId={`${chartId}-table`} />
          </div>
          {footer && <div data-slot="chart-footer">{footer}</div>}
        </>
      ) : (
        <D3Chart<Trn3Point>
          chartId={chartId}
          caption={caption}
          footer={footer}
          displayIdentity={theme}
          data={visiblePoints}
          height={460}
          margin={{ top: 24, right: 20, bottom: 62, left: 78 }}
          watermark="logo"
          grabCursor
          xScale={{ type: x.scale, domain: xDomain, nice: false }}
          yScale={{
            type: y.scale === 'linear' ? 'linear' : 'log',
            domain: yDomain,
            nice: y.scale === 'linear',
          }}
          xAxis={{
            label: x.label,
            // On a narrow plot every other tick is dropped, so the labels do not run together.
            tickValues: (scale) => {
              const [start, end] = scale.range() as [number, number];
              const crowded = Math.abs(end - start) / x.tickValues.length < MIN_TICK_SPACING;
              return x.tickValues.filter((_, index) => !crowded || index % 2 === 0);
            },
            tickFormat: (value) => x.tickFormat(Number(value)),
          }}
          yAxis={{
            label: y.label,
            tickCount: 6,
            tickValues: yTickValues,
            tickFormat: (value) => (y.tickFormat ?? formatTrainium3Tick)(Number(value)),
          }}
          layers={[
            referenceLayer,
            {
              type: 'line',
              key: `trn3-line-${chartId}`,
              lines,
              config: {
                getColor: (key) => seriesByKey.get(key)?.color ?? '#888',
                getStrokeDasharray: (key) => seriesByKey.get(key)?.dash ?? 'none',
                strokeWidth: 2,
                // Straight segments: nothing is implied between two measured widths.
                curve: d3.curveLinear,
              },
            },
            {
              type: 'point',
              key: `trn3-points-${chartId}`,
              data: visiblePoints,
              config: {
                getCx: () => 0,
                getCy: () => 0,
                getX: (point) => point.x,
                getY: (point) => point.y,
                getColor: (point) => seriesByKey.get(point.seriesKey)?.color ?? '#888',
                getRadius: () => 4,
                stroke: 'var(--card)',
                getStrokeWidth: () => 1.5,
                keyFn: (point) => `${point.seriesKey}-${point.x}`,
                maxPoints: Infinity,
              },
            },
            flagLayer,
          ]}
          zoom={{ enabled: true, resetEventName: `ubenchx_zoom_reset_${chartId}` }}
          tooltip={{
            rulerType: 'crosshair',
            getRulerX: (point, scale) => (scale as Scale)(point.x),
            getRulerY: (point, scale) => scale(point.y),
            attachToLayer: 2,
            content: (point, isPinned) => {
              const entry = seriesByKey.get(point.seriesKey);
              if (!entry) return '';
              return chartHoverCard(
                { ...tooltip(point, entry), color: entry.color },
                { pinned: isPinned },
              );
            },
          }}
          legendElement={
            <ChartLegend
              variant="sidebar"
              disableActiveSort
              isLegendExpanded={legendExpanded}
              onExpandedChange={setLegendExpanded}
              legendItems={series.map((entry) => ({
                name: entry.key,
                label: entry.label,
                accessibleLabel: trainium3LegendName(locale, entry.label, entry.section),
                section: entry.section,
                color: entry.color,
                lineDasharray: entry.dash ?? 'none',
                forceLineSwatch: true,
                isActive: !hidden.has(entry.key),
                onClick: select,
              }))}
              onItemRemove={remove}
              onItemHover={onItemHover}
              onItemHoverEnd={onItemHoverEnd}
              reset={{
                id: `${chartId}-reset-filter`,
                disabled: hidden.size === 0,
                onClick: reset,
              }}
            />
          }
        />
      )}
    </ChartSection>
  );
}
