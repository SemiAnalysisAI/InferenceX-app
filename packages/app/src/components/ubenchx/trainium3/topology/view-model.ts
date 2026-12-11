/**
 * The state of the topology view as pure functions: what a click selects, what a selection
 * highlights, which colour a link takes in each colour mode, how numbers are printed, and the
 * table behind the CSV export. No React and no DOM, so all of it is unit-tested.
 */
import { classColor, rampColor, SCENE_CORE_DOMAIN, type ScaleKey } from './colors';
import type { SceneTarget } from './scene-types';
import {
  chipMaskRow,
  classRow,
  measureLink,
  TOPOLOGY_CLASS_ROWS,
  TOPOLOGY_EXTRAS,
  TOPOLOGY_STRUCTURE,
  topologyLinks,
  type HeatmapKind,
  type Measurement,
} from './measure';
import {
  coreInfo,
  firstCoreOfChip,
  isCoreClass,
  LINK_CLASSES,
  linkCoreMasks,
  linksBetween,
  linksOfChip,
  linkTouchesCore,
  pairClass,
  pairMasks,
  type LinkClass,
  type TopologyClass,
  type TopologyLink,
} from './structure';

export type Selection =
  | { kind: 'core'; core: number }
  | { kind: 'chip'; chip: number }
  | { kind: 'pair'; a: number; b: number }
  | { kind: 'chips'; a: number; b: number }
  | { kind: 'link'; id: string };

export type ColorMode = 'class' | 'latency' | 'bandwidth';
export type ShowMode = 'all' | 'core' | 'chip' | 'custom';
export type ViewMode = '3d' | '2d';

export const COLOR_MODES: readonly ColorMode[] = ['class', 'latency', 'bandwidth'];
export const SHOW_MODES: readonly Exclude<ShowMode, 'custom'>[] = ['all', 'core', 'chip'];

/** A stable text key of a selection, for analytics, test ids and React keys. */
export function selectionKey(selection: Selection | null): string {
  if (!selection) return 'none';
  if (selection.kind === 'core') return `core:${selection.core}`;
  if (selection.kind === 'chip') return `chip:${selection.chip}`;
  if (selection.kind === 'link') return `link:${selection.id}`;
  return `${selection.kind}:${selection.a}-${selection.b}`;
}

/**
 * What a click on a NeuronCore selects: the first click selects it, a click on another one
 * completes a pair, and a click on the selected one clears it.
 */
export function selectCore(current: Selection | null, core: number): Selection | null {
  if (current?.kind === 'core') {
    if (current.core === core) return null;
    return { kind: 'pair', a: current.core, b: core };
  }
  return { kind: 'core', core };
}

/**
 * The selection after a click in the scene: on a NeuronCore (see `selectCore`), on a chip or a
 * link (a second click on the same one clears it), or on empty space, which clears it.
 */
export function pickTarget(
  current: Selection | null,
  target: SceneTarget | null,
): Selection | null {
  if (!target) return null;
  if (target.kind === 'core') return selectCore(current, target.core);
  if (target.kind === 'chip')
    return current?.kind === 'chip' && current.chip === target.chip
      ? null
      : { kind: 'chip', chip: target.chip };
  return current?.kind === 'link' && current.id === target.id
    ? null
    : { kind: 'link', id: target.id };
}

const linkById = new Map(topologyLinks().map((entry) => [entry.id, entry]));

export function linkOf(id: string): TopologyLink {
  const entry = linkById.get(id);
  if (!entry) throw new Error(`topology has no link ${id}`);
  return entry;
}

/** The NeuronCores at the two ends of a link: one each, an SEngine each, or the whole chips. */
export function linkEndCores(entry: TopologyLink): number[] {
  if (entry.endKind === 'core') return [entry.a, entry.b];
  if (entry.endKind === 'sengine')
    return [entry.a, entry.b].flatMap((end) => [2 * end, 2 * end + 1]);
  return [];
}

