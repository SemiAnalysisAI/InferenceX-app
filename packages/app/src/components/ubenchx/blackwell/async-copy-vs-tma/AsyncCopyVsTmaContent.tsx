'use client';

import { useMemo } from 'react';

import { useChartChoice } from '@/hooks/useChartChoice';
import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number, type Trainium3Row } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { BytesInFlightView } from '../BytesInFlightView';
import { BLACKWELL_LOAD_METRICS } from '../load';
import {
  BLACKWELL_LOAD_STRINGS,
  blackwellLatencyLine,
  blackwellLoadMetricOptions,
  blackwellLoadReferenceLines,
  blackwellSpreadLine,
  blackwellThroughputLines,
} from '../load-strings';
import { blackwellCount } from '../units';
import { ASYNC_COPY_VS_TMA_RESULT } from './result';
import {
  COMPARISON_INSTRUCTIONS,
  COMPARISON_PARAMETERS,
  comparisonChart,
  comparisonConfiguration,
  comparisonConfigurations,
  comparisonCsvTable,
  comparisonSeries,
  comparisonSizes,
  type ComparisonInstruction,
  type ComparisonSweep,
} from './view-model';

const TEST = 'async-copy-vs-tma';

/** `4`, or `1 to 4` for a parameter the benchmark sweeps. */
const span = (values: readonly number[]) =>
  values.length === 1 ? `${values[0]}` : `${Math.min(...values)} to ${Math.max(...values)}`;
const one = (values: readonly number[]) => values.length === 1 && values[0] === 1;

const EN = {
  aria: 'Blackwell async copy (LDGSTS) against TMA: throughput and latency by bytes in flight per SM',
  titles: {
    throughput_tbps: 'Async copy vs. TMA: throughput by bytes in flight',
    latency_ns: 'Async copy vs. TMA: latency by bytes in flight',
  },
  instructions: { ldgsts: 'LDGSTS', tma: 'TMA2D' },
  // The benchmark configuration: one phrase per parameter, for a sweep or for one configuration.
  ctas: (values: readonly number[]) => `${span(values)} ${one(values) ? 'CTA' : 'CTAs'} per SM`,
  threads: (values: readonly number[]) => `${span(values)} threads per CTA`,
  stages: (values: readonly number[]) =>
    `${span(values)} pipeline ${one(values) ? 'stage' : 'stages'}`,
  loads: (values: readonly number[]) => `${span(values)} B loads`,
  box: (widths: readonly number[], heights: readonly number[]) =>
    heights.length === 1
      ? `${span(widths)} × ${span(heights)} float32 box`
      : `boxes of ${span(widths)} × ${span(heights)} float32`,
  noPipeline: 'one load at a time, no pipeline',
  swept: (instruction: string, sweep: string) => `${instruction}: ${sweep}`,
  spread: 'Fastest to slowest',
  csvNote: (title: string) => `Blackwell ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;
type Strings = (typeof STRINGS)['en'];

/** A sweep, or the one configuration of a row, in words: `4 CTAs per SM, 256 threads per CTA, …`. */
function configuration(sweep: ComparisonSweep, t: Strings): string {
  const parts: string[] = [];
  if (sweep.ctas_per_sm) parts.push(t.ctas(sweep.ctas_per_sm));
  if (sweep.threads_per_cta) parts.push(t.threads(sweep.threads_per_cta));
  if (sweep.stages) parts.push(t.stages(sweep.stages));
  if (sweep.load_bytes) parts.push(t.loads(sweep.load_bytes));
  if (sweep.box_width && sweep.box_height) parts.push(t.box(sweep.box_width, sweep.box_height));
  return parts.join(', ');
}

/** The parameters a row names, each as the one value it has; a null column does not apply. */
function rowSweep(row: Trainium3Row): ComparisonSweep {
  return Object.fromEntries(
    COMPARISON_PARAMETERS.flatMap((parameter) => {
      const value = trainium3Number(row, parameter);
      return value === null ? [] : [[parameter, [value]]];
    }),
  );
}

const instructionOf = (seriesKey: string) => seriesKey.split('/')[1] as ComparisonInstruction;

export function AsyncCopyVsTmaContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const shared = BLACKWELL_LOAD_STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useChartChoice('u_metric', BLACKWELL_LOAD_METRICS);
  const chart = comparisonChart(metric);

  const series = useMemo<Trn3Series[]>(
    () =>
      comparisonSeries(ASYNC_COPY_VS_TMA_RESULT, metric).map((entry) => ({
        key: entry.key,
        label: t.instructions[entry.instruction],
        color: trainium3SeriesColor(COMPARISON_INSTRUCTIONS.indexOf(entry.instruction), theme),
        points: entry.points,
        scatter: entry.scatter,
      })),
    [metric, theme, t],
  );
  const sizes = useMemo(() => comparisonSizes(ASYNC_COPY_VS_TMA_RESULT, metric), [metric]);

  // Only the benchmark configuration: what each instruction's sweep covers.
  const subtitle = useMemo(() => {
    const sweeps = comparisonConfiguration(ASYNC_COPY_VS_TMA_RESULT, metric);
    return [
      ...COMPARISON_INSTRUCTIONS.map((instruction) =>
        t.swept(t.instructions[instruction], configuration(sweeps[instruction], t)),
      ),
      ...(chart === 'latency' ? [t.noPipeline] : []),
    ].join(' · ');
  }, [metric, chart, t]);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => ({
    title: shared.inFlight(formatBytes(point.x)),
    subtitle: t.swept(
      t.instructions[instructionOf(point.seriesKey)],
      configuration(rowSweep(point.row), t),
    ),
    metrics: [
      ...(chart === 'latency'
        ? [
            blackwellLatencyLine(point.row, shared),
            blackwellSpreadLine(point.row, t.spread, shared),
          ]
        : blackwellThroughputLines(point.row, shared)),
      {
        label: shared.measured,
        value: blackwellCount(comparisonConfigurations(ASYNC_COPY_VS_TMA_RESULT, metric, point)),
      },
    ],
  });

  return (
    <BytesInFlightView
      test={TEST}
      result={ASYNC_COPY_VS_TMA_RESULT}
      chartId="blackwell-async-copy-vs-tma"
      aria={t.aria}
      metric={{
        value: metric,
        options: blackwellLoadMetricOptions(shared),
        tooltip: shared.metricTooltip,
        onChange: setMetric,
      }}
      chartKey={metric}
      title={t.titles[metric]}
      subtitle={subtitle}
      yLabel={shared.yLabels[metric]}
      // As the repository's figures: a tick at every measured size, in KiB, and straight lines
      // from one envelope point to the next.
      xScale="log"
      xTicks={sizes}
      xAxis={{ tickThinning: 'power-of-two' }}
      curve="linear"
      series={series}
      references={blackwellLoadReferenceLines(ASYNC_COPY_VS_TMA_RESULT, chart, metric, shared)}
      tooltip={tooltip}
      csv={() => comparisonCsvTable(ASYNC_COPY_VS_TMA_RESULT, metric)}
      csvNote={t.csvNote(t.titles[metric])}
    />
  );
}
