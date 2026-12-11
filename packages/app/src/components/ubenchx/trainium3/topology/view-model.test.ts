import { describe, expect, it } from 'bun:test';

import { classColor, rampColor } from './colors';
import { measureLink, topologyLinks } from './measure';
import { coreId, LINK_CLASSES, type LinkClass } from './structure';
import {
  contextChip,
  formatCount,
  formatCycles,
  formatGbps,
  formatPercent,
  formatTime,
  heatmapPairs,
  heatmapSelection,
  hiddenFor,
  highlightOf,
  linkColor,
  linkEndCores,
  linkOf,
  pickTarget,
  scaleOf,
  sceneDomain,
  selectCore,
  selectionClass,
  selectionKey,
  showModeOf,
  topologyCsv,
  valueColor,
  type Selection,
} from './view-model';

const sorted = (values: Iterable<string | number>) => [...values].toSorted();

describe('selection', () => {
  it('selects one NeuronCore, then a pair, and clears on the same one', () => {
    expect(selectCore(null, 5)).toEqual({ kind: 'core', core: 5 });
    expect(selectCore({ kind: 'core', core: 5 }, 9)).toEqual({ kind: 'pair', a: 5, b: 9 });
    expect(selectCore({ kind: 'core', core: 5 }, 5)).toBeNull();
    // After a pair, the next click starts over.
    expect(selectCore({ kind: 'pair', a: 5, b: 9 }, 9)).toEqual({ kind: 'core', core: 9 });
    expect(selectCore({ kind: 'link', id: 'seng:0-1' }, 3)).toEqual({ kind: 'core', core: 3 });
  });

  it('turns a click in the scene into a selection', () => {
    expect(pickTarget({ kind: 'core', core: 1 }, null)).toBeNull();
    expect(pickTarget(null, { kind: 'core', core: 1 })).toEqual({ kind: 'core', core: 1 });
    expect(pickTarget({ kind: 'core', core: 1 }, { kind: 'core', core: 2 })).toEqual({
      kind: 'pair',
      a: 1,
      b: 2,
    });
    expect(pickTarget(null, { kind: 'chip', chip: 7 })).toEqual({ kind: 'chip', chip: 7 });
    expect(pickTarget({ kind: 'chip', chip: 7 }, { kind: 'chip', chip: 7 })).toBeNull();
    expect(pickTarget({ kind: 'chip', chip: 7 }, { kind: 'chip', chip: 8 })).toEqual({
      kind: 'chip',
      chip: 8,
    });
    expect(pickTarget(null, { kind: 'link', id: 'tray:1-5' })).toEqual({
      kind: 'link',
      id: 'tray:1-5',
    });
    expect(
      pickTarget({ kind: 'link', id: 'tray:1-5' }, { kind: 'link', id: 'tray:1-5' }),
    ).toBeNull();
  });

  it('names a selection by a stable key', () => {
    expect(selectionKey(null)).toBe('none');
    expect(selectionKey({ kind: 'core', core: 3 })).toBe('core:3');
    expect(selectionKey({ kind: 'chip', chip: 9 })).toBe('chip:9');
    expect(selectionKey({ kind: 'link', id: 'cable:0-48' })).toBe('link:cable:0-48');
    expect(selectionKey({ kind: 'pair', a: 0, b: 139 })).toBe('pair:0-139');
    expect(selectionKey({ kind: 'chips', a: 17, b: 43 })).toBe('chips:17-43');
  });

  it('gives the class of a link, a pair and a pair of chips', () => {
    expect(selectionClass(null)).toBeNull();
    expect(selectionClass({ kind: 'core', core: 0 })).toBeNull();
    expect(selectionClass({ kind: 'chip', chip: 0 })).toBeNull();
    expect(selectionClass({ kind: 'link', id: 'plane-rack:0-16' })).toBe('plane-rack');
    expect(selectionClass({ kind: 'pair', a: 384, b: 390 })).toBe('diagonal');
    expect(selectionClass({ kind: 'pair', a: 0, b: 136 })).toBe('twohop-rack');
    expect(selectionClass({ kind: 'chips', a: 0, b: 48 })).toBe('cable');
    expect(selectionClass({ kind: 'chips', a: 17, b: 43 })).toBe('efa-same-slot');
    expect(() => linkOf('nope:0-1')).toThrow('topology has no link nope:0-1');
  });
});