export interface Highlight {
  cores: ReadonlySet<number>;
  chips: ReadonlySet<number>;
  links: ReadonlySet<string>;
  /** A pair without a direct link: its two NeuronCores, joined by a dashed chord. */
  chord: readonly [number, number] | null;
}

const EMPTY: Highlight = { cores: new Set(), chips: new Set(), links: new Set(), chord: null };

/** The marks a selection (or a hovered heatmap cell) raises in the scene. */
export function highlightOf(selection: Selection | null): Highlight {
  if (!selection) return EMPTY;
  const links = topologyLinks();
  if (selection.kind === 'core')
    return {
      cores: new Set([selection.core]),
      chips: new Set(),
      links: new Set(
        links.filter((entry) => linkTouchesCore(entry, selection.core)).map((entry) => entry.id),
      ),
      chord: null,
    };
  if (selection.kind === 'chip')
    return {
      cores: new Set(),
      chips: new Set([selection.chip]),
      links: new Set(linksOfChip(links, selection.chip).map((entry) => entry.id)),
      chord: null,
    };
  if (selection.kind === 'link') {
    const entry = linkOf(selection.id);
    return {
      cores: new Set(linkEndCores(entry)),
      chips: new Set(entry.endKind === 'chip' ? [entry.a, entry.b] : []),
      links: new Set([entry.id]),
      chord: null,
    };
  }
  if (selection.kind === 'pair') {
    const carrying = linksBetween(links, selection.a, selection.b);
    return {
      cores: new Set([selection.a, selection.b]),
      chips: new Set(),
      links: new Set(carrying.map((entry) => entry.id)),
      chord: carrying.length === 0 ? [selection.a, selection.b] : null,
    };
  }
  // Two chips: every drawn link between them (both tray lines for tray partners).
  const between = links.filter(
    (entry) =>
      entry.chips[0] === Math.min(selection.a, selection.b) &&
      entry.chips[1] === Math.max(selection.a, selection.b),
  );
  return {
    cores: new Set(),
    chips: new Set([selection.a, selection.b]),
    links: new Set(between.map((entry) => entry.id)),
    chord:
      between.length === 0 ? [firstCoreOfChip(selection.a), firstCoreOfChip(selection.b)] : null,
  };
}

/** The class of a selection that has one: a link, a pair of NeuronCores or a pair of chips. */
export function selectionClass(selection: Selection | null): TopologyClass | null {
  if (!selection) return null;
  if (selection.kind === 'link') return linkOf(selection.id).class;
  if (selection.kind === 'pair') return pairClass(selection.a, selection.b);
  if (selection.kind === 'chips')
    return pairClass(firstCoreOfChip(selection.a), firstCoreOfChip(selection.b));
  return null;
}

/** The chip a heatmap of one chip shows: the chip of the selection, or chip 0 of node 0. */
export function contextChip(selection: Selection | null): number {
  if (!selection) return 0;
  if (selection.kind === 'chip') return selection.chip;
  if (selection.kind === 'core') return selection.core >> 3;
  if (selection.kind === 'pair') return selection.a >> 3;
  if (selection.kind === 'chips') return selection.a;
  return linkOf(selection.id).chips[0];
}

// ---- heatmaps ----------------------------------------------------------------------------------

/**
 * What a heatmap cell selects. A chip heatmap holds the NeuronCores of the context chip, a node
 * heatmap the chips of the context chip's node, and the UltraServer heatmap all 64 chips.
 */
export function heatmapSelection(
  kind: HeatmapKind,
  row: number,
  column: number,
  context: number,
): Selection {
  if (kind === 'chip') return { kind: 'pair', a: 8 * context + row, b: 8 * context + column };
  const first = kind === 'node' ? context & ~15 : 0;
  return { kind: 'chips', a: first + row, b: first + column };
}

/**
 * The cells of a heatmap that a selection covers, as unordered (row, column) pairs: the heatmap
 * marks both triangles. Empty when the selection is not a pair or lies outside the heatmap.
 */
