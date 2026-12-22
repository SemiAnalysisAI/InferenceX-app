'use client';

import type * as d3 from 'd3';
import { type ReactNode, useMemo, useState } from 'react';

import { UbenchxDataTable, useUbenchxChartView } from '@/components/ubenchx/chart-view';
import { useSeriesLegend } from '@/components/ubenchx/use-series-legend';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import ChartLegend, { type LegendSwitchConfig } from '@/components/ui/chart-legend';
import { track } from '@/lib/analytics/analytics';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import type { ChartLayout } from '@/lib/d3-chart/types';
import { measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import { trainium3LegendName } from '../trainium3/legend-name';
import { spacedTrainium3Ticks } from '../trainium3/tick-spacing';
import { type Trn3Csv, type Trn3TooltipContent } from '../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../trainium3/use-trainium3-theme';

export type HuaweiBandScale = d3.ScaleBand<string>;
export type HuaweiValueScale = d3.ScaleLinear<number, number>;
export type HuaweiBandGroup = d3.Selection<SVGGElement, unknown, null, undefined>;

/** One legend entry: a thing the reader can hide, such as an accelerator or a series. */
export interface HuaweiBandEntry {
  key: string;
  label: string;
  /** The small legend heading the entry is listed under. */
  section?: string;
  color: string;
  /** A 24×12 swatch drawn instead of the dot, when the mark is not a dot. */
  swatch?: ReactNode;
}

/** What a chart draws for the entries that are shown. */
export interface HuaweiBandView<T> {
  /** The rows of the plot, top to bottom. */
  bands: readonly string[];
  /** The marks that answer to the pointer. */
  data: T[];
}

const BAND_LABEL_FONT = '12px sans-serif';
const MARGIN = { top: 26, right: 56, bottom: 56 };
const MIN_LEFT_MARGIN = 64;
/** The gap between the end of a row's name and the plot: the tick and its padding. */
const BAND_LABEL_GAP = 14;
/** How close the x axis label may come to either edge of the drawing. */
const AXIS_LABEL_EDGE = 2;
/** A drawing narrower than this (a phone) names its rows by their short labels. */
const NARROW_DRAWING = 480;
/** The hint above the plot: the size and the place of the line chart's zoom hint. */
const HINT_FONT_PX = 11;
const HINT_RISE = 7;

/** The CSS font of a drawn text, for measuring other texts set like it. */
function fontOf(text: SVGTextElement | null): string {
  if (!text) return BAND_LABEL_FONT;
  const style = getComputedStyle(text);
  return `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

/**
 * Keeps the x axis label inside the drawing. The chart centres it under the plot, which on a
 * phone is the narrow right part of the drawing: a label wider than that is moved to end at the
 * right edge, and one wider than the whole drawing gives way to the short label.
 */
function fitAxisLabel(layout: ChartLayout, label: string, shortLabel: string | undefined) {
  const text = layout.svg.select<SVGTextElement>('.x-axis-label');
  const node = text.node();
  if (!node) return;
  const total = layout.margin.left + layout.width + layout.margin.right;
  text.text(label);
  let width = node.getComputedTextLength();
  if (width > total - 2 * AXIS_LABEL_EDGE && shortLabel !== undefined) {
    text.text(shortLabel);
    width = node.getComputedTextLength();
  }
  const centre = layout.margin.left + layout.width / 2;
  const overflow = centre + width / 2 - (total - AXIS_LABEL_EDGE);
  text.attr('x', overflow > 0 ? centre - overflow : centre);
}

/**
 * A chart whose rows are named things (accelerators, configurations) and whose values run along
 * x: the frame the GEMM bars and the AICPU dot-and-whisker chart share. It is the Trainium3 line
 * chart's frame (caption, sidebar legend with toggles, key under the legend, tooltip card, CSV
 * and image export, source links) round a band axis, with the marks drawn by the caller.
 */
export function HuaweiBandChart<T>({
  chartId,
  test,
  entries,
  view,
  bandLabel,
  x,
  draw,
  tooltip,
  caption,
  footer,
  csv,
  legendKey,
  legendSwitches,
  instructions,
  hint = 'above',
  shortBandLabel,
  bandHeight = 44,
  bandPadding = 0.3,
  margin,
}: {
  chartId: string;
  /** The Huawei test slug, for analytics. */
  test: string;
  entries: readonly HuaweiBandEntry[];
  /** The rows and the hoverable marks, given the keys of the entries that are shown. */
  view: (shown: ReadonlySet<string>) => HuaweiBandView<T>;
  /** The text of a row's label on the y axis. */
  bandLabel?: (band: string) => string;
  /**
   * A shorter label for a row on a narrow drawing (a phone), so the plot keeps its width. The
   * row is still named by `bandLabel` for a screen reader.
   */
  shortBandLabel?: (band: string) => string;
  x: {
    label: string;
    /** The label of a drawing too narrow for `label`. */
    shortLabel?: string;
    /** The whole range of the axis: it does not move when an entry is hidden. */
    domain: readonly [number, number];
    tickValues?: readonly number[];
    /**
     * Pixels a tick label needs. When the given ticks are drawn closer than this, every second
     * (third, …) one is kept, so the labels do not run together on a narrow plot.
     */
    minTickSpacing?: number;
    tickFormat: (value: number) => string;
  };
  /**
   * Draws the marks into the plot and returns the elements that answer to the pointer, each
   * bound to its datum. Called again on every redraw, so it must join, not append.
   */
  draw: (
    group: HuaweiBandGroup,
    scales: { x: HuaweiValueScale; y: HuaweiBandScale; width: number; height: number },
    data: T[],
  ) => d3.Selection<any, T, any, any>;
  tooltip: (datum: T) => Trn3TooltipContent & { color: string };
  caption: ReactNode;
  footer?: ReactNode;
  /** Builds the table behind the chart for the CSV export. */
  csv?: () => Trn3Csv;
  /** What the marks mean, under the legend's entries. */
  legendKey?: ReactNode;
  legendSwitches?: LegendSwitchConfig[];
  instructions?: string;
  /**
   * Where the instructions stand. `above` (default): small and muted at the top right above the
   * plot, where the line chart has its hint, and under the plot when the plot is too narrow for
   * the line. `below`: under the plot, for a chart whose `draw` uses the room above it.
   */
  hint?: 'above' | 'below';
  /** Pixels per row. */
  bandHeight?: number;
  /** The share of a row left empty between its marks and the next row's. */
  bandPadding?: number;
  /** Room above the plot and to its right, for what `draw` puts there, in place of 26 and 56. */
  margin?: { top?: number; right?: number };
}) {
  const locale = useLocale();
  const theme = useTrainium3Theme();
  const [legendExpanded, setLegendExpanded] = useState(true);
  const { view: chartView, toggle } = useUbenchxChartView(chartId, test);
  const keys = useMemo(() => entries.map((entry) => entry.key), [entries]);
  const { hidden, select, remove, reset, onItemHover, onItemHoverEnd } = useSeriesLegend(
    keys,
    chartId,
    test,
  );

  const shown = useMemo(
    () => new Set(entries.filter((entry) => !hidden.has(entry.key)).map((entry) => entry.key)),
    [entries, hidden],
  );
  const { bands, data } = useMemo(() => view(shown), [view, shown]);
  // Every row the chart can show sets the margin, so hiding an entry does not move the plot.
  const allBands = useMemo(
    () => view(new Set(entries.map((entry) => entry.key))).bands,
    [view, entries],
  );
  const fullLabel = (band: string) => bandLabel?.(band) ?? band;
  const [narrow, setNarrow] = useState(false);
  const label = (band: string) =>
    narrow && shortBandLabel ? shortBandLabel(band) : fullLabel(band);
  const [left, setLeft] = useState(MIN_LEFT_MARGIN + 60);
  const [hintAbove, setHintAbove] = useState(hint === 'above');
  // Text can only be measured in the browser, so the margin, the row labels and the place of the
  // hint settle after the first draw.
  const measureLayer = useMemo<CustomLayerConfig>(
    () => ({
      type: 'custom',
      key: `huawei-band-measure-${chartId}`,
      render: (group, ctx: RenderContext) => {
        const { layout } = ctx;
        const isNarrow = layout.margin.left + layout.width + layout.margin.right < NARROW_DRAWING;
        if (isNarrow !== narrow) setNarrow(isNarrow);
        const font = fontOf(layout.yAxisGroup.select<SVGTextElement>('.tick text').node());
        const widest = Math.max(...allBands.map((band) => measureTextWidth(label(band), font)));
        const next = Math.max(MIN_LEFT_MARGIN, Math.ceil(widest) + BAND_LABEL_GAP);
        if (next !== left) setLeft(next);
        fitAxisLabel(layout, x.label, x.shortLabel);

        // The hint is part of the drawing only on screen: an exported image leaves it out.
        const text = group
          .selectAll<SVGTextElement, string>('text.huawei-band-hint')
          .data(instructions && hint === 'above' ? [instructions] : [])
          .join('text')
          .attr('class', 'huawei-band-hint no-export')
          .attr('data-testid', 'huawei-band-hint')
          .attr('text-anchor', 'end')
          .attr('font-size', HINT_FONT_PX)
          .attr('fill', 'var(--muted-foreground)')
          .attr('opacity', 0.8)
          .attr('pointer-events', 'none')
          .attr('x', ctx.width)
          .attr('y', -HINT_RISE)
          // A hidden text has no length, so it is shown while it is measured.
          .attr('display', null)
          .text((line) => line);
        const node = text.node();
        const fits = node !== null && node.getComputedTextLength() <= ctx.width;
        text.attr('display', fits ? null : 'none');
        if (fits !== hintAbove) setHintAbove(fits);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `label` follows the two label props
    [
      allBands,
      bandLabel,
      shortBandLabel,
      chartId,
      left,
      narrow,
      hint,
      hintAbove,
      instructions,
      x.label,
      x.shortLabel,
    ],
  );

  const markLayer = useMemo<CustomLayerConfig>(
    () => ({
      type: 'custom',
      key: `huawei-band-marks-${chartId}`,
      render: (group, ctx: RenderContext) =>
        draw(
          group,
          {
            x: ctx.xScale as HuaweiValueScale,
            y: ctx.yScale as HuaweiBandScale,
            width: ctx.width,
            height: ctx.height,
          },
          data,
        ),
    }),
    [draw, data, chartId],
  );

  const xTickValues = useMemo(() => {
    const { tickValues, minTickSpacing } = x;
    if (!tickValues) return undefined;
    if (minTickSpacing === undefined) return [...tickValues];
    return (scale: unknown) =>
      spacedTrainium3Ticks(
        tickValues,
        (value) => (scale as HuaweiValueScale)(value),
        minTickSpacing,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the two fields of `x` that matter
  }, [x.tickValues, x.minTickSpacing]);

  const top = margin?.top ?? MARGIN.top;
  const right = margin?.right ?? MARGIN.right;
  const height = bands.length * bandHeight + top + MARGIN.bottom;
  const layers = [markLayer, measureLayer];

  // The frame of `ChartSection`, without the zoom reset: the rows of a band axis do not zoom.
  return (
    <section>
      <figure className="relative min-w-0">
        <Card className="relative">
          <ChartButtons
            chartId={chartId}
            analyticsPrefix="ubenchx"
            hideZoomReset
            hideImageExport={chartView === 'table'}
            leadingControls={csv ? toggle : undefined}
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
            className="md:absolute md:right-6 md:top-6 md:z-10 md:mb-0"
          />
          {chartView === 'table' && csv ? (
            <>
              <figcaption>{caption}</figcaption>
              <div className="mt-3">
                <UbenchxDataTable table={csv()} testId={`${chartId}-table`} />
              </div>
              {footer && <div data-slot="chart-footer">{footer}</div>}
            </>
          ) : (
            // The row names share a row with 12px value labels, and use the page font.
            <div className="[&_.tick_text]:font-sans [&_.y-axis_.tick_text]:text-xs!">
              <D3Chart<T>
                chartId={chartId}
                caption={caption}
                footer={footer}
                displayIdentity={theme}
                data={data}
                height={height}
                margin={{ top, right, bottom: MARGIN.bottom, left }}
                watermark="logo"
                grabCursor={false}
                clipContent={false}
                // Under the plot only when the hint is not drawn above it.
                instructions={hintAbove ? '' : instructions}
                xScale={{ type: 'linear', domain: [x.domain[0], x.domain[1]], nice: false }}
                // The y range runs from the bottom up, so the first row is last in the domain.
                yScale={{ type: 'band', domain: bands.toReversed(), padding: bandPadding }}
                xAxis={{
                  label: x.label,
                  tickCount: 6,
                  tickValues: xTickValues,
                  tickFormat: (value) => x.tickFormat(Number(value)),
                }}
                yAxis={{
                  tickFormat: (value) => label(String(value)),
                  grid: false,
                  // A row keeps its full name for a screen reader when its label is the short one.
                  customize: (axis) =>
                    axis
                      .selectAll<SVGTextElement, string>('.tick text')
                      .attr('aria-label', (band) => fullLabel(band)),
                }}
                layers={layers}
                tooltip={{
                  rulerType: 'none',
                  attachToLayer: 0,
                  content: (datum, isPinned) =>
                    chartHoverCard(tooltip(datum), { pinned: isPinned }),
                }}
                legendElement={
                  <ChartLegend
                    variant="sidebar"
                    disableActiveSort
                    isLegendExpanded={legendExpanded}
                    onExpandedChange={setLegendExpanded}
                    legendItems={entries.map((entry) => ({
                      name: entry.key,
                      label: entry.label,
                      accessibleLabel: trainium3LegendName(locale, entry.label, entry.section),
                      section: entry.section,
                      color: entry.color,
                      swatch: entry.swatch,
                      isActive: !hidden.has(entry.key),
                      onClick: select,
                    }))}
                    onItemRemove={remove}
                    onItemHover={onItemHover}
                    onItemHoverEnd={onItemHoverEnd}
                    keyIndicators={legendKey}
                    switches={legendSwitches}
                    reset={{
                      id: `${chartId}-reset-filter`,
                      disabled: hidden.size === 0,
                      onClick: reset,
                    }}
                  />
                }
              />
            </div>
          )}
        </Card>
      </figure>
    </section>
  );
}
