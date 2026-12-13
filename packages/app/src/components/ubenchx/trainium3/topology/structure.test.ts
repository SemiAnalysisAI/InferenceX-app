import { describe, expect, it } from 'bun:test';

import { TOPOLOGY_STRUCTURE } from './measure';
import {
  buildLinks,
  chipClass,
  chipCount,
  coreClass,
  coreCount,
  coreId,
  coreInfo,
  isLinkClass,
  LINK_CLASSES,
  linkCoreMasks,
  linksBetween,
  linksOfChip,
  linkTouchesCore,
  pairClass,
  pairMasks,
  TOPOLOGY_CLASSES,
  type TopologyClass,
} from './structure';

const structure = TOPOLOGY_STRUCTURE;
const links = buildLinks(structure);
const count = (name: string) => links.filter((entry) => entry.class === name).length;

describe('Trainium3 UltraServer structure', () => {
  it('has 512 NeuronCores on 64 chips in 4 nodes and 2 racks', () => {
    expect(coreCount(structure)).toBe(512);
    expect(chipCount(structure)).toBe(64);
    expect(structure).toMatchObject({
      racks: 2,
      nodes: 4,
      chips_per_node: 16,
      cores_per_chip: 8,
      dies_per_chip: 2,
      sengines_per_die: 2,
      cores_per_sengine: 2,
    });
    expect(structure.dies_per_chip * structure.sengines_per_die * structure.cores_per_sengine).toBe(
      structure.cores_per_chip,
    );
  });

  it('numbers a NeuronCore as 128 * node + 8 * chip + core', () => {
    expect(coreId(0, 0, 0)).toBe(0);
    expect(coreId(3, 15, 7)).toBe(511);
    expect(coreInfo(structure, coreId(2, 9, 5))).toMatchObject({ node: 2, chip: 9, core: 5 });
    const ids = new Set<number>();
    for (let node = 0; node < 4; node++)
      for (let chip = 0; chip < 16; chip++)
        for (let core = 0; core < 8; core++) ids.add(coreId(node, chip, core));
    expect(ids.size).toBe(512);
    expect(() => coreInfo(structure, 512)).toThrow('no NeuronCore 512');
    expect(() => coreInfo(structure, -1)).toThrow();
  });

  it('puts nodes 0 and 1 in rack 0 and nodes 3 and 2 in rack 1, slot by slot', () => {
    expect(structure.rack_of_node).toEqual([0, 0, 1, 1]);
    expect(structure.slot_of_node).toEqual([0, 1, 1, 0]);
    // Node mask 1 pairs the two nodes of a rack, node mask 3 the same slot of the two racks,
    // node mask 2 the remaining pairs: the class rule and the rack table must agree.
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) {
        if (a === b) continue;
        const sameRack = structure.rack_of_node[a] === structure.rack_of_node[b];
        const sameSlot = structure.slot_of_node[a] === structure.slot_of_node[b];
        expect(sameRack).toBe((a ^ b) === 1);
        expect(!sameRack && sameSlot).toBe((a ^ b) === 3);
        expect(!sameRack && !sameSlot).toBe((a ^ b) === 2);
      }
  });

  it('maps logical to physical NeuronCores per chip parity, as the driver does', () => {
    expect(structure.logical_to_physical_core.even_chip).toEqual([4, 5, 6, 7, 2, 3, 0, 1]);
    expect(structure.logical_to_physical_core.odd_chip).toEqual([6, 7, 4, 5, 0, 1, 2, 3]);
    // Logical NC0-3 are die 1 and NC4-7 die 0 on every chip (physical 4-7 and 0-3).
    for (const chip of [0, 1]) {
      for (let core = 0; core < 8; core++) {
        const info = coreInfo(structure, coreId(0, chip, core));
        expect(info.die).toBe(info.physicalCore >> 2);
        expect(info.sengine).toBe(info.physicalCore >> 1);
        // The pairs {2,3} and {6,7} own the tray ports, {0,1} and {4,5} the plane ports.
        expect(info.port).toBe([2, 3, 6, 7].includes(core) ? 'tray' : 'plane');
      }
      // The two cores of a logical pair share one physical SEngine (one HBM stack).
      for (let pair = 0; pair < 4; pair++)
        expect(coreInfo(structure, coreId(0, chip, 2 * pair)).sengine).toBe(
          coreInfo(structure, coreId(0, chip, 2 * pair + 1)).sengine,
        );
    }
    // Even chips: tray ports are SEngines 3 and 0, plane ports 2 and 1; odd chips the reverse.
    const sengines = (chip: number, cores: number[]) =>
      [...new Set(cores.map((core) => coreInfo(structure, coreId(0, chip, core)).sengine))].sort();
    expect(sengines(0, [2, 3, 6, 7])).toEqual([0, 3]);
    expect(sengines(0, [0, 1, 4, 5])).toEqual([1, 2]);
    expect(sengines(1, [2, 3, 6, 7])).toEqual([1, 2]);
    expect(sengines(1, [0, 1, 4, 5])).toEqual([0, 3]);
    expect(coreInfo(structure, coreId(1, 5, 6))).toMatchObject({
      rack: 0,
      slot: 1,
      tray: 2,
      parity: 1,
      chipId: 21,
      pair: 3,
      die: 0,
    });
  });
});

