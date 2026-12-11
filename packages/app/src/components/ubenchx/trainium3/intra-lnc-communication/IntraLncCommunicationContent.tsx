'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Row,
} from '../dataset';
import { trainium3SeriesColor, type Trainium3Theme } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import {
  INTRA_LNC_COMMUNICATION_RESULT,
  INTRA_LNC_COMMUNICATION_SUMMARY as SUMMARY,
  type IntraLncSpan,
} from './result';

const TEST = 'intra-lnc-communication';

/** The five figures of the article's section; each value is a chart id of the result. */
const COMPARISONS = [
  'sendrecv',
  'all-reduce',
  'shared-hbm',
  'tile-shape',
  'partition-bytes',
] as const;
type Comparison = (typeof COMPARISONS)[number];

const METRICS = ['latency_cycles', 'bandwidth_gbps'] as const;
type Metric = (typeof METRICS)[number];

type Method = 'sr_dma' | 'sr_gpsimd' | 'sr_add' | 'src_add' | 'shm_barrier' | 'local_copy';

/** A method keeps one palette slot in every comparison it appears in. */
const METHOD_SLOT: Record<Method, number> = {
  sr_dma: 0,
  sr_gpsimd: 1,
  sr_add: 2,
  src_add: 3,
  shm_barrier: 4,
  local_copy: 5,
};

/**
 * The second step of the local-copy hue (palette slot 5), for the larger of the two message
 * sizes of the tile-shape comparison: the step further from the card surface in each theme.
 */
const LOCAL_COPY_STRONG: Record<Trainium3Theme, string> = { light: '#003d09', dark: '#a6f0b0' };
const OTHER_SIZES_DASH = '6 4';

type SeriesName =
  | 'mainDma'
  | 'gpsimdDma'
  | 'unfused'
  | 'fused'
  | 'sharedHbm'
  | 'localCopy'
  | 'message512'
  | 'message2048'
  | 'aligned'
  | 'otherSizes';

interface DrawnSeries {
  /** Series key in the result's chart. */
  key: string;
  name: SeriesName;
  method: Method;
  strong?: true;
  dash?: string;
}

/** The series each comparison draws. The fp32 and shared-HBM tile-shape runs stay in tooltips. */
const DRAWN: Record<Comparison, readonly DrawnSeries[]> = {
  sendrecv: [
    { key: 'sr_dma_bf16', name: 'mainDma', method: 'sr_dma' },
    { key: 'sr_gpsimd_bf16', name: 'gpsimdDma', method: 'sr_gpsimd' },
  ],
  'all-reduce': [
    { key: 'sr_add_bf16', name: 'unfused', method: 'sr_add' },
    { key: 'src_add_bf16', name: 'fused', method: 'src_add' },
  ],
  'shared-hbm': [
    { key: 'shm_barrier_bf16', name: 'sharedHbm', method: 'shm_barrier' },
    { key: 'local_copy_bf16', name: 'localCopy', method: 'local_copy' },
  ],
  'tile-shape': [
    { key: 'local_copy_bf16_512', name: 'message512', method: 'local_copy' },
    { key: 'local_copy_bf16_2048', name: 'message2048', method: 'local_copy', strong: true },
  ],
  'partition-bytes': [
    { key: 'local_copy_bf16_p128_multiple_of_32_bytes', name: 'aligned', method: 'local_copy' },
    {
      key: 'local_copy_bf16_p128_other',
      name: 'otherSizes',
      method: 'local_copy',
      dash: OTHER_SIZES_DASH,
    },
  ],
};

/** Message sizes ticked on the three message-size charts: every other measured size, then the largest. */
const MESSAGE_TICKS = [512, 2048, 8192, 32768, 131072, 524288, 2097152, 14680064];
const PARTITION_TICKS = [0, 32, 64, 96, 128, 160, 192, 224, 256];
/** Where the tile-shape slowdown ends; an annotation of the upstream figure, not a measurement. */
const SLOWDOWN_ENDS_BYTES = 32;
const FILE_PREFIX = 'trn3_48xlarge_rev2_';

const cycles = (value: number) => Math.round(value).toLocaleString('en-US');
const nanoseconds = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 1 });
/** Three significant figures. */
const gbps = (value: number) =>
  value >= 100 ? value.toFixed(0) : String(Number(value.toPrecision(3)));
const signedPercent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
const times = (value: number) => `${value.toFixed(2)}×`;
/** A span's two ends, smaller magnitude first, as unsigned percentages. */
const percentSpan = ({ min, max }: IntraLncSpan): [string, string] => {
  const [low, high] = [Math.abs(min), Math.abs(max)].toSorted((a, b) => a - b);
  return [`${low.toFixed(1)}%`, `${high.toFixed(1)}%`];
};

