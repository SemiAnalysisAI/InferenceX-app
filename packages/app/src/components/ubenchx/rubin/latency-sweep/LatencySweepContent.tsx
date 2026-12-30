'use client';

import { useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  Trn3LineChart,
  type Trn3Annotation,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { UbenchxHub } from '../../UbenchxHub';
import {
  LATENCY_SWEEP_RESULT,
  latencySweepAt,
  latencySweepPlateau,
  type LatencySweepPlacement,
} from './result';

const TEST = 'latency-sweep';
const CHART = 'rubin-latency-sweep';

const cycles = (value: number) => `${value.toFixed(1)} cycles`;

/** A palette slot per placement. */
const SLOT: Record<LatencySweepPlacement, number> = { own: 0, other: 7, default: 4 };
/** The slot of the two cross-die gap marks, clear of every placement's colour. */
const GAP_SLOT = 6;
/** Where the HBM gap is drawn: inside the plateau, as the figure places it. */
const HBM_GAP_BYTES = 48 * 1024 ** 3;

const EN = {
  aria: 'Rubin pointer chase chart: latency per hop against list size, by where the list is placed',
  title: 'Pointer chase latency against list size',
  subtitle: (gpus: number, mhz: number) =>
    `VR NVL72 · one SM at a time · stable accessor SMs of ${gpus} GPUs · ${mhz} MHz SM clock`,
  xLabel: 'List size',
  yLabel: 'Latency per hop, mean (SM clock cycles)',
  placements: {
    own: "List in the SM's own locality domain",
    other: 'List in the other locality domain',
    default: 'Default cudaMalloc',
  },
  gapSection: 'Cross-die gap, at one list size',
  gaps: {
    hbm: (delta: string) => `HBM, +${delta}`,
    l2: (delta: string) => `L2, +${delta}`,
  },
  remote: 'Line only in the other die’s L2 (separate test)',
  references: {
    l1: (size: string) => `L1, ${size}`,
    l2: (size: string) => `L2, ${size}`,
    die: (size: string) => `One die’s L2, ${size}`,
  },
  tooltip: {
    list: (size: string) => `List of ${size}`,
    mean: 'Mean per hop',
    median: 'Median hop, mean over the runs',
    quartiles: 'p25 to p75',
    gapTitle: { hbm: 'Cross-die gap in HBM', l2: 'Cross-die gap in L2' },
    gapFrom: { hbm: 'HBM, own domain', l2: 'L2 hit, own die' },
    gapTo: { hbm: 'HBM, other domain', l2: 'Line only in the other die’s L2' },
    gapDelta: 'Difference',
    gapSummary: (size: string) =>
      `Both ends are means over the runs at a list of ${size}; the gap is the difference between them, not a measurement of its own.`,
    remote: (from: string, to: string) =>
      `One value from a test of its own, over lists of ${from} to ${to}: the first read of a line that an SM of its home die had just read. It is not part of the sweep.`,
  },
  csvNote: 'Rubin pointer chase latency against list size',
};

const ZH: typeof EN = {
  aria: 'Rubin 指针追踪图表：按链表放置位置，每跳延迟随链表大小的变化',
  title: '指针追踪延迟随链表大小的变化',
  subtitle: (gpus: number, mhz: number) =>
    `VR NVL72 · 每次仅运行一个 SM · ${gpus} 个 GPU 的常规 SM · SM 时钟 ${mhz} MHz`,
  xLabel: '链表大小',
  yLabel: '每跳延迟平均值（SM 时钟周期）',
  placements: {
    own: '链表位于该 SM 所属的局部性域',
    other: '链表位于另一个局部性域',
    default: '默认 cudaMalloc',
  },
  gapSection: '同一链表大小下的跨 die 差值',
  gaps: {
    hbm: (delta: string) => `HBM，+${delta}`,
    l2: (delta: string) => `L2，+${delta}`,
  },
  remote: '缓存行仅存在于另一个 die 的 L2（独立测试）',
  references: {
    l1: (size: string) => `L1，${size}`,
    l2: (size: string) => `L2，${size}`,
    die: (size: string) => `单个 die 的 L2，${size}`,
  },
  tooltip: {
    list: (size: string) => `${size} 链表`,
    mean: '每跳平均值',
    median: '每跳中位数（各次运行的平均）',
    quartiles: 'p25 至 p75',
    gapTitle: { hbm: 'HBM 的跨 die 差值', l2: 'L2 的跨 die 差值' },
    gapFrom: { hbm: 'HBM，所属域', l2: 'L2 命中，所属 die' },
    gapTo: { hbm: 'HBM，另一域', l2: '缓存行仅存在于另一个 die 的 L2' },
    gapDelta: '差值',
    gapSummary: (size: string) =>
      `两端均为 ${size} 链表下各次运行的平均值；该差值由两者相减得出，并非单独测量所得。`,
    remote: (from: string, to: string) =>
      `来自一项独立测试的单个值，链表大小为 ${from} 至 ${to}：由所属 die 的 SM 刚读过的缓存行被首次读取。该值不属于本次扫描。`,
  },
  csvNote: 'Rubin 指针追踪延迟随链表大小的变化',
};

const STRINGS = { en: EN, zh: ZH } as const;

/** Powers of 4 from 4 KiB, as the figure's ticks. */
function ticks(min: number, max: number): number[] {
  const values: number[] = [];
  for (let size = 4096; size <= max; size *= 4) if (size >= min) values.push(size);
  return values;
}

/** The Rubin Latency Sweep page. It draws the result the read-only API serves. */
export function LatencySweepContent() {
  const t = STRINGS[useLocale()];
  const theme = useTrainium3Theme();
  const { smClockMhz, gpus, l1Bytes, l2DieBytes, l2Bytes, latencySweep } = LATENCY_SWEEP_RESULT;
  const { remoteL2 } = latencySweep;
  const ns = (value: number) => `${((value * 1000) / smClockMhz).toFixed(0)} ns`;

  const series = useMemo<Trn3Series[]>(() => {
    const lines = latencySweep.series.map(({ placement, points }) => ({
      key: placement,
      label: t.placements[placement],
      color: trainium3SeriesColor(SLOT[placement], theme),
      marker: 'none' as const,
      points: points.map((point) => ({
        x: point.bytes,
        y: point.mean,
        seriesKey: placement,
        row: { ...point, placement },
      })),
    }));
    // Each cross-die mark is a two-point series at one list size: a vertical between the value
    // the SM sees on its own die and the one it sees across the dies, as the figure's arrow.
    const gap = (kind: 'hbm' | 'l2', bytes: number, from: number, to: number) => ({
      key: `gap-${kind}`,
      label: t.gaps[kind](cycles(to - from)),
      section: t.gapSection,
      color: trainium3SeriesColor(GAP_SLOT, theme),
      dash: '4 3',
      points: [from, to].map((value) => ({
        x: bytes,
        y: value,
        seriesKey: `gap-${kind}`,
        row: { bytes, mean: value, placement: `gap-${kind}`, from, to },
      })),
    });
    const gaps = [
      gap('hbm', HBM_GAP_BYTES, latencySweepPlateau('own').mean, latencySweepPlateau('other').mean),
      gap('l2', remoteL2.toBytes, latencySweepAt('own', remoteL2.toBytes).mean, remoteL2.cycles),
    ];
    const remote = {
      key: 'remote-l2',
      label: t.remote,
      color: trainium3SeriesColor(SLOT.other, theme),
      dash: '2 3',
      marker: 'none' as const,
      points: [remoteL2.fromBytes, remoteL2.toBytes].map((bytes) => ({
        x: bytes,
        y: remoteL2.cycles,
        seriesKey: 'remote-l2',
        row: { bytes, mean: remoteL2.cycles, placement: 'remote-l2' },
      })),
    };
    return [...lines, remote, ...gaps];
  }, [latencySweep, remoteL2, t, theme]);

  const references = useMemo<Trn3ReferenceLine[]>(
    () => [
      { key: 'l1', axis: 'x', value: l1Bytes, label: t.references.l1(formatBytes(l1Bytes)) },
      {
        key: 'l2-die',
        axis: 'x',
        value: l2DieBytes,
        label: t.references.die(formatBytes(l2DieBytes)),
      },
      {
        key: 'l2',
        axis: 'x',
        value: l2Bytes,
        // Right of its line, so it clears the one-die label an octave to its left.
        labelAnchor: 'start',
        label: t.references.l2(formatBytes(l2Bytes)),
      },
    ],
    [l1Bytes, l2DieBytes, l2Bytes, t],
  );

  // The gap in cycles beside each cross-die mark, as the figure writes it. The HBM label sits
  // above the default line rather than across it; the L2 one has the plot to itself.
  const annotations = useMemo<Trn3Annotation[]>(() => {
    const color = trainium3SeriesColor(GAP_SLOT, theme);
    const label = (from: number, to: number) => `+${cycles(to - from)}`;
    const own = latencySweepPlateau('own').mean;
    const other = latencySweepPlateau('other').mean;
    const l2Own = latencySweepAt('own', remoteL2.toBytes).mean;
    return [
      {
        key: 'gap-hbm',
        x: HBM_GAP_BYTES,
        y: (latencySweepPlateau('default').mean + other) / 2,
        text: label(own, other),
        color,
        series: ['gap-hbm'],
      },
      {
        key: 'gap-l2',
        x: remoteL2.toBytes,
        y: (l2Own + remoteL2.cycles) / 2,
        text: label(l2Own, remoteL2.cycles),
        anchor: 'start',
        color,
        series: ['gap-l2'],
      },
    ];
  }, [remoteL2, theme]);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const row = point.row as {
      placement: string;
      p25?: number;
      p75?: number;
      median?: number;
      from?: number;
      to?: number;
    };
    if (row.placement === 'remote-l2')
      return {
        title: t.remote,
        metrics: [{ label: t.tooltip.mean, value: `${cycles(point.y)} · ${ns(point.y)}` }],
        summary: t.tooltip.remote(formatBytes(remoteL2.fromBytes), formatBytes(remoteL2.toBytes)),
      };
    if (row.placement.startsWith('gap-')) {
      const kind = row.placement === 'gap-hbm' ? 'hbm' : 'l2';
      return {
        title: t.tooltip.gapTitle[kind],
        subtitle: t.tooltip.list(formatBytes(point.x)),
        metrics: [
          { label: t.tooltip.gapFrom[kind], value: cycles(row.from!) },
          { label: t.tooltip.gapTo[kind], value: cycles(row.to!) },
          { label: t.tooltip.gapDelta, value: `+${cycles(row.to! - row.from!)}` },
        ],
        summary: t.tooltip.gapSummary(formatBytes(point.x)),
      };
    }
    return {
      title: t.tooltip.list(formatBytes(point.x)),
      subtitle: t.placements[row.placement as LatencySweepPlacement],
      metrics: [
        { label: t.tooltip.mean, value: `${cycles(point.y)} · ${ns(point.y)}` },
        { label: t.tooltip.median, value: cycles(row.median!) },
        { label: t.tooltip.quartiles, value: `${cycles(row.p25!)} to ${cycles(row.p75!)}` },
      ],
    };
  };

  const sizes = latencySweep.series[0].points;
  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub hardware="rubin" current={TEST} />
      <Trn3LineChart
        chartId={CHART}
        test={TEST}
        series={series}
        x={{
          label: t.xLabel,
          scale: 'log',
          tickValues: ticks(sizes[0].bytes, sizes.at(-1)!.bytes),
          minTickSpacing: 52,
          tickFormat: formatBytes,
        }}
        y={{ label: t.yLabel, scale: 'linear', max: 1250 }}
        curve="linear"
        references={references}
        annotations={annotations}
        tooltip={tooltip}
        csv={() => ({
          headers: [
            'list_bytes',
            'placement',
            'mean_cycles',
            'p25_cycles',
            'p75_cycles',
            'median_cycles',
          ],
          rows: [
            ...latencySweep.series.flatMap(({ placement, points }) =>
              points.map((point) => [
                point.bytes,
                placement,
                point.mean,
                point.p25,
                point.p75,
                point.median,
              ]),
            ),
            [remoteL2.fromBytes, 'remote-l2', remoteL2.cycles, null, null, null],
          ],
          notes: [t.csvNote],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.title}
              <HeadingQualifier>{t.subtitle(gpus, smClockMhz)}</HeadingQualifier>
            </Heading>
          </div>
        }
      />
    </div>
  );
}
