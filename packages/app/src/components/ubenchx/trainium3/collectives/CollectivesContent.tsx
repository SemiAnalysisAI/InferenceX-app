'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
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
import { Trn3CheckGroup } from '../Trn3CheckGroup';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import {
  COLLECTIVE_GENERATIONS,
  COLLECTIVE_SCALES,
  COLLECTIVES,
  COLLECTIVES_RESULT,
  COLLECTIVES_SCALE_SIZES,
  COLLECTIVES_SOFTWARE,
  type Collective,
  type CollectiveConfiguration,
  type CollectiveGeneration,
  type CollectiveRun,
  type CollectiveScale,
  type CollectiveSoftware,
} from './result';
import {
  COLLECTIVE_METRICS,
  collectiveVariants,
  collectivesCsvTable,
  collectivesSeries,
  missingRuns,
  runVariants,
  sizesWithoutResult,
  type CollectiveMetric,
  type CollectiveVariant,
  type CollectivesSelection,
} from './view-model';

const TEST = 'collectives';
const CHART = 'trainium3-collectives';
const TOPOLOGY_TEST = 'topology';
const TOPOLOGY_PATH = '/ubx/trainium3/topology';
/** The note links to the topology view once that view is in the menu. */
const HAS_TOPOLOGY_VIEW = hasTrainium3Test(TOPOLOGY_TEST);

const RATIO_COLUMN: Partial<Record<CollectiveMetric, string>> = {
  bus_bandwidth_gbps: 'trainium3n_vs_trainium3_bus_bandwidth_ratio',
  time_us: 'trainium3n_vs_trainium3_time_ratio',
};

/**
 * Colour is the configuration and stays the same in every state: one palette slot per scale,
 * and one each for the two cross-rack paths of the two-node job.
 */
const SLOT: Record<CollectiveConfiguration, number> = {
  chip: 3,
  '1n': 2,
  '2n_rack': 0,
  '4n': 6,
  '2n_cable': 1,
  '2n_efa': 4,
};
/**
 * The line pattern carries the rest. Trainium3 is solid and Trainium3n dashed. A variant inside
 * a scale's colour (SBUF buffers, or one rank per node) is dotted and has open markers, so it
 * stays visible where it runs along the scale's main line.
 */
const TRAINIUM3N_DASH = '7 4';
const VARIANT_DASH = '2 3';
const TRAINIUM3N_VARIANT_DASH = '7 3 2 3';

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