describe('highlight', () => {
  it('raises nothing without a selection', () => {
    const none = highlightOf(null);
    expect(none.cores.size + none.chips.size + none.links.size).toBe(0);
    expect(none.chord).toBeNull();
  });

  it('raises every link a NeuronCore uses', () => {
    const highlight = highlightOf({ kind: 'core', core: 0 });
    expect(sorted(highlight.cores)).toEqual([0]);
    // Its SEngine pair, R, D2D, the tray line, the cable, 7 paths in the node and 8 to the other.
    expect(highlight.links.size).toBe(1 + 1 + 1 + 1 + 1 + 7 + 8);
    expect(highlight.links.has('seng:0-1')).toBe(true);
    expect(highlight.links.has('cable:0-48')).toBe(true);
    expect(highlight.chord).toBeNull();
  });

  it('raises every link of a chip', () => {
    const highlight = highlightOf({ kind: 'chip', chip: 0 });
    expect(sorted(highlight.chips)).toEqual([0]);
    // 4 SEngine pairs, 2 R, 2 D2D, 2 tray lines, 1 cable, 7 + 8 switched paths.
    expect(highlight.links.size).toBe(4 + 2 + 2 + 2 + 1 + 7 + 8);
  });

  it('raises a link with the NeuronCores or chips at its ends', () => {
    const seng = highlightOf({ kind: 'link', id: 'seng:6-7' });
    expect(sorted(seng.cores)).toEqual([6, 7]);
    expect(sorted(seng.links)).toEqual(['seng:6-7']);
    const r = highlightOf({ kind: 'link', id: 'r:0-1' });
    expect(sorted(r.cores)).toEqual([0, 1, 2, 3]);
    expect(linkEndCores(linkOf('tray:1-5'))).toEqual([2, 3, 10, 11]);
    const plane = highlightOf({ kind: 'link', id: 'plane-node:0-2' });
    expect(plane.cores.size).toBe(0);
    expect(sorted(plane.chips)).toEqual([0, 2]);
    expect(linkEndCores(linkOf('plane-node:0-2'))).toEqual([]);
  });

  it('raises the link that carries a pair, or a dashed chord when there is none', () => {
    const direct = highlightOf({ kind: 'pair', a: 0, b: 16 });
    expect(sorted(direct.links)).toEqual(['plane-node:0-2']);
    expect(direct.chord).toBeNull();
    // Tray partners on different dies use both tray lines.
    expect(sorted(highlightOf({ kind: 'pair', a: 0, b: 13 }).links)).toEqual([
      'tray:1-5',
      'tray:3-7',
    ]);
    const routed = highlightOf({ kind: 'pair', a: 0, b: 139 });
    expect(routed.links.size).toBe(0);
    expect(routed.chord).toEqual([0, 139]);
    expect(sorted(routed.cores)).toEqual([0, 139]);
    expect(highlightOf({ kind: 'pair', a: 384, b: 390 }).chord).toEqual([384, 390]);
  });

  it('raises every link between two chips, or a chord between their first NeuronCores', () => {
    const tray = highlightOf({ kind: 'chips', a: 1, b: 0 });
    expect(sorted(tray.links)).toEqual(['tray:1-5', 'tray:3-7']);
    expect(sorted(tray.chips)).toEqual([0, 1]);
    expect(tray.chord).toBeNull();
    const efa = highlightOf({ kind: 'chips', a: 17, b: 43 });
    expect(efa.links.size).toBe(0);
    expect(efa.chord).toEqual([136, 344]);
  });
});

describe('heatmaps', () => {
  it('names the chip a heatmap is shown for', () => {
    expect(contextChip(null)).toBe(0);
    expect(contextChip({ kind: 'chip', chip: 21 })).toBe(21);
    expect(contextChip({ kind: 'core', core: coreId(2, 5, 3) })).toBe(37);
    expect(contextChip({ kind: 'pair', a: coreId(1, 0, 0), b: 5 })).toBe(16);
    expect(contextChip({ kind: 'chips', a: 40, b: 3 })).toBe(40);
    expect(contextChip({ kind: 'link', id: 'plane-rack:0-16' })).toBe(0);
  });

  it('turns a cell into a selection', () => {
    expect(heatmapSelection('chip', 2, 5, 37)).toEqual({ kind: 'pair', a: 298, b: 301 });
    // The node heatmap holds the chips of the context chip's node.
    expect(heatmapSelection('node', 0, 3, 37)).toEqual({ kind: 'chips', a: 32, b: 35 });
    expect(heatmapSelection('ultraserver', 17, 43, 37)).toEqual({ kind: 'chips', a: 17, b: 43 });
  });

  it('marks the cells a selection covers', () => {
    expect(heatmapPairs('chip', null, 0)).toEqual([]);
    expect(heatmapPairs('chip', { kind: 'core', core: 0 }, 0)).toEqual([]);
    expect(heatmapPairs('chip', { kind: 'pair', a: 298, b: 301 }, 37)).toEqual([[2, 5]]);
    // The same pair is outside another chip's matrix.
    expect(heatmapPairs('chip', { kind: 'pair', a: 298, b: 301 }, 0)).toEqual([]);
    expect(heatmapPairs('chip', { kind: 'link', id: 'seng:6-7' }, 0)).toEqual([[6, 7]]);
    // An R link carries the four pairs between its two SEngines.
    expect(heatmapPairs('chip', { kind: 'link', id: 'r:0-1' }, 0)).toEqual([
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
    ]);
    expect(heatmapPairs('chip', { kind: 'chips', a: 0, b: 1 }, 0)).toEqual([]);

    expect(heatmapPairs('node', { kind: 'chips', a: 32, b: 35 }, 37)).toEqual([[0, 3]]);
    expect(heatmapPairs('node', { kind: 'chips', a: 32, b: 35 }, 0)).toEqual([]);
    expect(heatmapPairs('node', { kind: 'pair', a: 0, b: 13 }, 0)).toEqual([[0, 1]]);
    expect(heatmapPairs('node', { kind: 'chips', a: 17, b: 43 }, 17)).toEqual([]);
    expect(heatmapPairs('node', { kind: 'link', id: 'plane-node:0-2' }, 5)).toEqual([[0, 2]]);
    expect(heatmapPairs('node', { kind: 'pair', a: 0, b: 1 }, 0)).toEqual([]);

    expect(heatmapPairs('ultraserver', { kind: 'chips', a: 17, b: 43 }, 0)).toEqual([[17, 43]]);
    expect(heatmapPairs('ultraserver', { kind: 'link', id: 'cable:0-48' }, 0)).toEqual([[0, 48]]);
    expect(heatmapPairs('ultraserver', { kind: 'link', id: 'seng:0-1' }, 0)).toEqual([]);
  });
});

