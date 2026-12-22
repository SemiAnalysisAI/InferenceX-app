/**
 * Typed lookups over the topology result: which measured row a link, a pair of NeuronCores, a
 * pair of chips or a heatmap cell shows. Nothing here computes a value; every number is a cell
 * of `TOPOLOGY_RESULT`, so the page and the read-only API cannot disagree.
 */
import { trainium3Chart, trainium3Table, type Trainium3Row } from '../dataset';
import { TOPOLOGY_RESULT } from './result';
import {
  buildLinks,
  chipClass,
  coreClass,
  firstCoreOfChip,
  linkCoreMasks,
  pairMasks,
  type TopologyClass,
  type TopologyLink,
  type TopologyStructure,
} from './structure';

interface TopologyExtras {
  structure: TopologyStructure;
  clock_ghz: number;
  sizes: {
    latency_bytes: number;
    core_bandwidth_bytes: number;
    chip_bandwidth_bytes_per_core: number;
    chip_bandwidth_core_pairs: number;
  };
  link_budget: {
    tray_gbps: number;
    plane_gbps: number;
    cable_gbps: number;
    tray_and_plane_gbps: number;
    source: string;
  };
  tray_and_plane_at_once_gbps: number;
  heatmap_scales: {
    core_latency_cycles: readonly [number, number];
    chip_latency_cycles: readonly [number, number];
    chip_bandwidth_gbps: readonly [number, number];
  };
}

export const TOPOLOGY_EXTRAS = TOPOLOGY_RESULT.extras as unknown as TopologyExtras;
export const TOPOLOGY_STRUCTURE = TOPOLOGY_EXTRAS.structure;

let cachedLinks: readonly TopologyLink[] | undefined;
/** The 1,088 drawn links, built once from the dataset's structure parameters. */
export function topologyLinks(): readonly TopologyLink[] {
  cachedLinks ??= buildLinks(TOPOLOGY_STRUCTURE);
  return cachedLinks;
}

export interface ClassRow {
  class: TopologyClass;
  scope: 'core' | 'chip';
  route: 'local' | 'link' | 'switch' | 'two_hops' | 'efa';
  /** XOR masks grouped into the class. */
  masks: number;
  links_drawn: number;
  chip_pairs: number | null;
  core_pairs: number;
  latency_cycles: number;
  latency_ns: number;
  latency_min_cycles: number;
  latency_max_cycles: number;
  bandwidth_gbps: number;
  bandwidth_min_gbps: number;
  bandwidth_max_gbps: number;
  chain_latency_cycles: number | null;
  chain_latency_min_cycles: number | null;
  chain_latency_max_cycles: number | null;
  budget_gbps: number | null;
  example_core_a: number;
  example_core_b: number;
}

/** One measured row of the `core-pairs` chart: NC0 with NC(mask) inside one chip. */
export interface CoreMaskRow {
  core_mask: number;
  class: TopologyClass;
  sengine_hops: number;
  physical_cores: string;
  latency_cycles: number;
  latency_ns: number;
  latency_chain_lengths: string;
  latency_run: string;
  latency_chip: number;
  latency_128kib_cycles: number;
  bandwidth_128kib_gbps: number;
  /** Null for the GPSIMD engine, which stops at 128 KiB. */
  latency_2mib_cycles: number | null;
  bandwidth_gbps: number | null;
  bandwidth_chain_lengths: string | null;
  bandwidth_run: string | null;
  bandwidth_chip: number | null;
}

export type BandwidthSource =
  | 'steady_chain_ring'
  | 'steady_chain_mesh'
  | 'steady_500_op_unchecked'
  | 'steady_two_node_ring'
  | 'nccom_forced_ring'
  | 'nccom_mean';

/** One measured row of the `chip-pairs` chart: one (node mask, chip mask). */
export interface ChipMaskRow {
  node_mask: number;
  chip_mask: number;
  class: TopologyClass;
  latency_cycles: number;
  latency_ns: number;
  latency_min_cycles: number;
  latency_max_cycles: number;
  latency_runs: number;
  latency_launches: string;
  latency_algorithm: string;
  bandwidth_op_cycles: number;
  bandwidth_gbps: number;
  bandwidth_source: BandwidthSource;
  bandwidth_algorithm: string | null;
  efa: boolean;
  /** The other 512 B clock (profiled dependent chain); measured inside a node only. */
  chain_latency_cycles: number | null;
  chain_latency_min_cycles: number | null;
  chain_latency_max_cycles: number | null;
  chain_clock: string | null;
  chain_ranks: number | null;
  budget_gbps: number | null;
  budget_share_pct: number | null;
}