export function heatmapPairs(
  kind: HeatmapKind,
  selection: Selection | null,
  context: number,
): [number, number][] {
  if (!selection || selection.kind === 'core' || selection.kind === 'chip') return [];
  let cores: [number, number][] = [];
  let chips: readonly [number, number];
  if (selection.kind === 'pair') {
    cores = [[selection.a, selection.b]];
    chips = [selection.a >> 3, selection.b >> 3];
  } else if (selection.kind === 'chips') {
    chips = [selection.a, selection.b];
  } else {
    const entry = linkOf(selection.id);
    ({ chips } = entry);
    if (entry.endKind === 'core') cores = [[entry.a, entry.b]];
    else if (entry.endKind === 'sengine' && chips[0] === chips[1])
      // An R or D2D link carries the four pairs between the NeuronCores of its two SEngines.
      cores = [0, 1].flatMap((i) =>
        [0, 1].map((j): [number, number] => [2 * entry.a + i, 2 * entry.b + j]),
      );
  }
  if (kind === 'chip')
    return chips[0] === chips[1] && chips[0] === context
      ? cores.map(([a, b]) => [a & 7, b & 7])
      : [];
  if (chips[0] === chips[1]) return [];
  if (kind === 'ultraserver') return [[chips[0], chips[1]]];
  return chips[0] >> 4 === chips[1] >> 4 && chips[0] >> 4 === context >> 4
    ? [[chips[0] & 15, chips[1] & 15]]
    : [];
}

// ---- which classes are drawn -------------------------------------------------------------------

export function hiddenFor(mode: Exclude<ShowMode, 'custom'>): ReadonlySet<LinkClass> {
  if (mode === 'all') return new Set();
  return new Set(LINK_CLASSES.filter((name) => isCoreClass(name) !== (mode === 'core')));
}

/** The preset a set of hidden classes matches, or `custom`. */
export function showModeOf(hidden: ReadonlySet<LinkClass>): ShowMode {
  for (const mode of SHOW_MODES) {
    const preset = hiddenFor(mode);
    if (preset.size === hidden.size && [...preset].every((name) => hidden.has(name))) return mode;
  }
  return 'custom';
}

// ---- colour ------------------------------------------------------------------------------------

/** The scale a class is drawn on in a numeric colour mode. */
export function scaleOf(name: TopologyClass, mode: 'latency' | 'bandwidth'): ScaleKey {
  const scope = isCoreClass(name) ? 'core' : 'chip';
  return mode === 'latency' ? `${scope}_latency_cycles` : `${scope}_bandwidth_gbps`;
}

/** The colour range of a scale in the scene. */
export function sceneDomain(scale: ScaleKey): readonly [number, number] {
  if (scale === 'core_latency_cycles' || scale === 'core_bandwidth_gbps')
    return SCENE_CORE_DOMAIN[scale];
  return TOPOLOGY_EXTRAS.heatmap_scales[scale];
}

/** The colour of a value of a class in the scene, by colour mode. */
export function valueColor(
  name: TopologyClass,
  mode: ColorMode,
  measurement: Pick<Measurement, 'latencyCycles' | 'bandwidthGbps'>,
) {
  if (mode === 'class') return classColor(name);
  const scale = scaleOf(name, mode);
  return rampColor(
    scale,
    mode === 'latency' ? measurement.latencyCycles : measurement.bandwidthGbps,
    sceneDomain(scale),
  );
}

export function linkColor(entry: TopologyLink, mode: ColorMode): string {
  return mode === 'class'
    ? classColor(entry.class)
    : valueColor(entry.class, mode, measureLink(entry));
}

// ---- numbers -----------------------------------------------------------------------------------

/** Whole cycles with thousands separators. */
export const formatCycles = (value: number) => Math.round(value).toLocaleString('en-US');

/** A rate to three significant figures. */
export function formatGbps(value: number): string {
  if (value === 0) return '0';
  if (value >= 100) return Math.round(value).toLocaleString('en-US');
  return value >= 10 ? value.toFixed(1) : value.toFixed(2);
}

