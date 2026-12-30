'use client';

import { useEffect, useRef } from 'react';

import { ChartButtons } from '@/components/ui/lazy-chart-buttons';
import type { ChartLegendProps } from '@/components/ui/chart-legend';
import { D3Chart, type D3ChartHandle, type D3ChartProps } from '@/lib/d3-chart/D3Chart';
import { exportToCsv } from '@/lib/export/csv-export';

import { hardwareLabel } from '../compare/hardware';
import type { ComparisonModel } from '../compare/model';
import { ticksFor } from './scales';

const PREVIEW_DELAY_MS = 250;

export function OpxChart<T>({
  inspect,
  csv,
  setLegendExpanded,
  ...props
}: D3ChartProps<T> & {
  inspect?: { model: ComparisonModel; caseOf: (d: T) => number };
  csv: { headers: string[]; row: (d: T) => (string | number | boolean | null)[] };
  setLegendExpanded?: (expanded: boolean) => void;
}) {
  const { xScale, yScale, xAxis, yAxis, tooltip } = props;
  const chart = useRef<D3ChartHandle>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(previewTimer.current), []);
  const filename = `InferenceX_${props.chartId}`;
  // d3-axis sets font-family="sans-serif" on tick text; use the page font instead.
  return (
    <div className="[&_.tick_text]:font-sans">
      {props.data.length > 0 && (
        <ChartButtons
          chartId={props.chartId}
          analyticsPrefix="operatorx"
          hideZoomReset
          mobileVisible
          setIsLegendExpanded={setLegendExpanded}
          exportFileName={filename}
          onExportCsv={() => exportToCsv(filename, csv.headers, props.data.map(csv.row))}
        />
      )}
      <D3Chart<T>
        ref={chart}
        watermark="logo"
        instructions=""
        grabCursor={false}
        transitionDuration={200}
        {...props}
        tooltip={
          tooltip && inspect
            ? {
                ...tooltip,
                onHoverStart: (sel, d) => {
                  sel.attr('opacity', 0.8);
                  clearTimeout(previewTimer.current);
                  previewTimer.current = setTimeout(
                    () => inspect.model.preview(inspect.caseOf(d)),
                    PREVIEW_DELAY_MS,
                  );
                },
                onHoverEnd: (sel) => {
                  clearTimeout(previewTimer.current);
                  sel.attr('opacity', 1);
                },
                onPointClick: (d) => {
                  chart.current?.dismissTooltip(true);
                  inspect.model.inspect(inspect.caseOf(d));
                },
              }
            : tooltip
        }
        xAxis={{
          ...xAxis,
          tickValues: xAxis?.tickValues ?? (xScale && ticksFor(xScale).tickValues),
        }}
        yAxis={{
          ...yAxis,
          tickValues: yAxis?.tickValues ?? (yScale && ticksFor(yScale).tickValues),
        }}
      />
    </div>
  );
}

export function hardwareLegend(
  model: ComparisonModel,
  idScope: string,
  lineDasharray: string | undefined,
  keys = model.available,
): Pick<ChartLegendProps, 'legendItems' | 'onItemRemove' | 'reset'> {
  return {
    legendItems: keys.map((hw) => ({
      name: hw,
      hw,
      idScope,
      label: hardwareLabel(hw),
      color: model.colors[hw] ?? 'var(--muted-foreground)',
      lineDasharray,
      isActive: model.hardware.includes(hw),
      onClick: (key) => model.toggle(key, keys),
    })),
    onItemRemove: model.remove,
    reset: {
      id: 'operatorx-reset-filter',
      disabled: keys.every((hw) => model.hardware.includes(hw)),
      onClick: model.reset,
    },
  };
}