export type CrossIndexRelation = 'same_index' | 'other_index_same_die' | 'other_index_other_die';

/** Core pairs on two chips of node 0 by core-index relation (profiler clock). */
export interface CrossIndexRow {
  chip_mask: number;
  relation: CrossIndexRelation;
  core_pairs: number;
  runs: boolean;
  method: 'ag_hbm' | 'cp_hbm' | null;
  latency_min_cycles: number | null;
  latency_max_cycles: number | null;
}

const typed = <T>(row: Trainium3Row) => row as unknown as T;

const classRows = trainium3Table(TOPOLOGY_RESULT, 'classes').rows.map((row) =>
  typed<ClassRow>(row),
);
const classByKey = new Map(classRows.map((row) => [row.class, row]));

/** The 12 pair classes in article order: four inside a chip, eight between chips. */
export const TOPOLOGY_CLASS_ROWS: readonly ClassRow[] = classRows;

export function classRow(name: TopologyClass): ClassRow {
  const row = classByKey.get(name);
  if (!row) throw new Error(`topology has no class ${name}`);
  return row;
}

const corePairs = trainium3Chart(TOPOLOGY_RESULT, 'core-pairs');
const dmaRows = corePairs.series
  .find((series) => series.key === 'dma')!
  .rows.map((row) => typed<CoreMaskRow>(row));
const coreMaskByMask = new Map(dmaRows.map((row) => [row.core_mask, row]));

/** The GPSIMD engine inside an SEngine: the faster stock path at 512 B, up to 128 KiB. */
export const GPSIMD_ROW = typed<CoreMaskRow>(
  corePairs.series.find((series) => series.key === 'gpsimd')!.rows[0],
);

export const CORE_MASK_ROWS: readonly CoreMaskRow[] = dmaRows;

export function coreMaskRow(coreMask: number): CoreMaskRow {
  const row = coreMaskByMask.get(coreMask);
  if (!row) throw new RangeError(`no measurement for core mask ${coreMask}`);
  return row;
}

const chipMaskRows: ChipMaskRow[] = trainium3Chart(TOPOLOGY_RESULT, 'chip-pairs').series.flatMap(
  (series) =>
    series.rows.map((row) => ({
      ...typed<Omit<ChipMaskRow, 'node_mask'>>(row),
      node_mask: Number(series.dimensions.node_mask),
    })),
);
const chipMaskByKey = new Map(chipMaskRows.map((row) => [16 * row.node_mask + row.chip_mask, row]));

export const CHIP_MASK_ROWS: readonly ChipMaskRow[] = chipMaskRows;

export function chipMaskRow(nodeMask: number, chipMask: number): ChipMaskRow {
  const row = chipMaskByKey.get(16 * nodeMask + chipMask);
  if (!row) throw new RangeError(`no measurement for node mask ${nodeMask}, chip mask ${chipMask}`);
  return row;
}

const crossIndexRows = trainium3Table(TOPOLOGY_RESULT, 'cross-chip-core-pairs').rows.map((row) =>
  typed<CrossIndexRow>(row),
);

export const CROSS_INDEX_ROWS: readonly CrossIndexRow[] = crossIndexRows;

/**
 * What is known about two NeuronCores with different core indices on two chips. Upstream
 * measured chip masks 1, 2 and 3 of node 0; the chip-mask-2 rows stand for every same-plane mask
 * of a node and the chip-mask-3 rows for every two-hop mask, and nothing was measured across
 * nodes (`null`).
 */
export function crossIndexRow(a: number, b: number): CrossIndexRow | null {
  const { nodeMask, chipMask, coreMask } = pairMasks(a, b);
  if (nodeMask !== 0 || chipMask === 0 || coreMask === 0) return null;
  const measured = chipMask === 1 ? 1 : chipMask % 2 === 0 ? 2 : 3;
  const relation: CrossIndexRelation =
    (a & 7) >> 2 === (b & 7) >> 2 ? 'other_index_same_die' : 'other_index_other_die';
  return crossIndexRows.find((row) => row.chip_mask === measured && row.relation === relation)!;
}

