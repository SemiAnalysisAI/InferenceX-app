'use client';

import { type ReactNode, useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../UbenchxHub';
import type { Trainium3Cell, Trainium3Result } from '../trainium3/dataset';
import { Trn3Footer } from '../trainium3/Trn3Footer';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../trainium3/Trn3LineChart';
import { Trn3Select } from '../trainium3/Trn3Select';
import type { BlackwellTestSlug } from './tests';
import { BLACKWELL_BYTES_TICK_SPACING, blackwellKibTick, blackwellPowerOfTwoTicks } from './units';

const EN = {
  metric: 'Y-axis',
  xLabel: 'Bytes in flight per SM (KiB)',
  instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

/**
 * The page of a Blackwell view whose graph is drawn against bytes in flight per SM: the hub with
 * a Y-axis select (and the view's own selects after it), one line chart, and the source links.
 * The view supplies the series, the words and the tooltip.
 */
export function BytesInFlightView<TMetric extends string>({
  test,
  result,
  chartId,
  aria,
  metric,
  leadingControls,
  controls,
  chartKey,
  title,
  subtitle,
  yLabel,
  xScale,
  xTicks,
  xAxis,
  yAxis,
  curve,
  series,
  references,
  tooltip,
  legendKey,
  csv,
  csvNote,
}: {
  test: BlackwellTestSlug;
  result: Trainium3Result;
  /** The DOM id of the chart; `<chartId>-metric` is the id of the Y-axis select. */
  chartId: string;
  aria: string;
  metric: {
    value: TMetric;
    options: readonly { value: TMetric; label: string }[];
    tooltip: string;
    onChange: (value: TMetric) => void;
  };
  /** A select the Y-axis choice sits under, such as which sweep is drawn: before the Y-axis. */
  leadingControls?: ReactNode;
  /** The view's own selects, after the Y-axis select. */
  controls?: ReactNode;
  /** Changes whenever the axes change, so the zoom and the hidden series start over. */
  chartKey: string;
  title: string;
  subtitle: string;
  yLabel: string;
  /** Logarithmic unless `xTicks` are given, when it is linear; this sets it either way. */
  xScale?: 'log' | 'linear';
  /**
   * The ticks of the axis, such as every measured size. By default the axis is logarithmic and
   * ticked at the powers of two inside the range of the points.
   */
  xTicks?: readonly number[];
  /**
   * The label, tick format and tick spacing of the x axis, in place of "Bytes in flight per SM
   * (KiB)" with bare KiB numbers at the ticks, as in the repository's figures.
   */
  xAxis?: {
    label?: string;
    tickFormat?: (value: number) => string;
    minTickSpacing?: number;
    /** `gap` thins ticks that are not evenly spaced one by one; every nth is kept by default. */
    tickThinning?: 'nth' | 'gap';
  };
  /** The range and ticks of the y axis, in place of zero to the largest value. */
  yAxis?: {
    domain?: readonly [number, number];
    tickValues?: readonly number[];
    tickFormat?: (value: number) => string;
  };
  /** How a line joins its points; a smooth monotone curve by default. */
  curve?: 'monotone' | 'linear' | 'step';
  series: readonly Trn3Series[];
  references?: readonly Trn3ReferenceLine[];
  tooltip: (point: Trn3Point) => Trn3TooltipContent;
  /** What the marks mean (faint dots, whiskers), under the legend's entries. */
  legendKey?: ReactNode;
  /** The table behind the graph; the title and the source URLs are added as notes. */
  csv: () => { headers: string[]; rows: Trainium3Cell[][] };
  csvNote: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];

  const powerTicks = useMemo(() => {
    const sizes = series.flatMap((entry) =>
      [...entry.points, ...(entry.scatter ?? [])].map((point) => point.x),
    );
    return blackwellPowerOfTwoTicks(Math.min(...sizes), Math.max(...sizes));
  }, [series]);

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={aria}>
      <UbenchxHub
        hardware="blackwell"
        current={test}
        chartControls={
          <>
            {leadingControls}
            <Trn3Select
              id={`${chartId}-metric`}
              label={t.metric}
              tooltip={metric.tooltip}
              value={metric.value}
              options={metric.options}
              onChange={metric.onChange}
              test={test}
              control="metric"
            />
            {controls}
          </>
        }
      />

      <Trn3LineChart
        key={chartKey}
        chartId={chartId}
        test={test}
        series={series}
        x={{
          label: xAxis?.label ?? t.xLabel,
          scale: xScale ?? (xTicks ? 'linear' : 'log'),
          tickValues: xTicks ?? powerTicks,
          minTickSpacing: xAxis?.minTickSpacing ?? BLACKWELL_BYTES_TICK_SPACING,
          tickThinning: xAxis?.tickThinning,
          tickFormat: xAxis?.tickFormat ?? blackwellKibTick,
        }}
        y={{ label: yLabel, scale: 'linear', ...yAxis }}
        curve={curve}
        references={references}
        tooltip={tooltip}
        legendKey={legendKey}
        instructions={t.instructions}
        csv={() => ({
          ...csv(),
          notes: [csvNote, ...result.metadata.sources.map((source) => source.url)],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>{subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={result} set="blackwell" />}
      />
    </div>
  );
}