describe('which classes are drawn', () => {
  it('maps the presets to hidden classes and back', () => {
    expect(hiddenFor('all').size).toBe(0);
    expect(sorted(hiddenFor('core'))).toEqual(['cable', 'plane-node', 'plane-rack', 'tray']);
    expect(sorted(hiddenFor('chip'))).toEqual(['d2d', 'r', 'seng']);
    expect(showModeOf(new Set())).toBe('all');
    expect(showModeOf(hiddenFor('core'))).toBe('core');
    expect(showModeOf(hiddenFor('chip'))).toBe('chip');
    expect(showModeOf(new Set<LinkClass>(['tray']))).toBe('custom');
    expect(showModeOf(new Set<LinkClass>(LINK_CLASSES))).toBe('custom');
  });
});

describe('link colour', () => {
  it('keeps the class colour in class mode', () => {
    for (const entry of topologyLinks())
      expect(linkColor(entry, 'class')).toBe(classColor(entry.class));
  });

  it('never puts the two measurement definitions on one scale', () => {
    expect(scaleOf('seng', 'latency')).toBe('core_latency_cycles');
    expect(scaleOf('diagonal', 'bandwidth')).toBe('core_bandwidth_gbps');
    expect(scaleOf('tray', 'latency')).toBe('chip_latency_cycles');
    expect(scaleOf('efa-other-slot', 'bandwidth')).toBe('chip_bandwidth_gbps');
    expect(sceneDomain('core_latency_cycles')).toEqual([2000, 3500]);
    expect(sceneDomain('core_bandwidth_gbps')).toEqual([250, 450]);
    // The chip-to-chip ranges are the upstream figure's.
    expect(sceneDomain('chip_latency_cycles')).toEqual([3500, 7000]);
    expect(sceneDomain('chip_bandwidth_gbps')).toEqual([0, 512]);
  });

  it('colours a link by its measured value in the numeric modes', () => {
    const tray = linkOf('tray:1-5');
    expect(linkColor(tray, 'latency')).toBe(rampColor('chip_latency_cycles', 5166.6, [3500, 7000]));
    expect(linkColor(tray, 'bandwidth')).toBe(rampColor('chip_bandwidth_gbps', 385, [0, 512]));
    const seng = linkOf('seng:0-1');
    expect(linkColor(seng, 'latency')).toBe(
      rampColor('core_latency_cycles', 2253.9354910714287, [2000, 3500]),
    );
    expect(valueColor('r', 'bandwidth', measureLink(linkOf('r:0-1')))).toBe(
      rampColor('core_bandwidth_gbps', 378.36047819371566, [250, 450]),
    );
    // Every drawn value lies inside its scale, so no link is clamped to an end colour.
    for (const entry of topologyLinks()) {
      const measurement = measureLink(entry);
      for (const mode of ['latency', 'bandwidth'] as const) {
        const [low, high] = sceneDomain(scaleOf(entry.class, mode));
        const shown = mode === 'latency' ? measurement.latencyCycles : measurement.bandwidthGbps;
        expect(shown).toBeGreaterThanOrEqual(low);
        expect(shown).toBeLessThanOrEqual(high);
      }
    }
  });
});

