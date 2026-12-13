'use client';

import { useMemo, useState } from 'react';

import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  useTrainium3Theme,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { BytesInFlightView } from '../BytesInFlightView';
import { blackwellCount, blackwellTbps } from '../units';
import { TMA_MULTICAST_RESULT } from './result';
import {
  MULTICAST_METRICS,
  MULTICAST_SHARINGS,
  multicastCsvTable,
  multicastReference,
  multicastSeries,
  multicastTicks,
  type MulticastMetric,
  type MulticastPoint,
} from './view-model';

const TEST = 'tma-multicast';

const EN = {
  aria: 'Blackwell TMA multicast chart: shared memory fill throughput and L2 traffic by bytes in flight per SM',
  metricTooltip:
    'Shared memory fill throughput is the bytes the TMA loads delivered to shared memory per second, over the whole GPU. L2 bytes read per shared memory byte is the L2 traffic those loads caused: 1 when every CTA reads its own copy, 0.5 when the two CTAs of a cluster share every read.',
  metrics: {
    smem_fill_tbps: 'Shared memory fill throughput (TB/s)',
    l2_bytes_per_smem_byte: 'L2 bytes read per shared memory byte',
  },
  titles: {
    smem_fill_tbps: 'TMA multicast: shared memory fill throughput',
    l2_bytes_per_smem_byte: 'TMA multicast: L2 bytes read per shared memory byte',
  },
  subtitle:
    'NVIDIA B200, all 148 SMs · 4 load warps per CTA · best box shape at each bytes in flight',
  yLabels: {
    smem_fill_tbps: 'Shared memory fill throughput (TB/s)',
    l2_bytes_per_smem_byte: 'L2 bytes read per shared memory byte',
  },
  sections: (size: number) => (size === 1 ? 'Cluster of 1 CTA' : `Cluster of ${size} CTAs`),
  sharings: {
    baseline: 'No sharing',
    explicit: 'Explicit multicast',
    implicit: 'Implicit multicast',
  },
  hbmReference: 'B200 HBM: 8 TB/s',
  inFlight: (size: string) => `${size} in flight per SM`,
  box: (width: number, height: number, tile: string) =>
    `${width} × ${height} box (${tile} per load)`,
  fill: 'Shared memory fill',
  l2: 'L2 bytes read per shared memory byte',
  shapes: 'Box shapes measured here',
  csvNote: (title: string) => `Blackwell ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function TmaMulticastContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<MulticastMetric>('smem_fill_tbps');

  const series = useMemo<Trn3Series[]>(
    () =>
      multicastSeries(TMA_MULTICAST_RESULT, metric).map((entry) => ({
        key: entry.key,
        label: t.sharings[entry.sharing],
        section: t.sections(entry.clusterSize),
        color: trainium3SeriesColor(MULTICAST_SHARINGS.indexOf(entry.sharing), theme),
        points: entry.points,
      })),
    [metric, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(() => {
    const reference = multicastReference(TMA_MULTICAST_RESULT, metric);
    // The lines cross the reference at the left and part at the right, where its label has room.
    return reference ? [{ ...reference, label: t.hbmReference }] : [];
  }, [metric, t]);

  const ticks = useMemo(() => multicastTicks(TMA_MULTICAST_RESULT), []);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const { row, shapes } = point as MulticastPoint;
    const number = (column: string) => trainium3Number(row, column)!;
    return {
      title: t.inFlight(formatBytes(point.x)),
      subtitle: t.box(number('box_width'), number('box_height'), formatBytes(number('tile_bytes'))),
      metrics: [
        { label: t.fill, value: `${blackwellTbps(number('smem_fill_tbps'))} TB/s` },
        { label: t.l2, value: number('l2_bytes_per_smem_byte').toFixed(2) },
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
      title={t.titles[metric]}
      subtitle={t.subtitle}
      yLabel={t.yLabels[metric]}
      xTicks={ticks}
      series={series}
      references={references}
      tooltip={tooltip}
      csv={() => multicastCsvTable(TMA_MULTICAST_RESULT)}
      csvNote={t.csvNote(t.titles[metric])}
    />
  );
}
