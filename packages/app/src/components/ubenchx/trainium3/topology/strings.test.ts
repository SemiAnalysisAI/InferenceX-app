import { describe, expect, it } from 'bun:test';

import {
  CHIP_MASK_ROWS,
  classRow,
  GPSIMD_ROW,
  offScaleLatencyRange,
  TOPOLOGY_CLASS_ROWS,
  TOPOLOGY_EXTRAS,
} from './measure';
import { STRINGS } from './strings';
import { LINK_CLASSES, TOPOLOGY_CLASSES } from './structure';
import { formatCycles, formatGbps } from './view-model';

type Tree = string | ((...args: never[]) => unknown) | readonly Tree[] | { [key: string]: Tree };

/** Every key path of a dictionary, with the kind of value at its end. */
function shape(tree: Tree, path = ''): string[] {
  if (typeof tree === 'string') return [`${path}: string`];
  if (typeof tree === 'function') return [`${path}: function/${tree.length}`];
  if (Array.isArray(tree))
    return tree.flatMap((item, index) => shape(item as Tree, `${path}[${index}]`));
  return Object.entries(tree as Record<string, Tree>).flatMap(([key, item]) =>
    shape(item, path ? `${path}.${key}` : key),
  );
}

/** Every plain string of a dictionary, and every template with placeholder arguments. */
function texts(tree: Tree): string[] {
  if (typeof tree === 'string') return [tree];
  if (typeof tree === 'function') {
    const call = tree as (...args: unknown[]) => unknown;
    const result = call(...Array.from({ length: tree.length }, () => '7'));
    return typeof result === 'string' ? [result] : [];
  }
  if (Array.isArray(tree)) return tree.flatMap((item) => texts(item as Tree));
  return Object.values(tree as Record<string, Tree>).flatMap((item) => texts(item));
}

const { en, zh } = STRINGS;