const STRINGS = {
  en: {
    aria: 'Trainium3 intra-LNC communication chart: latency and bandwidth between the two NeuronCores of one logical NeuronCore',
    comparison: 'Comparison',
    comparisonTooltip:
      'The five intra-LNC figures of the Trainium3 article: three ways for the two NeuronCores of an LNC=2 logical NeuronCore to exchange a message, and two sweeps that isolate small writes to HBM.',
    comparisons: {
      sendrecv: 'sendrecv: main DMA vs GpSimd DMA',
      'all-reduce': 'All-reduce: sendrecv + add vs fused',
      'shared-hbm': 'All-gather: shared HBM vs local copy',
      'tile-shape': 'Local copy: tile shapes',
      'partition-bytes': 'Local copy: bytes per partition',
    },
    metric: 'Y-axis',
    metricTooltip:
      'Op latency is the time one operation takes in a back-to-back burst, in cycles of the 1.2 GHz NeuronCore clock. Bandwidth is the message bytes one NeuronCore receives per operation divided by that time.',
    metrics: {
      latency_cycles: 'Op latency (cycles)',
      bandwidth_gbps: 'Bandwidth (GB/s)',
    },
    titles: {
      sendrecv: 'Intra-LNC sendrecv: main DMA vs GpSimd DMA (Neuron SDK 2.33 build)',
      'all-reduce':
        'Intra-LNC 2-rank all-reduce: sendrecv + add vs sendrecv_compute (Neuron SDK 2.33 build)',
      'shared-hbm':
        'Intra-LNC 2-rank all-gather: shared HBM vs a local copy (Neuron SDK 2.33 build)',
      'tile-shape':
        'Local copy through HBM: the same message in different tile shapes (Neuron SDK 2.33 build)',
      'partition-bytes':
        'Local copy through HBM at 128 partitions, by bytes per partition (Neuron SDK 2.33 build)',
    },
    subtitles: {
      sendrecv:
        'trn3.48xlarge, Trainium3 silicon revision v2 · LNC=2, bf16, 128 partitions · torch-neuronx 2.14.0 container (Neuron SDK 2.33.0), NKI 0.7 · 2026-11-11',
      'all-reduce':
        'trn3.48xlarge, Trainium3 silicon revision v2 · LNC=2, bf16, 128 partitions · torch-neuronx 2.14.0 container (Neuron SDK 2.33.0), NKI 0.7 · 2026-11-11',
      'shared-hbm':
        'trn3.48xlarge, Trainium3 silicon revision v2 · LNC=2, bf16, 128 partitions · torch-neuronx 2.14.0 container (Neuron SDK 2.33.0), NKI 0.7 · 2026-11-11',
      'tile-shape':
        'trn3.48xlarge, Trainium3 silicon revision v2 · LNC=2, bf16, 1 to 128 partitions · torch-neuronx 2.14.0 container (Neuron SDK 2.33.0), NKI 0.7 · 2026-11-12',
      'partition-bytes':
        'trn3.48xlarge, Trainium3 silicon revision v2 · LNC=2, bf16, 128 partitions · torch-neuronx 2.14.0 container (Neuron SDK 2.33.0), NKI 0.7 · 2026-11-11 and 2026-11-12',
    },
    xLabels: {
      sendrecv: 'Message size per NeuronCore',
      'all-reduce': 'Message size per NeuronCore',
      'shared-hbm': 'Message size per NeuronCore',
      'tile-shape': 'Bytes per partition',
      'partition-bytes': 'Bytes per partition (128 partitions)',
    },
    yLabels: {
      latency_cycles: 'Op latency (cycles at 1.2 GHz)',
      bandwidth_gbps: 'Bandwidth per NeuronCore (GB/s)',
    },
    series: {
      mainDma: 'Main DMA',
      gpsimdDma: 'GpSimd DMA',
      unfused: 'sendrecv + add',
      fused: 'sendrecv_compute',
      sharedHbm: 'Shared HBM + core_barrier',
      localCopy: 'Local copy',
      message512: '512 B message',
      message2048: '2 KiB message',
      aligned: 'Multiple of 32 B',
      otherSizes: 'Other sizes',
    },
    legendPeak: (name: string, bandwidth: string, size: string) =>
      `${name}: ${bandwidth} GB/s @ ${size}`,
    perPartition: (size: string) => `${size}/partition`,
    methods: {
      sr_dma: 'nisa.sendrecv over the main DMA',
      sr_gpsimd: 'nisa.sendrecv over GpSimd’s internal DMA (gpsimd_dma)',
      sr_add: 'nisa.sendrecv, then a VectorE tensor_tensor add',
      src_add: 'nisa.sendrecv_compute (add fused into the DMA engine)',
      shm_barrier: 'Shared HBM with nisa.core_barrier',
      local_copy: 'Local copy through private HBM (no peer, no barrier)',
    },
    reference: '32 B per partition',
    messageTitle: (size: string) => `${size} message`,
    latency: (low: string, high: string) => `Op latency (range ${low}–${high})`,
    cyclesValue: (value: string) => `${value} cycles`,
    time: 'Time per operation',
    bandwidth: 'Bandwidth per NeuronCore',
    tile: (size: string) => `Tile: partitions × elements, ${size} per partition`,
    transfer: 'Transfer window',
    observations: (count: number, chips: string, runs: number) =>
      `Median of ${count} observations (2 NeuronCores × 3 profiled executions${runs > 1 ? ` × ${runs} runs` : ''}) on ${chips.includes(',') ? 'chips' : 'chip'} ${chips}.`,
    ratio: 'Main DMA latency ÷ GpSimd DMA latency',
    fusedVsUnfused: 'sendrecv_compute vs sendrecv + add',
    fp32: 'fp32 at this size (vs bf16)',
    barrier: 'Shared HBM vs local copy',
    sharedTwin: 'Shared HBM + core_barrier, same tile (vs local copy)',
    queueFamily: (family: string) =>
      `Timed from DMA queue family ${family}; the other points of this method are timed from Q1.`,
    source: (files: string) => `Source: ${files}`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definition:
        'The two physical NeuronCores that share one Trainium3 HBM stack run a single NKI kernel as one logical NeuronCore (LNC=2) and exchange a message 64 times back to back. Op latency is the median interval between consecutive completions, in cycles of the 1.2 GHz NeuronCore clock recorded in each profile (1.2 cycles per nanosecond). Bandwidth is the message bytes one NeuronCore receives per operation over that time.',
      sendrecv: (at512: string, at32k: string) =>
        `At 512 B the main DMA takes ${at512} as long as GpSimd’s internal DMA; at 32 KiB the two are level (${at32k}). gpsimd_dma accepts at most 512 B per partition of 16-bit data, which is 64 KiB at 128 partitions, so its line ends there. No point failed.`,
      'all-reduce': (small: [string, string], large: [string, string]) =>
        `The fused sendrecv_compute takes ${small[0]} to ${small[1]} less time than sendrecv followed by a VectorE add up to 32 KiB, and ${large[0]} to ${large[1]} more from 512 KiB to 8 MiB. sendrecv + add keeps three tiles in SBUF and stops at 8 MiB; the fused kernel keeps two and reaches 14 MiB.`,
      'shared-hbm': (
        band: [string, string],
        at512: string,
        at2k: string,
        at512k: string,
        large: [string, string],
      ) =>
        `From 8 KiB to 128 KiB the all-gather through shared HBM takes ${band[0]} to ${band[1]} longer than the same copies with no barrier and no peer; that is the article’s “10 to 20%” cost of the core barrier. Outside that range the public data differ: ${at512} at 512 B, ${at2k} at 2 KiB, ${at512k} at 512 KiB, and ${large[0]} to ${large[1]} less time than the local copy from 2 MiB to 14 MiB.`,
      'tile-shape': (drop512: string, drop2k: string) =>
        `One 512 B or 2 KiB message is copied to private HBM and back as tiles of 1 to 128 partitions. At 16 B per partition the latency is ${drop512} (512 B) and ${drop2k} (2 KiB) that at 32 B per partition; the dotted line marks 32 B and is an annotation, not a measurement. Ringed points (2 and 4 partitions) were timed from another DMA queue family than the rest and read higher than the points beside them.`,
      'partition-bytes': (aligned: [string, string], other: [string, string]) =>
        `At 128 partitions the copy takes ${aligned[0]} to ${aligned[1]} cycles when each partition holds a multiple of 32 B, and ${other[0]} to ${other[1]} cycles at every other size measured. No size that is not a multiple of 32 B was measured above 80 B per partition, and nothing between 128 and 256 B.`,
      caveat:
        'Each point is one run on one chip, except three points of the 128-partition chart that pool two runs on two chips. The runs are spread over chips 0 to 9 (each tooltip names its chips), so chip-to-chip differences are part of most comparisons. Output data are not checked on hardware.',
      article: (band: [string, string]) =>
        ` Where the public data and the article differ: the article’s “10 to 20%” core-barrier cost holds only from 8 KiB to 128 KiB (${band[0]} to ${band[1]} here).`,
    },
    methodology: {
      kernels:
        'At LNC=2 the two physical NeuronCores that share an HBM stack are presented as one logical NeuronCore and run the same NKI kernel; each core is a rank and the other core is its peer. Each rank loads a tile of P partitions by F elements into SBUF (bf16, P = 128 unless the chart varies it) and issues 64 identical operations back to back inside nl.no_reorder(). The message is the bytes of that tile.',
      methods:
        'sendrecv sends the tile to the peer and receives the peer’s tile, over the standard DMA or over GpSimd’s internal DMA (dma_engine=gpsimd_dma). The 2-rank all-reduce is either sendrecv followed by a VectorE tensor_tensor add, or sendrecv_compute, which adds in the DMA engine. The 2-rank all-gather through shared HBM copies the tile into the rank’s half of a shared_hbm tensor, waits at nisa.core_barrier, and copies the peer’s half back to SBUF; the local copy makes the same two copies into private HBM with no barrier and no peer.',
      timing: (transfer: [string, string], latency: [string, string]) =>
        `Time comes from the neuron-explorer profile on the device, not from the host; the 4th, 8th and 12th of 12 executions are profiled. An operation runs from the start of its first DMA packet to the end of its last (for sendrecv + add, to the end of the add; for gpsimd_dma, which makes no DMA packets, it is the GpSimd instruction), and that span is the transfer window. The first 8 operations are discarded. Op latency is the median interval between consecutive operation ends, so it includes the cross-core synchronization before each transfer: for sendrecv over the main DMA up to 32 KiB the transfer window is ${transfer[0]} to ${transfer[1]} cycles of a latency of ${latency[0]} to ${latency[1]} cycles.`,
      units:
        'Cycles are nanoseconds times the NeuronCore clock recorded in each profile, 1.2 GHz. Bandwidth counts the message bytes one NeuronCore receives per operation, with 1 GB = 10⁹ bytes; both directions together move twice that. The shared-HBM and local-copy kernels move each message twice (SBUF to HBM, then HBM to SBUF) and still count it once. Message sizes are binary (KiB, MiB).',
      statistics:
        'Every point is the median over both physical NeuronCores and the three profiled executions of one run on one chip: 6 observations, or 12 where the 128-partition chart pools two runs. The runs are spread over chips 0 to 9 of a trn3.48xlarge, one chip per run: the two lines of a chart ran on different chips at every size they share, except the sendrecv pair, which shares a chip at each size. Chip-to-chip differences are therefore part of most comparisons. Each chart pools the result files its article figure used, so one configuration, such as the local copy of 512 B at 128 partitions, reads slightly differently in three charts.',
      overlap:
        'For the two kernels that go through HBM, the transfer window is longer than the op latency in most runs: consecutive operations overlap, so the value is the steady-state time per operation, not the time of one isolated call.',
      notDrawn: (unfused: [string, string], fused: [string, string]) =>
        `Measured but not drawn: fp32 runs of the two all-reduce kernels up to 4 MiB, whose latency differs from bf16 by ${unfused[0]} to ${unfused[1]} (sendrecv + add) and ${fused[0]} to ${fused[1]} (sendrecv_compute), and shared-HBM runs of seven tile shapes. Both appear in the tooltips of their bf16 and local-copy twins and in the CSV export.`,
      limits:
        'Output data are not checked on hardware: the runs pass --ignore-exec-errors to the profiler, and results were checked only in NKI’s CPU simulator at 32 KiB. The software is the Neuron SDK 2.33 container (torch-neuronx 2.14.0) with NKI 0.7; the exact driver, runtime and compiler builds and the node were not recorded. The article attributes the latency dip near 8 KiB to HBM burst writes and the shared-HBM overhead to the core barrier; these files record latency, not its cause.',
    },
    csvNote: (comparison: string) => `Trainium3 intra-LNC communication, ${comparison}`,
  },
  zh: {
    aria: 'Trainium3 LNC 内通信图表：同一逻辑 NeuronCore 的两个 NeuronCore 之间的延迟与带宽',
    comparison: '对比项',
    comparisonTooltip:
      'Trainium3 文章中关于 LNC 内通信的五张图：LNC=2 逻辑 NeuronCore 的两个 NeuronCore 交换消息的三种方式，以及两组专门考察 HBM 小块写入的扫描。',
    comparisons: {
      sendrecv: 'sendrecv：主 DMA 与 GpSimd DMA',
      'all-reduce': 'All-reduce：sendrecv + add 与融合实现',
      'shared-hbm': 'All-gather：共享 HBM 与本地拷贝',
      'tile-shape': '本地拷贝：不同 tile 形状',
      'partition-bytes': '本地拷贝：每个 partition 的字节数',
    },
    metric: 'Y 轴',
    metricTooltip:
      '操作延迟指连续发出一组操作时单次操作所用的时间，以 1.2 GHz NeuronCore 时钟的周期数表示。带宽等于单个 NeuronCore 每次操作收到的消息字节数除以该时间。',
    metrics: {
      latency_cycles: '操作延迟（周期）',
      bandwidth_gbps: '带宽（GB/s）',
    },
    titles: {
      sendrecv: 'LNC 内 sendrecv：主 DMA 与 GpSimd DMA（Neuron SDK 2.33 版本）',
      'all-reduce':
        'LNC 内 2-rank all-reduce：sendrecv + add 与 sendrecv_compute（Neuron SDK 2.33 版本）',
      'shared-hbm': 'LNC 内 2-rank all-gather：共享 HBM 与本地拷贝（Neuron SDK 2.33 版本）',
      'tile-shape': '经 HBM 的本地拷贝：同一消息采用不同 tile 形状（Neuron SDK 2.33 版本）',
      'partition-bytes':
        '128 个 partition 下经 HBM 的本地拷贝：按每个 partition 的字节数（Neuron SDK 2.33 版本）',
    },
    subtitles: {
      sendrecv:
        'trn3.48xlarge，Trainium3 硅片修订版 v2 · LNC=2，bf16，128 个 partition · torch-neuronx 2.14.0 容器（Neuron SDK 2.33.0），NKI 0.7 · 2026-11-11',
      'all-reduce':
        'trn3.48xlarge，Trainium3 硅片修订版 v2 · LNC=2，bf16，128 个 partition · torch-neuronx 2.14.0 容器（Neuron SDK 2.33.0），NKI 0.7 · 2026-11-11',
      'shared-hbm':
        'trn3.48xlarge，Trainium3 硅片修订版 v2 · LNC=2，bf16，128 个 partition · torch-neuronx 2.14.0 容器（Neuron SDK 2.33.0），NKI 0.7 · 2026-11-11',
      'tile-shape':
        'trn3.48xlarge，Trainium3 硅片修订版 v2 · LNC=2，bf16，1 至 128 个 partition · torch-neuronx 2.14.0 容器（Neuron SDK 2.33.0），NKI 0.7 · 2026-11-12',
      'partition-bytes':
        'trn3.48xlarge，Trainium3 硅片修订版 v2 · LNC=2，bf16，128 个 partition · torch-neuronx 2.14.0 容器（Neuron SDK 2.33.0），NKI 0.7 · 2026-11-11 与 2026-11-12',
    },
    xLabels: {
      sendrecv: '每个 NeuronCore 的消息大小',
      'all-reduce': '每个 NeuronCore 的消息大小',
      'shared-hbm': '每个 NeuronCore 的消息大小',
      'tile-shape': '每个 partition 的字节数',
      'partition-bytes': '每个 partition 的字节数（128 个 partition）',
    },
    yLabels: {
      latency_cycles: '操作延迟（1.2 GHz 时钟周期）',
      bandwidth_gbps: '每个 NeuronCore 的带宽（GB/s）',
    },
    series: {
      mainDma: '主 DMA',
      gpsimdDma: 'GpSimd DMA',
      unfused: 'sendrecv + add',
      fused: 'sendrecv_compute',
      sharedHbm: '共享 HBM + core_barrier',
      localCopy: '本地拷贝',
      message512: '512 B 消息',
      message2048: '2 KiB 消息',
      aligned: '32 B 的整数倍',
      otherSizes: '其他大小',
    },
    legendPeak: (name: string, bandwidth: string, size: string) =>
      `${name}：${bandwidth} GB/s @ ${size}`,
    perPartition: (size: string) => `${size}/partition`,
    methods: {
      sr_dma: '经主 DMA 的 nisa.sendrecv',
      sr_gpsimd: '经 GpSimd 内部 DMA（gpsimd_dma）的 nisa.sendrecv',
      sr_add: 'nisa.sendrecv 后接 VectorE tensor_tensor 加法',
      src_add: 'nisa.sendrecv_compute（加法融合在 DMA 引擎中）',
      shm_barrier: '共享 HBM 配合 nisa.core_barrier',
      local_copy: '经私有 HBM 的本地拷贝（无对端、无 barrier）',
    },
    reference: '每个 partition 32 B',
    messageTitle: (size: string) => `${size} 消息`,
    latency: (low: string, high: string) => `操作延迟（范围 ${low}–${high}）`,
    cyclesValue: (value: string) => `${value} 周期`,
    time: '单次操作时间',
    bandwidth: '每个 NeuronCore 的带宽',
    tile: (size: string) => `Tile：partition 数 × 元素数，每个 partition ${size}`,
    transfer: '传输窗口',
    observations: (count: number, chips: string, runs: number) =>
      `${count} 个观测值的中位数（2 个 NeuronCore × 3 次被采样执行${runs > 1 ? ` × ${runs} 次运行` : ''}），芯片 ${chips}。`,
    ratio: '主 DMA 延迟 ÷ GpSimd DMA 延迟',
    fusedVsUnfused: 'sendrecv_compute 相对 sendrecv + add',
    fp32: '同一大小的 fp32（相对 bf16）',
    barrier: '共享 HBM 相对本地拷贝',
    sharedTwin: '相同 tile 下的共享 HBM + core_barrier（相对本地拷贝）',
    queueFamily: (family: string) =>
      `该点按 DMA 队列族 ${family} 计时；此方法的其他数据点按 Q1 计时。`,
    source: (files: string) => `数据来源：${files}`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definition:
        '共享同一组 Trainium3 HBM 的两个物理 NeuronCore 作为一个逻辑 NeuronCore（LNC=2）运行同一个 NKI kernel，并连续交换同一条消息 64 次。操作延迟是相邻两次操作完成时刻之间间隔的中位数，以每份 profile 记录的 1.2 GHz NeuronCore 时钟周期数表示（每纳秒 1.2 个周期）。带宽等于单个 NeuronCore 每次操作收到的消息字节数除以该时间。',
      sendrecv: (at512: string, at32k: string) =>
        `消息为 512 B 时，主 DMA 的用时是 GpSimd 内部 DMA 的 ${at512}；到 32 KiB 时两者持平（${at32k}）。gpsimd_dma 对 16 位数据每个 partition 最多接受 512 B，按 128 个 partition 计即 64 KiB，因此该曲线到此为止，并非有数据点失败。`,
      'all-reduce': (small: [string, string], large: [string, string]) =>
        `消息不超过 32 KiB 时，融合实现 sendrecv_compute 比 sendrecv 后接 VectorE 加法少用 ${small[0]} 至 ${small[1]} 的时间；从 512 KiB 到 8 MiB 则多用 ${large[0]} 至 ${large[1]}。sendrecv + add 需要在 SBUF 中保留三个 tile，最大只到 8 MiB；融合实现只保留两个，可到 14 MiB。`,
      'shared-hbm': (
        band: [string, string],
        at512: string,
        at2k: string,
        at512k: string,
        large: [string, string],
      ) =>
        `在 8 KiB 至 128 KiB 之间，经共享 HBM 的 all-gather 比没有 barrier 和对端的相同拷贝多用 ${band[0]} 至 ${band[1]} 的时间，这就是文章所说 core barrier “10% 至 20%”的开销。在这一范围之外，公开数据与这一说法不符：512 B 时为 ${at512}，2 KiB 时为 ${at2k}，512 KiB 时为 ${at512k}；从 2 MiB 到 14 MiB，它反而比本地拷贝少用 ${large[0]} 至 ${large[1]} 的时间。`,
      'tile-shape': (drop512: string, drop2k: string) =>
        `同一条 512 B 或 2 KiB 的消息，按 1 至 128 个 partition 的不同 tile 形状拷贝到私有 HBM 再拷回。每个 partition 为 16 B 时的延迟，是 32 B 时的 ${drop512}（512 B 消息）和 ${drop2k}（2 KiB 消息）；竖直虚线标出 32 B，属于标注而非测量值。带圆环的数据点（2 个和 4 个 partition）按另一个 DMA 队列族计时，读数高于相邻的数据点。`,
      'partition-bytes': (aligned: [string, string], other: [string, string]) =>
        `在 128 个 partition 下，每个 partition 的字节数为 32 B 的整数倍时，拷贝用时 ${aligned[0]} 至 ${aligned[1]} 个周期；其他已测大小则为 ${other[0]} 至 ${other[1]} 个周期。每个 partition 超过 80 B 后没有测量非 32 B 整数倍的大小，128 B 与 256 B 之间也没有测量点。`,
      caveat:
        '每个数据点来自一颗芯片上的一次运行，只有 128 个 partition 图表中的三个数据点合并了两颗芯片上的两次运行。各次运行分布在 0 至 9 号芯片上（悬停提示会标明所用芯片），因此多数对比都包含芯片之间的差异。输出数据没有在硬件上校验。',
      article: (band: [string, string]) =>
        `公开数据与文章的差异：文章所说 core barrier “10% 至 20%”的开销，只在 8 KiB 至 128 KiB 之间成立（此处为 ${band[0]} 至 ${band[1]}）。`,
    },
    methodology: {
      kernels:
        '在 LNC=2 下，共享同一组 HBM 的两个物理 NeuronCore 呈现为一个逻辑 NeuronCore，并运行同一个 NKI kernel；每个核是一个 rank，另一个核是它的对端。每个 rank 先把一个 P 个 partition × F 个元素的 tile 载入 SBUF（bf16；除非图表改变形状，否则 P = 128），再在 nl.no_reorder() 内连续发出 64 次相同的操作。消息大小即该 tile 的字节数。',
      methods:
        'sendrecv 把 tile 发给对端，同时接收对端的 tile，可经标准 DMA，也可经 GpSimd 的内部 DMA（dma_engine=gpsimd_dma）。2-rank all-reduce 有两种实现：sendrecv 后接一次 VectorE tensor_tensor 加法，或在 DMA 引擎内完成加法的 sendrecv_compute。经共享 HBM 的 2-rank all-gather 先把 tile 拷入 shared_hbm 张量中属于本 rank 的一半，在 nisa.core_barrier 处等待，再把对端的一半拷回 SBUF；本地拷贝则向私有 HBM 做同样的两次拷贝，没有 barrier，也没有对端。',
      timing: (transfer: [string, string], latency: [string, string]) =>
        `时间取自设备上的 neuron-explorer profile，而不是主机侧计时；12 次执行中的第 4、8、12 次被采样。一次操作从它的第一个 DMA 包开始，到最后一个 DMA 包结束（sendrecv + add 算到加法结束；gpsimd_dma 不产生 DMA 包，取对应的 GpSimd 指令），这段时间即传输窗口。前 8 次操作被丢弃。操作延迟是相邻两次操作结束时刻之间间隔的中位数，因此包含每次传输前的跨核同步：经主 DMA 的 sendrecv 在 32 KiB 及以下时，传输窗口为 ${transfer[0]} 至 ${transfer[1]} 个周期，而延迟为 ${latency[0]} 至 ${latency[1]} 个周期。`,
      units:
        '周期数等于纳秒数乘以每份 profile 记录的 NeuronCore 时钟频率 1.2 GHz。带宽按单个 NeuronCore 每次操作收到的消息字节数计算，1 GB = 10⁹ 字节；两个方向合计搬运的数据量是它的两倍。共享 HBM 和本地拷贝两个 kernel 每次操作会把消息搬运两次（SBUF 到 HBM，再从 HBM 到 SBUF），但仍只计一次。消息大小采用二进制单位（KiB、MiB）。',
      statistics:
        '每个数据点是一颗芯片上一次运行的中位数，覆盖两个物理 NeuronCore 和三次被采样执行，共 6 个观测值；128 个 partition 的图表中合并了两次运行的数据点则有 12 个。各次运行分布在一台 trn3.48xlarge 的 0 至 9 号芯片上，每次运行使用一颗芯片：同一图表中的两条曲线在每个相同大小上都来自不同芯片，只有 sendrecv 的两条曲线在相同大小上共用一颗芯片。因此多数对比都包含芯片之间的差异。每张图表合并的结果文件与文章中对应的图一致，所以同一配置（例如 128 个 partition 下 512 B 的本地拷贝）在三张图表中的读数略有不同。',
      overlap:
        '对于经过 HBM 的两个 kernel，多数运行中的传输窗口比操作延迟更长：相邻操作互相重叠，因此该数值是稳态下每次操作的用时，而不是单独调用一次的用时。',
      notDrawn: (unfused: [string, string], fused: [string, string]) =>
        `已测量但未画出的数据：两个 all-reduce kernel 在 4 MiB 及以下的 fp32 运行，其延迟与 bf16 相差 ${unfused[0]} 至 ${unfused[1]}（sendrecv + add）和 ${fused[0]} 至 ${fused[1]}（sendrecv_compute）；以及七种 tile 形状下的共享 HBM 运行。两者都显示在对应 bf16 数据点和本地拷贝数据点的悬停提示中，并包含在导出的 CSV 里。`,
      limits:
        '输出数据没有在硬件上校验：运行时向 profiler 传入了 --ignore-exec-errors，结果只在 NKI 的 CPU 模拟器中按 32 KiB 校验过。软件为 Neuron SDK 2.33 容器（torch-neuronx 2.14.0）和 NKI 0.7；驱动、运行时和编译器的确切版本以及所用节点均未记录。文章把 8 KiB 附近的延迟低谷归因于 HBM 的 burst 写入，把共享 HBM 的额外开销归因于 core barrier；这些文件只记录延迟，不记录其成因。',
    },
    csvNote: (comparison: string) => `Trainium3 LNC 内通信，${comparison}`,
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

