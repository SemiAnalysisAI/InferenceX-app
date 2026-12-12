'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { sourceLinkClassName } from '@/components/ui/result-context';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { hasTrainium3Test } from '../tests';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3MultiSelect } from '../Trn3MultiSelect';
import { Trn3Select } from '../Trn3Select';
import {
  COLLECTIVE_GENERATIONS,
  COLLECTIVES,
  COLLECTIVES_INTRA_LNC,
  COLLECTIVES_RESULT,
  COLLECTIVES_SOFTWARE,
  type Collective,
  type CollectiveConfiguration,
  type CollectiveGeneration,
  type CollectiveRun,
  type CollectiveSoftware,
} from './result';
import {
  COLLECTIVE_METRICS,
  collectiveComparison,
  collectiveComparisons,
  collectivesCsvTable,
  collectivesSeries,
  leftOutRuns,
  missingRuns,
  sizesWithoutResult,
  sweepKey,
  type CollectiveComparison,
  type CollectiveMetric,
  type CollectivesSelection,
} from './view-model';

const TEST = 'collectives';
const CHART = 'trainium3-collectives';
const TOPOLOGY_PATH = '/ubx/trainium3/topology';
const INTRA_LNC_PATH = '/ubx/trainium3/intra-lnc-communication';
/** A note links to another view once that view is in the menu. */
const HAS_TOPOLOGY_VIEW = hasTrainium3Test('topology');
const HAS_INTRA_LNC_VIEW = hasTrainium3Test('intra-lnc-communication');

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

