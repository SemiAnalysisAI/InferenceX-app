'use client';

import { useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useChartChoice, useChartChoices } from '@/hooks/useChartChoice';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';

import { MethodologyFold } from '../../MethodologyFold';
import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { useTrainium3Theme } from '../use-trainium3-theme';
import { Trn3MultiSelect } from '../Trn3MultiSelect';
import { Trn3Select } from '../Trn3Select';
import {
  COLLECTIVE_GENERATIONS,
  COLLECTIVES,
  COLLECTIVES_INTRA_LNC,
  COLLECTIVES_RESULT,
  COLLECTIVES_SOFTWARE,
  type CollectiveConfiguration,
  type CollectiveGeneration,
  type CollectiveRun,
  type CollectiveSoftware,
} from './result';
import {
  COLLECTIVE_COMPARISONS,
  COLLECTIVE_METRICS,
  collectiveComparison,
  collectiveComparisons,
  collectivesCsvTable,
  collectivesSeries,
  sizesWithoutResult,
  type CollectiveComparison,
  type CollectiveMetric,
  type CollectivesSelection,
} from './view-model';

const TEST = 'collectives';
const CHART = 'trainium3-collectives';

const RATIO_COLUMN: Record<CollectiveMetric, string> = {
  bus_bandwidth_gbps: 'trainium3n_vs_trainium3_bus_bandwidth_ratio',
  time_us: 'trainium3n_vs_trainium3_time_ratio',
};

/**
 * Colour is the job and stays the same in every state: one palette slot per world size, and one
 * each for the two cross-rack connections of the two-node job. The slots are chosen so that
 * neighbours in either legend stay apart for colour-vision deficiencies and for full colour
 * vision, in both themes; with the earlier server slot (6) rack and server did not.
 */
const SLOT: Record<CollectiveConfiguration, number> = {
  lnc: 6,
  chip: 3,
  '1n': 2,
  '2n_rack': 0,
  '4n': 7,
  '2n_cable': 4,
  '2n_efa': 5,
};
/**
 * The line pattern carries the rest. Trainium3 is solid and Trainium3n dashed. A run with one
 * rank per node is dotted and has open markers, so it stays apart from the one-group run of the
 * same connection.
 */
const TRAINIUM3N_DASH = '7 4';
const GROUPED_DASH = '2 3';
const TRAINIUM3N_GROUPED_DASH = '7 3 2 3';

/**
 * Axis ticks at every fourth doubling, counted down from 4 GiB. A phone-width plot has room for
 * every other one.
 */
const SIZE_TICKS = Array.from({ length: 8 }, (_, index) => 2 ** (32 - 4 * index)).toReversed();
const NARROW_SIZE_TICKS = SIZE_TICKS.filter(
  (_, index) => (SIZE_TICKS.length - 1 - index) % 2 === 0,
);

/** Keeps a date or a version string on one line: a break after its hyphen reads as a typo. */
const HYPHENATED = /(?<token>[\w.]+(?:-[\w.]+)+)/u;
const unbroken = (text: string) =>
  text.split(HYPHENATED).map((part, index) =>
    index % 2 === 1 ? (
      // eslint-disable-next-line react/no-array-index-key -- the pieces of one fixed string
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );

/** A rate in a tooltip: one decimal from 100 GB/s, two from 1 GB/s, three digits below. */
const rate = (value: number) =>
  value >= 1
    ? value.toLocaleString('en-US', {
        minimumFractionDigits: value >= 100 ? 1 : 2,
        maximumFractionDigits: value >= 100 ? 1 : 2,
      })
    : String(Number(value.toPrecision(3)));
/** nccom-test reports times to 0.01 µs. */
const micros = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value: number) => value.toLocaleString('en-US');
const gigabytes = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 3 });
/** Lets a long file name wrap inside the tooltip: a zero-width space after each underscore. */
const breakable = (fileName: string) => fileName.replaceAll('_', '_​');

