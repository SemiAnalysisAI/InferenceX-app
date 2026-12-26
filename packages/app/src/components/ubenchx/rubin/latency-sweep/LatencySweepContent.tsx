'use client';

import { useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { UbenchxHub } from '../../UbenchxHub';
import { LATENCY_SWEEP_RESULT, type LatencySweepPlacement } from './result';

const TEST = 'latency-sweep';
const CHART = 'rubin-latency-sweep';

const cycles = (value: number) => `${value.toFixed(1)} cycles`;

/** A palette slot per placement, and the same one for a placement's line and its band. */
const SLOT: Record<LatencySweepPlacement, number> = { own: 0, other: 7, default: 4 };
/** Lists whose band the figure draws: the default list is a 50/50 mix, so its hops are bimodal. */
const BANDED: readonly LatencySweepPlacement[] = ['own', 'other'];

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
  bandSection: 'p25 to p75 of the hops',
  bands: { own: 'Own domain', other: 'Other domain', default: '' },
  remote: 'Line only in the other die’s L2 (separate test)',
  references: {
    l2: (size: string) => `L2, ${size}`,
    half: (size: string) => `One die’s L2 share, ${size} (inferred, not measured)`,
  },
  tooltip: {
    list: (size: string) => `List of ${size}`,
    mean: 'Mean per hop',
    median: 'Median hop, mean over the runs',
    quartiles: 'p25 to p75',
    band: 'The middle half of the hops at this list size: the median over the runs of each run’s p25 and p75. The median hop is averaged over the runs instead, so it can fall outside this band where the runs disagree.',
    remote: (from: string, to: string) =>
      `One value from a test of its own, over lists of ${from} to ${to}: the first read of a line that an SM of its home die had just read. It is not part of the sweep.`,
  },
  legendKey:
    'The bands are the middle half of the hops, not an error bar. The default list has no band: half its lines are in each domain, so its hops are bimodal and its mean falls between the two plateaus.',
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
  bandSection: '各跳的 p25 至 p75',
  bands: { own: '所属域', other: '另一域', default: '' },
  remote: '缓存行仅存在于另一个 die 的 L2（独立测试）',
  references: {
    l2: (size: string) => `L2，${size}`,
    half: (size: string) => `单个 die 的 L2 份额，${size}（推断值，未实测）`,
  },
  tooltip: {
    list: (size: string) => `${size} 链表`,
    mean: '每跳平均值',
    median: '每跳中位数（各次运行的平均）',
    quartiles: 'p25 至 p75',
    band: '该链表大小下居中一半的跳：各次运行 p25 与 p75 的中位数。每跳中位数则取各次运行的平均，因此各次运行差异较大时可能落在该区间之外。',
    remote: (from: string, to: string) =>
      `来自一项独立测试的单个值，链表大小为 ${from} 至 ${to}：由所属 die 的 SM 刚读过的缓存行被首次读取。该值不属于本次扫描。`,
  },
  legendKey:
    '色带表示居中一半的跳，不是误差棒。默认链表没有色带：其缓存行一半位于各自的域，各跳呈双峰分布，平均值落在两个平台之间。',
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
  const { smClockMhz, gpus, l2Bytes, latencySweep } = LATENCY_SWEEP_RESULT;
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
    // A band is a series of its own: it draws the fill from p25 up to p75 and nothing else.
    const bands = latencySweep.series
      .filter(({ placement }) => BANDED.includes(placement))
      .map(({ placement, points }) => ({
        key: `${placement}-band`,
        label: t.bands[placement],
        section: t.bandSection,
        color: trainium3SeriesColor(SLOT[placement], theme),
        line: false as const,
        marker: 'none' as const,
        points: points.map((point) => ({
          x: point.bytes,
          y: point.p25,
          bandTo: point.p75,
          seriesKey: `${placement}-band`,
          row: { ...point, placement },
        })),
      }));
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
    return [...lines, remote, ...bands];
  }, [latencySweep, remoteL2, t, theme]);

  const references = useMemo<Trn3ReferenceLine[]>(
    () => [
      {
        key: 'l2-half',
        axis: 'x',
        value: l2Bytes / 2,
        label: t.references.half(formatBytes(l2Bytes / 2)),
      },
      {
        key: 'l2',
        axis: 'x',
        value: l2Bytes,
        // Right of its line, so it clears the half-L2 label one octave to its left.
        labelAnchor: 'start',
        label: t.references.l2(formatBytes(l2Bytes)),
      },
    ],
    [l2Bytes, t],
  );

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const row = point.row as { placement: string; p25?: number; p75?: number; median?: number };
    if (row.placement === 'remote-l2')
      return {
        title: t.remote,
        metrics: [{ label: t.tooltip.mean, value: `${cycles(point.y)} · ${ns(point.y)}` }],
        summary: t.tooltip.remote(formatBytes(remoteL2.fromBytes), formatBytes(remoteL2.toBytes)),
      };
    const isBand = entry.key.endsWith('-band');
    return {
      title: t.tooltip.list(formatBytes(point.x)),
      subtitle: t.placements[row.placement as LatencySweepPlacement],
      metrics: isBand
        ? [{ label: t.tooltip.quartiles, value: `${cycles(row.p25!)} to ${cycles(row.p75!)}` }]
        : [
            { label: t.tooltip.mean, value: `${cycles(point.y)} · ${ns(point.y)}` },
            { label: t.tooltip.median, value: cycles(row.median!) },
            { label: t.tooltip.quartiles, value: `${cycles(row.p25!)} to ${cycles(row.p75!)}` },
          ],
      ...(isBand ? { summary: t.tooltip.band } : {}),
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
          tickFormat: formatBytes,
        }}
        y={{ label: t.yLabel, scale: 'linear', max: 1250 }}
        curve="linear"
        references={references}
        tooltip={tooltip}
        legendKey={t.legendKey}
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
