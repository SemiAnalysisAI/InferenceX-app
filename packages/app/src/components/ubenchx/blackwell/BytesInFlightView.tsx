'use client';

import { type ReactNode, useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../UbenchxHub';
import { formatBytes } from '../ubenchx-transform';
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
import { BLACKWELL_BYTES_TICK_SPACING, blackwellPowerOfTwoTicks } from './units';

const EN = {
  metric: 'Y-axis',
  xLabel: 'Bytes in flight per SM',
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
  controls,
  chartKey,
  title,
  subtitle,
  yLabel,
  xTicks,
  series,
  references,
  tooltip,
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
  /** The view's own selects, after the Y-axis select. */
  controls?: ReactNode;
  /** Changes whenever the axes change, so the zoom and the hidden series start over. */
  chartKey: string;
  title: string;
  subtitle: string;
  yLabel: string;
  /**
   * A linear axis with these ticks, for a sweep in even steps of bytes. By default the axis is
   * logarithmic and ticked at the powers of two inside the range of the points.
   */
  xTicks?: readonly number[];
  series: readonly Trn3Series[];
  references?: readonly Trn3ReferenceLine[];
  tooltip: (point: Trn3Point) => Trn3TooltipContent;
  /** The table behind the graph; the title and the source URLs are added as notes. */
  csv: () => { headers: string[]; rows: Trainium3Cell[][] };
  csvNote: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];

  const powerTicks = useMemo(() => {
    const sizes = series.flatMap((entry) => entry.points.map((point) => point.x));
    return blackwellPowerOfTwoTicks(Math.min(...sizes), Math.max(...sizes));
  }, [series]);

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={aria}>
      <UbenchxHub
        hardware="blackwell"
        current={test}
        chartControls={
          <>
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
          label: t.xLabel,
          scale: xTicks ? 'linear' : 'log',
          tickValues: xTicks ?? powerTicks,
          minTickSpacing: BLACKWELL_BYTES_TICK_SPACING,
          tickFormat: formatBytes,
        }}
        y={{ label: yLabel, scale: 'linear' }}
        references={references}
        tooltip={tooltip}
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
