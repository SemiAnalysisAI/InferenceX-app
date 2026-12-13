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
  blackwellSpreadLine,
  blackwellThroughputLines,
} from '../load-strings';
import { blackwellCount } from '../units';
import { TMA_RESULT } from './result';
import { tmaChart, tmaCsvTable, tmaSeries } from './view-model';

const TEST = 'tma';

/** A palette slot per number of pipeline stages. */
const STAGE_SLOT: Record<number, number> = { 1: 0, 2: 1, 4: 2 };

const EN = {
  aria: 'Blackwell TMA chart: 2D tensor-map load throughput and latency by bytes in flight per SM',
  titles: {
    throughput_tbps: 'TMA throughput by pipeline stages',
    mbu_pct: 'TMA memory bandwidth utilization by pipeline stages',
    latency_ns: 'TMA latency of one load',
  },
  subtitles: {
    throughput:
      'NVIDIA B200, all 148 SMs · HBM to shared memory · 1 CTA per SM, 2D boxes 128 float32 wide',
    latency: 'NVIDIA B200, all 148 SMs · one load per CTA, no pipeline · 2D boxes 128 float32 wide',
  },
  stagesSection: 'Pipeline stages',
  stages: (count: number) => `${count} ${count === 1 ? 'stage' : 'stages'}`,
  latencySeries: 'TMA',
  box: (width: number, height: number, tile: string) => `${width} × ${height} box (${tile})`,
  cyclesPerLoad: 'SM cycles per TMA load',
  spread: 'Fastest to slowest CTA, one further launch',
  csvNote: (title: string) => `Blackwell TMA: ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function TmaContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const shared = BLACKWELL_LOAD_STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<BlackwellLoadMetric>('throughput_tbps');
  const chart = tmaChart(metric);

  const series = useMemo<Trn3Series[]>(
    () =>
      tmaSeries(TMA_RESULT, metric).map((entry) => ({
        key: entry.key,
        label: entry.stages === null ? t.latencySeries : t.stages(entry.stages),
        section: entry.stages === null ? undefined : t.stagesSection,
        color: trainium3SeriesColor(entry.stages === null ? 0 : STAGE_SLOT[entry.stages], theme),
        points: entry.points,
      })),
    [metric, theme, t],
  );

  const tooltip = ({ x, row }: Trn3Point): Trn3TooltipContent => {
    const number = (column: string) => trainium3Number(row, column)!;
    const box = t.box(number('box_width'), number('box_height'), formatBytes(number('tile_bytes')));
    return {
      title: shared.inFlight(formatBytes(x)),
      subtitle: chart === 'latency' ? box : `${box} · ${t.stages(number('stages'))}`,
      metrics:
        chart === 'latency'
          ? [blackwellLatencyLine(row, shared), blackwellSpreadLine(row, t.spread, shared)]
          : [
              ...blackwellThroughputLines(row, shared),
              { label: t.cyclesPerLoad, value: blackwellCount(number('cycles_per_tma')) },
            ],
    };
  };

  return (
    <BytesInFlightView
      test={TEST}
      result={TMA_RESULT}
      chartId="blackwell-tma"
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
      references={blackwellLoadReferenceLines(TMA_RESULT, chart, metric, shared)}
      tooltip={tooltip}
      csv={() => tmaCsvTable(TMA_RESULT, metric)}
      csvNote={t.csvNote(t.titles[metric])}
    />
  );
}
