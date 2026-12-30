'use client';

import type * as d3 from 'd3';
import { type ReactNode, useMemo, useState } from 'react';

import { UbenchxDataTable, useUbenchxChartView } from '@/components/ubenchx/chart-view';
import { useSeriesLegend } from '@/components/ubenchx/use-series-legend';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import ChartLegend from '@/components/ui/chart-legend';
import { track } from '@/lib/analytics/analytics';
import { stackCrowdedXAxisNames } from '@/lib/d3-chart/axis-labels';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import type { HuaweiBandEntry } from '../huawei/HuaweiBandChart';
import { trainium3LegendName } from '../trainium3/legend-name';
import { type Trn3Csv, type Trn3TooltipContent } from '../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../trainium3/use-trainium3-theme';

export type RubinColumnBandScale = d3.ScaleBand<string>;
export type RubinColumnValueScale = d3.ScaleLinear<number, number>;
export type RubinColumnGroup = d3.Selection<SVGGElement, unknown, null, undefined>;
export type RubinColumnEntry = HuaweiBandEntry;

const MARGIN = { top: 26, right: 24, bottom: 56, left: 88 };
const HEIGHT = 480;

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
  ) => d3.Selection<any, T, any, any>;
  tooltip: (datum: T) => Trn3TooltipContent & { color: string };
  caption: ReactNode;
  footer?: ReactNode;
  csv?: () => Trn3Csv;
  legendKey?: ReactNode;
  instructions?: string;
  groupPadding?: number;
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
  // Every group stays on the axis when an entry is hidden, so the plot does not move.
  const allGroups = useMemo(
    () => view(new Set(entries.map((entry) => entry.key))).groups,
    [view, entries],
  );
  const { data } = useMemo(() => view(shown), [view, shown]);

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
        ),
    }),
    [draw, data, shown, chartId],
  );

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
            <div className="[&_.tick_text]:font-sans [&_.x-axis_.tick_text]:text-xs!">
              <D3Chart<T>
                chartId={chartId}
                caption={caption}
                footer={footer}
                displayIdentity={theme}
                data={data}
                height={HEIGHT}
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