/** Three significant digits, for a legend entry. */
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
    aria: 'Trainium3 collectives chart: bandwidth and latency by message size, from one chip to one server',
    collective: 'Collective',
    collectiveTooltip:
      'The collective operation nccom-test runs. Message size means output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all.',
    collectives: {
      'all-reduce': 'All-reduce',
      'all-gather': 'All-gather',
      'reduce-scatter': 'Reduce-scatter',
      'all-to-all': 'All-to-all',
    },
    scale: 'Scale',
    scaleTooltip:
      'How large the job is. Every NeuronCore of the job’s chips takes part at LNC=2: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node server (one UltraServer). Check any number of scales to draw them on the same graph.',
    scaleNames: { chip: 'Chip', node: 'Node', rack: 'Rack', server: 'Server' },
    scaleOption: (name: string, ranks: string) => `${name} (${ranks} ranks)`,
    lastScale: 'One scale always stays checked',
    metric: 'Y-axis',
    metricTooltip:
      'Bus bandwidth is the nccl-tests figure nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce. Algorithm bandwidth is message size ÷ time. Latency is the average time of one collective, on a logarithmic axis.',
    metrics: {
      bus_bandwidth_gbps: 'Bus bandwidth (GB/s)',
      algorithm_bandwidth_gbps: 'Algorithm bandwidth (GB/s)',
      time_us: 'Latency (µs)',
    },
    generation: 'Generation',
    generationTooltip:
      'Trainium3 is a trn3.48xlarge UltraServer and Trainium3n a trn3n.48xlarge UltraServer. Trainium3 lines are solid; Trainium3n lines are dashed, in the colour of the same scale. Trainium3n was measured at node, rack and server scale only.',
    generations: { trainium3: 'Trainium3', trainium3n: 'Trainium3n' },
    lastGeneration: 'One generation always stays checked',
    noChipOnTrainium3n: 'Trainium3n has no chip-scale run.',
    variant: 'Also show',
    variantTooltip:
      'Further runs of a checked scale, drawn in that scale’s colour family. SBUF buffers: the buffers in the on-chip SBUF instead of HBM, on one chip or one node. Cross-rack paths: the 128-rank job on two nodes in different racks, over NeuronLink or over EFA, on Trainium3. One rank per node: 64 replica groups of 2 ranks instead of one group of all ranks, run for all-to-all only.',
    variants: {
      sbuf: 'SBUF buffers',
      paths: 'Cross-rack paths',
      groups: 'One rank per node',
    },
    crossRackNeedsGroups: 'Across racks, all-to-all ran only with one rank per node.',
    subjects: {
      bus_bandwidth_gbps: (collective: string) => `${collective} bus bandwidth`,
      algorithm_bandwidth_gbps: (collective: string) => `${collective} algorithm bandwidth`,
      time_us: (collective: string) => `${collective} latency`,
    },
    list: (items: readonly string[]) =>
      items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`,
    scaleWords: { chip: 'chip', node: 'node', rack: 'rack', server: 'server' },
    title: (subject: string, generations: string, scales: string, build: string) =>
      `${subject} on ${generations} at ${scales} scale: ${build}`,
    builds: {
      trainium3: 'pre-release build, Neuron runtime 2.35+',
      trainium3n: 'pre-release build',
      both: 'pre-release builds',
    },
    setup: 'nccom-test, bf16, LNC=2, HBM buffers',
    setupWithSbuf: 'nccom-test, bf16, LNC=2, HBM and SBUF buffers',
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
    xLabels: {
      'all-reduce': 'Message size (buffer bytes per rank)',
      'all-gather': 'Message size (output bytes)',
      'reduce-scatter': 'Message size (input bytes)',
      'all-to-all': 'Message size (buffer bytes per rank)',
    },
    yLabels: {
      bus_bandwidth_gbps: 'Bus bandwidth (GB/s)',
      algorithm_bandwidth_gbps: 'Algorithm bandwidth (GB/s)',
      time_us: 'Average time per collective (µs, log scale)',
    },
    seriesNames: {
      chip: 'Chip',
      '1n': 'Node',
      '2n_rack': 'Rack',
      '4n': 'Server',
      '2n_cable': 'Cross-rack NeuronLink',
      '2n_efa': 'Cross-rack EFA',
    },
    seriesNamesAfterGeneration: {
      chip: 'chip',
      '1n': 'node',
      '2n_rack': 'rack',
      '4n': 'server',
      '2n_cable': 'cross-rack NeuronLink',
      '2n_efa': 'cross-rack EFA',
    },
    generationName: (generation: string, name: string) => `${generation} ${name}`,
    sbufName: (name: string) => `${name}, SBUF`,
    groupedName: (name: string, ranks: string) => `${name}, ${ranks}-rank groups`,
    legend: (name: string, value: string, size: string) => `${name}: ${value} @ ${size}`,
    scopes: {
      chip: '1 chip',
      '1n': '1 node',
      '2n_rack': '1 rack, 2 nodes',
      '4n': '1 server (UltraServer), 4 nodes',
      '2n_cable': '2 nodes in different racks (peers)',
      '2n_efa': '2 nodes in different racks (not peers)',
    },
    links: {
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
    link: (link: string) => `Link between nodes: ${link}.`,
    efa: (amount: string) => `EFA transmit over the whole sweep: ${amount} GB.`,
    lastWithMissing: (sizes: string) =>
      `Largest size with a result: ${sizes} was requested as well and left none.`,
    source: (date: string, file: string) => `Run ${date}, source ${file}`,
    missing: (items: string) => `Not drawn here: ${items}.`,
    missingSeparator: '; ',
    listSeparator: ', ',
    sentenceGap: ' ',
    noteGap: ' ',
    missingFailed: (name: string, sizes: string) => `${name} (failed at all ${sizes} sizes)`,
    missingNotRun: (name: string) => `${name} (not run)`,
    emptyTitle: 'Nothing was measured for this selection',
    emptyHeading: (subject: string, generations: string) => `${subject} on ${generations}`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definitions: {
        bus_bandwidth_gbps:
          'Bus bandwidth is the nccl-tests figure that nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce, where n is the number of ranks in one replica group. It is a normalized rate for comparing collectives, not the traffic on any one link. A legend entry gives a series’ peak and the message size where it occurs.',
        algorithm_bandwidth_gbps:
          'Algorithm bandwidth is the message size divided by the average time of one collective, as nccom-test reports it. Bus bandwidth is this figure × (n−1)/n, doubled for all-reduce, where n is the number of ranks in one replica group. A legend entry gives a series’ peak and the message size where it occurs.',
        time_us:
          'Latency is the average time of one collective over 50 timed iterations, as nccom-test reports it. It is not a profiler time, and the files carry no spread. A legend entry gives a series’ lowest time and the message size where it occurs.',
      },
      scales:
        'Each scale is one job in which every NeuronCore of its chips takes part at LNC=2: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node server (one UltraServer). Dips and steps in a line are changes of algorithm by the collectives library; a point’s tooltip names the algorithm.',
      topologyLink: 'UltraServer Topology',
      topologyAfter: ' shows which links each scale uses.',
      article: {
        'all-reduce':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-reduce stays on Mesh and holds its plateau to 4 GiB. Here the library switches to RDH at 128 MiB and to Ring at 384 MiB, where the chip line drops.',
        'all-gather':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-gather moves from Mesh to RDH at 4 MiB and holds its plateau to 4 GiB. Here it moves to RDH at 1 MiB and to Ring at 4 GiB, where the chip line drops.',
        'reduce-scatter':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there reduce-scatter stays on Mesh and holds its plateau to 4 GiB. Here the library switches to Ring at 384 MiB, where the chip line drops.',
        'all-to-all': undefined,
      },
      articleSbuf: {
        'all-reduce': undefined,
        'all-gather': undefined,
        'reduce-scatter':
          'The article also gives 24 MiB as the largest SBUF size on one chip; here the SBUF line ends at 16 MiB.',
        'all-to-all':
          'The text of the SemiAnalysis Trainium3 article gives 24 MiB as the largest SBUF size on one chip for all-to-all; in these public files the SBUF line ends at 16 MiB.',
      },
      generations:
        'Trainium3 and Trainium3n ran different pre-release Neuron builds on different UltraServers, so a difference between them combines hardware and software.',
      sbuf: 'An SBUF line ends at the largest size with a result. On one chip the run script also requests 24 MiB for all-reduce, reduce-scatter and all-to-all, and those runs left none; on one node the sweep stops at 4 MiB. SBUF-to-SBUF collectives run inside one node only.',
      paths:
        'The cross-rack lines are the same 128-rank job on two nodes in different racks: over the NeuronLink cable between peer nodes, or over EFA between nodes that are not peers.',
      groups:
        'One rank per node means 64 replica groups of 2 ranks at once; it is the grouping AWS supports for all-to-all over EFA. With n = 2 its bus bandwidth is not on the same footing as one 128-rank group, so compare a grouped line only with another grouped line.',
      groupsEfa: (peak: string, largest: string) =>
        `Over EFA the grouped run went up to ${largest} and peaks at ${peak} GB/s in the public data (the article says 8 GB/s).`,
    },
    methodology: [
      'Each point is one nccom-test measurement: the average time of one collective over 50 timed iterations after 10 warm-up iterations, on bf16 data at LNC=2, where a rank is one logical NeuronCore made of two physical NeuronCores. Every NeuronCore of every chip in the job takes part: 4 ranks on one chip, 64 on one node, 128 on two nodes and 256 on the four-node UltraServer, as a single replica group unless stated. The iteration counts of the node, rack and server runs are those of the documented commands; the result files do not record them.',
      'Sizes follow the nccl-tests grid from 8 B to 4 GiB in powers of two; the chip scale adds 384 and 768 MiB. Message size means output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all, so the curves of different collectives are not aligned on bytes moved per rank. All-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group (8 B at 4 ranks, 128 B at 64, 256 B at 128 and 512 B at 256), so their lines start at a larger size than all-reduce.',
      'Bus bandwidth, algorithm bandwidth and time are the values nccom-test reports; nothing is recomputed, averaged or smoothed here, and a line joins its measured points with straight segments. GB/s is 10^9 bytes per second; sizes are binary (KiB, MiB, GiB). Upstream does not say where the tool places its timer and there is no device profile for these runs, so the time cannot be taken as on-device time. Each configuration was run once: there are no repeats, spread or percentiles, and the runs do not check the transferred data. Up to about 64 KiB the time of one collective stays nearly constant, so bandwidth there grows with size and reflects fixed per-call latency, not a bandwidth limit.',
      'The library picks an algorithm for each size (Mesh, RDH, Kangaring, Hier or Ring), so a dip in a curve can mark a switch between them. On one chip in HBM, all-gather runs Mesh up to 512 KiB, RDH from 1 MiB to 2 GiB and Ring at 4 GiB; all-reduce runs Mesh up to 64 MiB, RDH at 128 and 256 MiB and Ring from 384 MiB; reduce-scatter runs Mesh up to 256 MiB and Ring from 384 MiB; all-to-all stays on Mesh. Timings over EFA at small sizes are erratic and are plotted as measured.',
      'The chip-scale points come from more than one run on one Trainium3 chip: a sweep per collective and buffer location, extension runs from 384 MiB to 4 GiB in HBM and from 2 to 24 MiB in SBUF, and SBUF all-to-all a day later on another node of the same UltraServer. Where a size was measured twice (22 points) the later file is shown, and the two values agree within 0.30%. The published cross-node figure draws its one-chip line from the first file alone, so it has 30 sizes where this page has 32 and prints an all-to-all peak of 293 GB/s where this page has 294.',
      'Node sets are UltraServer indices. On Trainium3, one node is node 0, one rack is nodes 0 and 1, the cross-rack NeuronLink pair is nodes 0 and 3 (peers joined by a cable), the EFA pair is nodes 0 and 2 (not peers) and the server is all four. On Trainium3n the runs start from node 2, whose rack is nodes 2 and 3. The rack split and the peer pairs are read from the Neuron driver, not measured. EFA transmit counters read before and after each sweep show which path it used: the EFA pair sent at least 257 GB in every sweep that passed a size, while every other multi-node sweep sent at most 0.002 GB and therefore stayed on NeuronLink.',
      'SBUF runs keep the buffers in the on-chip SBUF (--sb2sb). The runtime rejects SBUF-to-SBUF collectives across nodes, so they exist on one chip and on one node only, and one-node SBUF all-to-all was not run. One rank per node is the replica grouping AWS supports for all-to-all over EFA: 64 groups of 2 ranks run at once. The same grouping was run inside a rack, failed at every size over cross-rack NeuronLink and on four nodes, and was not run on Trainium3n.',
      'Trainium3 is a four-node trn3.48xlarge UltraServer (64 chips; the gen1 switch trays of the SemiAnalysis Trainium3 article). Trainium3n is a four-node trn3n.48xlarge UltraServer (the article’s gen2 switch trays; its driver reports one switch plane, a switch inside each rack and direct links between the two racks). Both ran pre-release Neuron builds, so the algorithm thresholds and the largest SBUF size may change with a release. Not measured on Trainium3n: one chip, two nodes in different racks, one rank per node, and all-to-all on the four-node server. Six other one-chip placements and a tuning sweep of the RDH channel buffer were measured upstream and are not shown.',
    ],
    csvNote: (collective: string, generations: string, scales: string) =>
      `Trainium3 collectives, ${collective}: ${generations}, ${scales} scale`,
  },
  zh: {
    // zh pending: English placeholders below until the final translation pass.
    aria: 'Trainium3 collectives chart: bandwidth and latency by message size, from one chip to one server',
    collective: '集合通信',
    collectiveTooltip:
      'nccom-test 运行的集合通信操作。消息大小的含义因操作而异：all-gather 为输出字节数，reduce-scatter 为输入字节数，all-reduce 和 all-to-all 为每个 rank 的缓冲区字节数。',
    collectives: {
      'all-reduce': 'All-reduce',
      'all-gather': 'All-gather',
      'reduce-scatter': 'Reduce-scatter',
      'all-to-all': 'All-to-all',
    },
    scale: 'Scale',
    scaleTooltip:
      'How large the job is. Every NeuronCore of the job’s chips takes part at LNC=2: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node server (one UltraServer). Check any number of scales to draw them on the same graph.',
    scaleNames: { chip: 'Chip', node: 'Node', rack: 'Rack', server: 'Server' },
    scaleOption: (name: string, ranks: string) => `${name} (${ranks} ranks)`,
    lastScale: 'One scale always stays checked',
    metric: 'Y 轴',
    metricTooltip:
      'Bus bandwidth is the nccl-tests figure nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce. Algorithm bandwidth is message size ÷ time. Latency is the average time of one collective, on a logarithmic axis.',
    metrics: {
      bus_bandwidth_gbps: '总线带宽（GB/s）',
      algorithm_bandwidth_gbps: 'Algorithm bandwidth (GB/s)',
      time_us: '延迟（µs）',
    },
    generation: 'Generation',
    generationTooltip:
      'Trainium3 is a trn3.48xlarge UltraServer and Trainium3n a trn3n.48xlarge UltraServer. Trainium3 lines are solid; Trainium3n lines are dashed, in the colour of the same scale. Trainium3n was measured at node, rack and server scale only.',
    generations: { trainium3: 'Trainium3', trainium3n: 'Trainium3n' },
    lastGeneration: 'One generation always stays checked',
    noChipOnTrainium3n: 'Trainium3n has no chip-scale run.',
    variant: 'Also show',
    variantTooltip:
      'Further runs of a checked scale, drawn in that scale’s colour family. SBUF buffers: the buffers in the on-chip SBUF instead of HBM, on one chip or one node. Cross-rack paths: the 128-rank job on two nodes in different racks, over NeuronLink or over EFA, on Trainium3. One rank per node: 64 replica groups of 2 ranks instead of one group of all ranks, run for all-to-all only.',
    variants: {
      sbuf: 'SBUF buffers',
      paths: 'Cross-rack paths',
      groups: 'One rank per node',
    },
    crossRackNeedsGroups: 'Across racks, all-to-all ran only with one rank per node.',
    subjects: {
      bus_bandwidth_gbps: (collective: string) => `${collective} 总线带宽`,
      algorithm_bandwidth_gbps: (collective: string) => `${collective} algorithm bandwidth`,
      time_us: (collective: string) => `${collective} 延迟`,
    },
    list: (items: readonly string[]) =>
      items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`,
    scaleWords: { chip: 'chip', node: 'node', rack: 'rack', server: 'server' },
    title: (subject: string, generations: string, scales: string, build: string) =>
      `${subject} on ${generations} at ${scales} scale: ${build}`,
    builds: {
      trainium3: 'pre-release build, Neuron runtime 2.35+',
      trainium3n: 'pre-release build',
      both: 'pre-release builds',
    },
    setup: 'nccom-test，bf16，LNC=2，HBM 缓冲区',
    setupWithSbuf: 'nccom-test, bf16, LNC=2, HBM and SBUF buffers',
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
    xLabels: {
      'all-reduce': '消息大小（每个 rank 的缓冲区字节数）',
      'all-gather': '消息大小（输出字节数）',
      'reduce-scatter': '消息大小（输入字节数）',
      'all-to-all': '消息大小（每个 rank 的缓冲区字节数）',
    },
    yLabels: {
      bus_bandwidth_gbps: '总线带宽（GB/s）',
      algorithm_bandwidth_gbps: 'Algorithm bandwidth (GB/s)',
      time_us: '单次集合通信的平均耗时（µs，对数坐标）',
    },
    seriesNames: {
      chip: 'Chip',
      '1n': 'Node',
      '2n_rack': 'Rack',
      '4n': 'Server',
      '2n_cable': 'Cross-rack NeuronLink',
      '2n_efa': 'Cross-rack EFA',
    },
    seriesNamesAfterGeneration: {
      chip: 'chip',
      '1n': 'node',
      '2n_rack': 'rack',
      '4n': 'server',
      '2n_cable': 'cross-rack NeuronLink',
      '2n_efa': 'cross-rack EFA',
    },
    generationName: (generation: string, name: string) => `${generation} ${name}`,
    sbufName: (name: string) => `${name}, SBUF`,
    groupedName: (name: string, ranks: string) => `${name}, ${ranks}-rank groups`,
    legend: (name: string, value: string, size: string) => `${name}：${value} @ ${size}`,
    scopes: {
      chip: '1 颗芯片',
      '1n': '1 个节点',
      '2n_rack': '1 个机架，2 个节点',
      '4n': '1 server (UltraServer), 4 nodes',
      '2n_cable': '分属两个机架的 2 个节点（互为对端）',
      '2n_efa': '分属两个机架的 2 个节点（非对端）',
    },
    links: {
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
    link: (link: string) => `节点间链路：${link}。`,
    efa: (amount: string) => `整轮测试期间的 EFA 发送量：${amount} GB。`,
    lastWithMissing: (sizes: string) =>
      `Largest size with a result: ${sizes} was requested as well and left none.`,
    source: (date: string, file: string) => `运行日期 ${date}，数据文件 ${file}`,
    missing: (items: string) => `此处未绘制：${items}。`,
    missingSeparator: '；',
    listSeparator: '、',
    sentenceGap: '',
    noteGap: ' ',
    missingFailed: (name: string, sizes: string) => `${name}（全部 ${sizes} 个大小均失败）`,
    missingNotRun: (name: string) => `${name}（未运行）`,
    emptyTitle: 'Nothing was measured for this selection',
    emptyHeading: (subject: string, generations: string) => `${subject} on ${generations}`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definitions: {
        bus_bandwidth_gbps:
          'Bus bandwidth is the nccl-tests figure that nccom-test reports: message size ÷ time × (n−1)/n, doubled for all-reduce, where n is the number of ranks in one replica group. It is a normalized rate for comparing collectives, not the traffic on any one link. A legend entry gives a series’ peak and the message size where it occurs.',
        algorithm_bandwidth_gbps:
          'Algorithm bandwidth is the message size divided by the average time of one collective, as nccom-test reports it. Bus bandwidth is this figure × (n−1)/n, doubled for all-reduce, where n is the number of ranks in one replica group. A legend entry gives a series’ peak and the message size where it occurs.',
        time_us:
          'Latency is the average time of one collective over 50 timed iterations, as nccom-test reports it. It is not a profiler time, and the files carry no spread. A legend entry gives a series’ lowest time and the message size where it occurs.',
      },
      scales:
        'Each scale is one job in which every NeuronCore of its chips takes part at LNC=2: 4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack and 256 on the four-node server (one UltraServer). Dips and steps in a line are changes of algorithm by the collectives library; a point’s tooltip names the algorithm.',
      topologyLink: 'UltraServer Topology',
      topologyAfter: ' shows which links each scale uses.',
      article: {
        'all-reduce':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-reduce stays on Mesh and holds its plateau to 4 GiB. Here the library switches to RDH at 128 MiB and to Ring at 384 MiB, where the chip line drops.',
        'all-gather':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there all-gather moves from Mesh to RDH at 4 MiB and holds its plateau to 4 GiB. Here it moves to RDH at 1 MiB and to Ring at 4 GiB, where the chip line drops.',
        'reduce-scatter':
          'The text of the SemiAnalysis Trainium3 article appears to describe a newer chip-scale run than these public files: there reduce-scatter stays on Mesh and holds its plateau to 4 GiB. Here the library switches to Ring at 384 MiB, where the chip line drops.',
        'all-to-all': undefined,
      },
      articleSbuf: {
        'all-reduce': undefined,
        'all-gather': undefined,
        'reduce-scatter':
          'The article also gives 24 MiB as the largest SBUF size on one chip; here the SBUF line ends at 16 MiB.',
        'all-to-all':
          'The text of the SemiAnalysis Trainium3 article gives 24 MiB as the largest SBUF size on one chip for all-to-all; in these public files the SBUF line ends at 16 MiB.',
      },
      generations:
        'Trainium3 and Trainium3n ran different pre-release Neuron builds on different UltraServers, so a difference between them combines hardware and software.',
      sbuf: 'An SBUF line ends at the largest size with a result. On one chip the run script also requests 24 MiB for all-reduce, reduce-scatter and all-to-all, and those runs left none; on one node the sweep stops at 4 MiB. SBUF-to-SBUF collectives run inside one node only.',
      paths:
        'The cross-rack lines are the same 128-rank job on two nodes in different racks: over the NeuronLink cable between peer nodes, or over EFA between nodes that are not peers.',
      groups:
        'One rank per node means 64 replica groups of 2 ranks at once; it is the grouping AWS supports for all-to-all over EFA. With n = 2 its bus bandwidth is not on the same footing as one 128-rank group, so compare a grouped line only with another grouped line.',
      groupsEfa: (peak: string, largest: string) =>
        `Over EFA the grouped run went up to ${largest} and peaks at ${peak} GB/s in the public data (the article says 8 GB/s).`,
    },
    methodology: [
      'Each point is one nccom-test measurement: the average time of one collective over 50 timed iterations after 10 warm-up iterations, on bf16 data at LNC=2, where a rank is one logical NeuronCore made of two physical NeuronCores. Every NeuronCore of every chip in the job takes part: 4 ranks on one chip, 64 on one node, 128 on two nodes and 256 on the four-node UltraServer, as a single replica group unless stated. The iteration counts of the node, rack and server runs are those of the documented commands; the result files do not record them.',
      'Sizes follow the nccl-tests grid from 8 B to 4 GiB in powers of two; the chip scale adds 384 and 768 MiB. Message size means output bytes for all-gather, input bytes for reduce-scatter, and buffer bytes per rank for all-reduce and all-to-all, so the curves of different collectives are not aligned on bytes moved per rank. All-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group (8 B at 4 ranks, 128 B at 64, 256 B at 128 and 512 B at 256), so their lines start at a larger size than all-reduce.',
      'Bus bandwidth, algorithm bandwidth and time are the values nccom-test reports; nothing is recomputed, averaged or smoothed here, and a line joins its measured points with straight segments. GB/s is 10^9 bytes per second; sizes are binary (KiB, MiB, GiB). Upstream does not say where the tool places its timer and there is no device profile for these runs, so the time cannot be taken as on-device time. Each configuration was run once: there are no repeats, spread or percentiles, and the runs do not check the transferred data. Up to about 64 KiB the time of one collective stays nearly constant, so bandwidth there grows with size and reflects fixed per-call latency, not a bandwidth limit.',
      'The library picks an algorithm for each size (Mesh, RDH, Kangaring, Hier or Ring), so a dip in a curve can mark a switch between them. On one chip in HBM, all-gather runs Mesh up to 512 KiB, RDH from 1 MiB to 2 GiB and Ring at 4 GiB; all-reduce runs Mesh up to 64 MiB, RDH at 128 and 256 MiB and Ring from 384 MiB; reduce-scatter runs Mesh up to 256 MiB and Ring from 384 MiB; all-to-all stays on Mesh. Timings over EFA at small sizes are erratic and are plotted as measured.',
      'The chip-scale points come from more than one run on one Trainium3 chip: a sweep per collective and buffer location, extension runs from 384 MiB to 4 GiB in HBM and from 2 to 24 MiB in SBUF, and SBUF all-to-all a day later on another node of the same UltraServer. Where a size was measured twice (22 points) the later file is shown, and the two values agree within 0.30%. The published cross-node figure draws its one-chip line from the first file alone, so it has 30 sizes where this page has 32 and prints an all-to-all peak of 293 GB/s where this page has 294.',
      'Node sets are UltraServer indices. On Trainium3, one node is node 0, one rack is nodes 0 and 1, the cross-rack NeuronLink pair is nodes 0 and 3 (peers joined by a cable), the EFA pair is nodes 0 and 2 (not peers) and the server is all four. On Trainium3n the runs start from node 2, whose rack is nodes 2 and 3. The rack split and the peer pairs are read from the Neuron driver, not measured. EFA transmit counters read before and after each sweep show which path it used: the EFA pair sent at least 257 GB in every sweep that passed a size, while every other multi-node sweep sent at most 0.002 GB and therefore stayed on NeuronLink.',
      'SBUF runs keep the buffers in the on-chip SBUF (--sb2sb). The runtime rejects SBUF-to-SBUF collectives across nodes, so they exist on one chip and on one node only, and one-node SBUF all-to-all was not run. One rank per node is the replica grouping AWS supports for all-to-all over EFA: 64 groups of 2 ranks run at once. The same grouping was run inside a rack, failed at every size over cross-rack NeuronLink and on four nodes, and was not run on Trainium3n.',
      'Trainium3 is a four-node trn3.48xlarge UltraServer (64 chips; the gen1 switch trays of the SemiAnalysis Trainium3 article). Trainium3n is a four-node trn3n.48xlarge UltraServer (the article’s gen2 switch trays; its driver reports one switch plane, a switch inside each rack and direct links between the two racks). Both ran pre-release Neuron builds, so the algorithm thresholds and the largest SBUF size may change with a release. Not measured on Trainium3n: one chip, two nodes in different racks, one rank per node, and all-to-all on the four-node server. Six other one-chip placements and a tuning sweep of the RDH channel buffer were measured upstream and are not shown.',
    ],
    csvNote: (collective: string, generations: string, scales: string) =>
      `Trainium3 collectives, ${collective}: ${generations}, ${scales} scale`,
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

