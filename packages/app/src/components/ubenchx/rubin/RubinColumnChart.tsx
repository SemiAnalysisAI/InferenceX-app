'use client';

import type * as d3 from 'd3';
import { type ReactNode, useCallback, useMemo, useState } from 'react';

import { UbenchxChartFrame, type UbenchxCsv } from '@/components/ubenchx/chart-view';
import { useSeriesLegend } from '@/components/ubenchx/use-series-legend';
import ChartLegend from '@/components/ui/chart-legend';
import { stackCrowdedXAxisNames } from '@/lib/d3-chart/axis-labels';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { useLocale } from '@/lib/i18n/use-locale';

import type { HuaweiBandEntry } from '../huawei/HuaweiBandChart';
import { trainium3LegendName } from '../trainium3/legend-name';
import type { Trn3TooltipContent } from '../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../trainium3/use-trainium3-theme';

export type RubinColumnBandScale = d3.ScaleBand<string>;
export type RubinColumnValueScale = d3.ScaleLinear<number, number>;
export type RubinColumnGroup = d3.Selection<SVGGElement, unknown, null, undefined>;
export type RubinColumnEntry = HuaweiBandEntry;

// Leave room for the six-digit Y ticks and three-line format labels on a 320 px phone.
const MARGIN = { top: 26, right: 20, bottom: 56, left: 80 };
const columnHeight = (width: number) => Math.min(480, Math.max(320, Math.round(width * 0.88)));

/**
 * A chart of named groups along x (element formats) and values up y, with the marks drawn by the
 * caller: the Huawei band chart's frame (caption, sidebar legend with toggles, tooltip card, CSV
 * and image export) turned upright.
 */
export function RubinColumnChart<T>({
  chartId,
  test,
  entries,
  view,
  groupLabel,
  y,
  draw,
  tooltip,
  readout,
  caption,
  footer,
  csv,
  legendKey,
  instructions,
  groupPadding = 0.2,
}: {
  chartId: string;
  /** The Rubin test slug, for analytics. */
  test: string;
  entries: readonly RubinColumnEntry[];
  /** The groups along x, left to right, and the hoverable marks, given the shown entries. */
  view: (shown: ReadonlySet<string>) => { groups: readonly string[]; data: T[] };
  groupLabel: (group: string) => string;
  y: {
    label: string;
    domain: readonly [number, number];
    tickValues?: readonly number[];
    tickFormat: (value: number) => string;
  };
  /**
   * Draws the marks into the plot and returns the elements that answer to the pointer, each
   * bound to its datum. Called again on every redraw, so it must join, not append.
   */
  draw: (
    group: RubinColumnGroup,
    scales: { x: RubinColumnBandScale; y: RubinColumnValueScale; width: number; height: number },
    data: T[],
    shown: ReadonlySet<string>,
    reading?: T,
  ) => d3.Selection<any, T, any, any>;
  tooltip: (datum: T) => Trn3TooltipContent & { color: string };
  /** A compact measurement, with the same selection for pointer and keyboard inspection. */
  readout?: (
    datum: T,
    shown: ReadonlySet<string>,
    visible: readonly T[],
    inspect: (datum: T) => void,
  ) => ReactNode;
  caption: ReactNode;
  footer?: ReactNode;
  csv?: () => UbenchxCsv;
  legendKey?: ReactNode;
  instructions?: string;
  groupPadding?: number;
}) {
  const locale = useLocale();
  const theme = useTrainium3Theme();
  const [legendExpanded, setLegendExpanded] = useState(true);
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
  // Every group stays on the axis when an entry is hidden, so the plot does not move.
  const allGroups = useMemo(
    () => view(new Set(entries.map((entry) => entry.key))).groups,
    [view, entries],
  );
  const { data } = useMemo(() => view(shown), [view, shown]);

  const [inspected, setInspected] = useState<T | null>(null);
  const inspect = useCallback((datum: T) => setInspected(() => datum), []);
  // When an isolated series excludes the last tapped mark, start at the leftmost visible mark.
  const reading = inspected !== null && data.includes(inspected) ? inspected : data[0];

  const markLayer = useMemo<CustomLayerConfig>(
    () => ({
      type: 'custom',
      key: `rubin-column-marks-${chartId}`,
      render: (group, ctx: RenderContext) =>
        draw(
          group,
          {
            x: ctx.xScale as RubinColumnBandScale,
            y: ctx.yScale as RubinColumnValueScale,
            width: ctx.width,
            height: ctx.height,
          },
          data,
          shown,
          reading,
        ),
    }),
    [draw, data, shown, chartId, reading],
  );

  return (
    <UbenchxChartFrame
      chartId={chartId}
      test={test}
      caption={caption}
      footer={footer}
      csv={csv}
      zoom={false}
      setIsLegendExpanded={setLegendExpanded}
    >
      <div className="[&_.tick_text]:font-sans [&_.x-axis_.tick_text]:text-xs!">
        <D3Chart<T>
          chartId={chartId}
          caption={
            <>
              {caption}
              {reading !== undefined && readout?.(reading, shown, data, inspect)}
            </>
          }
          footer={footer}
          displayIdentity={theme}
          data={data}
          height={columnHeight}
          margin={MARGIN}
          watermark="logo"
          grabCursor={false}
          clipContent={false}
          instructions={instructions}
          xScale={{ type: 'band', domain: [...allGroups], padding: groupPadding }}
          yScale={{ type: 'linear', domain: [y.domain[0], y.domain[1]], nice: false }}
          xAxis={{
            tickFormat: (value) => groupLabel(String(value)),
            customize: stackCrowdedXAxisNames,
          }}
          yAxis={{
            label: y.label,
            tickValues: y.tickValues ? [...y.tickValues] : undefined,
            tickFormat: (value) => y.tickFormat(Number(value)),
          }}
          layers={[markLayer]}
          tooltip={{
            rulerType: 'none',
            attachToLayer: 0,
            onPointClick: readout ? inspect : undefined,
            content: (datum, isPinned) => chartHoverCard(tooltip(datum), { pinned: isPinned }),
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
              reset={{
                id: `${chartId}-reset-filter`,
                disabled: hidden.size === 0,
                onClick: reset,
              }}
            />
          }
        />
      </div>
    </UbenchxChartFrame>
  );
}