const span = (key: keyof typeof SUMMARY) => SUMMARY[key];
const cyclesSpan = ({ min, max }: IntraLncSpan): [string, string] => [cycles(min), cycles(max)];
const signedSpan = ({ min, max }: IntraLncSpan): [string, string] => [
  signedPercent(min),
  signedPercent(max),
];

/** The state-specific note: what the drawn comparison shows, with the measured figures. */
function readingNote(t: Strings, comparison: Comparison): string {
  switch (comparison) {
    case 'sendrecv': {
      return t.notes.sendrecv(
        times(span('gpsimd_speedup_at_512_bytes').max),
        times(span('gpsimd_speedup_at_32_kib').max),
      );
    }
    case 'all-reduce': {
      return t.notes['all-reduce'](
        percentSpan(span('fused_up_to_32_kib')),
        percentSpan(span('fused_from_512_kib')),
      );
    }
    case 'shared-hbm': {
      return t.notes['shared-hbm'](
        percentSpan(span('barrier_8_kib_to_128_kib')),
        signedPercent(span('barrier_at_512_bytes').max),
        signedPercent(span('barrier_at_2_kib').max),
        signedPercent(span('barrier_at_512_kib').max),
        percentSpan(span('barrier_from_2_mib')),
      );
    }
    case 'tile-shape': {
      return t.notes['tile-shape'](
        times(span('tile_shape_drop_512_bytes').max),
        times(span('tile_shape_drop_2_kib').max),
      );
    }
    default: {
      return t.notes['partition-bytes'](
        cyclesSpan(span('aligned_partition_latency')),
        cyclesSpan(span('other_partition_latency')),
      );
    }
  }
}