describe('pair class rule', () => {
  it('names the four classes inside a chip by core mask', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(coreClass)).toEqual([
      'seng',
      'r',
      'r',
      'd2d',
      'd2d',
      'diagonal',
      'diagonal',
    ]);
    expect(() => coreClass(0)).toThrow('core mask 0');
    expect(() => coreClass(8)).toThrow();
  });

  it('names the eight classes between chips by node mask and chip mask', () => {
    expect(chipClass(0, 1)).toBe('tray');
    expect(chipClass(0, 2)).toBe('plane-node');
    expect(chipClass(0, 14)).toBe('plane-node');
    expect(chipClass(0, 3)).toBe('twohop-node');
    expect(chipClass(0, 15)).toBe('twohop-node');
    expect(chipClass(1, 0)).toBe('plane-rack');
    expect(chipClass(1, 8)).toBe('plane-rack');
    expect(chipClass(1, 1)).toBe('twohop-rack');
    expect(chipClass(3, 0)).toBe('cable');
    expect(chipClass(3, 1)).toBe('efa-same-slot');
    expect(chipClass(2, 0)).toBe('efa-other-slot');
    expect(chipClass(2, 15)).toBe('efa-other-slot');
    expect(() => chipClass(0, 0)).toThrow('no chip pair');
    expect(() => chipClass(4, 0)).toThrow();
    expect(() => chipClass(0, 16)).toThrow();
  });

  it('is total and symmetric over all 130,816 pairs, with the counts of the specification', () => {
    const counts: Partial<Record<TopologyClass, number>> = {};
    for (let a = 0; a < 512; a++)
      for (let b = a + 1; b < 512; b++) {
        const name = pairClass(a, b);
        if (pairClass(b, a) !== name) throw new Error(`asymmetric class for ${a}, ${b}`);
        counts[name] = (counts[name] ?? 0) + 1;
      }
    expect(counts).toEqual({
      seng: 256,
      r: 512,
      d2d: 512,
      diagonal: 512,
      tray: 2048,
      'plane-node': 14336,
      'twohop-node': 14336,
      'plane-rack': 16384,
      'twohop-rack': 16384,
      cable: 2048,
      'efa-same-slot': 30720,
      'efa-other-slot': 32768,
    });
    expect(Object.keys(counts).toSorted()).toEqual([...TOPOLOGY_CLASSES].toSorted());
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).toBe(130816);
    expect(() => pairClass(5, 5)).toThrow('no class with itself');
  });

  it('classifies the pairs the specification lists', () => {
    expect(pairClass(0, 1)).toBe('seng');
    expect(pairClass(0, 6)).toBe('diagonal');
    expect(pairClass(0, 8)).toBe('tray');
    expect(pairClass(0, 9)).toBe('tray');
    expect(pairClass(0, 16)).toBe('plane-node');
    expect(pairClass(0, 24)).toBe('twohop-node');
    expect(pairClass(0, 128)).toBe('plane-rack');
    expect(pairClass(0, 384)).toBe('cable');
    expect(pairClass(5, 389)).toBe('cable');
    expect(pairClass(0, 256)).toBe('efa-other-slot');
    expect(pairMasks(5, 389)).toEqual({ nodeMask: 3, chipMask: 0, coreMask: 0 });
    expect(pairMasks(0, 9)).toEqual({ nodeMask: 0, chipMask: 1, coreMask: 1 });
  });
});

