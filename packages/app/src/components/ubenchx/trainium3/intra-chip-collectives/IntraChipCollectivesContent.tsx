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
  trainium3Table,
  type Trainium3Row,
} from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import { INTRA_CHIP_COLLECTIVES_RESULT } from './result';

const TEST = 'intra-chip-collectives';

const COLLECTIVES = ['all_gather', 'all_reduce', 'reduce_scatter', 'all_to_all'] as const;
type Collective = (typeof COLLECTIVES)[number];

const FILTERS = ['all', ...COLLECTIVES] as const;
type Filter = (typeof FILTERS)[number];

const METRICS = ['bus_bandwidth_gbps', 'time_us'] as const;
type Metric = (typeof METRICS)[number];

type Memory = 'hbm' | 'sbuf';

/** A collective keeps one colour in every state; the memory holding its buffers is the dash. */
const COLLECTIVE_SLOT: Record<Collective, number> = {
  all_gather: 0,
  all_reduce: 1,
  reduce_scatter: 2,
  all_to_all: 3,
};
const SBUF_DASH = '6 4';

const CHART = trainium3Chart(INTRA_CHIP_COLLECTIVES_RESULT, 'one-chip');
const SUMMARY = new Map(
  trainium3Table(INTRA_CHIP_COLLECTIVES_RESULT, 'series-summary').rows.map((row) => [
    String(row.series),
    row,
  ]),
);
const WITHOUT_RESULT = trainium3Table(INTRA_CHIP_COLLECTIVES_RESULT, 'sizes-without-result').rows;

/**
 * Axis ticks at every fourth doubling, counted down from the largest size: 4 GiB, 256 MiB, ...
 * A phone-width plot has room for every other one.
 */
const X_TICKS = (() => {
  const sizes = CHART.series.flatMap((series) =>
    series.rows.map((row) => trainium3Number(row, 'size_bytes')!),
  );
  const smallest = Math.min(...sizes);
  const ticks: number[] = [];
  for (let size = Math.max(...sizes); size >= smallest; size /= 16) ticks.unshift(size);
  return ticks;
})();
const X_TICKS_NARROW = X_TICKS.filter((_, index) => (X_TICKS.length - 1 - index) % 2 === 0);

const rate = (value: number) => value.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const wholeRate = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 0 });
const microseconds = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
const count = (value: number) => value.toLocaleString('en-US');
/** Lets a long file name wrap inside the tooltip: a zero-width space after each underscore. */
const breakable = (fileName: string) => fileName.replaceAll('_', '_\u200B');