export function IntraLncCommunicationContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [comparison, setComparison] = useState<Comparison>('sendrecv');
  const [metric, setMetric] = useState<Metric>('latency_cycles');

  const chart = trainium3Chart(INTRA_LNC_COMMUNICATION_RESULT, comparison);
  const perPartition = chart.x.key === 'partition_bytes';

  const series = useMemo<Trn3Series[]>(
    () =>
      DRAWN[comparison].map((drawn) => {
        const entry = chart.series.find((candidate) => candidate.key === drawn.key)!;
        const name = t.series[drawn.name];
        const peak = entry.rows.find((row) => row.peak_bandwidth === true)!;
        const peakSize = formatBytes(trainium3Number(peak, chart.x.key)!);
        return {
          key: entry.key,
          label:
            metric === 'bandwidth_gbps'
              ? t.legendPeak(
                  name,
                  gbps(trainium3Number(peak, 'bandwidth_gbps')!),
                  perPartition ? t.perPartition(peakSize) : peakSize,
                )
              : name,
          color: drawn.strong
            ? LOCAL_COPY_STRONG[theme]
            : trainium3SeriesColor(METHOD_SLOT[drawn.method], theme),
          dash: drawn.dash,
          points: entry.rows.map((row) => ({
            x: trainium3Number(row, chart.x.key)!,
            y: trainium3Number(row, metric)!,
            seriesKey: entry.key,
            flagged: row.queue_family_differs === true,
            row,
          })),
        };
      }),
    [chart, comparison, metric, perPartition, theme, t],
  );

  // A phone's width does not fit a label at every tick, so a narrow chart labels every other one.
  const mobile = useIsMobileViewport();
  const xTicks = useMemo(() => {
    const ticks =
      comparison === 'partition-bytes'
        ? PARTITION_TICKS
        : perPartition
          ? [...new Set(series.flatMap((entry) => entry.points.map((point) => point.x)))].toSorted(
              (a, b) => a - b,
            )
          : MESSAGE_TICKS;
    return mobile ? ticks.filter((_, index) => index % 2 === 0) : ticks;
  }, [comparison, mobile, perPartition, series]);

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      comparison === 'tile-shape'
        ? [{ key: 'slowdown_ends', value: SLOWDOWN_ENDS_BYTES, label: t.reference, axis: 'x' }]
        : [],
    [comparison, t],
  );

  const comparisonMetric = (row: Trainium3Row): { label: string; value: string } | null => {
    const number = (column: string) => trainium3Number(row, column);
    switch (comparison) {
      case 'sendrecv': {
        const value = number('main_dma_over_gpsimd_latency_ratio');
        return value === null ? null : { label: t.ratio, value: times(value) };
      }
      case 'all-reduce': {
        const value = number('fused_vs_unfused_latency_pct');
        return value === null ? null : { label: t.fusedVsUnfused, value: signedPercent(value) };
      }
      case 'shared-hbm': {
        const value = number('shared_hbm_vs_local_copy_latency_pct');
        return value === null ? null : { label: t.barrier, value: signedPercent(value) };
      }
      case 'tile-shape': {
        const [twin, value] = [
          number('other_method_latency_cycles'),
          number('shared_hbm_vs_local_copy_latency_pct'),
        ];
        return twin === null || value === null
          ? null
          : {
              label: t.sharedTwin,
              value: `${t.cyclesValue(cycles(twin))} (${signedPercent(value)})`,
            };
      }
      default: {
        return null;
      }
    }
  };

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const drawn = DRAWN[comparison].find((candidate) => candidate.key === entry.key)!;
    const dtype = chart.series.find((candidate) => candidate.key === entry.key)!.dimensions.dtype;
    const compared = comparisonMetric(row);
    const fp32 = trainium3Number(row, 'other_dtype_latency_cycles');
    const files = String(row.source_files).replaceAll(FILE_PREFIX, '');
    return {
      title: t.messageTitle(formatBytes(number('message_bytes'))),
      subtitle: `${t.methods[drawn.method]} · ${dtype}`,
      metrics: [
        {
          label: t.latency(
            cycles(number('latency_min_cycles')),
            cycles(number('latency_max_cycles')),
          ),
          value: t.cyclesValue(cycles(number('latency_cycles'))),
        },
        { label: t.time, value: `${nanoseconds(number('latency_ns'))} ns` },
        { label: t.bandwidth, value: `${gbps(number('bandwidth_gbps'))} GB/s` },
        {
          label: t.tile(formatBytes(number('partition_bytes'))),
          value: `${number('partitions')} × ${number('elements_per_partition').toLocaleString('en-US')} ${dtype}`,
        },
        { label: t.transfer, value: t.cyclesValue(cycles(number('transfer_cycles'))) },
        ...(compared ? [compared] : []),
        ...(comparison === 'all-reduce' && fp32 !== null
          ? [
              {
                label: t.fp32,
                value: `${t.cyclesValue(cycles(fp32))} (${signedPercent(number('fp32_vs_bf16_latency_pct'))})`,
              },
            ]
          : []),
      ],
      summary: [
        ...(point.flagged ? [t.queueFamily(String(row.dma_queue_family))] : []),
        t.observations(number('observations'), String(row.chips), number('runs')),
        t.source(files),
      ].join(' '),
    };
  };

  const band = percentSpan(span('barrier_8_kib_to_128_kib'));

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-intra-lnc-comparison"
              label={t.comparison}
              tooltip={t.comparisonTooltip}
              value={comparison}
              options={COMPARISONS.map((value) => ({ value, label: t.comparisons[value] }))}
              onChange={setComparison}
              test={TEST}
              control="comparison"
            />
            <Trn3Select
              id="trainium3-intra-lnc-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
          </>
        }
      />

      <Trn3LineChart
        key={`${comparison}-${metric}`}
        chartId={`trainium3-intra-lnc-${comparison}`}
        test={TEST}
        series={series}
        x={{
          label: t.xLabels[comparison],
          scale: chart.x.scale,
          tickValues: xTicks,
          tickFormat: formatBytes,
        }}
        y={{
          label: t.yLabels[metric],
          scale: metric === 'latency_cycles' ? 'log' : 'linear',
          tickFormat: metric === 'latency_cycles' ? cycles : undefined,
        }}
        curve="linear"
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...trainium3ChartTable(chart),
          notes: [
            t.csvNote(t.comparisons[comparison]),
            ...INTRA_LNC_COMMUNICATION_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {t.titles[comparison]}
              <HeadingQualifier>{t.subtitles[comparison]}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={
          <Trn3Footer
            result={INTRA_LNC_COMMUNICATION_RESULT}
            notes={[
              t.notes.definition,
              readingNote(t, comparison),
              `${t.notes.caveat}${comparison === 'shared-hbm' ? '' : t.notes.article(band)}`,
            ]}
            methodology={[
              t.methodology.kernels,
              t.methodology.methods,
              t.methodology.timing(
                cyclesSpan(span('main_dma_transfer_up_to_32_kib')),
                cyclesSpan(span('main_dma_latency_up_to_32_kib')),
              ),
              t.methodology.units,
              t.methodology.statistics,
              t.methodology.overlap,
              t.methodology.notDrawn(
                signedSpan(span('fp32_vs_bf16_unfused')),
                signedSpan(span('fp32_vs_bf16_fused')),
              ),
              t.methodology.limits,
            ]}
          />
        }
      />
    </div>
  );
}