/** Three significant digits, for a figure quoted in a note. */
const brief = (value: number) =>
  value >= 100 ? Math.round(value).toLocaleString('en-US') : value.toFixed(value >= 10 ? 1 : 2);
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
      'world-size': (subject: string, generations: string, build: string) =>
        `${subject} by world size on ${generations}: ${build}`,
      'two-node-connection': (subject: string, generations: string, build: string) =>
        `${subject} by 2-node connection on ${generations}: ${build}`,
    },
    builds: {
      trainium3: 'pre-release build, Neuron runtime 2.35+',
      trainium3n: 'pre-release build',
      both: 'pre-release builds',
    },
    setup: 'nccom-test, bf16, LNC=2, HBM buffers',
    stack: (software: CollectiveSoftware) =>
      `driver ${software.driver}, runtime-lib ${software.runtime_lib}, collectives ${software.collectives}, tools ${software.tools}`,
    dateSeparator: ', ',
    qualifiers: {
      trainium3: (instance: string, stack: string, setup: string, dates: string) =>
        `${instance} UltraServer (4 nodes), silicon revision v2 · ${stack} · ${setup} · ${dates}`,
      trainium3n: (instance: string, stack: string, setup: string, dates: string) =>
        `${instance} UltraServer (4 nodes) · ${stack} · ${setup} · ${dates}`,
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
    generationName: (generation: string, name: string) => `${generation} ${name}`,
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
    missing: (items: string) => `No line here, because every requested size failed: ${items}.`,
    missingSeparator: '; ',
    listSeparator: ', ',
    sentenceGap: ' ',
    noteGap: ' ',
    notRun: (generation: string, names: string) => `Not run on ${generation}: ${names}.`,
    leftOut: (names: string) =>
      `Both switch trays are selected, so the graph draws only the jobs with a result on both. Left out: ${names}.`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definitions: {
        bus_bandwidth_gbps:
          'Bus bandwidth is the nccl-tests figure that nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce, where n is the number of ranks in one replica group. It is a normalized rate for comparing collectives, not the traffic on any one link.',
        time_us:
          'Latency is the average time of one collective over 50 timed iterations, as nccom-test reports it. It is not a profiler time, and the files carry no spread.',
      },
      comparisons: {
        'world-size':
          'Each world size from chip to server is one job in which every NeuronCore of its chips takes part at LNC=2, as one replica group with the buffers in HBM: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node server (one UltraServer). Dips and steps in a line are changes of algorithm by the collectives library; a point’s tooltip names the algorithm.',
        'two-node-connection':
          'Every line is the same 128-rank job on two nodes, with the buffers in HBM. The two nodes are in one rack and joined by NeuronLink, or in different racks and joined by the NeuronLink cable between peer nodes, or in different racks and joined by EFA because they are not peers. A point’s tooltip names the algorithm the collectives library picked.',
      },
      topologyLink: 'UltraServer Topology',
      topologyAfter: {
        'world-size': ' shows which links each world size uses.',
        'two-node-connection': ' shows these links.',
      },
      intraLnc: (largest: string) =>
        `The Intra-LNC line is not an nccom-test run. It is the nisa.sendrecv kernel between the two physical NeuronCores of one logical NeuronCore, read as a 2-rank all-gather: its message size is twice the bytes each NeuronCore sends, and its bandwidth is the bytes one NeuronCore sends ÷ the time per operation, which is the bus bandwidth formula with n = 2. The data stay in SBUF, the time is a median from the device profiler, and the run used the Neuron SDK 2.33 container, so the line is not on the same footing as the others. It ends at ${largest} per NeuronCore, the largest size measured.`,
      intraLncLink: 'Intra-LNC Communication',
      intraLncAfter: ' has the other kernels of that benchmark.',
      article: {
        'all-gather':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-gather moves from Mesh to RDH at 4 MiB and holds its plateau to 4 GiB. Here it moves to RDH at 1 MiB and to Ring at 4 GiB, where the chip line drops.',
        'all-reduce':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-reduce stays on Mesh and holds its plateau to 4 GiB. Here the library switches to RDH at 128 MiB and to Ring at 384 MiB, where the chip line drops.',
        'reduce-scatter':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there reduce-scatter stays on Mesh and holds its plateau to 4 GiB. Here the library switches to Ring at 384 MiB, where the chip line drops.',
        'all-to-all': undefined,
      },
      generations:
        'Trainium3 and Trainium3n ran different pre-release Neuron builds on different UltraServers, so a difference between them combines hardware and software.',
      groups:
        'One rank per node means 64 replica groups of 2 ranks at once; it is the grouping AWS supports for all-to-all over EFA. With n = 2 its bus bandwidth is not on the same footing as one 128-rank group, so compare a grouped line only with another grouped line.',
      groupsEfa: (peak: string, largest: string) =>
        `Over EFA the grouped run went up to ${largest} and peaks at ${peak} GB/s in the public data (the article says 8 GB/s).`,
    },
    methodology: [
      'Each point is one nccom-test measurement: the average time of one collective over 50 timed iterations after 10 warm-up iterations, on bf16 data at LNC=2, where a rank is one logical NeuronCore made of two physical NeuronCores. Every NeuronCore of every chip in the job takes part: 4 ranks on one chip, 64 on one node, 128 on two nodes and 256 on the four-node UltraServer, as a single replica group unless stated. The iteration counts of the node, rack and server runs are those of the documented commands; the result files do not record them. The Intra-LNC line of all-gather is the one exception and is described in the last paragraph.',
      'Sizes follow the nccl-tests grid from 8 B to 4 GiB in powers of two; the chip scale adds 384 and 768 MiB. Message size means output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all, so the curves of different collectives are not aligned on bytes moved per rank. All-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group (8 B at 4 ranks, 128 B at 64, 256 B at 128 and 512 B at 256), so their lines start at a larger size than all-reduce.',
      'Bus bandwidth, algorithm bandwidth and time are the values nccom-test reports; nothing is recomputed, averaged or smoothed here, and a line joins its measured points with straight segments. GB/s is 10^9 bytes per second; sizes are binary (KiB, MiB, GiB). Upstream does not say where the tool places its timer and there is no device profile for these runs, so the time cannot be taken as on-device time. Each configuration was run once: there are no repeats, spread or percentiles, and the runs do not check the transferred data. Up to about 64 KiB the time of one collective stays nearly constant, so bandwidth there grows with size and reflects fixed per-call latency, not a bandwidth limit.',
      'The library picks an algorithm for each size (Mesh, RDH, Kangaring, Hier or Ring), so a dip in a curve can mark a switch between them. On one chip, all-gather runs Mesh up to 512 KiB, RDH from 1 MiB to 2 GiB and Ring at 4 GiB; all-reduce runs Mesh up to 64 MiB, RDH at 128 and 256 MiB and Ring from 384 MiB; reduce-scatter runs Mesh up to 256 MiB and Ring from 384 MiB; all-to-all stays on Mesh. Timings over EFA at small sizes are erratic and are plotted as measured.',
      'The chip-scale points come from two runs on one Trainium3 chip: a sweep per collective from 8 B to 4 GiB, and extension runs from 384 MiB to 4 GiB. Where a size was measured twice (16 points) the later file is shown, and the two values agree within 0.17%. The published cross-node figure draws its one-chip line from the first file alone, so it has 30 sizes where this page has 32 and prints an all-to-all peak of 293 GB/s where this page has 294.',
      'Node sets are UltraServer indices. On Trainium3, one node is node 0, one rack is nodes 0 and 1, the cross-rack NeuronLink pair is nodes 0 and 3 (peers joined by a cable), the EFA pair is nodes 0 and 2 (not peers) and the server is all four. On Trainium3n the runs start from node 2, whose rack is nodes 2 and 3. The rack split and the peer pairs are read from the Neuron driver, not measured. EFA transmit counters read before and after each sweep show which path it used: the EFA pair sent at least 257 GB in every sweep that passed a size, while every other multi-node sweep sent at most 0.002 GB and therefore stayed on NeuronLink.',
      'One rank per node is the replica grouping AWS supports for all-to-all over EFA: 64 groups of 2 ranks run at once. The same grouping was run inside a rack, failed at every size over cross-rack NeuronLink and on four nodes, and was not run on Trainium3n. Runs with the buffers in the on-chip SBUF (--sb2sb) exist on one chip and on one node; they are in the API result and are not drawn here.',
      'Trainium3 is a four-node trn3.48xlarge UltraServer (64 chips; the Gen1 switch trays of the SemiAnalysis Trainium3 article, with two switch planes in each rack). Trainium3n is a four-node trn3n.48xlarge UltraServer (the article’s Gen2 switch trays; its driver reports one switch plane, a switch inside each rack and direct links between the two racks). Both ran pre-release Neuron builds, so the algorithm thresholds may change with a release. Not measured on Trainium3n: inside one logical NeuronCore, one chip, two nodes in different racks, one rank per node, and all-to-all on the four-node server. Six other one-chip placements and a tuning sweep of the RDH channel buffer were measured upstream and are not shown.',
      'The Intra-LNC line of all-gather comes from another benchmark: the NKI kernel nisa.sendrecv over the standard DMA. At LNC=2 the two physical NeuronCores that share an HBM stack run one kernel, and here each of them is a rank. Each loads a bf16 tile of 128 partitions into SBUF, sends it to its peer and receives the peer’s tile, 64 times back to back. A point is the median over 6 observations (2 NeuronCores by 3 profiled executions) of the interval between the ends of consecutive operations, read from the device profile after the first 8 operations are discarded. Read as an all-gather of 2 ranks, the output is twice the tile, and the bytes one NeuronCore sends ÷ that time equal output ÷ time × (n−1)/n. The sweep covers 512 B to 14 MiB per NeuronCore on one chip of a trn3.48xlarge, on the Neuron SDK 2.33 container with NKI 0.7, and the runs do not compare outputs. The same medians are the sendrecv chart of the Intra-LNC Communication view.',
    ],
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
      'world-size': (subject: string, generations: string, build: string) =>
        `${subject} by world size on ${generations}: ${build}`,
      'two-node-connection': (subject: string, generations: string, build: string) =>
        `${subject} by 2-node connection on ${generations}: ${build}`,
    },
    builds: {
      trainium3: 'pre-release build, Neuron runtime 2.35+',
      trainium3n: 'pre-release build',
      both: 'pre-release builds',
    },
    setup: 'nccom-test，bf16，LNC=2，HBM 缓冲区',
    stack: (software: CollectiveSoftware) =>
      `driver ${software.driver}，runtime-lib ${software.runtime_lib}，collectives ${software.collectives}，tools ${software.tools}`,
    dateSeparator: '、',
    qualifiers: {
      trainium3: (instance: string, stack: string, setup: string, dates: string) =>
        `${instance} UltraServer（4 个节点），硅片修订版 v2 · ${stack} · ${setup} · ${dates}`,
      trainium3n: (instance: string, stack: string, setup: string, dates: string) =>
        `${instance} UltraServer（4 个节点） · ${stack} · ${setup} · ${dates}`,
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
    generationName: (generation: string, name: string) => `${generation} ${name}`,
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
    missing: (items: string) => `No line here, because every requested size failed: ${items}.`,
    missingSeparator: '；',
    listSeparator: '、',
    sentenceGap: '',
    noteGap: ' ',
    notRun: (generation: string, names: string) => `Not run on ${generation}: ${names}.`,
    leftOut: (names: string) =>
      `Both switch trays are selected, so the graph draws only the jobs with a result on both. Left out: ${names}.`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definitions: {
        bus_bandwidth_gbps:
          'Bus bandwidth is the nccl-tests figure that nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce, where n is the number of ranks in one replica group. It is a normalized rate for comparing collectives, not the traffic on any one link.',
        time_us:
          'Latency is the average time of one collective over 50 timed iterations, as nccom-test reports it. It is not a profiler time, and the files carry no spread.',
      },
      comparisons: {
        'world-size':
          'Each world size from chip to server is one job in which every NeuronCore of its chips takes part at LNC=2, as one replica group with the buffers in HBM: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node server (one UltraServer). Dips and steps in a line are changes of algorithm by the collectives library; a point’s tooltip names the algorithm.',
        'two-node-connection':
          'Every line is the same 128-rank job on two nodes, with the buffers in HBM. The two nodes are in one rack and joined by NeuronLink, or in different racks and joined by the NeuronLink cable between peer nodes, or in different racks and joined by EFA because they are not peers. A point’s tooltip names the algorithm the collectives library picked.',
      },
      topologyLink: 'UltraServer Topology',
      topologyAfter: {
        'world-size': ' shows which links each world size uses.',
        'two-node-connection': ' shows these links.',
      },
      intraLnc: (largest: string) =>
        `The Intra-LNC line is not an nccom-test run. It is the nisa.sendrecv kernel between the two physical NeuronCores of one logical NeuronCore, read as a 2-rank all-gather: its message size is twice the bytes each NeuronCore sends, and its bandwidth is the bytes one NeuronCore sends ÷ the time per operation, which is the bus bandwidth formula with n = 2. The data stay in SBUF, the time is a median from the device profiler, and the run used the Neuron SDK 2.33 container, so the line is not on the same footing as the others. It ends at ${largest} per NeuronCore, the largest size measured.`,
      intraLncLink: 'Intra-LNC Communication',
      intraLncAfter: ' has the other kernels of that benchmark.',
      article: {
        'all-gather':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-gather moves from Mesh to RDH at 4 MiB and holds its plateau to 4 GiB. Here it moves to RDH at 1 MiB and to Ring at 4 GiB, where the chip line drops.',
        'all-reduce':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-reduce stays on Mesh and holds its plateau to 4 GiB. Here the library switches to RDH at 128 MiB and to Ring at 384 MiB, where the chip line drops.',
        'reduce-scatter':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there reduce-scatter stays on Mesh and holds its plateau to 4 GiB. Here the library switches to Ring at 384 MiB, where the chip line drops.',
        'all-to-all': undefined,
      },
      generations:
        'Trainium3 and Trainium3n ran different pre-release Neuron builds on different UltraServers, so a difference between them combines hardware and software.',
      groups:
        'One rank per node means 64 replica groups of 2 ranks at once; it is the grouping AWS supports for all-to-all over EFA. With n = 2 its bus bandwidth is not on the same footing as one 128-rank group, so compare a grouped line only with another grouped line.',
      groupsEfa: (peak: string, largest: string) =>
        `Over EFA the grouped run went up to ${largest} and peaks at ${peak} GB/s in the public data (the article says 8 GB/s).`,
    },
    methodology: [
      'Each point is one nccom-test measurement: the average time of one collective over 50 timed iterations after 10 warm-up iterations, on bf16 data at LNC=2, where a rank is one logical NeuronCore made of two physical NeuronCores. Every NeuronCore of every chip in the job takes part: 4 ranks on one chip, 64 on one node, 128 on two nodes and 256 on the four-node UltraServer, as a single replica group unless stated. The iteration counts of the node, rack and server runs are those of the documented commands; the result files do not record them. The Intra-LNC line of all-gather is the one exception and is described in the last paragraph.',
      'Sizes follow the nccl-tests grid from 8 B to 4 GiB in powers of two; the chip scale adds 384 and 768 MiB. Message size means output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all, so the curves of different collectives are not aligned on bytes moved per rank. All-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group (8 B at 4 ranks, 128 B at 64, 256 B at 128 and 512 B at 256), so their lines start at a larger size than all-reduce.',
      'Bus bandwidth, algorithm bandwidth and time are the values nccom-test reports; nothing is recomputed, averaged or smoothed here, and a line joins its measured points with straight segments. GB/s is 10^9 bytes per second; sizes are binary (KiB, MiB, GiB). Upstream does not say where the tool places its timer and there is no device profile for these runs, so the time cannot be taken as on-device time. Each configuration was run once: there are no repeats, spread or percentiles, and the runs do not check the transferred data. Up to about 64 KiB the time of one collective stays nearly constant, so bandwidth there grows with size and reflects fixed per-call latency, not a bandwidth limit.',
      'The library picks an algorithm for each size (Mesh, RDH, Kangaring, Hier or Ring), so a dip in a curve can mark a switch between them. On one chip, all-gather runs Mesh up to 512 KiB, RDH from 1 MiB to 2 GiB and Ring at 4 GiB; all-reduce runs Mesh up to 64 MiB, RDH at 128 and 256 MiB and Ring from 384 MiB; reduce-scatter runs Mesh up to 256 MiB and Ring from 384 MiB; all-to-all stays on Mesh. Timings over EFA at small sizes are erratic and are plotted as measured.',
      'The chip-scale points come from two runs on one Trainium3 chip: a sweep per collective from 8 B to 4 GiB, and extension runs from 384 MiB to 4 GiB. Where a size was measured twice (16 points) the later file is shown, and the two values agree within 0.17%. The published cross-node figure draws its one-chip line from the first file alone, so it has 30 sizes where this page has 32 and prints an all-to-all peak of 293 GB/s where this page has 294.',
      'Node sets are UltraServer indices. On Trainium3, one node is node 0, one rack is nodes 0 and 1, the cross-rack NeuronLink pair is nodes 0 and 3 (peers joined by a cable), the EFA pair is nodes 0 and 2 (not peers) and the server is all four. On Trainium3n the runs start from node 2, whose rack is nodes 2 and 3. The rack split and the peer pairs are read from the Neuron driver, not measured. EFA transmit counters read before and after each sweep show which path it used: the EFA pair sent at least 257 GB in every sweep that passed a size, while every other multi-node sweep sent at most 0.002 GB and therefore stayed on NeuronLink.',
      'One rank per node is the replica grouping AWS supports for all-to-all over EFA: 64 groups of 2 ranks run at once. The same grouping was run inside a rack, failed at every size over cross-rack NeuronLink and on four nodes, and was not run on Trainium3n. Runs with the buffers in the on-chip SBUF (--sb2sb) exist on one chip and on one node; they are in the API result and are not drawn here.',
      'Trainium3 is a four-node trn3.48xlarge UltraServer (64 chips; the Gen1 switch trays of the SemiAnalysis Trainium3 article, with two switch planes in each rack). Trainium3n is a four-node trn3n.48xlarge UltraServer (the article’s Gen2 switch trays; its driver reports one switch plane, a switch inside each rack and direct links between the two racks). Both ran pre-release Neuron builds, so the algorithm thresholds may change with a release. Not measured on Trainium3n: inside one logical NeuronCore, one chip, two nodes in different racks, one rank per node, and all-to-all on the four-node server. Six other one-chip placements and a tuning sweep of the RDH channel buffer were measured upstream and are not shown.',
      'The Intra-LNC line of all-gather comes from another benchmark: the NKI kernel nisa.sendrecv over the standard DMA. At LNC=2 the two physical NeuronCores that share an HBM stack run one kernel, and here each of them is a rank. Each loads a bf16 tile of 128 partitions into SBUF, sends it to its peer and receives the peer’s tile, 64 times back to back. A point is the median over 6 observations (2 NeuronCores by 3 profiled executions) of the interval between the ends of consecutive operations, read from the device profile after the first 8 operations are discarded. Read as an all-gather of 2 ranks, the output is twice the tile, and the bytes one NeuronCore sends ÷ that time equal output ÷ time × (n−1)/n. The sweep covers 512 B to 14 MiB per NeuronCore on one chip of a trn3.48xlarge, on the Neuron SDK 2.33 container with NKI 0.7, and the runs do not compare outputs. The same medians are the sendrecv chart of the Intra-LNC Communication view.',
    ],
    csvNote: (collective: string, comparison: string, generations: string) =>
      `Trainium3 collectives, ${collective}, ${comparison}: ${generations}`,
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

