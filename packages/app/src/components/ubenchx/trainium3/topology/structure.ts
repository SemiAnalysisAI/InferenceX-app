/**
 * The structure of a Trainium3 UltraServer as pure functions of the dataset's structure
 * parameters: NeuronCore identity, the pair-class rule, and the list of drawn links. It holds no
 * measurement, so the page and the read-only API derive the same 512 NeuronCores and 1,088 links
 * instead of storing them.
 *
 * NeuronCore id = 128 * node + 8 * chip + core. Every upstream measurement is keyed by the XOR
 * mask of two ids, split into a node mask, a chip mask and a core mask.
 */

export interface TopologyStructure {
  racks: number;
  nodes: number;
  chips_per_node: number;
  cores_per_chip: number;
  dies_per_chip: number;
  sengines_per_die: number;
  cores_per_sengine: number;
  rack_of_node: readonly number[];
  slot_of_node: readonly number[];
  logical_to_physical_core: {
    even_chip: readonly number[];
    odd_chip: readonly number[];
  };
}

/** The four pair classes inside a chip, by core mask. */
export const CORE_CLASSES = ['seng', 'r', 'd2d', 'diagonal'] as const;
/** The eight pair classes between chips, by node mask and chip mask. */
export const CHIP_CLASSES = [
  'tray',
  'plane-node',
  'twohop-node',
  'plane-rack',
  'twohop-rack',
  'cable',
  'efa-same-slot',
  'efa-other-slot',
] as const;
export const TOPOLOGY_CLASSES = [...CORE_CLASSES, ...CHIP_CLASSES] as const;

export type CoreClass = (typeof CORE_CLASSES)[number];
export type ChipClass = (typeof CHIP_CLASSES)[number];
export type TopologyClass = (typeof TOPOLOGY_CLASSES)[number];

/** Classes with a direct path, which are drawn as links. The other five appear on selection. */
export const LINK_CLASSES = [
  'seng',
  'r',
  'd2d',
  'tray',
  'plane-node',
  'plane-rack',
  'cable',
] as const satisfies readonly TopologyClass[];
export type LinkClass = (typeof LINK_CLASSES)[number];

export const isLinkClass = (name: TopologyClass): name is LinkClass =>
  (LINK_CLASSES as readonly TopologyClass[]).includes(name);

export const isCoreClass = (name: TopologyClass): name is CoreClass =>
  (CORE_CLASSES as readonly TopologyClass[]).includes(name);

const CORE_CLASS_BY_MASK: readonly (CoreClass | null)[] = [
  null,
  'seng',
  'r',
  'r',
  'd2d',
  'd2d',
  'diagonal',
  'diagonal',
];

export const coreCount = (structure: TopologyStructure) =>
  structure.nodes * structure.chips_per_node * structure.cores_per_chip;
export const chipCount = (structure: TopologyStructure) =>
  structure.nodes * structure.chips_per_node;

export const coreId = (node: number, chip: number, core: number) => 128 * node + 8 * chip + core;
/** Chip id across the UltraServer: 16 * node + chip, the order of the 64 x 64 heatmap. */
export const chipIdOf = (core: number) => core >> 3;
export const chipId = (node: number, chip: number) => 16 * node + chip;
export const firstCoreOfChip = (chip: number) => chip << 3;

export interface PairMasks {
  nodeMask: number;
  chipMask: number;
  coreMask: number;
}

export function pairMasks(a: number, b: number): PairMasks {
  return {
    nodeMask: (a >> 7) ^ (b >> 7),
    chipMask: ((a >> 3) & 15) ^ ((b >> 3) & 15),
    coreMask: (a & 7) ^ (b & 7),
  };
}

/** The class of two NeuronCores of one chip, by core mask 1 to 7. */
export function coreClass(coreMask: number): CoreClass {
  const name = CORE_CLASS_BY_MASK[coreMask];
  if (!name) throw new RangeError(`core mask ${coreMask} is not 1 to 7`);
  return name;
}

/** The class of two different chips, by node mask 0 to 3 and chip mask 0 to 15. */
export function chipClass(nodeMask: number, chipMask: number): ChipClass {
  if (
    !Number.isInteger(nodeMask) ||
    !Number.isInteger(chipMask) ||
    nodeMask < 0 ||
    nodeMask > 3 ||
    chipMask < 0 ||
    chipMask > 15 ||
    (nodeMask === 0 && chipMask === 0)
  )
    throw new RangeError(`no chip pair has node mask ${nodeMask} and chip mask ${chipMask}`);
  const sameParity = chipMask % 2 === 0;
  if (nodeMask === 0) {
    if (chipMask === 1) return 'tray';
    return sameParity ? 'plane-node' : 'twohop-node';
  }
  if (nodeMask === 1) return sameParity ? 'plane-rack' : 'twohop-rack';
  if (nodeMask === 3) return chipMask === 0 ? 'cable' : 'efa-same-slot';
  return 'efa-other-slot';
}