export const formatCount = (value: number) => value.toLocaleString('en-US');

/** A time to three significant figures, in ns below one microsecond and µs above. */
export function formatTime(ns: number): string {
  if (ns < 1000) return `${Math.round(ns)} ns`;
  const us = ns / 1000;
  return `${us >= 10 ? us.toFixed(1) : us.toFixed(2)} µs`;
}

export const formatPercent = (value: number) => `${Math.round(value)}%`;

// ---- CSV ---------------------------------------------------------------------------------------

type Cell = string | number | boolean | null;

const CSV_HEADERS = [
  'record',
  'id',
  'class',
  'scope',
  'route',
  'switched',
  'node_a',
  'chip_a',
  'node_b',
  'chip_b',
  'node_mask',
  'chip_mask',
  'core_masks',
  'value_basis',
  'latency_cycles',
  'latency_min_cycles',
  'latency_max_cycles',
  'latency_ns',
  'latency_clock',
  'bandwidth_gbps',
  'bandwidth_min_gbps',
  'bandwidth_max_gbps',
  'bandwidth_definition',
  'chain_latency_cycles',
  'budget_gbps',
  'efa',
  'core_pairs',
  'chip_pairs',
  'links_drawn',
] as const;

const clockOf = (scope: 'core' | 'chip') =>
  scope === 'core' ? 'profiler_chain_sendrecv' : 'nccom_test_p50_all_gather';
const definitionOf = (scope: 'core' | 'chip') =>
  scope === 'core' ? 'per_core_pair_per_direction_2mib' : 'per_chip_one_direction_64mib_per_core';

/**
 * The table behind the CSV export: the 12 pair classes, then the 1,088 drawn links with the
 * measurement each one shows.
 */
export function topologyCsv(): { headers: string[]; rows: Cell[][] } {
  const rows: Cell[][] = TOPOLOGY_CLASS_ROWS.map((row) => [
    'class',
    row.class,
    row.class,
    row.scope,
    row.route,
    row.route === 'switch',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    'class',
    row.latency_cycles,
    row.latency_min_cycles,
    row.latency_max_cycles,
    row.latency_ns,
    clockOf(row.scope),
    row.bandwidth_gbps,
    row.bandwidth_min_gbps,
    row.bandwidth_max_gbps,
    definitionOf(row.scope),
    row.chain_latency_cycles,
    row.budget_gbps,
    row.route === 'efa',
    row.core_pairs,
    row.chip_pairs,
    row.links_drawn,
  ]);
  for (const entry of topologyLinks()) {
    const measurement = measureLink(entry);
    const group = classRow(entry.class);
    const [a, b] = entry.cores.map((core) => coreInfo(TOPOLOGY_STRUCTURE, core));
    const masks = pairMasks(entry.cores[0], entry.cores[1]);
    const between = measurement.scope === 'chip';
    const mask = between ? chipMaskRow(masks.nodeMask, masks.chipMask) : null;
    rows.push([
      'link',
      entry.id,
      entry.class,
      measurement.scope,
      group.route,
      entry.switched,
      a.node,
      a.chip,
      b.node,
      b.chip,
      between ? masks.nodeMask : null,
      between ? masks.chipMask : null,
      between ? null : linkCoreMasks(entry.class).join(' '),
      measurement.basis,
      measurement.latencyCycles,
      measurement.latencyRange?.min ?? measurement.latencyCycles,
      measurement.latencyRange?.max ?? measurement.latencyCycles,
      measurement.latencyNs,
      clockOf(measurement.scope),
      measurement.bandwidthGbps,
      measurement.bandwidthRange?.min ?? measurement.bandwidthGbps,
      measurement.bandwidthRange?.max ?? measurement.bandwidthGbps,
      definitionOf(measurement.scope),
      mask?.chain_latency_cycles ?? null,
      mask?.budget_gbps ?? group.budget_gbps,
      mask?.efa ?? false,
      null,
      null,
      null,
    ]);
  }
  return { headers: [...CSV_HEADERS], rows };
}