const SCALE_RANKS = new Map(COLLECTIVES_SCALE_SIZES.map((entry) => [entry.scale, entry.ranks]));

const DEFAULT_SCALES: readonly CollectiveScale[] = COLLECTIVE_SCALES;
const DEFAULT_GENERATIONS: readonly CollectiveGeneration[] = ['trainium3'];
/**
 * The variants start switched off, so the default graph is the four scales alone. Listing a
 * variant here draws it with its scale from the start.
 */
const DEFAULT_VARIANTS: readonly CollectiveVariant[] = [];

/** The name of a run in the legend and in the note about runs without a line. */
function runName(t: Strings, run: CollectiveRun, withGeneration: boolean): string {
  const scope = withGeneration
    ? t.generationName(
        t.generations[run.generation],
        t.seriesNamesAfterGeneration[run.configuration],
      )
    : t.seriesNames[run.configuration];
  const buffered = run.buffer === 'sbuf' ? t.sbufName(scope) : scope;
  return run.replica_groups === 'one_rank_per_node'
    ? t.groupedName(buffered, count(run.group_ranks))
    : buffered;
}

/** Trainium3n is dashed; a variant inside a scale's colour is dotted. */
function runDash(run: CollectiveRun): string | undefined {
  const variant = run.buffer === 'sbuf' || run.replica_groups === 'one_rank_per_node';
  if (run.generation === 'trainium3n') return variant ? TRAINIUM3N_VARIANT_DASH : TRAINIUM3N_DASH;
  return variant ? VARIANT_DASH : undefined;
}