/** The class of any two different NeuronCores of the UltraServer. Symmetric in its arguments. */
export function pairClass(a: number, b: number): TopologyClass {
  if (a === b) throw new RangeError('a NeuronCore has no class with itself');
  const { nodeMask, chipMask, coreMask } = pairMasks(a, b);
  return nodeMask === 0 && chipMask === 0 ? coreClass(coreMask) : chipClass(nodeMask, chipMask);
}

export interface CoreInfo {
  id: number;
  node: number;
  rack: number;
  /** Position of the node in its rack; nodes in the same slot of the two racks are cabled. */
  slot: number;
  /** Chip index inside the node, 0 to 15. */
  chip: number;
  /** 16 * node + chip. */
  chipId: number;
  tray: number;
  /** 0 for even chips, 1 for odd chips: which switch plane the chip is on. */
  parity: number;
  /** Logical NeuronCore inside the chip, 0 to 7. */
  core: number;
  /** Driver die number: 1 for logical NC0-3, 0 for NC4-7. */
  die: number;
  /** Logical SEngine pair inside the chip: 0 = {0,1}, 1 = {2,3}, 2 = {4,5}, 3 = {6,7}. */
  pair: number;
  physicalCore: number;
  /** Driver SEngine number, which is also its HBM stack. */
  sengine: number;
  /** Which chip-to-chip port the core's SEngine owns. */
  port: 'tray' | 'plane';
}

export function coreInfo(structure: TopologyStructure, id: number): CoreInfo {
  if (!Number.isInteger(id) || id < 0 || id >= coreCount(structure))
    throw new RangeError(`no NeuronCore ${id}`);
  const node = id >> 7;
  const chip = (id >> 3) & 15;
  const core = id & 7;
  const map = structure.logical_to_physical_core[chip % 2 === 0 ? 'even_chip' : 'odd_chip'];
  const physicalCore = map[core];
  const pair = core >> 1;
  return {
    id,
    node,
    rack: structure.rack_of_node[node],
    slot: structure.slot_of_node[node],
    chip,
    chipId: chipId(node, chip),
    tray: chip >> 1,
    parity: chip & 1,
    core,
    die: core < 4 ? 1 : 0,
    pair,
    physicalCore,
    sengine: physicalCore >> 1,
    port: pair % 2 === 1 ? 'tray' : 'plane',
  };
}

/** Where a link attaches: one NeuronCore, one SEngine (4 * chip id + pair) or a chip body. */
export type LinkEndKind = 'core' | 'sengine' | 'chip';

export interface TopologyLink {
  /** `<class>:<end a>-<end b>`, unique across the list. */
  id: string;
  class: LinkClass;
  /** A path through a switch plane, drawn without its switch. */
  switched: boolean;
  endKind: LinkEndKind;
  /** End ids in `endKind` units, a < b. */
  a: number;
  b: number;
  /** One NeuronCore at each end, with equal core index between chips; names the pair's masks. */
  cores: readonly [number, number];
  /** Chip ids (16 * node + chip) of the two ends; equal for a link inside a chip. */
  chips: readonly [number, number];
}

const link = (
  name: LinkClass,
  endKind: LinkEndKind,
  a: number,
  b: number,
  cores: readonly [number, number],
): TopologyLink => ({
  id: `${name}:${a}-${b}`,
  class: name,
  switched: name === 'plane-node' || name === 'plane-rack',
  endKind,
  a,
  b,
  cores,
  chips: [chipIdOf(cores[0]), chipIdOf(cores[1])],
});

/**
 * Every drawn link: 608 direct links (256 SEngine pairs, 128 R, 128 D2D, 64 tray lines, 32
 * rack-to-rack cables) and 480 switched same-plane chip pairs (224 inside a node, 256 between the
 * two nodes of a rack).
 */
