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
import { INTRA_LNC_COMMUNICATION_RESULT } from './result';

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
    csvNote: (comparison: string) => `Trainium3 LNC 内通信，${comparison}`,
  },
} as const;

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
        return {
          key: entry.key,
          // A legend entry names its series and quotes no value.
          label: t.series[drawn.name],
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
    [chart, comparison, metric, theme, t],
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
        footer={<Trn3Footer result={INTRA_LNC_COMMUNICATION_RESULT} />}
      />
    </div>
  );
}
