import { describe, expect, it } from 'bun:test';

import {
  CHIP_MASK_ROWS,
  chipMaskRow,
  classRow,
  CORE_MASK_ROWS,
  coreMaskRow,
  CROSS_INDEX_ROWS,
  crossIndexRow,
  GPSIMD_ROW,
  HEATMAP_SIZE,
  heatmapCell,
  measureChips,
  measureLink,
  measurePair,
  offScaleLatencyRange,
  TOPOLOGY_CLASS_ROWS,
  TOPOLOGY_EXTRAS,
  topologyLinks,
  type HeatmapKind,
} from './measure';
import { coreId, pairClass, TOPOLOGY_CLASSES, type TopologyClass } from './structure';

const links = topologyLinks();
const link = (id: string) => links.find((entry) => entry.id === id)!;

describe('topology measurements', () => {
  it('builds the 1,088 drawn links once', () => {
    expect(links).toHaveLength(1088);
    expect(topologyLinks()).toBe(links);
    expect(links.filter((entry) => !entry.switched)).toHaveLength(608);
    expect(links.filter((entry) => entry.switched)).toHaveLength(480);
  });

  it('has a measured latency and bandwidth for every class', () => {
    expect(TOPOLOGY_CLASS_ROWS.map((row) => row.class)).toEqual([...TOPOLOGY_CLASSES]);
    for (const row of TOPOLOGY_CLASS_ROWS) {
      expect(row.latency_cycles).toBeGreaterThan(0);
      expect(row.latency_ns).toBeGreaterThan(0);
      expect(row.bandwidth_gbps).toBeGreaterThan(0);
      expect(row.scope).toBe(row.chip_pairs === null ? 'core' : 'chip');
    }
    expect(() => classRow('nope' as TopologyClass)).toThrow('topology has no class nope');
    expect(CORE_MASK_ROWS).toHaveLength(7);
    expect(CHIP_MASK_ROWS).toHaveLength(63);
    expect(CROSS_INDEX_ROWS).toHaveLength(9);
    expect(() => coreMaskRow(0)).toThrow(RangeError);
    expect(() => chipMaskRow(0, 0)).toThrow(RangeError);
  });

  // The representative pair of each class (spec section 3.8) and the numbers the article quotes.
  it.each([
    [384, 385, 'seng', 2253.9354910714287, 404.8080050881981],
    [384, 386, 'r', 2677.285714285714, 377.8839955349799],
    [384, 388, 'd2d', 2707.334598214286, 288.748323028402],
    [384, 390, 'diagonal', 3142.198660714286, 281.0057812827133],
    [0, 8, 'tray', 5166.6, 385],
    [0, 16, 'plane-node', 4057.7999999999997, 245],
    [0, 24, 'twohop-node', 6109.2, 112],
    [0, 128, 'plane-rack', 4058.3999999999996, 149.00000000000003],
    [0, 136, 'twohop-rack', 6111, 34.651095870429245],
    [0, 384, 'cable', 5497.2, 100],
    [0, 392, 'efa-same-slot', 37725.6, 34.60000000000001],
    [0, 256, 'efa-other-slot', 36289.8, 32.93044130040887],
  ] as const)('measures %i with %i as %s', (a, b, name, latency, bandwidth) => {
    const measurement = measurePair(a, b);
    expect(measurement.class.class).toBe(name);
    expect(measurement.class.example_core_a).toBe(a);
    expect(measurement.class.example_core_b).toBe(b);
    expect(measurement.latencyCycles).toBe(latency);
    expect(measurement.bandwidthGbps).toBe(bandwidth);
    expect(measurement.latencyNs).toBeCloseTo(latency / 1.2, 9);
    expect(measurement.basis).toBe('mask');
    expect(measurement.latencyRange).toBeNull();
    // The same pair the other way round is the same measurement.
    expect(measurePair(b, a)).toEqual(measurement);
  });

  it('measures every pair of the 512 NeuronCores, symmetrically, by its class', () => {
    let pairs = 0;
    for (let a = 0; a < 512; a++)
      for (let b = a + 1; b < 512; b++) {
        const measurement = measurePair(a, b);
        if (measurement.class.class !== pairClass(a, b))
          throw new Error(`pair ${a}-${b} is measured as ${measurement.class.class}`);
        if (!(measurement.latencyCycles > 0 && measurement.bandwidthGbps > 0))
          throw new Error(`pair ${a}-${b} has no value`);
        pairs += 1;
      }
    expect(pairs).toBe(130816);
    expect(() => measurePair(5, 5)).toThrow('a NeuronCore has no measurement with itself');
  });

  it('keeps the two clocks apart: core masks inside a chip, chip masks between chips', () => {
    const inside = measurePair(coreId(2, 5, 0), coreId(2, 5, 7));
    expect(inside.scope).toBe('core');
    expect(inside.coreMask?.core_mask).toBe(7);
    expect(inside.chipMask).toBeNull();
    expect(inside.sharedBy).toEqual({ mask: 256, class: 512, unit: 'core_pairs' });

    // Between chips the core index does not change the value: the measurement is per chip pair.
    const between = measurePair(coreId(0, 0, 0), coreId(0, 1, 5));
    expect(between.scope).toBe('chip');
    expect(between.coreMask).toBeNull();
    expect(between.chipMask).toMatchObject({ node_mask: 0, chip_mask: 1 });
    expect(between).toEqual(measurePair(coreId(0, 0, 3), coreId(0, 1, 3)));
    expect(between.sharedBy).toEqual({ mask: 32, class: 32, unit: 'chip_pairs' });
    expect(measureChips(0, 1)).toEqual(measurePair(0, 8));
    expect(measureChips(17, 43).class.class).toBe('efa-same-slot');
  });

  it('shows the mask value on links with one mask and the class value on R and D2D links', () => {
    for (const entry of links) {
      const measurement = measureLink(entry);
      expect(measurement.class.class).toBe(entry.class);
      expect(measurement.latencyCycles).toBeGreaterThan(0);
      expect(measurement.bandwidthGbps).toBeGreaterThan(0);
      expect(measurement.sharedBy.unit).toBe('links');
      expect(measurement.sharedBy.class).toBe(measurement.class.links_drawn);
    }
    const seng = measureLink(link('seng:0-1'));
    expect(seng.basis).toBe('mask');
    expect(seng.latencyCycles).toBe(2253.9354910714287);

    // An R link joins two SEngines: four core pairs, two masks, shown as their mean with range.
    const r = measureLink(link('r:0-1'));
    expect(r.basis).toBe('class');
    expect(r.latencyCycles).toBe(2682.479464285714);
    expect(r.latencyCycles).toBeCloseTo((2677.285714285714 + 2687.6732142857145) / 2, 9);
    expect(r.latencyRange).toEqual({ min: 2677.285714285714, max: 2687.6732142857145 });
    expect(r.bandwidthRange).toEqual({ min: 377.8839955349799, max: 378.83696085245145 });
    expect(r.coreMask).toBeNull();
    expect(r.sharedBy).toEqual({ mask: null, class: 128, unit: 'links' });

    const d2d = measureLink(link('d2d:0-2'));
    expect(d2d.latencyCycles).toBe(2705.9922991071435);
    expect(d2d.bandwidthGbps).toBe(288.65871930066794);

    expect(measureLink(link('tray:1-5'))).toMatchObject({
      latencyCycles: 5166.6,
      bandwidthGbps: 385,
    });
    expect(measureLink(link('cable:0-48'))).toMatchObject({
      latencyCycles: 5497.2,
      bandwidthGbps: 100,
    });
    // A switched path shows the measurement of its own chip mask, not the class median.
    expect(measureLink(link('plane-node:0-2')).latencyCycles).toBe(4057.7999999999997);
    expect(measureLink(link('plane-rack:0-16')).bandwidthGbps).toBe(149.00000000000003);
  });

  it('knows what runs between different core indices of two chips', () => {
    // Same core index, same chip, or another node: nothing to add.
    expect(crossIndexRow(coreId(0, 0, 2), coreId(0, 1, 2))).toBeNull();
    expect(crossIndexRow(coreId(0, 0, 2), coreId(0, 0, 3))).toBeNull();
    expect(crossIndexRow(coreId(0, 0, 2), coreId(1, 1, 3))).toBeNull();
    expect(crossIndexRow(coreId(0, 0, 0), coreId(0, 1, 1))).toMatchObject({
      chip_mask: 1,
      relation: 'other_index_same_die',
      runs: true,
      method: 'cp_hbm',
    });
    expect(crossIndexRow(coreId(0, 0, 0), coreId(0, 1, 5))?.relation).toBe('other_index_other_die');
    // Chip mask 2 stands for every same-plane mask of a node and chip mask 3 for every two-hop one.
    expect(crossIndexRow(coreId(3, 4, 0), coreId(3, 10, 6))).toMatchObject({
      chip_mask: 2,
      runs: false,
    });
    expect(crossIndexRow(coreId(1, 0, 0), coreId(1, 7, 1))).toMatchObject({
      chip_mask: 3,
      runs: false,
    });
  });

  it('draws the three heatmaps as upstream does', () => {
    expect(HEATMAP_SIZE).toEqual({ chip: 8, node: 16, ultraserver: 64 });
    for (const kind of Object.keys(HEATMAP_SIZE) as HeatmapKind[]) {
      const size = HEATMAP_SIZE[kind];
      let cells = 0;
      for (let row = 0; row < size; row++)
        for (let column = 0; column < size; column++) {
          const cell = heatmapCell(kind, row, column);
          if (row === column) {
            expect(cell).toBeNull();
            continue;
          }
          cells += 1;
          const mirror = heatmapCell(kind, column, row)!;
          if (cell!.class !== mirror.class)
            throw new Error(`${kind} ${row},${column} is not symmetric`);
          if (cell!.triangle !== (row < column ? 'upper' : 'lower'))
            throw new Error('wrong triangle');
          if (!(cell!.colorValue > 0)) throw new Error(`${kind} ${row},${column} has no value`);
        }
      expect(cells).toBe(size * size - size);
    }
  });

  it('puts GPSIMD on the upper same-SEngine cells and the 2 MiB exchange below the diagonal', () => {
    expect(heatmapCell('chip', 0, 1)).toEqual({
      row: 0,
      column: 1,
      triangle: 'upper',
      class: 'seng',
      cycles: GPSIMD_ROW.latency_cycles,
      gbps: null,
      colorValue: 857.8683055311675,
      scale: 'core_latency_cycles',
      gpsimd: true,
      framed: false,
      efa: false,
    });
    expect(heatmapCell('chip', 1, 0)).toMatchObject({
      triangle: 'lower',
      cycles: 6216.730816505707,
      gbps: 404.8080050881981,
      gpsimd: false,
    });
    expect(heatmapCell('chip', 2, 4)).toMatchObject({
      class: 'diagonal',
      framed: true,
      cycles: 3142.198660714286,
    });
    expect(heatmapCell('chip', 0, 2)).toMatchObject({
      class: 'r',
      framed: false,
      cycles: 2677.285714285714,
    });
    // Only the four same-SEngine cells above the diagonal show GPSIMD.
    let gpsimd = 0;
    for (let row = 0; row < 8; row++)
      for (let column = 0; column < 8; column++)
        if (heatmapCell('chip', row, column)?.gpsimd) gpsimd += 1;
    expect(gpsimd).toBe(4);
  });

  it('gives latency and bandwidth of a chip pair their own scales', () => {
    expect(heatmapCell('node', 0, 1)).toMatchObject({
      class: 'tray',
      cycles: 5166.6,
      gbps: null,
      scale: 'chip_latency_cycles',
      framed: false,
    });
    expect(heatmapCell('node', 1, 0)).toMatchObject({
      cycles: null,
      gbps: 385,
      colorValue: 385,
      scale: 'chip_bandwidth_gbps',
    });
    expect(heatmapCell('node', 0, 3)).toMatchObject({ class: 'twohop-node', framed: true });
    // Chip 0 of node 0 with chip 15 of node 3: other rack, same slot, over EFA at 64 MiB.
    expect(heatmapCell('ultraserver', 63, 0)).toMatchObject({
      class: 'efa-same-slot',
      gbps: 35.5,
      efa: true,
    });
    // The EFA flag describes the 64 MiB half only.
    expect(heatmapCell('ultraserver', 0, 63)).toMatchObject({ cycles: 37687.2, efa: false });
    expect(heatmapCell('ultraserver', 0, 48)).toMatchObject({ class: 'cable', cycles: 5497.2 });
    expect(heatmapCell('ultraserver', 16, 1)).toMatchObject({
      class: 'twohop-rack',
      framed: true,
      efa: true,
    });
  });

  it('names the latency range that lies beyond the chip-to-chip scale: the EFA classes', () => {
    const limit = TOPOLOGY_EXTRAS.heatmap_scales.chip_latency_cycles[1];
    const beyond = CHIP_MASK_ROWS.filter((row) => row.latency_cycles > limit);
    expect(new Set(beyond.map((row) => row.class))).toEqual(
      new Set(['efa-same-slot', 'efa-other-slot']),
    );
    expect(beyond).toHaveLength(31);
    expect(offScaleLatencyRange()).toEqual({ min: 35989.8, max: 38320.799999999996 });
    // Every value inside a chip fits the chip heatmap's scale.
    const [low, high] = TOPOLOGY_EXTRAS.heatmap_scales.core_latency_cycles;
    for (const row of CORE_MASK_ROWS) {
      expect(row.latency_cycles).toBeGreaterThan(low);
      expect(row.latency_2mib_cycles!).toBeLessThan(high);
    }
    expect(GPSIMD_ROW.latency_cycles).toBeGreaterThan(low);
  });
});