const STRINGS = {
  en: {
    aria: 'Trainium3 intra-chip collectives chart: four collectives on one chip, HBM against SBUF',
    collective: 'Collective',
    collectiveTooltip:
      'All four collectives together, or one collective with only its HBM and SBUF lines.',
    filters: {
      all: 'All collectives',
      all_gather: 'All-gather',
      all_reduce: 'All-reduce',
      reduce_scatter: 'Reduce-scatter',
      all_to_all: 'All-to-all',
    },
    metric: 'Y-axis',
    metricTooltip:
      'Bus bandwidth in GB/s, or latency: the average time of one collective in microseconds, as nccom-test reports it.',
    metrics: { bus_bandwidth_gbps: 'Bus bandwidth (GB/s)', time_us: 'Latency (µs)' },
    subjects: {
      all: 'Collective',
      all_gather: 'All-gather',
      all_reduce: 'All-reduce',
      reduce_scatter: 'Reduce-scatter',
      all_to_all: 'All-to-all',
    },
    titleMetrics: { bus_bandwidth_gbps: 'bus bandwidth', time_us: 'latency' },
    title: (subject: string, metric: string) =>
      `${subject} ${metric} on one Trainium3, HBM and SBUF buffers: pre-release build, Neuron runtime 2.35+`,
    subtitle: (packages: string) =>
      `trn3.48xlarge, Trainium3 silicon revision v2 · nccom-test, bf16, 4 ranks at LNC=2 · ${packages} · `,
    dates: '2026-11-19 and 2026-11-20',
    xLabel: 'Message size',
    yLabels: {
      bus_bandwidth_gbps: 'Bus bandwidth (GB/s)',
      time_us: 'Average time of one collective (µs)',
    },
    memories: { hbm: 'HBM', sbuf: 'SBUF' },
    memoriesLong: { hbm: 'HBM to HBM', sbuf: 'SBUF to SBUF' },
    seriesName: (collective: string, memory: string) => `${collective} ${memory}`,
    legendPeak: (name: string, peak: string, size: string) => `${name}: ${peak} GB/s @ ${size}`,
    busBandwidth: 'Bus bandwidth',
    algorithmBandwidth: 'Algorithm bandwidth',
    time: 'Average time',
    algorithm: 'Algorithm',
    sizeCounts: 'Size counts',
    sizeMeanings: {
      all_gather: 'Output bytes',
      all_reduce: 'Buffer bytes per rank',
      reduce_scatter: 'Input bytes',
      all_to_all: 'Buffer bytes per rank',
    },
    iterations: 'Timed iterations',
    sourceFile: (file: string) => `Source file: ${file}`,
    lastWithMissing: (sizes: string) =>
      `Largest SBUF size with a result for this collective. The run script also requests ${sizes}, which left no result.`,
    lastRequested: 'Largest SBUF size the run script requests.',
    listSeparator: ', ',
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definitions: {
        bus_bandwidth_gbps:
          'Bus bandwidth is nccom-test’s normalized rate, not bytes on a wire: message size divided by the average time of one collective, multiplied at 4 ranks by 3/4 for all-gather, reduce-scatter and all-to-all and by 3/2 for all-reduce. ',
        time_us:
          'Latency is the average time of one collective over 50 timed iterations, as nccom-test reports it. It is not a profiler time, and the files carry no spread. ',
      },
      scope:
        'This is one placement on one Trainium3: 4 ranks, one per logical NeuronCore at LNC=2. It does not describe collectives across chips or nodes.',
      ends: 'Steps in the HBM lines are changes of algorithm by the collectives library (Mesh, RDH or Ring, named in each tooltip). Each SBUF line ends at the largest size with a result; the run script also requests 24 MiB for all-reduce, reduce-scatter and all-to-all, and those runs left none.',
      article:
        'In four respects the text of the SemiAnalysis Trainium3 article appears to describe a newer run than these public files. Here all-reduce and reduce-scatter drop at 384 MiB, where the library switches to Ring; all-gather moves to RDH at 1 MiB; and SBUF reduce-scatter and all-to-all both end at 16 MiB.',
    },
    methodology: [
      'Each point is one nccom-test measurement of a collective across 4 ranks, one per logical NeuronCore of a single Trainium3 at LNC=2, where each logical core is two physical NeuronCores. The data type is bf16, and each point is the average of 50 timed iterations after 10 warm-up iterations. HBM runs keep the buffers in HBM; SBUF runs keep them in the on-chip SBUF (--sb2sb).',
      'Algorithm bandwidth is the message size divided by the average time of one collective. Bus bandwidth multiplies it by the nccl-tests traffic factor, (n−1)/n for all-gather, reduce-scatter and all-to-all and 2(n−1)/n for all-reduce with n ranks, so all-reduce’s peak of 505 GB/s bus bandwidth is 337 GB/s of algorithm bandwidth. GB/s is 10^9 bytes per second; sizes are binary (KiB, MiB, GiB).',
      'Message size follows nccom-test: output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all, so the curves of different collectives are not aligned on bytes moved per rank. Up to 64 KiB the time of one collective stays between 4.0 and 6.5 µs (11.3 to 13.5 µs for SBUF reduce-scatter), so bandwidth there grows with size and reflects fixed per-call latency, not a bandwidth limit.',
      'The library chooses the algorithm per size and nccom-test reports it. In HBM, all-gather runs Mesh up to 512 KiB, RDH from 1 MiB to 2 GiB and Ring at 4 GiB; all-reduce runs Mesh up to 64 MiB, RDH at 128 and 256 MiB and Ring from 384 MiB; reduce-scatter runs Mesh up to 256 MiB and Ring from 384 MiB; all-to-all stays on Mesh. In SBUF every collective stays on Mesh.',
      'The run scripts request HBM sizes from 8 B to 4 GiB in doublings plus 384 and 768 MiB, and SBUF sizes from 512 B (2 KiB for all-gather) to 8 MiB in doublings plus 6, 12, 16 and 24 MiB. The points come from more than one run: one sweep per collective and memory, extension runs from 384 MiB to 4 GiB in HBM and from 2 to 24 MiB in SBUF (one size per run, except that 1, 2 and 4 GiB share a run), and SBUF all-to-all a day later on another node of the same UltraServer. Where a size was measured twice (22 points) the later file is shown, and the two values agree within 0.30%.',
      'Times are reported by nccom-test, not read from a profiler, and the files carry no spread (no minimum, maximum or percentile). The runs do not check the transferred data. The software is a pre-release Neuron build, so the algorithm thresholds and the largest SBUF size may change with a release. Six other placements and a tuning sweep of the RDH channel buffer were measured upstream and are not shown.',
    ],
    csvNote: (subject: string) =>
      `Trainium3 intra-chip collectives, ${subject}: pre-release build, Neuron runtime 2.35+`,
  },
  zh: {
    aria: 'Trainium3 芯片内集合通信图表：单颗芯片上的四种集合通信，HBM 与 SBUF 对比',
    collective: '集合通信',
    collectiveTooltip: '同时显示四种集合通信，或只显示其中一种的 HBM 与 SBUF 两条曲线。',
    filters: {
      all: '全部集合通信',
      all_gather: 'All-gather',
      all_reduce: 'All-reduce',
      reduce_scatter: 'Reduce-scatter',
      all_to_all: 'All-to-all',
    },
    metric: 'Y 轴',
    metricTooltip: '总线带宽（GB/s），或延迟：nccom-test 报告的单次集合通信平均耗时（µs）。',
    metrics: { bus_bandwidth_gbps: '总线带宽（GB/s）', time_us: '延迟（µs）' },
    subjects: {
      all: '集合通信',
      all_gather: 'All-gather',
      all_reduce: 'All-reduce',
      reduce_scatter: 'Reduce-scatter',
      all_to_all: 'All-to-all',
    },
    titleMetrics: { bus_bandwidth_gbps: '总线带宽', time_us: '延迟' },
    title: (subject: string, metric: string) =>
      `${subject}：单颗 Trainium3 上的${metric}，HBM 与 SBUF 缓冲区对比（预发布版本，Neuron runtime 2.35+）`,
    subtitle: (packages: string) =>
      `trn3.48xlarge，Trainium3 硅片修订版 v2 · nccom-test，bf16，LNC=2 下 4 个 rank · ${packages} · `,
    dates: '2026-11-19 与 2026-11-20',
    xLabel: '消息大小',
    yLabels: {
      bus_bandwidth_gbps: '总线带宽（GB/s）',
      time_us: '单次集合通信的平均耗时（µs）',
    },
    memories: { hbm: 'HBM', sbuf: 'SBUF' },
    memoriesLong: { hbm: 'HBM 到 HBM', sbuf: 'SBUF 到 SBUF' },
    seriesName: (collective: string, memory: string) => `${collective} ${memory}`,
    legendPeak: (name: string, peak: string, size: string) => `${name}：${peak} GB/s @ ${size}`,
    busBandwidth: '总线带宽',
    algorithmBandwidth: '算法带宽',
    time: '平均耗时',
    algorithm: '算法',
    sizeCounts: '消息大小的含义',
    sizeMeanings: {
      all_gather: '输出字节数',
      all_reduce: '每个 rank 的缓冲区字节数',
      reduce_scatter: '输入字节数',
      all_to_all: '每个 rank 的缓冲区字节数',
    },
    iterations: '计时迭代次数',
    sourceFile: (file: string) => `数据文件：${file}`,
    lastWithMissing: (sizes: string) =>
      `这是该集合通信在 SBUF 中有结果的最大消息大小。运行脚本还请求了 ${sizes}，但没有留下结果。`,
    lastRequested: '这是运行脚本请求的最大 SBUF 消息大小。',
    listSeparator: '、',
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definitions: {
        bus_bandwidth_gbps:
          '总线带宽（bus bandwidth）是 nccom-test 给出的归一化速率，并非链路上实际传输的字节数：消息大小除以单次集合通信的平均耗时，在 4 个 rank 下，all-gather、reduce-scatter 和 all-to-all 再乘以 3/4，all-reduce 乘以 3/2。',
        time_us:
          '延迟指 nccom-test 报告的单次集合通信平均耗时，取 50 次计时迭代的平均值。它不是 profiler 测得的时间，数据文件也不包含离散程度。',
      },
      scope:
        '本图只对应单颗 Trainium3 上的一种配置：LNC=2，4 个 rank，每个逻辑 NeuronCore 一个；它不反映跨芯片或跨节点的集合通信。',
      ends: 'HBM 曲线上的台阶来自集合通信库切换算法（Mesh、RDH 或 Ring，见各数据点的提示框）。每条 SBUF 曲线止于有结果的最大消息大小；运行脚本还为 all-reduce、reduce-scatter 和 all-to-all 请求了 24 MiB，但这些运行没有留下结果。',
      article:
        'SemiAnalysis 的 Trainium3 文章正文有四处与这些公开数据文件不一致，描述的似乎是更新的一次运行。在这些文件中，all-reduce 和 reduce-scatter 在 384 MiB 处切换到 Ring，带宽随之下降；all-gather 从 1 MiB 起改用 RDH；SBUF 下的 reduce-scatter 和 all-to-all 都止于 16 MiB。',
    },
    methodology: [
      '每个数据点是 nccom-test 对一种集合通信的一次测量，跨 4 个 rank 进行：在 LNC=2 的单颗 Trainium3 上，每个逻辑 NeuronCore 对应一个 rank，每个逻辑核心由两个物理 NeuronCore 组成。数据类型为 bf16，每个数据点是 10 次 warmup 迭代之后 50 次计时迭代的平均值。HBM 运行把缓冲区放在 HBM 中；SBUF 运行把缓冲区放在片上 SBUF 中（--sb2sb）。',
      '算法带宽等于消息大小除以单次集合通信的平均耗时。总线带宽在此基础上乘以 nccl-tests 的流量系数：rank 数为 n 时，all-gather、reduce-scatter 和 all-to-all 为 (n−1)/n，all-reduce 为 2(n−1)/n，因此 all-reduce 的总线带宽峰值 505 GB/s 对应 337 GB/s 的算法带宽。GB/s 按每秒 10^9 字节计算；消息大小使用二进制单位（KiB、MiB、GiB）。',
      '消息大小沿用 nccom-test 的定义：all-gather 指输出字节数，reduce-scatter 指输入字节数，all-reduce 和 all-to-all 指每个 rank 的缓冲区字节数，因此不同集合通信的曲线并不按每个 rank 搬运的字节数对齐。消息大小不超过 64 KiB 时，单次集合通信的耗时保持在 4.0 至 6.5 µs（SBUF 下的 reduce-scatter 为 11.3 至 13.5 µs），这一段的带宽随消息大小增长，反映的是每次调用的固定延迟，而不是带宽上限。',
      '算法由集合通信库按消息大小选择，并由 nccom-test 报告。在 HBM 中，all-gather 在 512 KiB 及以下使用 Mesh，1 MiB 至 2 GiB 使用 RDH，4 GiB 使用 Ring；all-reduce 在 64 MiB 及以下使用 Mesh，128 MiB 和 256 MiB 使用 RDH，384 MiB 起使用 Ring；reduce-scatter 在 256 MiB 及以下使用 Mesh，384 MiB 起使用 Ring；all-to-all 始终使用 Mesh。在 SBUF 中，四种集合通信始终使用 Mesh。',
      '运行脚本请求的 HBM 消息大小从 8 B 逐次翻倍到 4 GiB，另加 384 MiB 和 768 MiB；SBUF 消息大小从 512 B（all-gather 为 2 KiB）逐次翻倍到 8 MiB，另加 6、12、16 和 24 MiB。这些数据点来自多次运行：每种集合通信和每种内存各一次扫描；HBM 中 384 MiB 至 4 GiB、SBUF 中 2 至 24 MiB 的补充运行（每次运行只测一个消息大小，只有 1、2、4 GiB 合在一次运行中）；以及一天后在同一 UltraServer 的另一个节点上完成的 SBUF all-to-all。同一消息大小测量过两次时（共 22 个数据点），图中显示较晚文件中的数值，两次结果相差不超过 0.30%。',
      '耗时由 nccom-test 报告，并非取自 profiler，数据文件也不包含离散程度（没有最小值、最大值或分位数）。这些运行不校验传输的数据。软件是预发布的 Neuron 版本，算法切换的阈值和 SBUF 可运行的最大消息大小都可能随正式发布而变化。上游还测量了另外六种配置和一组 RDH channel buffer 调优扫描，本页未展示。',
    ],
    csvNote: (subject: string) =>
      `Trainium3 芯片内集合通信，${subject}：预发布版本，Neuron runtime 2.35+`,
  },
} as const;