export interface Range {
  min: number;
  max: number;
}

export interface Measurement {
  class: ClassRow;
  scope: 'core' | 'chip';
  /**
   * `mask`: the selection has one XOR mask and shows that mask's measurement. `class`: a link
   * that joins two SEngines spans two core masks and shows the class value with its range.
   */
  basis: 'mask' | 'class';
  latencyCycles: number;
  latencyNs: number;
  /** The spread over the masks the selection spans; null for a single mask. */
  latencyRange: Range | null;
  bandwidthGbps: number;
  bandwidthRange: Range | null;
  coreMask: CoreMaskRow | null;
  chipMask: ChipMaskRow | null;
  /** Pairs or links that share this measurement: per mask, and in the whole class. */
  sharedBy: { mask: number | null; class: number; unit: 'core_pairs' | 'chip_pairs' | 'links' };
}

/** Core pairs of the UltraServer that share one core mask: four per chip. */
const corePairsPerMask = () =>
  (TOPOLOGY_STRUCTURE.cores_per_chip / 2) *
  TOPOLOGY_STRUCTURE.nodes *
  TOPOLOGY_STRUCTURE.chips_per_node;
/** Chip pairs that share one (node mask, chip mask): every chip has exactly one partner. */
const chipPairsPerMask = () => (TOPOLOGY_STRUCTURE.nodes * TOPOLOGY_STRUCTURE.chips_per_node) / 2;

function coreMeasurement(coreMask: number): Measurement {
  const row = coreMaskRow(coreMask);
  const group = classRow(coreClass(coreMask));
  return {
    class: group,
    scope: 'core',
    basis: 'mask',
    latencyCycles: row.latency_cycles,
    latencyNs: row.latency_ns,
    latencyRange: null,
    bandwidthGbps: row.bandwidth_gbps!,
    bandwidthRange: null,
    coreMask: row,
    chipMask: null,
    sharedBy: { mask: corePairsPerMask(), class: group.core_pairs, unit: 'core_pairs' },
  };
}

function chipMeasurement(nodeMask: number, chipMask: number): Measurement {
  const row = chipMaskRow(nodeMask, chipMask);
  const group = classRow(chipClass(nodeMask, chipMask));
  return {
    class: group,
    scope: 'chip',
    basis: 'mask',
    latencyCycles: row.latency_cycles,
    latencyNs: row.latency_ns,
    latencyRange: null,
    bandwidthGbps: row.bandwidth_gbps,
    bandwidthRange: null,
    coreMask: null,
    chipMask: row,
    sharedBy: { mask: chipPairsPerMask(), class: group.chip_pairs!, unit: 'chip_pairs' },
  };
}

/** The measurement shown for any two different NeuronCores of the UltraServer. */
export function measurePair(a: number, b: number): Measurement {
  if (a === b) throw new RangeError('a NeuronCore has no measurement with itself');
  const { nodeMask, chipMask, coreMask } = pairMasks(a, b);
  return nodeMask === 0 && chipMask === 0
    ? coreMeasurement(coreMask)
    : chipMeasurement(nodeMask, chipMask);
}

/** The measurement shown for two different chips (ids 16 * node + chip), equal core indices. */
export function measureChips(a: number, b: number): Measurement {
  return measurePair(firstCoreOfChip(a), firstCoreOfChip(b));
}

/** The measurement shown on a drawn link. */
export function measureLink(link: TopologyLink): Measurement {
  const masks = linkCoreMasks(link.class);
  if (masks.length < 2) {
    const measurement = measurePair(link.cores[0], link.cores[1]);
    return {
      ...measurement,
      sharedBy: { ...measurement.sharedBy, class: measurement.class.links_drawn, unit: 'links' },
    };
  }
  // An R or D2D link joins two SEngines, so it carries four core pairs with two core masks.
  const group = classRow(link.class);
  return {
    class: group,
    scope: 'core',
    basis: 'class',
    latencyCycles: group.latency_cycles,
    latencyNs: group.latency_ns,
    latencyRange: { min: group.latency_min_cycles, max: group.latency_max_cycles },
    bandwidthGbps: group.bandwidth_gbps,
    bandwidthRange: { min: group.bandwidth_min_gbps, max: group.bandwidth_max_gbps },
    coreMask: null,
    chipMask: null,
    sharedBy: { mask: null, class: group.links_drawn, unit: 'links' },
  };
}