export function CollectivesContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const narrow = useIsMobileViewport();
  const [collective, setCollective] = useState<Collective>('all-reduce');
  const [scales, setScales] = useState(DEFAULT_SCALES);
  const [metric, setMetric] = useState<CollectiveMetric>('bus_bandwidth_gbps');
  const [generations, setGenerations] = useState(DEFAULT_GENERATIONS);
  const [chosenVariants, setChosenVariants] = useState(DEFAULT_VARIANTS);

  // A variant a collective does not have is neither offered nor applied, and is remembered for
  // the collectives that have it.
  const offeredVariants = useMemo(
    () => collectiveVariants(COLLECTIVES_RESULT, collective),
    [collective],
  );
  const selection = useMemo<CollectivesSelection>(
    () => ({
      collective,
      scales,
      generations,
      variants: chosenVariants.filter((variant) => offeredVariants.includes(variant)),
    }),
    [collective, scales, generations, chosenVariants, offeredVariants],
  );

  const model = useMemo(
    () => collectivesSeries(COLLECTIVES_RESULT, selection, metric),
    [selection, metric],
  );
  const runByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry.run])), [model]);
  const missing = useMemo(() => missingRuns(COLLECTIVES_RESULT, selection), [selection]);

  const withGeneration = generations.length > 1;
  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.legend(
          runName(t, entry.run, withGeneration),
          metric === 'time_us'
            ? `${micros(entry.best.value)} µs`
            : `${brief(entry.best.value)} GB/s`,
          formatBytes(entry.best.bytes),
        ),
        color: trainium3SeriesColor(SLOT[entry.run.configuration], theme),
        dash: runDash(entry.run),
        marker: runVariants(entry.run).some((variant) => variant !== 'paths') ? 'open' : undefined,
        points: entry.points,
      })),
    [model, metric, withGeneration, theme, t],
  );

  const ticks = useMemo(() => {
    const sizes = model.flatMap((entry) => entry.points.map((point) => point.x));
    const [first, last] = [Math.min(...sizes), Math.max(...sizes)];
    return (narrow ? NARROW_SIZE_TICKS : SIZE_TICKS).filter(
      (size) => size >= first && size <= last,
    );
  }, [model, narrow]);

  // What the caption names: the generations and scales that have a line, not those merely checked.
  const drawnGenerations = COLLECTIVE_GENERATIONS.filter((generation) =>
    model.some((entry) => entry.run.generation === generation),
  );
  const drawnScales = COLLECTIVE_SCALES.filter((scale) =>
    model.some((entry) => entry.run.scale === scale),
  );
  const generationList = t.list(drawnGenerations.map((generation) => t.generations[generation]));
  const scaleList = t.list(drawnScales.map((scale) => t.scaleWords[scale]));
  const subject = t.subjects[metric](t.collectives[collective]);
  const title = t.title(
    subject,
    generationList,
    scaleList,
    t.builds[drawnGenerations.length > 1 ? 'both' : (drawnGenerations[0] ?? 'trainium3')],
  );

  const qualifier = useMemo(() => {
    const dates = (generation: CollectiveGeneration) =>
      [
        ...new Set(
          model
            .filter((entry) => entry.run.generation === generation)
            .map((entry) => entry.run.run_date!),
        ),
      ]
        .toSorted()
        .join(t.dateSeparator);
    const stack = (generation: CollectiveGeneration) => t.stack(COLLECTIVES_SOFTWARE[generation]);
    const instance = (generation: CollectiveGeneration) =>
      COLLECTIVES_SOFTWARE[generation].instance_type;
    const setup = model.some((entry) => entry.run.buffer === 'sbuf') ? t.setupWithSbuf : t.setup;
    const drawn = COLLECTIVE_GENERATIONS.filter((generation) =>
      model.some((entry) => entry.run.generation === generation),
    );
    if (drawn.length === 1)
      return t.qualifiers[drawn[0]](instance(drawn[0]), stack(drawn[0]), setup, dates(drawn[0]));
    return [
      ...drawn.map((generation) =>
        t.comparedStack(
          t.generations[generation],
          instance(generation),
          stack(generation),
          dates(generation),
        ),
      ),
      setup,
    ].join(' · ');
  }, [model, t]);

  const missingText =
    missing.length === 0
      ? undefined
      : t.missing(
          missing
            .map((run) => {
              const name = runName(t, run, withGeneration);
              return run.status === 'not_run'
                ? t.missingNotRun(name)
                : t.missingFailed(name, count(run.sizes_without_result));
            })
            .join(t.missingSeparator),
        );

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
    const ratioColumn = RATIO_COLUMN[metric];
    const ratio = ratioColumn === undefined ? null : number(ratioColumn);
    const bandwidth = { label: t.bandwidth, value: `${rate(number('bus_bandwidth_gbps')!)} GB/s` };
    const algorithmBandwidth = {
      label: t.algorithmBandwidth,
      value: `${rate(number('algorithm_bandwidth_gbps')!)} GB/s`,
    };
    const latency = { label: t.latency, value: `${micros(number('time_us')!)} µs` };
    // The plotted quantity leads.
    const measures =
      metric === 'time_us'
        ? [latency, bandwidth, algorithmBandwidth]
        : metric === 'algorithm_bandwidth_gbps'
          ? [algorithmBandwidth, bandwidth, latency]
          : [bandwidth, algorithmBandwidth, latency];
    // Why a line stops: a larger size was requested and has no result.
    const larger =
      run.status === 'partial' && point.x === run.last_message_bytes
        ? sizesWithoutResult(COLLECTIVES_RESULT, run).filter((size) => size > point.x)
        : [];
    return {
      title: t.tooltipTitle(t.collectives[collective], formatBytes(point.x)),
      subtitle: t.tooltipSubtitle(t.generations[run.generation], t.scopes[run.configuration]),
      metrics: [
        ...measures,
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
        ...(ratio === null || ratioColumn === undefined
          ? []
          : [
              {
                label: t.ratios[metric as keyof typeof t.ratios],
                value: `${ratio.toFixed(2)}×`,
              },
            ]),
      ],
      summary: [
        t.link(t.links[run.configuration]),
        ...(run.efa_tx_gb === null ? [] : [t.efa(gigabytes(run.efa_tx_gb))]),
        ...(larger.length === 0
          ? []
          : [t.lastWithMissing(larger.map(formatBytes).join(t.listSeparator))]),
        t.source(String(row.run_date), breakable(String(row.source_file))),
      ].join(t.sentenceGap),
    };
  };

  const notes = [
    t.notes.definitions[metric],
    <>
      {t.notes.scales}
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
          {t.notes.topologyAfter}
        </>
      )}
    </>,
    // The runs of this state that have no line, in one sentence.
    ...(missingText === undefined
      ? []
      : [
          <span key="missing" data-testid="trainium3-collectives-missing">
            {missingText}
          </span>,
        ]),
    // What the lines of this state cannot be compared with.
    ...(() => {
      const parts = [
        ...(drawnGenerations.length > 1 ? [t.notes.generations] : []),
        ...(model.some((entry) => entry.run.buffer === 'sbuf') ? [t.notes.sbuf] : []),
        ...(model.some((entry) => runVariants(entry.run).includes('paths')) ? [t.notes.paths] : []),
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
    // The chip-scale lines are where the public files and the article's text part ways.
    ...(() => {
      const chip = model.filter((entry) => entry.run.scale === 'chip');
      const parts = [
        ...(chip.some((entry) => entry.run.buffer === 'hbm') ? [t.notes.article[collective]] : []),
        ...(chip.some((entry) => entry.run.buffer === 'sbuf')
          ? [t.notes.articleSbuf[collective]]
          : []),
      ].filter((part) => part !== undefined);
      return parts.length === 0 ? [] : [parts.join(t.noteGap)];
    })(),
  ];

  const footer = (
    <Trn3Footer result={COLLECTIVES_RESULT} notes={notes} methodology={t.methodology} />
  );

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
            <Trn3CheckGroup
              id="trainium3-collectives-scale"
              label={t.scale}
              tooltip={t.scaleTooltip}
              values={scales}
              options={COLLECTIVE_SCALES.map((value) => ({
                value,
                label: t.scaleOption(t.scaleNames[value], count(SCALE_RANKS.get(value)!)),
              }))}
              onChange={setScales}
              lastCheckedHint={t.lastScale}
              stacked
              className="sm:row-span-2"
              test={TEST}
              control="scale"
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
            <Trn3CheckGroup
              id="trainium3-collectives-generation"
              label={t.generation}
              tooltip={t.generationTooltip}
              values={generations}
              options={COLLECTIVE_GENERATIONS.map((value) => ({
                value,
                label: t.generations[value],
              }))}
              onChange={setGenerations}
              lastCheckedHint={t.lastGeneration}
              stacked
              hint={
                generations.includes('trainium3n') && scales.includes('chip')
                  ? t.noChipOnTrainium3n
                  : undefined
              }
              test={TEST}
              control="generation"
            />
            <Trn3CheckGroup
              id="trainium3-collectives-variant"
              label={t.variant}
              tooltip={t.variantTooltip}
              values={selection.variants}
              options={offeredVariants.map((value) => ({ value, label: t.variants[value] }))}
              onChange={(next) =>
                setChosenVariants([
                  ...next,
                  ...chosenVariants.filter((variant) => !offeredVariants.includes(variant)),
                ])
              }
              min={0}
              stacked
              hint={
                collective === 'all-to-all' &&
                selection.variants.includes('paths') &&
                !selection.variants.includes('groups')
                  ? t.crossRackNeedsGroups
                  : undefined
              }
              test={TEST}
              control="variant"
            />
          </>
        }
      />

      {model.length === 0 ? (
        <section>
          <Card data-testid="trainium3-collectives-empty">
            <Heading as="h2" level="card">
              {t.emptyHeading(
                subject,
                t.list(
                  COLLECTIVE_GENERATIONS.filter((generation) =>
                    generations.includes(generation),
                  ).map((generation) => t.generations[generation]),
                ),
              )}
            </Heading>
            <EmptyState bare className="py-10" title={t.emptyTitle}>
              {missingText}
            </EmptyState>
            <Trn3Footer
              result={COLLECTIVES_RESULT}
              notes={[t.notes.definitions[metric], t.notes.scales]}
              methodology={t.methodology}
            />
          </Card>
        </section>
      ) : (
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
              t.csvNote(t.collectives[collective], generationList, scaleList),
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
          footer={footer}
        />
      )}
    </div>
  );
}
