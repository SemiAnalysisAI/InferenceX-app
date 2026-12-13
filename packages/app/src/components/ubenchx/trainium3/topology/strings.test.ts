import { describe, expect, it } from 'bun:test';

import {
  CHIP_MASK_ROWS,
  offScaleLatencyRange,
  TOPOLOGY_CLASS_ROWS,
  TOPOLOGY_EXTRAS,
} from './measure';
import { STRINGS } from './strings';
import { LINK_CLASSES, TOPOLOGY_CLASSES } from './structure';
import { formatCycles } from './view-model';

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

  it('quotes the structure from the dataset', () => {
    const { structure } = TOPOLOGY_EXTRAS;
    expect(structure.racks * 2 * structure.chips_per_node * structure.cores_per_chip).toBe(512);
    expect(en.scene3d).toContain('512 NeuronCores on 64 chips, in 32 trays, 4 nodes and 2 racks');
  });

  it('names the nodes the 512 B chip-to-chip runs were launched on', () => {
    const nodes = new Set(
      CHIP_MASK_ROWS.filter((row) => row.node_mask === 0).flatMap((row) =>
        row.latency_launches.split('; ').map((launch) => launch.split('@node')[1]),
      ),
    );
    expect([...nodes].toSorted()).toEqual(['0', '1', '3']);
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

  it('names the empty selection panel', () => {
    expect(en.panelEmpty).toBe('Select an element to see its details');
    expect(en.panelTitle).toBe('Selection details');
  });

  it('gives each heatmap a reading key for the marks it draws', () => {
    for (const t of [en, zh]) {
      // Only the UltraServer matrix has pairs that the runtime carried over EFA.
      expect(Object.keys(t.heatmapKeyTexts.chip)).toEqual(['above', 'below', 'framed']);
      expect(Object.keys(t.heatmapKeyTexts.node)).toEqual(['above', 'below', 'framed']);
      expect(Object.keys(t.heatmapKeyTexts.ultraserver)).toEqual([
        'above',
        'below',
        'hatched',
        'framed',
      ]);
      expect(Object.keys(t.heatmapKeyMarks)).toEqual(['above', 'below', 'hatched', 'framed']);
    }
    expect(en.chipInNode(5)).toBe('chip 5');
    expect(en.heatmapCsvNote(en.heatmapScopes.node)).toBe(
      'Trainium3 heatmap, Node (16 × 16 chips): one row per cell, without the diagonal',
    );
  });
});