export type HeatmapKind = 'chip' | 'node' | 'ultraserver';

export interface HeatmapCell {
  row: number;
  column: number;
  /** Above the diagonal: 512 B latency. Below: the large-message half of the figure. */
  triangle: 'upper' | 'lower';
  class: TopologyClass;
  /** The cycles printed in the cell (latency above; 2 MiB exchange time below, chip heatmap). */
  cycles: number | null;
  /** GB/s printed in the cell (below the diagonal only). */
  gbps: number | null;
  /** The value that sets the cell's colour, on `scale`. */
  colorValue: number;
  scale: 'core_latency_cycles' | 'chip_latency_cycles' | 'chip_bandwidth_gbps';
  /** The upper-triangle same-SEngine cells show the GPSIMD engine, not the default DMA engine. */
  gpsimd: boolean;
  /** Framed: no stock route inside a chip, or two hops between chips of a rack. */
  framed: boolean;
  /** The stock runtime carried the large message over EFA. */
  efa: boolean;
}

export const HEATMAP_SIZE: Record<HeatmapKind, number> = { chip: 8, node: 16, ultraserver: 64 };

/**
 * One cell of a heatmap as upstream draws it; null on the diagonal.
 *
 * `chip`: rows and columns are logical NeuronCores of one chip. Above the diagonal the 512 B
 * exchange (GPSIMD on the SEngine sibling), below it the 2 MiB exchange with its GB/s; one cycles
 * scale colours both triangles (c2c/figure_xseng.py:110-127).
 * `node` and `ultraserver`: rows and columns are chips (16 * node + chip). Above the diagonal the
 * 512 B all_gather latency, below it GB/s per chip, each on its own scale
 * (c2c/figure_scale.py:155-187).
 */
export function heatmapCell(kind: HeatmapKind, row: number, column: number): HeatmapCell | null {
  if (row === column) return null;
  const triangle = row < column ? 'upper' : 'lower';
  if (kind === 'chip') {
    const mask = row ^ column;
    const measured = coreMaskRow(mask);
    const gpsimd = triangle === 'upper' && mask === 1;
    const cycles =
      triangle === 'upper'
        ? gpsimd
          ? GPSIMD_ROW.latency_cycles
          : measured.latency_cycles
        : measured.latency_2mib_cycles!;
    return {
      row,
      column,
      triangle,
      class: measured.class,
      cycles,
      gbps: triangle === 'lower' ? measured.bandwidth_gbps : null,
      colorValue: cycles,
      scale: 'core_latency_cycles',
      gpsimd,
      framed: measured.class === 'diagonal',
      efa: false,
    };
  }
  const mask = row ^ column;
  const measured = chipMaskRow(mask >> 4, mask & 15);
  return {
    row,
    column,
    triangle,
    class: measured.class,
    cycles: triangle === 'upper' ? measured.latency_cycles : null,
    gbps: triangle === 'lower' ? measured.bandwidth_gbps : null,
    colorValue: triangle === 'upper' ? measured.latency_cycles : measured.bandwidth_gbps,
    scale: triangle === 'upper' ? 'chip_latency_cycles' : 'chip_bandwidth_gbps',
    gpsimd: false,
    framed: measured.class === 'twohop-node' || measured.class === 'twohop-rack',
    efa: triangle === 'lower' && measured.efa,
  };
}

/**
 * Latency range of the masks beyond the chip-to-chip latency colour scale: the two EFA classes,
 * which take the darkest colour of the scale.
 */
export function offScaleLatencyRange(): Range {
  const limit = TOPOLOGY_EXTRAS.heatmap_scales.chip_latency_cycles[1];
  const values = chipMaskRows
    .filter((row) => row.latency_cycles > limit)
    .map((row) => row.latency_cycles);
  return { min: Math.min(...values), max: Math.max(...values) };
}
