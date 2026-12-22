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
import { BytesInFlightView } from '../BytesInFlightView';
import { blackwellCount, blackwellTbps } from '../units';
import { TMA_MULTICAST_RESULT } from './result';
import {
  MULTICAST_METRICS,
  multicastConfiguration,
  multicastCsvTable,
  multicastSeries,
  multicastTickLabel,
  multicastTicks,
  multicastYAxis,
  type MulticastConfiguration,
  type MulticastMetric,
  type MulticastPoint,
} from './view-model';

const TEST = 'tma-multicast';

/**
 * The figure's colours: red for the cluster of 1, and one blue for both lines of the cluster of
 * 2, which the dash tells apart.
 */
const CLUSTER_SLOTS: Record<number, number> = { 1: 7, 2: 0 };
/** Bare KiB ticks ("104") need this many pixels before the next one starts. */
const TICK_SPACING = 26;

const EN = {
  aria: 'Blackwell TMA multicast chart: SMEM fill throughput and L2 bytes per SMEM byte by bytes in flight per SM',
  metricTooltip:
    'SMEM fill throughput is the bytes the TMA loads delivered to shared memory (SMEM) per second, over the whole GPU. L2 bytes per SMEM byte is the L2 traffic those loads caused: 1 when every CTA reads its own copy, 0.5 when the two CTAs of a cluster share every read.',
  metrics: {
    smem_fill_tbps: 'SMEM fill throughput',
    l2_bytes_per_smem_byte: 'L2 bytes per SMEM byte',
  },
  title: 'TMA multicast: explicit vs. implicit',
  subtitle: (c: MulticastConfiguration) =>
    [
      `${c.ctas_per_sm} ${c.ctas_per_sm === 1 ? 'CTA' : 'CTAs'} per SM`,
      `${c.threads_per_cta} threads per CTA`,
      `${c.load_warps_per_cta} load warps per CTA`,
      `${c.tiles_in_flight_per_warp} ${c.tiles_in_flight_per_warp === 1 ? 'tile' : 'tiles'} in flight per warp`,
    ].join(' · '),
  xLabel: 'Bytes in flight per SM (KiB)',
  yLabels: {
    smem_fill_tbps: 'SMEM fill throughput (TB/s)',
    l2_bytes_per_smem_byte: 'L2 bytes per SMEM byte',
  },
  sections: (size: number) => (size === 1 ? 'Cluster of 1 CTA' : `Cluster of ${size} CTAs`),
  sharings: {
    baseline: 'Baseline',
    explicit: 'Explicit',
    implicit: 'Implicit',
  },
  seriesName: (section: string, sharing: string) => `${section}: ${sharing}`,
  inFlight: (size: string) => `${size} in flight per SM`,
  box: (width: number, height: number, tile: string) =>
    `${width} × ${height} box, ${tile} per tile`,
  shapes: 'Box shapes measured here',
  csvNote: (title: string) => `Blackwell ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function TmaMulticastContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useChartChoice('u_metric', MULTICAST_METRICS);

  const series = useMemo<Trn3Series[]>(
    () =>
      multicastSeries(TMA_MULTICAST_RESULT, metric).map((entry) => ({
        key: entry.key,
        label: t.sharings[entry.sharing],
        section: t.sections(entry.clusterSize),
        color: trainium3SeriesColor(CLUSTER_SLOTS[entry.clusterSize], theme),
        // Implicit lies on explicit wherever every request is merged: dashed, and with rings
        // around the dots of explicit, it can be seen there too.
        ...(entry.sharing === 'implicit' ? { dash: '6 4', marker: 'open' as const } : {}),
        points: entry.points,
      })),
    [metric, theme, t],
  );

  const ticks = useMemo(() => multicastTicks(TMA_MULTICAST_RESULT), []);
  const subtitle = useMemo(() => t.subtitle(multicastConfiguration(TMA_MULTICAST_RESULT)), [t]);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const { row, shapes, sharing, clusterSize } = point as MulticastPoint;
    const number = (column: string) => trainium3Number(row, column)!;
    const values: Record<MulticastMetric, string> = {
      smem_fill_tbps: `${blackwellTbps(number('smem_fill_tbps'))} TB/s`,
      l2_bytes_per_smem_byte: number('l2_bytes_per_smem_byte').toFixed(3),
    };
    // The value on the Y-axis first: a point under another one is listed with its first value.
    const order = [metric, ...MULTICAST_METRICS.filter((other) => other !== metric)];
    return {
      title: t.inFlight(formatBytes(point.x)),
      subtitle: [
        t.seriesName(t.sections(clusterSize), t.sharings[sharing]),
        t.box(number('box_width'), number('box_height'), formatBytes(number('tile_bytes'))),
      ].join(' · '),
      metrics: [
        ...order.map((key) => ({ label: t.metrics[key], value: values[key] })),
        { label: t.shapes, value: blackwellCount(shapes) },
      ],
    };
  };

  return (
    <BytesInFlightView
      test={TEST}
      result={TMA_MULTICAST_RESULT}
      chartId="blackwell-tma-multicast"
      aria={t.aria}
      metric={{
        value: metric,
        options: MULTICAST_METRICS.map((value) => ({ value, label: t.metrics[value] })),
        tooltip: t.metricTooltip,
        onChange: setMetric,
      }}
      chartKey={metric}
      title={t.title}
      subtitle={subtitle}
      yLabel={t.yLabels[metric]}
      xTicks={ticks}
      xAxis={{
        label: t.xLabel,
        tickFormat: multicastTickLabel,
        minTickSpacing: TICK_SPACING,
        // The sizes are not evenly spaced: only the ticks that would collide are left out.
        tickThinning: 'gap',
      }}
      yAxis={multicastYAxis(metric)}
      curve="linear"
      series={series}
      tooltip={tooltip}
      csv={() => multicastCsvTable(TMA_MULTICAST_RESULT)}
      csvNote={t.csvNote(t.title)}
    />
  );
}