const classesOf = (core: number) =>
  links
    .filter((entry) => linkTouchesCore(entry, core))
    .map((entry) => entry.class)
    .toSorted();
const idsOf = (core: number) =>
  links.filter((entry) => linkTouchesCore(entry, core)).map((entry) => entry.id);

describe('drawn links', () => {
  it('draws 608 direct links and 480 switched chip pairs', () => {
    expect(links).toHaveLength(1088);
    expect(links.filter((entry) => !entry.switched)).toHaveLength(608);
    expect(links.filter((entry) => entry.switched)).toHaveLength(480);
    expect(Object.fromEntries(LINK_CLASSES.map((name) => [name, count(name)]))).toEqual({
      seng: 256,
      r: 128,
      d2d: 128,
      tray: 64,
      'plane-node': 224,
      'plane-rack': 256,
      cable: 32,
    });
    expect(new Set(links.map((entry) => entry.id)).size).toBe(1088);
  });

  it('gives every link the class of the NeuronCores at its ends', () => {
    for (const entry of links) {
      expect(pairClass(entry.cores[0], entry.cores[1])).toBe(entry.class);
      expect(isLinkClass(entry.class)).toBe(true);
      expect(entry.a).toBeLessThan(entry.b);
      // Between chips a link names equal core indices, as the measurements do.
      if (entry.chips[0] !== entry.chips[1])
        expect(pairMasks(entry.cores[0], entry.cores[1]).coreMask).toBe(0);
    }
    // No link is drawn for a class without a direct path.
    for (const name of [
      'diagonal',
      'twohop-node',
      'twohop-rack',
      'efa-same-slot',
      'efa-other-slot',
    ])
      expect(count(name)).toBe(0);
  });

  it('joins the SEngines the driver links: R inside a die, D2D between facing SEngines', () => {
    const chip0 = links.filter((entry) => entry.chips[0] === 0 && entry.chips[1] === 0);
    expect(chip0.map((entry) => entry.id).toSorted()).toEqual([
      'd2d:0-2',
      'd2d:1-3',
      'r:0-1',
      'r:2-3',
      'seng:0-1',
      'seng:2-3',
      'seng:4-5',
      'seng:6-7',
    ]);
    expect(linkCoreMasks('seng')).toEqual([1]);
    expect(linkCoreMasks('r')).toEqual([2, 3]);
    expect(linkCoreMasks('d2d')).toEqual([4, 5]);
    expect(linkCoreMasks('tray')).toEqual([]);
    // No diagonal: SEngines {0,1}-{6,7} and {2,3}-{4,5} have no link.
    expect(links.some((entry) => entry.id === 'r:0-3' || entry.id === 'd2d:0-3')).toBe(false);
  });

  it('draws two tray lines per tray, from the tray-port SEngines of both chips', () => {
    const tray = links.filter((entry) => entry.class === 'tray');
    for (const entry of tray) {
      expect(entry.chips[1]).toBe(entry.chips[0] + 1);
      expect(entry.chips[0] % 2).toBe(0);
      expect([1, 3]).toContain(entry.a & 3);
      expect(entry.b & 3).toBe(entry.a & 3);
      for (const core of entry.cores) expect(coreInfo(structure, core).port).toBe('tray');
    }
    expect(new Set(tray.map((entry) => entry.chips[0])).size).toBe(32);
  });

  it('cables each chip to the same chip index in the same slot of the other rack', () => {
    const cables = links.filter((entry) => entry.class === 'cable');
    for (const entry of cables) {
      const [a, b] = entry.cores.map((core) => coreInfo(structure, core));
      expect(a.chip).toBe(b.chip);
      expect(a.rack).not.toBe(b.rack);
      expect(a.slot).toBe(b.slot);
      expect(a.node + b.node).toBe(3);
    }
    expect(cables.map((entry) => entry.id)).toContain('cable:0-48');
    expect(cables.map((entry) => entry.id)).toContain('cable:31-47');
  });

  it('keeps every switched path inside one rack and one chip parity', () => {
    for (const entry of links.filter((candidate) => candidate.switched)) {
      const [a, b] = entry.cores.map((core) => coreInfo(structure, core));
      expect(a.rack).toBe(b.rack);
      expect(a.parity).toBe(b.parity);
      expect(entry.class).toBe(a.node === b.node ? 'plane-node' : 'plane-rack');
      expect(entry.endKind).toBe('chip');
    }
    // A chip reaches the 15 other chips of its plane: 7 in its node and 8 in the other node.
    const ofChip = linksOfChip(links, 0);
    expect(ofChip.filter((entry) => entry.class === 'plane-node')).toHaveLength(7);
    expect(ofChip.filter((entry) => entry.class === 'plane-rack')).toHaveLength(8);
    expect(ofChip).toHaveLength(8 + 2 + 1 + 15);
  });

  it('finds the links that carry a pair, and none for a pair without a direct path', () => {
    expect(linksBetween(links, 0, 1).map((entry) => entry.id)).toEqual(['seng:0-1']);
    expect(linksBetween(links, 3, 0).map((entry) => entry.id)).toEqual(['r:0-1']);
    expect(linksBetween(links, 1, 5).map((entry) => entry.id)).toEqual(['d2d:0-2']);
    expect(linksBetween(links, 0, 6)).toEqual([]);
    expect(linksBetween(links, 2, 10).map((entry) => entry.id)).toEqual(['tray:1-5']);
    // Cores on different dies of tray partners use both tray lines.
    expect(linksBetween(links, 0, 13).map((entry) => entry.id)).toEqual(['tray:1-5', 'tray:3-7']);
    expect(linksBetween(links, 16, 0).map((entry) => entry.id)).toEqual(['plane-node:0-2']);
    expect(linksBetween(links, 0, 128).map((entry) => entry.id)).toEqual(['plane-rack:0-16']);
    expect(linksBetween(links, 5, 389).map((entry) => entry.id)).toEqual(['cable:0-48']);
    expect(linksBetween(links, 0, 24)).toEqual([]);
    expect(linksBetween(links, 0, 256)).toEqual([]);
  });

  it('knows which links a NeuronCore uses', () => {
    const expected = [
      'seng',
      'r',
      'd2d',
      'tray',
      'cable',
      ...Array.from({ length: 7 }, () => 'plane-node'),
      ...Array.from({ length: 8 }, () => 'plane-rack'),
    ].toSorted();
    for (let core = 0; core < 16; core++) expect(classesOf(core)).toEqual(expected);
    expect(idsOf(2)).toEqual(expect.arrayContaining(['seng:2-3', 'r:0-1', 'd2d:1-3', 'tray:1-5']));
    // NC0's SEngine owns a plane port; it reaches the tray partner through the die-1 tray line.
    expect(idsOf(0)).toEqual(expect.arrayContaining(['seng:0-1', 'r:0-1', 'd2d:0-2', 'tray:1-5']));
    expect(idsOf(5)).toEqual(expect.arrayContaining(['seng:4-5', 'r:2-3', 'd2d:0-2', 'tray:3-7']));
    // The odd chip of the tray is the other end of the same tray lines.
    expect(idsOf(8 + 6)).toContain('tray:3-7');
  });
});