describe('number formats', () => {
  it('prints cycles, rates, counts, times and shares', () => {
    expect(formatCycles(2253.9354910714287)).toBe('2,254');
    expect(formatCycles(857.8683055311675)).toBe('858');
    expect(formatCycles(37816.799999999996)).toBe('37,817');
    expect(formatGbps(404.8080050881981)).toBe('405');
    expect(formatGbps(149.00000000000003)).toBe('149');
    expect(formatGbps(34.60000000000001)).toBe('34.6');
    expect(formatGbps(9.87)).toBe('9.87');
    expect(formatGbps(0)).toBe('0');
    expect(formatGbps(1024)).toBe('1,024');
    expect(formatCount(130816)).toBe('130,816');
    expect(formatTime(714.8902546093062)).toBe('715 ns');
    expect(formatTime(1878.2795758928573)).toBe('1.88 µs');
    expect(formatTime(31513.999999999996)).toBe('31.5 µs');
    expect(formatPercent(75.1953125)).toBe('75%');
  });
});

describe('CSV export', () => {
  const { headers, rows } = topologyCsv();
  const at = (row: readonly unknown[], column: string) => row[headers.indexOf(column)];

  it('lists the 12 classes, then the 1,088 drawn links', () => {
    expect(headers).toHaveLength(29);
    expect(new Set(headers).size).toBe(29);
    expect(rows).toHaveLength(12 + 1088);
    for (const row of rows) expect(row).toHaveLength(29);
    expect(rows.slice(0, 12).every((row) => at(row, 'record') === 'class')).toBe(true);
    expect(rows.slice(12).every((row) => at(row, 'record') === 'link')).toBe(true);
    expect(new Set(rows.slice(12).map((row) => at(row, 'id'))).size).toBe(1088);
  });

  it('states the clock and the bandwidth definition on every row', () => {
    for (const row of rows) {
      const core = at(row, 'scope') === 'core';
      expect(at(row, 'latency_clock')).toBe(
        core ? 'profiler_chain_sendrecv' : 'nccom_test_p50_all_gather',
      );
      expect(at(row, 'bandwidth_definition')).toBe(
        core ? 'per_core_pair_per_direction_2mib' : 'per_chip_one_direction_64mib_per_core',
      );
      expect(at(row, 'latency_cycles')).toBeGreaterThan(0);
      expect(at(row, 'bandwidth_gbps')).toBeGreaterThan(0);
    }
  });

  it('gives a link the measurement it shows', () => {
    const tray = rows.find((row) => at(row, 'id') === 'tray:1-5')!;
    expect(at(tray, 'class')).toBe('tray');
    expect(at(tray, 'node_a')).toBe(0);
    expect(at(tray, 'chip_a')).toBe(0);
    expect(at(tray, 'chip_b')).toBe(1);
    expect(at(tray, 'node_mask')).toBe(0);
    expect(at(tray, 'chip_mask')).toBe(1);
    expect(at(tray, 'latency_cycles')).toBe(5166.6);
    expect(at(tray, 'bandwidth_gbps')).toBe(385);
    expect(at(tray, 'chain_latency_cycles')).toBe(6943.334134615385);
    expect(at(tray, 'budget_gbps')).toBe(512);
    expect(at(tray, 'value_basis')).toBe('mask');
    expect(at(tray, 'switched')).toBe(false);

    const r = rows.find((row) => at(row, 'id') === 'r:0-1')!;
    expect(at(r, 'value_basis')).toBe('class');
    expect(at(r, 'core_masks')).toBe('2 3');
    expect(at(r, 'latency_min_cycles')).toBe(2677.285714285714);
    expect(at(r, 'latency_max_cycles')).toBe(2687.6732142857145);
    expect(at(r, 'node_mask')).toBeNull();

    const plane = rows.find((row) => at(row, 'id') === 'plane-rack:0-16')!;
    expect(at(plane, 'switched')).toBe(true);
    expect(at(plane, 'route')).toBe('switch');
    expect(at(plane, 'node_b')).toBe(1);
    // The other clock was not measured across nodes: the cell stays empty.
    expect(at(plane, 'chain_latency_cycles')).toBeNull();

    const efa = rows.find((row) => at(row, 'id') === 'efa-same-slot')!;
    expect(at(efa, 'record')).toBe('class');
    expect(at(efa, 'efa')).toBe(true);
    expect(at(efa, 'links_drawn')).toBe(0);
    expect(at(efa, 'chip_pairs')).toBe(480);
  });

  it('holds every selection kind the page can make', () => {
    const selections: Selection[] = [
      { kind: 'core', core: 0 },
      { kind: 'chip', chip: 0 },
      { kind: 'pair', a: 0, b: 1 },
      { kind: 'chips', a: 0, b: 1 },
      { kind: 'link', id: 'seng:0-1' },
    ];
    expect(new Set(selections.map(selectionKey)).size).toBe(5);
  });
});
