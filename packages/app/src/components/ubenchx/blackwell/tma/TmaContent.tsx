'use client';

import { useMemo } from 'react';

import { useChartChoice } from '@/hooks/useChartChoice';
import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { Trn3Select } from '../../trainium3/Trn3Select';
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
import { TMA_RESULT } from './result';
import {
  tmaChart,
  tmaConfiguration,
  TMA_CONNECTIONS,
  tmaConnections,
  tmaCsvTable,
  tmaSeries,
  tmaSizes,
  type TmaConfiguration,
} from './view-model';

const TEST = 'tma';
const CHART = 'blackwell-tma';

/** A palette slot per number of pipeline stages. The envelope and the latency line take the first. */
const STAGE_SLOT: Record<number, number> = { 1: 0, 2: 1, 4: 2 };

const EN = {
  aria: 'Blackwell TMA chart: 2D tensor-map load throughput and latency by bytes in flight per SM',
  titles: {
    envelope: 'TMA throughput by bytes in flight',
    stages: 'TMA throughput by pipeline stages',
    latency: 'TMA latency by bytes in flight',
  },
  /** The benchmark configuration every plotted point shares, and nothing else. */
  configuration: ({ ctas_per_sm, threads_per_cta, tile_width_float32 }: TmaConfiguration) =>
    `${ctas_per_sm} ${ctas_per_sm === 1 ? 'CTA' : 'CTAs'} per SM · ${threads_per_cta} threads per CTA · tiles ${tile_width_float32} float32 wide`,
  oneLoad: 'one load per CTA, no pipeline',
  connect: 'Connect points by',
  connectTooltip:
    'Every dot is one configuration of the sweep: a tile height and a number of pipeline stages. Max envelope joins the highest throughput at each bytes in flight and leaves the other configurations as faint dots. Pipeline stages joins the configurations with the same number of stages.',
  connections: { envelope: 'Max envelope', stages: 'Pipeline stages' },
  envelopeSeries: 'Max throughput',
  stagesSection: 'Pipeline stages',
  stages: (count: number) => `${count} ${count === 1 ? 'stage' : 'stages'}`,
  latencySeries: 'Median latency',
  tile: (width: number, height: number, bytes: string) => `${width} × ${height} tile (${bytes})`,
  cyclesPerLoad: 'SM cycles per TMA load',
  spread: 'Fastest to slowest CTA, one further launch',
  keyDots: 'Other configurations',
  keySpread: 'Fastest to slowest CTA',
  csvNote: (title: string) => `Blackwell TMA: ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

/** What a mark that is not a series means: the faint dots, or the whiskers. */
function MarkKey({ mark, label }: { mark: 'dots' | 'spread'; label: string }) {
  return (
    <div
      className="mt-2 flex items-center gap-2 text-3xs leading-tight text-muted-foreground"
      data-testid={`${CHART}-key`}
    >
      <svg width="24" height="12" viewBox="0 0 24 12" className="shrink-0" aria-hidden="true">
        {mark === 'dots' ? (
          <>
            <circle cx="6" cy="8" r="3" fill="currentColor" fillOpacity="0.4" />
            <circle cx="14" cy="4" r="3" fill="currentColor" fillOpacity="0.4" />
          </>
        ) : (
          <path d="M7,1H17M7,11H17M12,1V11" fill="none" stroke="currentColor" strokeWidth="1.25" />
        )}
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function TmaContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const shared = BLACKWELL_LOAD_STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useChartChoice('u_metric', BLACKWELL_LOAD_METRICS);
  const [connection, setConnection] = useChartChoice('u_connection', TMA_CONNECTIONS);
  const chart = tmaChart(metric);
  const connections = tmaConnections(metric);
  const drawn = chart === 'latency' ? 'latency' : connection;
  const title = t.titles[drawn];

  const configuration = tmaConfiguration(TMA_RESULT, chart);
  const subtitle =
    chart === 'latency'
      ? `${t.configuration(configuration)} · ${t.oneLoad}`
      : t.configuration(configuration);

  const series = useMemo<Trn3Series[]>(
    () =>
      tmaSeries(TMA_RESULT, metric, connection).map((entry) => {
        const staged = entry.stages !== null;
        const named = drawn === 'latency' ? t.latencySeries : t.envelopeSeries;
        return {
          key: entry.key,
          label: staged ? t.stages(entry.stages!) : named,
          section: staged ? t.stagesSection : undefined,
          color: trainium3SeriesColor(staged ? STAGE_SLOT[entry.stages!] : 0, theme),
          points: entry.points,
          scatter: entry.scatter,
        };
      }),
    [metric, connection, drawn, theme, t],
  );
  const sizes = useMemo(() => tmaSizes(TMA_RESULT, metric), [metric]);

  const tooltip = ({ x, row }: Trn3Point): Trn3TooltipContent => {
    const number = (column: string) => trainium3Number(row, column)!;
    const tile = t.tile(
      number('box_width'),
      number('box_height'),
      formatBytes(number('tile_bytes')),
    );
    return {
      title: shared.inFlight(formatBytes(x)),
      subtitle: chart === 'latency' ? tile : `${tile} · ${t.stages(number('stages'))}`,
      metrics:
        chart === 'latency'
          ? [blackwellLatencyLine(row, shared), blackwellSpreadLine(row, t.spread, shared)]
          : [
              ...blackwellThroughputLines(row, shared),
              { label: t.cyclesPerLoad, value: blackwellCount(number('cycles_per_tma')) },
            ],
    };
  };

  const legendKey = {
    envelope: <MarkKey mark="dots" label={t.keyDots} />,
    stages: undefined,
    latency: <MarkKey mark="spread" label={t.keySpread} />,
  }[drawn];

  return (
    <BytesInFlightView
      test={TEST}
      result={TMA_RESULT}
      chartId={CHART}
      aria={t.aria}
      chartSummary={[
        shared.metrics[metric],
        ...(connections.length > 0 ? [t.connections[connection]] : []),
      ]}
      metric={{
        value: metric,
        options: blackwellLoadMetricOptions(shared),
        tooltip: shared.metricTooltip,
        onChange: setMetric,
      }}
      controls={
        connections.length > 0 && (
          <Trn3Select
            id={`${CHART}-grouping`}
            label={t.connect}
            tooltip={t.connectTooltip}
            value={connection}
            options={connections.map((value) => ({ value, label: t.connections[value] }))}
            onChange={setConnection}
            test={TEST}
            control="grouping"
          />
        )
      }
      chartKey={drawn}
      title={title}
      subtitle={subtitle}
      yLabel={shared.yLabels[metric]}
      xScale="log"
      xTicks={sizes}
      // Each point is its own configuration: straight segments, as in the repository's figures.
      curve="linear"
      series={series}
      references={blackwellLoadReferenceLines(TMA_RESULT, chart, metric, shared)}
      tooltip={tooltip}
      legendKey={legendKey}
      csv={() => tmaCsvTable(TMA_RESULT, metric)}
      csvNote={t.csvNote(title)}
    />
  );
}
