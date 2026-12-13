'use client';

import { useMemo, useState } from 'react';

import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  useTrainium3Theme,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { BytesInFlightView } from '../BytesInFlightView';
import type { BlackwellLoadMetric } from '../load';
import {
  BLACKWELL_LOAD_STRINGS,
  blackwellLatencyLine,
  blackwellLoadMetricOptions,
  blackwellLoadReferenceLines,
  blackwellThroughputLines,
} from '../load-strings';
import { blackwellCount } from '../units';
import { ASYNC_COPY_VS_TMA_RESULT } from './result';
import {
  COMPARISON_INSTRUCTIONS,
  comparisonChart,
  comparisonCsvTable,
  comparisonSeries,
} from './view-model';

const TEST = 'async-copy-vs-tma';

const EN = {
  aria: 'Blackwell async copy (LDGSTS) against TMA: throughput and latency by bytes in flight per SM',
  titles: {
    throughput_tbps: 'Async copy (LDGSTS) vs. TMA throughput',
    mbu_pct: 'Async copy (LDGSTS) vs. TMA memory bandwidth utilization',
    latency_ns: 'Async copy (LDGSTS) vs. TMA latency of one load',
  },
  subtitles: {
    throughput:
      'NVIDIA B200, all 148 SMs · HBM to shared memory · best configuration of each at each bytes in flight',
    latency:
      'NVIDIA B200, all 148 SMs · one load, no pipeline · best configuration of each at each bytes in flight',
  },
  section: 'Load instruction',
  instructions: { ldgsts: 'Async copy (LDGSTS)', tma: 'TMA' },
  csvNote: (title: string) => `Blackwell ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function AsyncCopyVsTmaContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const shared = BLACKWELL_LOAD_STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<BlackwellLoadMetric>('throughput_tbps');
  const chart = comparisonChart(metric);

  const series = useMemo<Trn3Series[]>(
    () =>
      comparisonSeries(ASYNC_COPY_VS_TMA_RESULT, metric).map((entry) => ({
        key: entry.key,
        label: t.instructions[entry.instruction],
        section: t.section,
        color: trainium3SeriesColor(COMPARISON_INSTRUCTIONS.indexOf(entry.instruction), theme),
        points: entry.points,
      })),
    [metric, theme, t],
  );

  const tooltip = ({ x, row }: Trn3Point): Trn3TooltipContent => ({
    title: shared.inFlight(formatBytes(x)),
    // The configuration that reached the value, as the result names it.
    subtitle: String(row.configuration),
    metrics: [
      ...(chart === 'latency'
        ? [blackwellLatencyLine(row, shared)]
        : blackwellThroughputLines(row, shared)),
      {
        label: shared.measured,
        value: blackwellCount(trainium3Number(row, 'configurations')!),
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
      subtitle={t.subtitles[chart]}
      yLabel={shared.yLabels[metric]}
      series={series}
      references={blackwellLoadReferenceLines(ASYNC_COPY_VS_TMA_RESULT, chart, metric, shared)}
      tooltip={tooltip}
      csv={() => comparisonCsvTable(ASYNC_COPY_VS_TMA_RESULT, metric)}
      csvNote={t.csvNote(t.titles[metric])}
    />
  );
}