describe('topology copy', () => {
  it('has a Chinese twin for every English string, with the same arguments', () => {
    expect(shape(zh as unknown as Tree)).toEqual(shape(en as unknown as Tree));
  });

  it('names all 12 classes and the 7 drawn ones in both languages', () => {
    for (const t of [en, zh]) {
      expect(Object.keys(t.classes)).toEqual([...TOPOLOGY_CLASSES]);
      expect(Object.keys(t.classDescriptions)).toEqual([...TOPOLOGY_CLASSES]);
      expect(Object.keys(t.legendShort).toSorted()).toEqual([...LINK_CLASSES].toSorted());
      expect(new Set(Object.values(t.classes)).size).toBe(12);
    }
    // A bandwidth source that the data can hold has its sentence.
    for (const row of CHIP_MASK_ROWS) {
      expect(en.bandwidthSources[row.bandwidth_source]).toBeTruthy();
      expect(zh.bandwidthSources[row.bandwidth_source]).toBeTruthy();
      if (row.chain_clock !== null) expect(en.chainClocks).toHaveProperty(row.chain_clock);
    }
  });

  it('writes Chinese without the bare English word for a chip, and with full-width punctuation', () => {
    for (const text of texts(zh as unknown as Tree)) {
      if (!/\p{Script=Han}/u.test(text)) continue;
      expect(text).not.toMatch(/\bchips?\b/iu);
      // A Han character is never followed by an ASCII comma, colon, semicolon or parenthesis.
      expect(text).not.toMatch(/\p{Script=Han}[,:;(]/u);
    }
  });

  it('quotes numbers that are in the data', () => {
    const methodology = en.methodology.join(' ');
    const methodologyZh = zh.methodology.join(' ');
    // GPSIMD against the default DMA engine at 512 B.
    const gpsimd = formatCycles(GPSIMD_ROW.latency_cycles);
    const dma = formatCycles(classRow('seng').latency_cycles);
    expect([gpsimd, dma]).toEqual(['858', '2,254']);
    for (const text of [methodology, methodologyZh]) {
      expect(text).toContain(gpsimd);
      expect(text).toContain(dma);
    }
    // The five steady-state rates entered by hand upstream.
    const rates = (['tray', 'plane-node', 'twohop-node', 'plane-rack', 'cable'] as const).map(
      (name) => formatGbps(classRow(name).bandwidth_gbps),
    );
    expect(rates).toEqual(['385', '245', '112', '149', '100']);
    expect(methodology).toContain('385, 245, 112, 149 and 100 GB/s');
    expect(methodologyZh).toContain('385、245、112、149 和 100 GB/s');
    // The second 512 B clock inside a node.
    const chain = (['tray', 'plane-node', 'twohop-node'] as const).map((name) =>
      formatCycles(classRow(name).chain_latency_cycles!),
    );
    expect(chain).toEqual(['6,943', '5,817', '7,935']);
    for (const text of [methodology, methodologyZh])
      for (const cycles of chain) expect(text).toContain(cycles);
    // "About 1,800 cycles higher than nccom-test": 1,777, 1,759 and 1,827.
    for (const name of ['tray', 'plane-node', 'twohop-node'] as const) {
      const row = classRow(name);
      expect(Math.abs(row.chain_latency_cycles! - row.latency_cycles - 1800)).toBeLessThan(60);
    }
    expect(methodology).toContain('about 1,800 cycles higher');
  });

  it('quotes the link budgets and the structure from the dataset', () => {
    const budget = TOPOLOGY_EXTRAS.link_budget;
    expect([budget.tray_gbps, budget.plane_gbps, budget.cable_gbps]).toEqual([512, 512, 128]);
    expect(en.heatmapCaptions.ultraserver).toContain(
      '512 GB/s tray link, 512 GB/s to the switch plane, 128 GB/s rack to rack',
    );
    expect(zh.heatmapCaptions.ultraserver).toContain(
      '托盘链路 512 GB/s，到交换平面 512 GB/s，机柜间 128 GB/s',
    );
    expect(en.methodology.at(-1)).toContain(
      '512 GB/s tray link, 512 GB/s to the switch plane, 128 GB/s',
    );
    const { structure } = TOPOLOGY_EXTRAS;
    expect(structure.racks * 2 * structure.chips_per_node * structure.cores_per_chip).toBe(512);
    expect(en.methodology[0]).toContain(
      '2 racks × 2 nodes × 16 chips × 8 NeuronCores = 512 NeuronCores',
    );
    expect(en.scene3d).toContain('512 NeuronCores on 64 chips, in 32 trays, 4 nodes and 2 racks');
    expect(en.methodology[0]).toContain(`${TOPOLOGY_EXTRAS.clock_ghz} GHz`);
  });

  it('names the nodes the 512 B chip-to-chip runs were launched on', () => {
    const nodes = new Set(
      CHIP_MASK_ROWS.filter((row) => row.node_mask === 0).flatMap((row) =>
        row.latency_launches.split('; ').map((launch) => launch.split('@node')[1]),
      ),
    );
    expect([...nodes].toSorted()).toEqual(['0', '1', '3']);
    expect(en.heatmapCaptions.node).toContain('512 B on nodes 1, 3 and 0');
    // Every launch string has the `<job>@node<n>` form the panel translates.
    for (const row of CHIP_MASK_ROWS)
      for (const launch of row.latency_launches.split('; '))
        expect(launch).toMatch(/^[\w-]+@node[0-3]$/u);
    expect(en.launch('xchip', en.node(1))).toBe('xchip on Node 1');
  });

  it('builds the sentences of the selection panel', () => {
    expect(en.coreName(3, 15, 7)).toBe('Node 3, chip 15, NC7');
    expect(zh.coreName(3, 15, 7)).toBe('节点 3，芯片 15，NC7');
    expect(en.sengineName(2)).toBe('SEngine {2,3}');
    expect(en.range('5', '5')).toBe('5');
    expect(en.range('5', '9')).toBe('5–9');
    expect(en.cyclesWithTime('2,254', '1.88 µs')).toBe('2,254 cycles (1.88 µs)');
    expect(en.sharedChip(0, 1, '32', '32')).toContain('node XOR 0, chip XOR 1');
    expect(en.sharedSpan(2, 3, '128')).toContain('XOR masks 2 and 3');
    const beyond = offScaleLatencyRange();
    expect(en.offScale(formatCycles(beyond.min), formatCycles(beyond.max))).toBe(
      'EFA pairs (35,990–38,321 cycles) are beyond this scale.',
    );
    // The class count the panel prints is the dataset's.
    expect(TOPOLOGY_CLASS_ROWS.find((row) => row.class === 'tray')!.chip_pairs).toBe(32);
  });

  it('says on the page what the numbers are not', () => {
    for (const t of [en, zh]) {
      expect(t.notes.article).toContain('0.47%');
      expect(t.notes.article).toContain('Trainium3n');
      expect(t.articleNote).toContain('0.47%');
      expect(t.trainium3nNote).toContain('Trainium3n');
    }
    expect(en.notes.classMeasurement).toContain(
      'class measurement, not a measurement of that link',
    );
    expect(en.notes.classMeasurement).toContain('switch trays are not drawn');
    expect(en.notes.separate).toContain('Do not compare or subtract across the two');
    expect(en.panelEmpty).toBe('Select an element to see its details');
    expect(en.panelTitle).toBe('Selection details');
  });
});
