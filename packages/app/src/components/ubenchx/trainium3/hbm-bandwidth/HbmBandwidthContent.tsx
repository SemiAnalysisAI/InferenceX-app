'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { sourceLinkClassName } from '@/components/ui/result-context';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../dataset';
import { trainium3SeriesColor } from '../palette';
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
import { HBM_BANDWIDTH_RESULT } from './result';
import {
  HBM_DIRECTIONS,
  HBM_METRICS,
  hbmCsvTable,
  hbmReferences,
  hbmSeries,
  type HbmDirection,
  type HbmMetric,
  type HbmMode,
} from './view-model';

const TEST = 'hbm-bandwidth';

/**
 * A descriptor mode keeps one colour in both scopes and both directions. The scope is the line
 * style: 1 chip solid, 1 NeuronCore dashed.
 */
const MODE_SLOT: Record<HbmMode, number> = { static: 0, hwdge: 1, swdge: 2 };
const NEURONCORE_DASH = '6 4';

const gbps = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${value.toFixed(1)}%`;
const signedPercent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
const count = (value: number) => value.toLocaleString('en-US');

const STRINGS = {
  en: {
    aria: 'Trainium3 HBM bandwidth chart: DMA load and store by descriptor mode',
    direction: 'Direction',
    directionTooltip:
      'Load moves data from HBM into the on-chip SBUF; store moves it from SBUF back to HBM. The graph draws one direction at a time, for 1 chip and for 1 NeuronCore.',
    metric: 'Y-axis',
    metricTooltip:
      'Achieved bandwidth in GB/s, or memory bandwidth utilization (MBU): that bandwidth as a percentage of the HBM reference, which is AWS’s 4.9 TB/s for 1 chip and one eighth of it (612.5 GB/s) for 1 NeuronCore.',
    metrics: {
      bandwidth_gbps: 'Bandwidth (GB/s)',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
    },
    titles: {
      bandwidth_gbps: {
        load: 'HBM bandwidth by DMA descriptor mode: load (HBM → SBUF)',
        store: 'HBM bandwidth by DMA descriptor mode: store (SBUF → HBM)',
      },
      mbu_pct: {
        load: 'Memory bandwidth utilization (MBU) by DMA descriptor mode: load (HBM → SBUF)',
        store: 'Memory bandwidth utilization (MBU) by DMA descriptor mode: store (SBUF → HBM)',
      },
    },
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp16, LNC=1 · 1 NeuronCore 2026-11-04, 1 chip 2026-11-05',
    xLabel: 'DMA copy message size',
    yLabels: {
      bandwidth_gbps: 'Achieved bandwidth (GB/s)',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
    },
    directions: { load: 'Load (HBM → SBUF)', store: 'Store (SBUF → HBM)' },
    modes: { static: 'Static descriptors', hwdge: 'Hardware DGE', swdge: 'Software DGE' },
    scopeNames: { 'full-chip': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (mode: string, scope: string) => `${mode} (${scope})`,
    references: {
      'one-neuroncore': '1 NeuronCore’s share: 612.5 GB/s',
      'full-chip': 'Chip HBM (AWS): 4.9 TB/s',
    },
    mbuReference: '100% MBU: 4.9 TB/s per chip, 612.5 GB/s per NeuronCore',
    perCopy: (size: string) => `${size} per copy`,
    bandwidth: 'Bandwidth',
    chipBandwidth: 'Chip bandwidth',
    mbuOf: { 'one-neuroncore': 'MBU (of 612.5 GB/s)', 'full-chip': 'MBU (of 4.9 TB/s)' },
    range: 'Range over executions',
    burst: 'Burst',
    burstValue: (copies: string, total: string) => `${copies} copies, ${total}`,
    burstTime: 'Burst duration',
    engines: 'DMA engines',
    wholeKernel: 'Whole kernel',
    perCore: 'Mean per NeuronCore',
    coreRange: 'Slowest to fastest NeuronCore',
    alone: 'One NeuronCore alone',
    change: 'Change with eight running',
    partial: (share: string) =>
      `Partial capture: the trace holds ${share} of the burst, and the value covers that part only.`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definition:
        'Burst throughput between HBM and the on-chip SBUF, with each byte counted once. ',
      copyLink: 'HBM copy bandwidth',
      copyAfter:
        ' counts each byte twice (read and write) and times the whole kernel, so the two views are not comparable point for point.',
      scopes:
        'Solid lines are 1 chip: all eight NeuronCores of one Trainium3 running the same kernel at the same time. Dashed lines are 1 NeuronCore running alone. Click a legend entry to hide or show its series: with the 1 chip series hidden, the y axis rescales to the 1 NeuronCore curves.',
      reference: {
        bandwidth_gbps:
          'The dotted lines are shares of AWS’s specification, not measured limits: 4.9 TB/s for 1 chip, and one eighth of it (612.5 GB/s) for 1 NeuronCore.',
        mbu_pct:
          'MBU is each series’ bandwidth as a percentage of its own reference, which is a share of AWS’s specification and not a measured limit: 4.9 TB/s for 1 chip, and one eighth of it (612.5 GB/s) for 1 NeuronCore. The dotted line marks 100%.',
      },
      partial:
        'The ringed points (static stores at 128 KiB, 1 chip and 1 NeuronCore) are partial captures: the trace holds half of the burst, and the value covers that half.',
    },
    methodology: [
      'Each point is an NKI kernel that issues one burst of back-to-back dma_copy instructions, each moving a tile of 128 partitions of fp16 data: HBM to SBUF for load, SBUF to HBM for store. The message size is the bytes of one copy; a burst is 64 to 1,024 copies and moves 64 to 256 MiB.',
      'The three descriptor modes differ only in where the DMA descriptors come from. Static descriptors are written to HBM before the kernel runs. Hardware DGE generates them in a dedicated block at run time. Software DGE generates them on the GpSimd engine at run time.',
      'Bandwidth is the burst’s payload bytes divided by the time from its first DMA packet’s start to its last packet’s end, read from the Neuron profiler’s per-packet trace on the device. Idle gaps inside the burst count; kernel launch and setup do not. No host timing and no clock-cycle conversion is involved.',
      'One NeuronCore is the median of 3 profiled executions on NeuronCore 0. The full chip is eight processes, one per NeuronCore, running the same kernel at the same time: each NeuronCore’s value is the median of 4 profiled executions and the eight are added, so the profiled executions are not one synchronized snapshot.',
      'One NeuronCore’s 16 DMA engines carry about 38 GB/s each, about 611 GB/s together, so the one-NeuronCore curve may be limited by the engines rather than by HBM.',
      'Measured on chip 0 of one trn3.48xlarge. Chip-to-chip variation was not measured for this benchmark, the copied data is not checked against a reference, and the exact compiler, runtime and driver builds were not recorded for these runs.',
    ],
    csvNote: (direction: string) =>
      `Trainium3 HBM bandwidth: ${direction}, 1 chip and 1 NeuronCore`,
  },
  zh: {
    aria: 'Trainium3 HBM 带宽图表：不同描述符模式下的 DMA load 与 store',
    // zh pending: English placeholders below until the final translation pass.
    direction: 'Direction',
    directionTooltip:
      'Load moves data from HBM into the on-chip SBUF; store moves it from SBUF back to HBM. The graph draws one direction at a time, for 1 chip and for 1 NeuronCore.',
    metric: 'Y 轴',
    metricTooltip:
      'Achieved bandwidth in GB/s, or memory bandwidth utilization (MBU): that bandwidth as a percentage of the HBM reference, which is AWS’s 4.9 TB/s for 1 chip and one eighth of it (612.5 GB/s) for 1 NeuronCore.',
    metrics: {
      bandwidth_gbps: '带宽（GB/s）',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
    },
    titles: {
      bandwidth_gbps: {
        load: 'HBM bandwidth by DMA descriptor mode: load (HBM → SBUF)',
        store: 'HBM bandwidth by DMA descriptor mode: store (SBUF → HBM)',
      },
      mbu_pct: {
        load: 'Memory bandwidth utilization (MBU) by DMA descriptor mode: load (HBM → SBUF)',
        store: 'Memory bandwidth utilization (MBU) by DMA descriptor mode: store (SBUF → HBM)',
      },
    },
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp16, LNC=1 · 1 NeuronCore 2026-11-04, 1 chip 2026-11-05',
    xLabel: '单次 DMA 拷贝的消息大小',
    yLabels: {
      bandwidth_gbps: '实测带宽（GB/s）',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
    },
    directions: { load: 'Load（HBM → SBUF）', store: 'Store（SBUF → HBM）' },
    modes: { static: '静态描述符', hwdge: '硬件 DGE', swdge: '软件 DGE' },
    scopeNames: { 'full-chip': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (mode: string, scope: string) => `${mode} (${scope})`,
    references: {
      'one-neuroncore': '1 NeuronCore’s share: 612.5 GB/s',
      'full-chip': '整颗芯片的 HBM 带宽（AWS）：4.9 TB/s',
    },
    mbuReference: '100% MBU: 4.9 TB/s per chip, 612.5 GB/s per NeuronCore',
    perCopy: (size: string) => `每次拷贝 ${size}`,
    bandwidth: '带宽',
    chipBandwidth: '整颗芯片带宽',
    mbuOf: { 'one-neuroncore': 'MBU (of 612.5 GB/s)', 'full-chip': 'MBU (of 4.9 TB/s)' },
    range: '各次执行的范围',
    burst: '突发传输',
    burstValue: (copies: string, total: string) => `${copies} 次拷贝，共 ${total}`,
    burstTime: '突发传输时长',
    engines: 'DMA 引擎数',
    wholeKernel: '整个 kernel',
    perCore: '每个 NeuronCore 平均',
    coreRange: '最慢至最快的 NeuronCore',
    alone: '单个 NeuronCore 独立运行',
    change: '八个同时运行时的变化',
    partial: (share: string) =>
      `采集不完整：trace 只记录了突发传输的 ${share}，数值仅覆盖这一部分。`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definition: 'HBM 与片上 SBUF 之间的突发传输吞吐量，每个字节只计一次。',
      copyLink: 'HBM 拷贝带宽',
      copyAfter: '视图将每个字节计两次（读和写），并对整个 kernel 计时，因此两个视图不能逐点对比。',
      scopes:
        'Solid lines are 1 chip: all eight NeuronCores of one Trainium3 running the same kernel at the same time. Dashed lines are 1 NeuronCore running alone. Click a legend entry to hide or show its series: with the 1 chip series hidden, the y axis rescales to the 1 NeuronCore curves.',
      reference: {
        bandwidth_gbps:
          'The dotted lines are shares of AWS’s specification, not measured limits: 4.9 TB/s for 1 chip, and one eighth of it (612.5 GB/s) for 1 NeuronCore.',
        mbu_pct:
          'MBU is each series’ bandwidth as a percentage of its own reference, which is a share of AWS’s specification and not a measured limit: 4.9 TB/s for 1 chip, and one eighth of it (612.5 GB/s) for 1 NeuronCore. The dotted line marks 100%.',
      },
      partial:
        'The ringed points (static stores at 128 KiB, 1 chip and 1 NeuronCore) are partial captures: the trace holds half of the burst, and the value covers that half.',
    },
    methodology: [
      '每个数据点对应一个 NKI kernel，它连续发出一组 dma_copy 指令，每条指令搬运一个含 128 个 partition 的 fp16 tile：load 为 HBM 到 SBUF，store 为 SBUF 到 HBM。消息大小指单次拷贝的字节数；一次突发传输包含 64 至 1,024 次拷贝，共搬运 64 至 256 MiB。',
      '三种描述符模式的区别只在于 DMA 描述符的来源。静态描述符在 kernel 运行前写入 HBM；硬件 DGE 在运行时由专用硬件模块生成；软件 DGE 在运行时由 GpSimd 引擎生成。',
      '带宽等于突发传输的有效载荷字节数，除以第一个 DMA 包开始到最后一个 DMA 包结束之间的时间，时间取自 Neuron profiler 在设备上记录的逐包 trace。突发传输内部的空闲间隔计入，kernel 的启动和准备阶段不计入。全程不使用主机侧计时，也不做时钟周期换算。',
      '单个 NeuronCore 的数值是 NeuronCore 0 上 3 次被采样执行的中位数。整颗芯片的数值来自八个进程（每个 NeuronCore 一个）同时运行同一 kernel：每个 NeuronCore 取 4 次被采样执行的中位数，再将八个值相加，因此这些被采样的执行并不是同一时刻的快照。',
      '单个 NeuronCore 的 16 个 DMA 引擎每个约承载 38 GB/s，合计约 611 GB/s，因此单个 NeuronCore 的曲线可能受限于 DMA 引擎，而不是 HBM。',
      '测量在一台 trn3.48xlarge 的 0 号芯片上完成。本项基准测试没有测量不同芯片之间的差异，没有将拷贝后的数据与参考值比对，也没有记录这些运行所用编译器、运行时和驱动的确切版本。',
    ],
    csvNote: (direction: string) =>
      `Trainium3 HBM bandwidth: ${direction}, 1 chip and 1 NeuronCore`,
  },
} as const;

export function HbmBandwidthContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [direction, setDirection] = useState<HbmDirection>('load');
  const [metric, setMetric] = useState<HbmMetric>('bandwidth_gbps');

  const model = useMemo(
    () => hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric),
    [direction, metric],
  );
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.legend(t.modes[entry.mode], t.scopeNames[entry.scope]),
        color: trainium3SeriesColor(MODE_SLOT[entry.mode], theme),
        dash: entry.scope === 'one-neuroncore' ? NEURONCORE_DASH : undefined,
        points: entry.points,
      })),
    [model, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      hbmReferences(HBM_BANDWIDTH_RESULT, direction, metric).map((reference) => ({
        key: reference.key,
        value: reference.value,
        label: reference.scope ? t.references[reference.scope] : t.mbuReference,
        series: reference.series,
      })),
    [direction, metric, t],
  );

  const sizes = useMemo(() => model[0].points.map((point) => point.x), [model]);
  const hasPartialCapture = model.some((entry) => entry.points.some((point) => point.flagged));

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const { scope, direction: seriesDirection, mode } = modelByKey.get(entry.key)!;
    const captured = number('captured_fraction');
    const burst = {
      label: t.burst,
      value: t.burstValue(count(number('copies')), formatBytes(number('total_bytes'))),
    };
    return {
      title: t.perCopy(formatBytes(point.x)),
      subtitle: `${t.directions[seriesDirection]} · ${t.modes[mode]} · ${t.scopeNames[scope]}`,
      metrics:
        scope === 'one-neuroncore'
          ? [
              { label: t.bandwidth, value: `${gbps(number('bandwidth_gbps'))} GB/s` },
              { label: t.mbuOf[scope], value: percent(number('mbu_pct')) },
              {
                label: t.range,
                value: `${gbps(number('bandwidth_min_gbps'))}–${gbps(number('bandwidth_max_gbps'))} GB/s`,
              },
              burst,
              { label: t.burstTime, value: `${number('burst_us').toFixed(0)} µs` },
              { label: t.engines, value: count(number('dma_engines')) },
              { label: t.wholeKernel, value: `${gbps(number('whole_kernel_gbps'))} GB/s` },
            ]
          : [
              { label: t.chipBandwidth, value: `${gbps(number('bandwidth_gbps'))} GB/s` },
              { label: t.mbuOf[scope], value: percent(number('mbu_pct')) },
              { label: t.perCore, value: `${gbps(number('per_neuroncore_gbps'))} GB/s` },
              {
                label: t.coreRange,
                value: `${gbps(number('slowest_neuroncore_gbps'))}–${gbps(number('fastest_neuroncore_gbps'))} GB/s`,
              },
              { label: t.alone, value: `${gbps(number('alone_gbps'))} GB/s` },
              { label: t.change, value: signedPercent(number('change_from_alone_pct')) },
              burst,
            ],
      summary: captured < 1 ? t.partial(`${Math.round(captured * 100)}%`) : undefined,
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
              id="trainium3-hbm-direction"
              label={t.direction}
              tooltip={t.directionTooltip}
              value={direction}
              options={HBM_DIRECTIONS.map((value) => ({ value, label: t.directions[value] }))}
              onChange={setDirection}
              test={TEST}
              control="direction"
            />
            <Trn3Select
              id="trainium3-hbm-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={HBM_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
          </>
        }
      />

      <Trn3LineChart
        key={`${direction}-${metric}`}
        chartId="trainium3-hbm-bandwidth"
        test={TEST}
        series={series}
        x={{ label: t.xLabel, scale: 'log', tickValues: sizes, tickFormat: formatBytes }}
        y={{ label: t.yLabels[metric], scale: 'linear' }}
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...hbmCsvTable(HBM_BANDWIDTH_RESULT, direction),
          notes: [
            t.csvNote(t.directions[direction]),
            ...HBM_BANDWIDTH_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {t.titles[metric][direction]}
              <HeadingQualifier>{t.subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={
          <Trn3Footer
            result={HBM_BANDWIDTH_RESULT}
            notes={[
              <>
                {t.notes.definition}
                <Link href={localePath('/ubx/mem-bw', locale)} className={sourceLinkClassName}>
                  {t.notes.copyLink}
                </Link>
                {t.notes.copyAfter}
              </>,
              t.notes.scopes,
              t.notes.reference[metric],
              // Only the direction that holds the ringed points explains them.
              ...(hasPartialCapture ? [t.notes.partial] : []),
            ]}
            methodology={t.methodology}
          />
        }
      />
    </div>
  );
}