const STRINGS = {
  en: {
    aria: 'Trainium3 collectives chart: bandwidth and latency by message size, by world size or by the connection between two nodes',
    collective: 'Collective operation',
    collectiveTooltip:
      'The collective operation nccom-test runs. Message size means output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all.',
    collectives: {
      'all-gather': 'All-gather',
      'all-reduce': 'All-reduce',
      'reduce-scatter': 'Reduce-scatter',
      'all-to-all': 'All-to-all',
    },
    comparison: 'Comparison type',
    comparisonTooltip:
      'World size draws one line per job size, each with every rank in one replica group: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node UltraServer. All-gather also has the exchange between the 2 NeuronCores of one logical NeuronCore (intra-LNC). 2-node connection draws the 128-rank job on two nodes by what joins them: NeuronLink inside one rack, the NeuronLink cable between two racks, or EFA between two racks.',
    comparisons: {
      'world-size': 'World size',
      'two-node-connection': '2-node connection',
    },
    tray: 'Switch tray',
    trayTooltip:
      'Trainium3 is a trn3.48xlarge UltraServer with the Gen1 switch trays of the SemiAnalysis Trainium3 article: two switch planes in each rack. Trainium3n is a trn3n.48xlarge UltraServer with the Gen2 switch trays: its driver reports one switch plane. Select both to draw them on the same graph: Trainium3 lines are solid and Trainium3n lines are dashed, in the colour of the same job. Trainium3n ran a subset of the Trainium3 jobs, so with both selected the graph keeps to the jobs both ran.',
    trays: {
      trainium3: 'Trainium3 (dual switch plane)',
      trainium3n: 'Trainium3n (single switch plane)',
    },
    trayHints: {
      'world-size': 'Trainium3n has no run below one node.',
      'two-node-connection': 'Trainium3n has no cross-rack run.',
    },
    bothTraysHint: (comparison: string, names: string) =>
      `Both selected: ${comparison} only, with the jobs both ran: ${names}.`,
    metric: 'Y-axis',
    metricTooltip:
      'Bus bandwidth is the nccl-tests figure nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce. Latency is the average time of one collective, on a logarithmic axis.',
    metrics: {
      bus_bandwidth_gbps: 'Bus bandwidth (GB/s)',
      time_us: 'Latency (µs)',
    },
    generations: { trainium3: 'Trainium3', trainium3n: 'Trainium3n' },
    subjects: {
      bus_bandwidth_gbps: (collective: string) => `${collective} bus bandwidth`,
      time_us: (collective: string) => `${collective} latency`,
    },
    list: (items: readonly string[]) =>
      items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`,
    titles: {
      'world-size': (subject: string) => `${subject} by world size`,
      'two-node-connection': (subject: string) => `${subject} by 2-node connection`,
    },
    buildLine: (generations: string, build: string) => `on ${generations}: ${build}`,
    runDetails: 'Run details',
    runDetailsLnc: 'Run details and Intra-LNC setup',
    builds: {
      trainium3: 'pre-release build, Neuron runtime 2.35+',
      trainium3n: 'pre-release build',
      both: 'pre-release builds',
    },
    setup: 'nccom-test, bf16, LNC=2, HBM buffers',
    stack: (software: CollectiveSoftware) =>
      `driver ${software.driver}, runtime-lib ${software.runtime_lib}, collectives ${software.collectives}, tools ${software.tools}`,
    dateSeparator: ', ',
    systems: {
      trainium3: (instance: string) => `${instance} UltraServer (4 nodes), silicon revision v2`,
      trainium3n: (instance: string) => `${instance} UltraServer (4 nodes)`,
    },
    comparedStack: (name: string, instance: string, stack: string, dates: string) =>
      `${name} (${instance}): ${stack}, ${dates}`,
    intraLncQualifier: (kernel: string, software: string, date: string) =>
      `Intra-LNC: ${kernel} kernel, ${software}, ${date}`,
    xLabels: {
      'all-gather': 'Message size (output bytes)',
      'all-reduce': 'Message size (buffer bytes per rank)',
      'reduce-scatter': 'Message size (input bytes)',
      'all-to-all': 'Message size (buffer bytes per rank)',
    },
    yLabels: {
      bus_bandwidth_gbps: 'Bus bandwidth (GB/s)',
      time_us: 'Average time per collective (µs, log scale)',
    },
    seriesNames: {
      'world-size': {
        lnc: 'Intra-LNC',
        chip: 'Chip',
        '1n': 'Node',
        '2n_rack': 'Rack',
        '4n': 'Server',
      },
      'two-node-connection': {
        '2n_rack': 'Same-rack NeuronLink',
        '2n_cable': 'Cross-rack NeuronLink',
        '2n_efa': 'Cross-rack EFA',
      },
    },
    seriesNamesInSentence: {
      'world-size': {
        lnc: 'intra-LNC',
        chip: 'chip',
        '1n': 'node',
        '2n_rack': 'rack',
        '4n': 'server',
      },
      'two-node-connection': {
        '2n_rack': 'same-rack NeuronLink',
        '2n_cable': 'cross-rack NeuronLink',
        '2n_efa': 'cross-rack EFA',
      },
    },
    worldSizeName: (name: string, ranks: string) => `${name} (${ranks} ranks)`,
    groupedName: (name: string, ranks: string) => `${name}, ${ranks}-rank groups`,
    scopes: {
      lnc: '2 NeuronCores of 1 logical NeuronCore',
      chip: '1 chip',
      '1n': '1 node',
      '2n_rack': '1 rack, 2 nodes',
      '4n': '1 server (UltraServer), 4 nodes',
      '2n_cable': '2 nodes in different racks (peers)',
      '2n_efa': '2 nodes in different racks (not peers)',
    },
    links: {
      lnc: 'none (inside one logical NeuronCore)',
      chip: 'none (inside one chip)',
      '1n': 'none (inside one node)',
      '2n_rack': 'NeuronLink, same rack',
      '4n': 'NeuronLink, two racks',
      '2n_cable': 'NeuronLink, cross-rack cable between peers',
      '2n_efa': 'EFA, cross-rack between non-peers',
    },
    tooltipTitle: (collective: string, size: string) => `${collective} at ${size}`,
    tooltipSubtitle: (generation: string, scope: string) => `${generation} · ${scope}`,
    bandwidth: 'Bus bandwidth',
    latency: 'Average time per collective',
    algorithmBandwidth: 'Algorithm bandwidth (size ÷ time)',
    ranksOneGroup: 'Ranks, one replica group',
    ranksGrouped: (groups: string, size: string) => `Ranks, ${groups} groups of ${size}`,
    buffers: 'Buffers',
    bufferNames: { hbm: 'HBM', sbuf: 'SBUF (--sb2sb)' },
    algorithm: 'Algorithm picked by the library',
    iterations: (warmup: string) => `Timed iterations, after ${warmup} warm-up`,
    ratios: {
      bus_bandwidth_gbps: 'Trainium3n ÷ Trainium3 bus bandwidth',
      time_us: 'Trainium3n ÷ Trainium3 time',
    },
    intraLnc: {
      latency: 'Median time per operation',
      sent: 'Sent by each NeuronCore',
      ranks: 'Ranks (physical NeuronCores)',
      buffers: 'SBUF tiles',
      kernel: 'Kernel',
      kernelValue: (kernel: string) => `${kernel}, standard DMA`,
      observations: (operations: string, discarded: string) =>
        `Observations, each ${operations} operations with the first ${discarded} discarded`,
      summary: (software: string) =>
        `Not an nccom-test run: an NKI kernel timed by the device profiler, on the ${software}.`,
    },
    link: (link: string) => `Link between nodes: ${link}.`,
    efa: (amount: string) => `EFA transmit over the whole sweep: ${amount} GB.`,
    lastWithMissing: (sizes: string) =>
      `Largest size with a result: ${sizes} was requested as well and left none.`,
    source: (date: string, file: string) => `Run ${date}, source ${file}`,
    listSeparator: ', ',
    sentenceGap: ' ',
    csvNote: (collective: string, comparison: string, generations: string) =>
      `Trainium3 collectives, ${collective}, ${comparison}: ${generations}`,
  },
  zh: {
    // zh pending: English placeholders below until the final translation pass.
    aria: 'Trainium3 collectives chart: bandwidth and latency by message size, by world size or by the connection between two nodes',
    collective: 'Collective operation',
    collectiveTooltip:
      'nccom-test 运行的集合通信操作。消息大小的含义因操作而异：all-gather 为输出字节数，reduce-scatter 为输入字节数，all-reduce 和 all-to-all 为每个 rank 的缓冲区字节数。',
    collectives: {
      'all-gather': 'All-gather',
      'all-reduce': 'All-reduce',
      'reduce-scatter': 'Reduce-scatter',
      'all-to-all': 'All-to-all',
    },
    comparison: 'Comparison type',
    comparisonTooltip:
      'World size draws one line per job size, each with every rank in one replica group: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node UltraServer. All-gather also has the exchange between the 2 NeuronCores of one logical NeuronCore (intra-LNC). 2-node connection draws the 128-rank job on two nodes by what joins them: NeuronLink inside one rack, the NeuronLink cable between two racks, or EFA between two racks.',
    comparisons: {
      'world-size': 'World size',
      'two-node-connection': '2-node connection',
    },
    tray: 'Switch tray',
    trayTooltip:
      'Trainium3 is a trn3.48xlarge UltraServer with the Gen1 switch trays of the SemiAnalysis Trainium3 article: two switch planes in each rack. Trainium3n is a trn3n.48xlarge UltraServer with the Gen2 switch trays: its driver reports one switch plane. Select both to draw them on the same graph: Trainium3 lines are solid and Trainium3n lines are dashed, in the colour of the same job. Trainium3n ran a subset of the Trainium3 jobs, so with both selected the graph keeps to the jobs both ran.',
    trays: {
      trainium3: 'Trainium3 (dual switch plane)',
      trainium3n: 'Trainium3n (single switch plane)',
    },
    trayHints: {
      'world-size': 'Trainium3n has no run below one node.',
      'two-node-connection': 'Trainium3n has no cross-rack run.',
    },
    bothTraysHint: (comparison: string, names: string) =>
      `Both selected: ${comparison} only, with the jobs both ran: ${names}.`,
    metric: 'Y 轴',
    metricTooltip:
      'Bus bandwidth is the nccl-tests figure nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce. Latency is the average time of one collective, on a logarithmic axis.',
    metrics: {
      bus_bandwidth_gbps: '总线带宽（GB/s）',
      time_us: '延迟（µs）',
    },
    generations: { trainium3: 'Trainium3', trainium3n: 'Trainium3n' },
    subjects: {
      bus_bandwidth_gbps: (collective: string) => `${collective} 总线带宽`,
      time_us: (collective: string) => `${collective} 延迟`,
    },
    list: (items: readonly string[]) =>
      items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`,
    titles: {
      'world-size': (subject: string) => `${subject}（按通信组规模）`,
      'two-node-connection': (subject: string) => `${subject}（按双节点连接方式）`,
    },
    buildLine: (generations: string, build: string) => `${generations} · ${build}`,
    runDetails: '测试详情',
    runDetailsLnc: '测试详情与 Intra-LNC 配置',
    builds: {
      trainium3: '预发布版本，Neuron runtime 2.35+',
      trainium3n: '预发布版本',
      both: '预发布版本',
    },
    setup: 'nccom-test，bf16，LNC=2，HBM 缓冲区',
    stack: (software: CollectiveSoftware) =>
      `driver ${software.driver}，runtime-lib ${software.runtime_lib}，collectives ${software.collectives}，tools ${software.tools}`,
    dateSeparator: '、',
    systems: {
      trainium3: (instance: string) => `${instance} UltraServer（4 个节点），硅片修订版 v2`,
      trainium3n: (instance: string) => `${instance} UltraServer（4 个节点）`,
    },
    comparedStack: (name: string, instance: string, stack: string, dates: string) =>
      `${name}（${instance}）：${stack}，${dates}`,
    intraLncQualifier: (kernel: string, software: string, date: string) =>
      `Intra-LNC: ${kernel} kernel, ${software}, ${date}`,
    xLabels: {
      'all-gather': '消息大小（输出字节数）',
      'all-reduce': '消息大小（每个 rank 的缓冲区字节数）',
      'reduce-scatter': '消息大小（输入字节数）',
      'all-to-all': '消息大小（每个 rank 的缓冲区字节数）',
    },
    yLabels: {
      bus_bandwidth_gbps: '总线带宽（GB/s）',
      time_us: '单次集合通信的平均耗时（µs，对数坐标）',
    },
    seriesNames: {
      'world-size': {
        lnc: 'Intra-LNC',
        chip: 'Chip',
        '1n': 'Node',
        '2n_rack': 'Rack',
        '4n': 'Server',
      },
      'two-node-connection': {
        '2n_rack': 'Same-rack NeuronLink',
        '2n_cable': 'Cross-rack NeuronLink',
        '2n_efa': 'Cross-rack EFA',
      },
    },
    seriesNamesInSentence: {
      'world-size': {
        lnc: 'intra-LNC',
        chip: 'chip',
        '1n': 'node',
        '2n_rack': 'rack',
        '4n': 'server',
      },
      'two-node-connection': {
        '2n_rack': 'same-rack NeuronLink',
        '2n_cable': 'cross-rack NeuronLink',
        '2n_efa': 'cross-rack EFA',
      },
    },
    worldSizeName: (name: string, ranks: string) => `${name} (${ranks} ranks)`,
    groupedName: (name: string, ranks: string) => `${name}, ${ranks}-rank groups`,
    scopes: {
      lnc: '2 NeuronCores of 1 logical NeuronCore',
      chip: '1 颗芯片',
      '1n': '1 个节点',
      '2n_rack': '1 个机架，2 个节点',
      '4n': '1 server (UltraServer), 4 nodes',
      '2n_cable': '分属两个机架的 2 个节点（互为对端）',
      '2n_efa': '分属两个机架的 2 个节点（非对端）',
    },
    links: {
      lnc: 'none (inside one logical NeuronCore)',
      chip: '无（单颗芯片内部）',
      '1n': '无（单个节点内部）',
      '2n_rack': 'NeuronLink，同一机架',
      '4n': 'NeuronLink，两个机架',
      '2n_cable': 'NeuronLink，对端节点之间的跨机架线缆',
      '2n_efa': 'EFA，非对端节点之间跨机架',
    },
    tooltipTitle: (collective: string, size: string) => `${collective}，${size}`,
    tooltipSubtitle: (generation: string, scope: string) => `${generation} · ${scope}`,
    bandwidth: '总线带宽',
    latency: '单次集合通信的平均耗时',
    algorithmBandwidth: '算法带宽（大小 ÷ 时间）',
    ranksOneGroup: 'rank 数，同属一个 replica group',
    ranksGrouped: (groups: string, size: string) => `rank 数，分为 ${groups} 组，每组 ${size} 个`,
    buffers: 'Buffers',
    bufferNames: { hbm: 'HBM', sbuf: 'SBUF (--sb2sb)' },
    algorithm: '库选用的算法',
    iterations: (warmup: string) => `计时迭代次数（warmup ${warmup} 次之后）`,
    ratios: {
      bus_bandwidth_gbps: 'Trainium3n ÷ Trainium3 总线带宽',
      time_us: 'Trainium3n ÷ Trainium3 耗时',
    },
    intraLnc: {
      latency: 'Median time per operation',
      sent: 'Sent by each NeuronCore',
      ranks: 'Ranks (physical NeuronCores)',
      buffers: 'SBUF tiles',
      kernel: 'Kernel',
      kernelValue: (kernel: string) => `${kernel}, standard DMA`,
      observations: (operations: string, discarded: string) =>
        `Observations, each ${operations} operations with the first ${discarded} discarded`,
      summary: (software: string) =>
        `Not an nccom-test run: an NKI kernel timed by the device profiler, on the ${software}.`,
    },
    link: (link: string) => `节点间链路：${link}。`,
    efa: (amount: string) => `整轮测试期间的 EFA 发送量：${amount} GB。`,
    lastWithMissing: (sizes: string) =>
      `Largest size with a result: ${sizes} was requested as well and left none.`,
    source: (date: string, file: string) => `运行日期 ${date}，数据文件 ${file}`,
    listSeparator: '、',
    sentenceGap: '',
    csvNote: (collective: string, comparison: string, generations: string) =>
      `Trainium3 collectives, ${collective}, ${comparison}: ${generations}`,
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

const DEFAULT_GENERATIONS: readonly CollectiveGeneration[] = ['trainium3'];

/**
 * The name of a run in the legend, under the heading of its generation: a world size with its
 * ranks, or a connection.
 */
function runLabel(t: Strings, run: CollectiveRun, comparison: CollectiveComparison): string {
  const name = (t.seriesNames[comparison] as Partial<Record<CollectiveConfiguration, string>>)[
    run.configuration
  ];
  if (name === undefined)
    throw new Error(`Trainium3 collectives: ${run.series} has no name in ${comparison}`);
  const sized = comparison === 'world-size' ? t.worldSizeName(name, count(run.ranks)) : name;
  return run.replica_groups === 'one_rank_per_node'
    ? t.groupedName(sized, count(run.group_ranks))
    : sized;
}

/** Trainium3n is dashed; a run with one rank per node is dotted. */
function runDash(run: CollectiveRun): string | undefined {
  const grouped = run.replica_groups === 'one_rank_per_node';
  if (run.generation === 'trainium3n') return grouped ? TRAINIUM3N_GROUPED_DASH : TRAINIUM3N_DASH;
  return grouped ? GROUPED_DASH : undefined;
}

export function CollectivesContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const narrow = useIsMobileViewport();
  const [collective, setCollective] = useChartChoice('u_collective', COLLECTIVES);
  // The comparison the reader asked for. With both switch trays selected only World size has
  // jobs to compare on both, so the choice is kept for when one tray is removed again.
  const [preferredComparison, setPreferredComparison] = useChartChoice(
    'u_comparison',
    COLLECTIVE_COMPARISONS,
  );
  const [generations, setGenerations] = useChartChoices(
    'u_trays',
    COLLECTIVE_GENERATIONS,
    DEFAULT_GENERATIONS,
  );
  const [metric, setMetric] = useChartChoice('u_metric', COLLECTIVE_METRICS);
  const comparisons = collectiveComparisons(COLLECTIVES_RESULT, collective, generations);
  const comparison = collectiveComparison(
    COLLECTIVES_RESULT,
    collective,
    generations,
    preferredComparison,
  );

  const selection = useMemo<CollectivesSelection>(
    () => ({ collective, comparison, generations }),
    [collective, comparison, generations],
  );

  // Every selection has at least one line: Trainium3n alone still has its one-rack job.
  const model = useMemo(
    () => collectivesSeries(COLLECTIVES_RESULT, selection, metric),
    [selection, metric],
  );
  const runByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry.run])), [model]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: runLabel(t, entry.run, comparison),
        section: t.generations[entry.run.generation],
        color: trainium3SeriesColor(SLOT[entry.run.configuration], theme),
        dash: runDash(entry.run),
        marker: entry.run.replica_groups === 'one_rank_per_node' ? 'open' : undefined,
        points: entry.points,
      })),
    [model, comparison, theme, t],
  );

  const ticks = useMemo(() => {
    const sizes = model.flatMap((entry) => entry.points.map((point) => point.x));
    const [first, last] = [Math.min(...sizes), Math.max(...sizes)];
    return (narrow ? NARROW_SIZE_TICKS : SIZE_TICKS).filter(
      (size) => size >= first && size <= last,
    );
  }, [model, narrow]);

  // What the caption names: the generations that have a line, not those merely selected.
  const drawnGenerations = COLLECTIVE_GENERATIONS.filter((generation) =>
    model.some((entry) => entry.run.generation === generation),
  );
  const generationList = t.list(drawnGenerations.map((generation) => t.generations[generation]));
  const subject = t.subjects[metric](t.collectives[collective]);
  const title = t.titles[comparison](subject);
  const buildLine = t.buildLine(
    generationList,
    t.builds[drawnGenerations.length > 1 ? 'both' : (drawnGenerations[0] ?? 'trainium3')],
  );

  // The intra-LNC exchange, when it is one of the lines: another benchmark on another build.
  const intraLnc = model.find((entry) => entry.run.benchmark === 'nki-sendrecv');

  const runDetails = useMemo(() => {
    // The stacks below are those of the nccom-test runs.
    const tool = model.filter((entry) => entry.run.benchmark === 'nccom-test');
    const dates = (generation: CollectiveGeneration) =>
      [
        ...new Set(
          tool
            .filter((entry) => entry.run.generation === generation)
            .map((entry) => entry.run.run_date!),
        ),
      ]
        .toSorted()
        .join(t.dateSeparator);
    const stack = (generation: CollectiveGeneration) => t.stack(COLLECTIVES_SOFTWARE[generation]);
    const instance = (generation: CollectiveGeneration) =>
      COLLECTIVES_SOFTWARE[generation].instance_type;
    const drawn = COLLECTIVE_GENERATIONS.filter((generation) =>
      tool.some((entry) => entry.run.generation === generation),
    );
    const parts =
      drawn.length === 1
        ? [t.systems[drawn[0]](instance(drawn[0])), stack(drawn[0]), t.setup, dates(drawn[0])]
        : [
            ...drawn.map((generation) =>
              t.comparedStack(
                t.generations[generation],
                instance(generation),
                stack(generation),
                dates(generation),
              ),
            ),
            t.setup,
          ];
    return [
      ...parts,
      ...(intraLnc === undefined
        ? []
        : [
            t.intraLncQualifier(
              COLLECTIVES_INTRA_LNC.kernel,
              COLLECTIVES_INTRA_LNC.software,
              intraLnc.run.run_date!,
            ),
          ]),
    ];
  }, [model, intraLnc, t]);

  // The jobs both selected trays ran, as the hint under the control names them.
  const sharedNames = t.list([
    ...new Set(
      model.map(
        (entry) =>
          (t.seriesNamesInSentence[comparison] as Partial<Record<CollectiveConfiguration, string>>)[
            entry.run.configuration
          ]!,
      ),
    ),
  ]);

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const run = runByKey.get(entry.key)!;
    const number = (column: string) => trainium3Number(row, column);
    const bandwidth = { label: t.bandwidth, value: `${rate(number('bus_bandwidth_gbps')!)} GB/s` };
    const heading = t.tooltipTitle(t.collectives[collective], formatBytes(point.x));
    const subtitle = t.tooltipSubtitle(t.generations[run.generation], t.scopes[run.configuration]);
    const source = t.source(String(row.run_date), breakable(String(row.source_file)));

    if (run.benchmark === 'nki-sendrecv') {
      const latency = { label: t.intraLnc.latency, value: `${micros(number('time_us')!)} µs` };
      return {
        title: heading,
        subtitle,
        metrics: [
          ...(metric === 'time_us' ? [latency, bandwidth] : [bandwidth, latency]),
          // The output of the 2-rank all-gather is what both NeuronCores send.
          { label: t.intraLnc.sent, value: formatBytes(point.x / run.ranks) },
          { label: t.intraLnc.ranks, value: count(run.ranks) },
          { label: t.buffers, value: t.intraLnc.buffers },
          { label: t.intraLnc.kernel, value: t.intraLnc.kernelValue(COLLECTIVES_INTRA_LNC.kernel) },
          {
            label: t.intraLnc.observations(
              count(COLLECTIVES_INTRA_LNC.operations),
              count(COLLECTIVES_INTRA_LNC.operations_discarded),
            ),
            value: count(COLLECTIVES_INTRA_LNC.observations),
          },
        ],
        summary: [t.intraLnc.summary(COLLECTIVES_INTRA_LNC.software), source].join(t.sentenceGap),
      };
    }

    const ratio = number(RATIO_COLUMN[metric]);
    const algorithmBandwidth = {
      label: t.algorithmBandwidth,
      value: `${rate(number('algorithm_bandwidth_gbps')!)} GB/s`,
    };
    const latency = { label: t.latency, value: `${micros(number('time_us')!)} µs` };
    // Why a line stops: a larger size was requested and has no result.
    const larger =
      run.status === 'partial' && point.x === run.last_message_bytes
        ? sizesWithoutResult(COLLECTIVES_RESULT, run).filter((size) => size > point.x)
        : [];
    return {
      title: heading,
      subtitle,
      metrics: [
        // The plotted quantity leads.
        ...(metric === 'time_us'
          ? [latency, bandwidth, algorithmBandwidth]
          : [bandwidth, algorithmBandwidth, latency]),
        { label: t.algorithm, value: String(row.algorithm) },
        {
          label:
            run.replica_groups === 'one_group'
              ? t.ranksOneGroup
              : t.ranksGrouped(count(run.groups), count(run.group_ranks)),
          value: count(run.ranks),
        },
        { label: t.buffers, value: t.bufferNames[run.buffer] },
        {
          label: t.iterations(count(run.warmup_iterations!)),
          value: count(run.timed_iterations!),
        },
        ...(ratio === null ? [] : [{ label: t.ratios[metric], value: `${ratio.toFixed(2)}×` }]),
      ],
      summary: [
        t.link(t.links[run.configuration]),
        ...(run.efa_tx_gb === null ? [] : [t.efa(gigabytes(run.efa_tx_gb))]),
        ...(larger.length === 0
          ? []
          : [t.lastWithMissing(larger.map(formatBytes).join(t.listSeparator))]),
        source,
      ].join(t.sentenceGap),
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartSummary={[
          t.collectives[collective],
          t.comparisons[comparison],
          generations.map((value) => t.trays[value]).join(', '),
          t.metrics[metric],
        ]}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-collectives-collective"
              label={t.collective}
              tooltip={t.collectiveTooltip}
              value={collective}
              options={COLLECTIVES.map((value) => ({ value, label: t.collectives[value] }))}
              onChange={setCollective}
              test={TEST}
              control="collective"
            />
            <Trn3Select
              id="trainium3-collectives-comparison"
              label={t.comparison}
              tooltip={t.comparisonTooltip}
              value={comparison}
              options={comparisons.map((value) => ({ value, label: t.comparisons[value] }))}
              onChange={setPreferredComparison}
              test={TEST}
              control="comparison"
            />
            <Trn3MultiSelect
              id="trainium3-collectives-tray"
              label={t.tray}
              tooltip={t.trayTooltip}
              values={generations}
              options={COLLECTIVE_GENERATIONS.map((value) => ({ value, label: t.trays[value] }))}
              onChange={setGenerations}
              hint={
                generations.length > 1
                  ? t.bothTraysHint(t.comparisons[comparison], sharedNames)
                  : generations.includes('trainium3n')
                    ? t.trayHints[comparison]
                    : undefined
              }
              className="col-span-2 xl:col-span-1"
              test={TEST}
              control="switch_tray"
            />
            <Trn3Select
              id="trainium3-collectives-metric"
              className="col-span-2 xl:col-span-1"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={COLLECTIVE_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
          </>
        }
      />

      <Trn3LineChart
        key={JSON.stringify([selection, metric])}
        chartId={CHART}
        test={TEST}
        series={series}
        curve="linear"
        x={{
          label: t.xLabels[collective],
          scale: 'log',
          tickValues: ticks,
          tickFormat: formatBytes,
        }}
        y={
          metric === 'time_us'
            ? { label: t.yLabels[metric], scale: 'log', tickFormat: count }
            : { label: t.yLabels[metric], scale: 'linear' }
        }
        tooltip={tooltip}
        csv={() => ({
          ...collectivesCsvTable(COLLECTIVES_RESULT, selection),
          notes: [
            t.csvNote(t.collectives[collective], t.comparisons[comparison], generationList),
            ...COLLECTIVES_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>
                {buildLine}
                {/* The PNG keeps all run conditions, independent of the disclosure state. */}
                <span className="export-only hidden">
                  <span className="mt-1 block whitespace-normal">
                    {unbroken(runDetails.join(' · '))}
                  </span>
                </span>
              </HeadingQualifier>
            </Heading>
            <div className="no-export">
              <MethodologyFold title={intraLnc ? t.runDetailsLnc : t.runDetails} testId={CHART}>
                <ul className="divide-y divide-border border-y border-border text-sm leading-5">
                  {runDetails.map((part) => (
                    <li key={part} className="py-2">
                      {unbroken(part)}
                    </li>
                  ))}
                </ul>
              </MethodologyFold>
            </div>
          </div>
        }
        footer={<Trn3Footer result={COLLECTIVES_RESULT} />}
      />
    </div>
  );
}