export function IntraChipCollectivesContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const narrow = useIsMobileViewport();
  const [filter, setFilter] = useState<Filter>('all');
  const [metric, setMetric] = useState<Metric>('bus_bandwidth_gbps');

  // A series without a single result is left out, so it gets no legend entry either.
  const shown = useMemo(
    () =>
      CHART.series.filter(
        (entry) =>
          entry.rows.length > 0 && (filter === 'all' || entry.dimensions.collective === filter),
      ),
    [filter],
  );

  const series = useMemo<Trn3Series[]>(
    () =>
      shown.map((entry) => {
        const collective = entry.dimensions.collective as Collective;
        const memory = entry.dimensions.memory as Memory;
        const summary = SUMMARY.get(entry.key)!;
        // With one collective on the chart its name is in the title, as in the published panels.
        const name =
          filter === 'all'
            ? t.seriesName(t.filters[collective], t.memories[memory])
            : t.memories[memory];
        return {
          key: entry.key,
          label:
            metric === 'bus_bandwidth_gbps'
              ? t.legendPeak(
                  name,
                  wholeRate(trainium3Number(summary, 'peak_bus_bandwidth_gbps')!),
                  formatBytes(trainium3Number(summary, 'peak_size_bytes')!),
                )
              : name,
          color: trainium3SeriesColor(COLLECTIVE_SLOT[collective], theme),
          dash: memory === 'sbuf' ? SBUF_DASH : undefined,
          points: entry.rows.map((row) => ({
            x: trainium3Number(row, 'size_bytes')!,
            y: trainium3Number(row, metric)!,
            seriesKey: entry.key,
            row,
          })),
        };
      }),
    [shown, filter, metric, theme, t],
  );

  /** What to say on the last SBUF point of a series: why the line stops there. */
  const endNote = (seriesKey: string, memory: Memory, size: number): string | undefined => {
    if (
      memory !== 'sbuf' ||
      size !== trainium3Number(SUMMARY.get(seriesKey)!, 'largest_size_bytes')
    )
      return undefined;
    const missing = WITHOUT_RESULT.filter((row: Trainium3Row) => row.series === seriesKey).map(
      (row) => formatBytes(trainium3Number(row, 'size_bytes')!),
    );
    return missing.length === 0
      ? t.lastRequested
      : t.lastWithMissing(missing.join(t.listSeparator));
  };

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const { collective, memory } = shown.find((candidate) => candidate.key === entry.key)!
      .dimensions as { collective: Collective; memory: Memory };
    const bus = { label: t.busBandwidth, value: `${rate(number('bus_bandwidth_gbps'))} GB/s` };
    const time = { label: t.time, value: `${microseconds(number('time_us'))} µs` };
    return {
      title: formatBytes(point.x),
      subtitle: `${t.filters[collective]} · ${t.memoriesLong[memory]}`,
      metrics: [
        ...(metric === 'time_us' ? [time, bus] : [bus, time]),
        {
          label: t.algorithmBandwidth,
          value: `${rate(number('algorithm_bandwidth_gbps'))} GB/s`,
        },
        { label: t.algorithm, value: String(row.algorithm) },
        { label: t.sizeCounts, value: t.sizeMeanings[collective] },
        { label: t.iterations, value: count(number('timed_iterations')) },
      ],
      summary: [
        endNote(entry.key, memory, point.x),
        t.sourceFile(breakable(String(row.source_file))),
      ]
        .filter((part) => part !== undefined)
        .join(' '),
    };
  };

  const subject = t.subjects[filter];

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-intra-chip-collective"
              label={t.collective}
              tooltip={t.collectiveTooltip}
              value={filter}
              options={FILTERS.map((value) => ({ value, label: t.filters[value] }))}
              onChange={setFilter}
              test={TEST}
              control="collective"
            />
            <Trn3Select
              id="trainium3-intra-chip-metric"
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
        key={`${filter}-${metric}`}
        chartId={`trainium3-intra-chip-${filter}`}
        test={TEST}
        series={series}
        curve="linear"
        x={{
          label: t.xLabel,
          scale: 'log',
          tickValues: narrow ? X_TICKS_NARROW : X_TICKS,
          tickFormat: formatBytes,
        }}
        y={
          metric === 'time_us'
            ? { label: t.yLabels[metric], scale: 'log', tickFormat: count }
            : { label: t.yLabels[metric], scale: 'linear' }
        }
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...trainium3ChartTable({ ...CHART, series: shown }),
          notes: [
            t.csvNote(t.filters[filter]),
            ...INTRA_CHIP_COLLECTIVES_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {t.title(subject, t.titleMetrics[metric])}
              <HeadingQualifier>
                {t.subtitle(INTRA_CHIP_COLLECTIVES_RESULT.metadata.run.packages)}
                <span className="whitespace-nowrap">{t.dates}</span>
              </HeadingQualifier>
            </Heading>
          </div>
        }
        footer={
          <Trn3Footer
            result={INTRA_CHIP_COLLECTIVES_RESULT}
            notes={[
              <>
                {t.notes.definitions[metric]}
                {t.notes.scope}
              </>,
              t.notes.ends,
              t.notes.article,
            ]}
            methodology={t.methodology}
          />
        }
      />
    </div>
  );
}