const DEFAULT_GENERATIONS: readonly CollectiveGeneration[] = ['trainium3'];

/** A run's name without its generation: a world size with its ranks, or a connection. */
function runLabel(
  t: Strings,
  run: CollectiveRun,
  comparison: CollectiveComparison,
  names: Strings['seriesNames'] | Strings['seriesNamesInSentence'],
): string {
  const name = (names[comparison] as Partial<Record<CollectiveConfiguration, string>>)[
    run.configuration
  ];
  if (name === undefined)
    throw new Error(`Trainium3 collectives: ${run.series} has no name in ${comparison}`);
  const sized = comparison === 'world-size' ? t.worldSizeName(name, count(run.ranks)) : name;
  return run.replica_groups === 'one_rank_per_node'
    ? t.groupedName(sized, count(run.group_ranks))
    : sized;
}

/** The name of a run in the legend and in the note about runs without a line. */
function runName(
  t: Strings,
  run: CollectiveRun,
  comparison: CollectiveComparison,
  withGeneration: boolean,
): string {
  return withGeneration
    ? t.generationName(
        t.generations[run.generation],
        runLabel(t, run, comparison, t.seriesNamesInSentence),
      )
    : runLabel(t, run, comparison, t.seriesNames);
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
  const [collective, setCollective] = useState<Collective>('all-gather');
  // The comparison the reader asked for. With both switch trays selected only World size has
  // jobs to compare on both, so the choice is kept for when one tray is removed again.
  const [preferredComparison, setPreferredComparison] =
    useState<CollectiveComparison>('world-size');
  const [generations, setGenerations] = useState(DEFAULT_GENERATIONS);
  const [metric, setMetric] = useState<CollectiveMetric>('bus_bandwidth_gbps');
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
  const missing = useMemo(() => missingRuns(COLLECTIVES_RESULT, selection), [selection]);
  const leftOut = useMemo(() => leftOutRuns(COLLECTIVES_RESULT, selection), [selection]);

  const withGeneration = generations.length > 1;
  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: runName(t, entry.run, comparison, withGeneration),
        color: trainium3SeriesColor(SLOT[entry.run.configuration], theme),
        dash: runDash(entry.run),
        marker: entry.run.replica_groups === 'one_rank_per_node' ? 'open' : undefined,
        points: entry.points,
      })),
    [model, comparison, withGeneration, theme, t],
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
  const title = t.titles[comparison](
    subject,
    generationList,
    t.builds[drawnGenerations.length > 1 ? 'both' : (drawnGenerations[0] ?? 'trainium3')],
  );

  // The intra-LNC exchange, when it is one of the lines: another benchmark on another build.
  const intraLnc = model.find((entry) => entry.run.benchmark === 'nki-sendrecv');

  const qualifier = useMemo(() => {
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
        ? [t.qualifiers[drawn[0]](instance(drawn[0]), stack(drawn[0]), t.setup, dates(drawn[0]))]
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
    ].join(' · ');
  }, [model, intraLnc, t]);

  // The runs of this state without a line: those that failed at every size, then those that do
  // not exist, by generation. A job that only one of two selected trays ran is named once, by the
  // sentence on what both trays leave out.
  const missingText = useMemo(() => {
    const failed = missing.filter((run) => run.status !== 'not_run');
    const leftOutJobs = new Set(leftOut.map(sweepKey));
    const sentences = [
      ...(failed.length === 0
        ? []
        : [
            t.missing(
              failed
                .map((run) => runName(t, run, comparison, withGeneration))
                .join(t.missingSeparator),
            ),
          ]),
      ...COLLECTIVE_GENERATIONS.flatMap((generation) => {
        const names = missing
          .filter(
            (run) =>
              run.status === 'not_run' &&
              run.generation === generation &&
              !leftOutJobs.has(sweepKey(run)),
          )
          .map((run) => runLabel(t, run, comparison, t.seriesNamesInSentence));
        return names.length === 0
          ? []
          : [t.notRun(t.generations[generation], names.join(t.missingSeparator))];
      }),
    ];
    return sentences.length === 0 ? undefined : sentences.join(t.noteGap);
  }, [missing, leftOut, comparison, withGeneration, t]);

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

  // The all-to-all run over EFA with one rank per node, quoted in the note on that grouping.
  const efaGrouped = useMemo(() => {
    const entry = model.find(
      ({ run }) => run.configuration === '2n_efa' && run.replica_groups === 'one_rank_per_node',
    );
    if (!entry) return undefined;
    const peak = entry.points.find((point) => point.row.peak_bus_bandwidth === true)!;
    return {
      peak: trainium3Number(peak.row, 'bus_bandwidth_gbps')!,
      largest: entry.run.last_message_bytes!,
    };
  }, [model]);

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

  const notes = [
    t.notes.definitions[metric],
    <>
      {t.notes.comparisons[comparison]}
      {HAS_TOPOLOGY_VIEW && (
        <>
          {t.noteGap}
          <Link
            href={localePath(TOPOLOGY_PATH, locale)}
            className={sourceLinkClassName}
            prefetch={false}
          >
            {t.notes.topologyLink}
          </Link>
          {t.notes.topologyAfter[comparison]}
        </>
      )}
    </>,
    // The intra-LNC line is another benchmark; say so wherever it is drawn.
    ...(intraLnc === undefined
      ? []
      : [
          <span key="intra-lnc" data-testid="trainium3-collectives-intra-lnc-note">
            {t.notes.intraLnc(formatBytes(intraLnc.run.last_message_bytes! / intraLnc.run.ranks))}
            {HAS_INTRA_LNC_VIEW && (
              <>
                {t.noteGap}
                <Link
                  href={localePath(INTRA_LNC_PATH, locale)}
                  className={sourceLinkClassName}
                  prefetch={false}
                >
                  {t.notes.intraLncLink}
                </Link>
                {t.notes.intraLncAfter}
              </>
            )}
          </span>,
        ]),
    // The runs of this state that have no line.
    ...(missingText === undefined
      ? []
      : [
          <span key="missing" data-testid="trainium3-collectives-missing">
            {missingText}
          </span>,
        ]),
    // The lines one tray has and the other does not, which two selected trays leave out.
    ...(leftOut.length === 0
      ? []
      : [
          <span key="left-out" data-testid="trainium3-collectives-left-out">
            {t.leftOut(
              leftOut.map((run) => runName(t, run, comparison, true)).join(t.missingSeparator),
            )}
          </span>,
        ]),
    // What the lines of this state cannot be compared with.
    ...(() => {
      const parts = [
        ...(drawnGenerations.length > 1 ? [t.notes.generations] : []),
        // Any grouped line needs the caveat, not only the one over EFA.
        ...(model.some((entry) => entry.run.replica_groups === 'one_rank_per_node')
          ? [t.notes.groups]
          : []),
        ...(efaGrouped === undefined
          ? []
          : [t.notes.groupsEfa(brief(efaGrouped.peak), formatBytes(efaGrouped.largest))]),
      ];
      return parts.length === 0
        ? []
        : [
            <span key="state" data-testid="trainium3-collectives-state-note">
              {parts.join(t.noteGap)}
            </span>,
          ];
    })(),
    // The chip line is where the public files and the article's text part ways.
    ...(model.some((entry) => entry.run.configuration === 'chip') &&
    t.notes.article[collective] !== undefined
      ? [t.notes.article[collective]]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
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
              // Both chips with their full names on one line.
              className="sm:col-span-2"
              test={TEST}
              control="switch_tray"
            />
            <Trn3Select
              id="trainium3-collectives-metric"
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
        instructions={t.instructions}
        csv={() => ({
          ...collectivesCsvTable(COLLECTIVES_RESULT, selection),
          notes: [
            t.csvNote(t.collectives[collective], t.comparisons[comparison], generationList),
            ...COLLECTIVES_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>{unbroken(qualifier)}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={
          <Trn3Footer result={COLLECTIVES_RESULT} notes={notes} methodology={t.methodology} />
        }
      />
    </div>
  );
}
