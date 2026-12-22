import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import { TOPOLOGY_RESULT } from './result';

const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const ROOT = 'ubenchX/trn3_core_membw';

const corePairs = trainium3Chart(TOPOLOGY_RESULT, 'core-pairs');
const chipPairs = trainium3Chart(TOPOLOGY_RESULT, 'chip-pairs');
const classes = trainium3Table(TOPOLOGY_RESULT, 'classes');
const crossIndex = trainium3Table(TOPOLOGY_RESULT, 'cross-chip-core-pairs');

const coreRow = (engine: string, mask: number): Trainium3Row =>
  corePairs.series
    .find((series) => series.key === engine)!
    .rows.find((row) => row.core_mask === mask)!;
const chipRow = (nodeMask: number, chipMask: number): Trainium3Row =>
  chipPairs.series
    .find((series) => series.key === `node-mask-${nodeMask}`)!
    .rows.find((row) => row.chip_mask === chipMask)!;
const classRow = (name: string): Trainium3Row => classes.rows.find((row) => row.class === name)!;
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;

describe('Trainium3 UltraServer topology result', () => {
  it('pins the seven upstream files by commit and sha256', () => {
    expect(TOPOLOGY_RESULT.test).toBe('topology');
    expect(TOPOLOGY_RESULT.metadata.sources.map((source) => [source.path, source.sha256])).toEqual([
      [
        `${ROOT}/results/core-sendrecv-xseng.json`,
        '25a2784d98522c3e708dc3abfe7b8af69b983db113c5258d046966f3d62bc45e',
      ],
      [
        `${ROOT}/results/core-nccom.json`,
        'a6e53355aac8e69ecaad7710ef3b0ad14f1e9b5c141e78cf9bbaa60ffce676fe',
      ],
      [
        `${ROOT}/results/chain-steady.json`,
        '0a3adbce4c3db1b9179998bb8b895d3210ac9aa33d6f9ab0b8da9bb8ade48e30',
      ],
      [
        `${ROOT}/results/core-xchip.json`,
        '6c465d3cb8afc118325ffae538235c0d75d36a65fd1a27c68b6a025ab6ea2d6c',
      ],
      [
        `${ROOT}/c2c/figure_numbering.py`,
        '536b3fb79a99ac3caff2b27878284ac051c84cd2c934e0420934504f96de30ab',
      ],
      [
        `${ROOT}/c2c/figure_rack_sketch.py`,
        '86c25d60084f1f97410c0dbedf2af740549b0d38ea73192990e699b869da3d0c',
      ],
      [`${ROOT}/README.md`, 'b724481a663bfbeb1a63b9184705c8f28f676d7573607962a7db03d7bbc7129e'],
    ]);
    for (const source of TOPOLOGY_RESULT.metadata.sources) {
      expect(source.repository).toBe('SemiAnalysisAI/InferenceX');
      expect(source.commit).toBe(COMMIT);
      expect(source.url).toBe(
        `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${source.path}`,
      );
    }
  });

  it('holds one row per core mask and per (node mask, chip mask)', () => {
    expect(corePairs.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['dma', 7],
      ['gpsimd', 1],
    ]);
    expect(corePairs.series[0].rows.map((row) => row.core_mask)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(corePairs.x).toEqual({ key: 'core_mask', unit: '', scale: 'linear' });
    expect(corePairs.metrics).toEqual([
      { key: 'latency_cycles', unit: 'cycles' },
      { key: 'bandwidth_gbps', unit: 'GB/s' },
      { key: 'latency_ns', unit: 'ns', derived: true },
    ]);

    // Node mask 0 has no chip mask 0 (a chip with itself); the other three have all sixteen.
    expect(chipPairs.series.map((series) => [series.key, series.rows.length])).toEqual([
      ['node-mask-0', 15],
      ['node-mask-1', 16],
      ['node-mask-2', 16],
      ['node-mask-3', 16],
    ]);
    for (const series of chipPairs.series) {
      const first = series.key === 'node-mask-0' ? 1 : 0;
      expect(series.rows.map((row) => row.chip_mask)).toEqual(
        Array.from({ length: 16 - first }, (_, index) => index + first),
      );
      expect(series.key).toBe(`node-mask-${series.dimensions.node_mask}`);
    }
    expect(chipPairs.metrics).toEqual([
      { key: 'latency_cycles', unit: 'cycles' },
      { key: 'bandwidth_gbps', unit: 'GB/s' },
      { key: 'latency_ns', unit: 'ns', derived: true },
      { key: 'budget_share_pct', unit: '%', derived: true },
    ]);
  });

  // slope_ns * 1.2 of the 512 B chains in core-sendrecv-xseng.json; 2 MiB rate per direction.
  it.each([
    [1, 'seng', 2253.9354910714287, 404.8080050881981, 6216.730816505707],
    [2, 'r', 2677.285714285714, 377.8839955349799, 6659.669183494292],
    [3, 'r', 2687.6732142857145, 378.83696085245145, 6642.916769095697],
    [4, 'd2d', 2707.334598214286, 288.748323028402, 8715.487500000001],
    [5, 'd2d', 2704.6500000000005, 288.5691155729339, 8720.900000000001],
    [6, 'diagonal', 3142.198660714286, 281.0057812827133, 8955.625000000002],
    [7, 'diagonal', 3142.008482142858, 280.9430401473604, 8957.625000000002],
  ])('reproduces core mask %i (%s)', (mask, name, latency, bandwidth, large) => {
    const row = coreRow('dma', mask);
    expect(row.class).toBe(name);
    expect(row.latency_cycles).toBe(latency);
    expect(row.bandwidth_gbps).toBe(bandwidth);
    expect(row.latency_2mib_cycles).toBe(large);
    expect(value(row, 'latency_ns')).toBeCloseTo(latency / 1.2, 9);
    expect(row.latency_chip).toBe(0);
    expect(row.latency_run).toBe('xseng-long');
  });

  it('keeps the GPSIMD engine as its own series, with no 2 MiB value', () => {
    const row = coreRow('gpsimd', 1);
    expect(row.latency_cycles).toBe(857.8683055311675);
    expect(value(row, 'latency_ns')).toBeCloseTo(714.8902546093062, 9);
    expect(row.latency_128kib_cycles).toBe(3741.658823529411);
    expect(row.bandwidth_128kib_gbps).toBe(42.03654245836229);
    // GPSIMD stops at 128 KiB: the 2 MiB cells stay missing rather than being filled in.
    expect(row.latency_2mib_cycles).toBeNull();
    expect(row.bandwidth_gbps).toBeNull();
    expect(row.bandwidth_run).toBeNull();
    for (const dma of corePairs.series[0].rows) expect(dma.bandwidth_gbps).not.toBeNull();
  });

  // nccom-test p50 at 512 B (core-nccom.json) and the large-message rate (chain-steady.json or
  // core-nccom.json), by node mask and chip mask.
  it.each([
    [0, 1, 'tray', 5166.6, 385, 'steady_chain_ring', false, 512],
    [0, 2, 'plane-node', 4057.7999999999997, 245, 'steady_chain_ring', false, 512],
    [0, 3, 'twohop-node', 6109.2, 112, 'steady_chain_mesh', false, null],
    [0, 15, 'twohop-node', 6108, 112, 'steady_chain_mesh', false, null],
    [
      1,
      0,
      'plane-rack',
      4058.3999999999996,
      149.00000000000003,
      'steady_500_op_unchecked',
      false,
      512,
    ],
    [1, 1, 'twohop-rack', 6111, 34.651095870429245, 'nccom_forced_ring', true, null],
    [1, 15, 'twohop-rack', 6114, 35.08671259752465, 'nccom_mean', true, null],
    [2, 0, 'efa-other-slot', 36289.8, 32.93044130040887, 'nccom_forced_ring', true, null],
    [2, 15, 'efa-other-slot', 35989.8, 27.522709747073662, 'nccom_mean', true, null],
    [3, 0, 'cable', 5497.2, 100, 'steady_500_op_unchecked', false, 128],
    [3, 1, 'efa-same-slot', 37725.6, 34.60000000000001, 'steady_two_node_ring', true, null],
    [3, 15, 'efa-same-slot', 37687.2, 35.5, 'steady_two_node_ring', true, null],
  ])(
    'reproduces node mask %i, chip mask %i (%s)',
    (nodeMask, chipMask, name, latency, bandwidth, source, efa, budget) => {
      const row = chipRow(nodeMask, chipMask);
      expect(row.class).toBe(name);
      expect(row.latency_cycles).toBe(latency);
      expect(row.bandwidth_gbps).toBe(bandwidth);
      expect(row.bandwidth_source).toBe(source);
      expect(row.efa).toBe(efa);
      expect(row.budget_gbps).toBe(budget);
      expect(value(row, 'latency_ns')).toBeCloseTo(latency / 1.2, 9);
      if (budget === null) expect(row.budget_share_pct).toBeNull();
      else expect(value(row, 'budget_share_pct')).toBeCloseTo((bandwidth / budget) * 100, 9);
    },
  );

  it('derives the share of the link budget only where a budget exists', () => {
    expect(chipRow(0, 1).budget_share_pct).toBe(75.1953125);
    expect(chipRow(0, 2).budget_share_pct).toBe(47.8515625);
    expect(chipRow(3, 0).budget_share_pct).toBe(78.125);
    for (const series of chipPairs.series)
      for (const row of series.rows) {
        expect(row.budget_share_pct === null).toBe(row.budget_gbps === null);
        // A direct or single-switch path has a design budget; two hops and EFA have none.
        expect(row.budget_gbps !== null).toBe(
          ['tray', 'plane-node', 'plane-rack', 'cable'].includes(String(row.class)),
        );
      }
  });

  it('holds the profiled-chain clock inside a node only', () => {
    const tray = chipRow(0, 1);
    expect(tray.chain_latency_cycles).toBe(6943.334134615385);
    expect(tray.chain_clock).toBe('collectives span');
    expect(tray.chain_ranks).toBe(16);
    expect(chipRow(0, 15)).toMatchObject({
      chain_latency_cycles: 7880.529807692308,
      chain_clock: 'instruction span',
      chain_ranks: 128,
    });
    for (const series of chipPairs.series)
      for (const row of series.rows) {
        const inside = series.dimensions.node_mask === '0';
        // Across nodes the other clock was not measured, and stays missing.
        expect(row.chain_latency_cycles === null).toBe(!inside);
        expect(row.chain_clock === null).toBe(!inside);
      }
  });

  it('groups the masks into the 12 pair classes of the article', () => {
    expect(classes.rows.map((row) => row.class)).toEqual([
      'seng',
      'r',
      'd2d',
      'diagonal',
      'tray',
      'plane-node',
      'twohop-node',
      'plane-rack',
      'twohop-rack',
      'cable',
      'efa-same-slot',
      'efa-other-slot',
    ]);
    // class, masks, links drawn, chip pairs, core pairs, latency (cycles), bandwidth (GB/s)
    const expected: [string, number, number, number | null, number, number, number][] = [
      ['seng', 1, 256, null, 256, 2253.9354910714287, 404.8080050881981],
      ['r', 2, 128, null, 512, 2682.479464285714, 378.36047819371566],
      ['d2d', 2, 128, null, 512, 2705.9922991071435, 288.65871930066794],
      ['diagonal', 2, 0, null, 512, 3142.1035714285717, 280.97441071503687],
      ['tray', 1, 64, 32, 2048, 5166.6, 385],
      ['plane-node', 7, 224, 224, 14336, 4058.3999999999996, 245],
      ['twohop-node', 7, 0, 224, 14336, 6108, 112],
      ['plane-rack', 8, 256, 256, 16384, 4058.3999999999996, 149.00000000000003],
      ['twohop-rack', 8, 0, 256, 16384, 6112.8, 34.390596362303974],
      ['cable', 1, 32, 32, 2048, 5497.2, 100],
      ['efa-same-slot', 15, 0, 480, 30720, 37816.799999999996, 34.60000000000001],
      ['efa-other-slot', 16, 0, 512, 32768, 36193.2, 27.379485335703734],
    ];
    for (const [name, masks, links, chips, cores, latency, bandwidth] of expected) {
      const row = classRow(name);
      expect(row).toMatchObject({
        masks,
        links_drawn: links,
        chip_pairs: chips,
        core_pairs: cores,
        latency_cycles: latency,
        bandwidth_gbps: bandwidth,
      });
      expect(value(row, 'latency_ns')).toBeCloseTo(latency / 1.2, 9);
      expect(value(row, 'latency_min_cycles')).toBeLessThanOrEqual(latency);
      expect(value(row, 'latency_max_cycles')).toBeGreaterThanOrEqual(latency);
      expect(value(row, 'bandwidth_min_gbps')).toBeLessThanOrEqual(bandwidth);
      expect(value(row, 'bandwidth_max_gbps')).toBeGreaterThanOrEqual(bandwidth);
    }
    const sum = (column: string) =>
      classes.rows.reduce((total, row) => total + (trainium3Number(row, column) ?? 0), 0);
    // Every pair of the 512 NeuronCores and of the 64 chips falls in exactly one class.
    expect(sum('core_pairs')).toBe((512 * 511) / 2);
    expect(sum('chip_pairs')).toBe((64 * 63) / 2);
    expect(sum('links_drawn')).toBe(1088);
    expect(sum('masks')).toBe(7 + 63);
  });

  it('keeps the range of a class as the spread over its masks', () => {
    expect(classRow('plane-node')).toMatchObject({
      latency_min_cycles: 4057.7999999999997,
      latency_max_cycles: 4058.3999999999996,
      chain_latency_cycles: 5817.098076923077,
    });
    expect(classRow('r')).toMatchObject({
      latency_min_cycles: 2677.285714285714,
      latency_max_cycles: 2687.6732142857145,
      bandwidth_min_gbps: 377.8839955349799,
      bandwidth_max_gbps: 378.83696085245145,
    });
    expect(classRow('twohop-node').chain_latency_cycles).toBe(7935.430528846155);
    expect(classRow('efa-same-slot')).toMatchObject({
      latency_min_cycles: 37526.4,
      latency_max_cycles: 38320.799999999996,
      chain_latency_cycles: null,
      budget_gbps: null,
    });
  });

  it('records which pairings of different core indices run at all', () => {
    expect(crossIndex.rows).toEqual([
      {
        chip_mask: 1,
        relation: 'same_index',
        core_pairs: 8,
        runs: true,
        method: 'ag_hbm',
        latency_min_cycles: 6614.042307692309,
        latency_max_cycles: 7301.03653846154,
      },
      {
        chip_mask: 1,
        relation: 'other_index_same_die',
        core_pairs: 24,
        runs: true,
        method: 'cp_hbm',
        latency_min_cycles: 15290.237019230772,
        latency_max_cycles: 16082.071153846155,
      },
      {
        chip_mask: 1,
        relation: 'other_index_other_die',
        core_pairs: 32,
        runs: true,
        method: 'cp_hbm',
        latency_min_cycles: 15200.7,
        latency_max_cycles: 16767.418269230773,
      },
      {
        chip_mask: 2,
        relation: 'same_index',
        core_pairs: 8,
        runs: true,
        method: 'ag_hbm',
        latency_min_cycles: 5577.902163461538,
        latency_max_cycles: 6308.948798076924,
      },
      {
        chip_mask: 2,
        relation: 'other_index_same_die',
        core_pairs: 24,
        runs: true,
        method: 'cp_hbm',
        latency_min_cycles: 16243.918990384616,
        latency_max_cycles: 16463.589663461542,
      },
      {
        chip_mask: 2,
        relation: 'other_index_other_die',
        core_pairs: 32,
        runs: false,
        method: null,
        latency_min_cycles: null,
        latency_max_cycles: null,
      },
      {
        chip_mask: 3,
        relation: 'same_index',
        core_pairs: 8,
        runs: true,
        method: 'ag_hbm',
        latency_min_cycles: 7595.935096153846,
        latency_max_cycles: 8214.403846153848,
      },
      {
        chip_mask: 3,
        relation: 'other_index_same_die',
        core_pairs: 24,
        runs: false,
        method: null,
        latency_min_cycles: null,
        latency_max_cycles: null,
      },
      {
        chip_mask: 3,
        relation: 'other_index_other_die',
        core_pairs: 32,
        runs: false,
        method: null,
        latency_min_cycles: null,
        latency_max_cycles: null,
      },
    ]);
  });

  it('carries the structure, sizes, budgets and colour ranges as extras', () => {
    expect(TOPOLOGY_RESULT.extras).toMatchObject({
      structure: {
        racks: 2,
        nodes: 4,
        chips_per_node: 16,
        cores_per_chip: 8,
        rack_of_node: [0, 0, 1, 1],
        slot_of_node: [0, 1, 1, 0],
        logical_to_physical_core: {
          even_chip: [4, 5, 6, 7, 2, 3, 0, 1],
          odd_chip: [6, 7, 4, 5, 0, 1, 2, 3],
        },
      },
      clock_ghz: 1.2,
      sizes: {
        latency_bytes: 512,
        core_bandwidth_bytes: 2097152,
        chip_bandwidth_bytes_per_core: 67108864,
        chip_bandwidth_core_pairs: 8,
      },
      link_budget: { tray_gbps: 512, plane_gbps: 512, cable_gbps: 128, tray_and_plane_gbps: 1024 },
      tray_and_plane_at_once_gbps: 499,
      heatmap_scales: {
        core_latency_cycles: [500, 9500],
        chip_latency_cycles: [3500, 7000],
        chip_bandwidth_gbps: [0, 512],
      },
    });
  });

  it('states the limits a reader of the API needs', () => {
    const limitations = TOPOLOGY_RESULT.metadata.limitations.join(' ');
    expect(limitations).toContain('Class measurement');
    expect(limitations).toContain('0.47%');
    expect(limitations).toContain('Trainium3n');
    expect(limitations).toContain('entered by hand upstream');
    expect(limitations).toContain('design values');
    expect(TOPOLOGY_RESULT.metadata.method).toContain('latency_ns is latency_cycles / 1.2');
    expect(TOPOLOGY_RESULT.metadata.run).toMatchObject({ dates: '2026-11-11 to 2026-11-13' });
  });
});