export function buildLinks(structure: TopologyStructure): TopologyLink[] {
  const links: TopologyLink[] = [];
  const chips = chipCount(structure);
  for (let chip = 0; chip < chips; chip++) {
    const first = firstCoreOfChip(chip);
    // The two NeuronCores of each SEngine.
    for (let pair = 0; pair < 4; pair++)
      links.push(
        link('seng', 'core', first + 2 * pair, first + 2 * pair + 1, [
          first + 2 * pair,
          first + 2 * pair + 1,
        ]),
      );
    // R links join the two SEngines of a die: pairs {0,1}-{2,3} and {4,5}-{6,7}.
    for (const pair of [0, 2])
      links.push(
        link('r', 'sengine', 4 * chip + pair, 4 * chip + pair + 1, [
          first + 2 * pair,
          first + 2 * pair + 2,
        ]),
      );
    // D2D links join facing SEngines of the two dies: {0,1}-{4,5} and {2,3}-{6,7}.
    for (const pair of [0, 1])
      links.push(
        link('d2d', 'sengine', 4 * chip + pair, 4 * chip + pair + 2, [
          first + 2 * pair,
          first + 2 * pair + 4,
        ]),
      );
  }
  for (let node = 0; node < structure.nodes; node++) {
    // Two lines per tray, one per port pair: SEngine {2,3} to {2,3} and {6,7} to {6,7}.
    for (let tray = 0; tray < structure.chips_per_node / 2; tray++) {
      const even = chipId(node, 2 * tray);
      for (const pair of [1, 3])
        links.push(
          link('tray', 'sengine', 4 * even + pair, 4 * (even + 1) + pair, [
            firstCoreOfChip(even) + 2 * pair,
            firstCoreOfChip(even + 1) + 2 * pair,
          ]),
        );
    }
  }
  for (let a = 0; a < chips; a++) {
    for (let b = a + 1; b < chips; b++) {
      const name = chipClass((a >> 4) ^ (b >> 4), (a & 15) ^ (b & 15));
      if (name === 'cable' || name === 'plane-node' || name === 'plane-rack')
        links.push(link(name, 'chip', a, b, [firstCoreOfChip(a), firstCoreOfChip(b)]));
    }
  }
  return links;
}

/** The core masks a link inside a chip spans: one for an SEngine pair, two for R and D2D. */
export function linkCoreMasks(name: LinkClass): readonly number[] {
  if (name === 'seng') return [1];
  if (name === 'r') return [2, 3];
  if (name === 'd2d') return [4, 5];
  return [];
}

/** Every link that touches a chip, for revealing a selected chip's connections. */
export function linksOfChip(links: readonly TopologyLink[], chip: number): TopologyLink[] {
  return links.filter((entry) => entry.chips[0] === chip || entry.chips[1] === chip);
}

/**
 * Whether a NeuronCore uses a link: its own SEngine pair, the R and D2D links of its SEngine, the
 * tray line of its die (cores 0-3 use the die-1 line and cores 4-7 the die-0 line, borrowing the
 * neighbouring SEngine's port when their own SEngine has none), and every path of its chip.
 */
export function linkTouchesCore(entry: TopologyLink, core: number): boolean {
  if (entry.endKind === 'core') return entry.a === core || entry.b === core;
  const chip = chipIdOf(core);
  if (entry.class === 'tray') {
    const sengine = 4 * chip + ((core & 7) < 4 ? 1 : 3);
    return entry.a === sengine || entry.b === sengine;
  }
  if (entry.endKind === 'sengine') {
    const sengine = core >> 1;
    return entry.a === sengine || entry.b === sengine;
  }
  return entry.a === chip || entry.b === chip;
}

/**
 * The drawn links that carry a pair of NeuronCores directly: none when the class has no direct
 * path, one for most classes, and two for tray partners whose cores sit on different dies (cores
 * 0-3 use the die-1 tray line, cores 4-7 the die-0 line).
 */
export function linksBetween(links: readonly TopologyLink[], a: number, b: number): TopologyLink[] {
  const name = pairClass(a, b);
  if (!isLinkClass(name)) return [];
  const [low, high] = a < b ? [a, b] : [b, a];
  const ids = new Set<string>();
  if (name === 'seng') ids.add(`seng:${low}-${high}`);
  else if (name === 'r' || name === 'd2d') ids.add(`${name}:${low >> 1}-${high >> 1}`);
  else if (name === 'tray') {
    for (const core of [low, high]) {
      const pair = (core & 7) < 4 ? 1 : 3;
      ids.add(`tray:${4 * chipIdOf(low) + pair}-${4 * chipIdOf(high) + pair}`);
    }
  } else ids.add(`${name}:${chipIdOf(low)}-${chipIdOf(high)}`);
  return links.filter((entry) => ids.has(entry.id));
}
