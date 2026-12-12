import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Table, type Trainium3Row } from '../dataset';
import { CHIP_MASK_ROWS, HEATMAP_SIZE, heatmapCell, TOPOLOGY_EXTRAS } from '../topology/measure';
import { TOPOLOGY_RESULT } from '../topology/result';
import { HEATMAP_KINDS, HEATMAP_RESULT, heatmapRows } from './result';
import { heatmapCsv } from './view-model';

const ROOT = 'ubenchX/trn3_core_membw/results';
const table = (kind: (typeof HEATMAP_KINDS)[number]) => trainium3Table(HEATMAP_RESULT, kind).rows;
const cellOf = (rows: readonly Trainium3Row[], row: number, column: number) =>
  rows.find((entry) => entry.row === row && entry.column === column)!;

describe('Trainium3 heatmap result', () => {
  it('names the three result files its cells come from, as the topology result pins them', () => {
    expect(HEATMAP_RESULT.test).toBe('heatmap');
    expect(HEATMAP_RESULT.metadata.sources.map((source) => source.path)).toEqual([
      `${ROOT}/core-sendrecv-xseng.json`,
      `${ROOT}/core-nccom.json`,
      `${ROOT}/chain-steady.json`,
    ]);
    // The same pinned entries, not copies that could drift from the topology's.
    for (const source of HEATMAP_RESULT.metadata.sources)
      expect(TOPOLOGY_RESULT.metadata.sources).toContain(source);
    expect(HEATMAP_RESULT.metadata.run).toBe(TOPOLOGY_RESULT.metadata.run);
  });

  it('keeps the topology limitations that concern the cells', () => {
    const all = TOPOLOGY_RESULT.metadata.limitations;
    const kept = HEATMAP_RESULT.metadata.limitations;
    expect(all).toHaveLength(10);
    expect(kept).toHaveLength(8);
    // Left out: the design link budgets and the schematic positions of the scene.
    expect(all.filter((limitation) => !kept.includes(limitation))).toEqual([
      all.find((limitation) => limitation.startsWith('Link budgets'))!,
      all.find((limitation) => limitation.startsWith('Rack membership'))!,
    ]);
    expect(kept.some((limitation) => limitation.includes('0.47%'))).toBe(true);
    expect(kept.some((limitation) => limitation.includes('Trainium3n'))).toBe(true);
  });

  it('is three tables of cells and no chart', () => {
    expect(HEATMAP_KINDS).toEqual(['chip', 'node', 'ultraserver']);
    expect(HEATMAP_RESULT.charts).toEqual([]);
    expect(HEATMAP_RESULT.tables!.map((entry) => [entry.id, entry.rows.length])).toEqual([
      ['chip', 56],
      ['node', 240],
      ['ultraserver', 4032],
    ]);
    for (const kind of HEATMAP_KINDS)
      for (const row of table(kind))
        expect(Object.keys(row)).toEqual([
          'row',
          'column',
          'triangle',
          'class',
          'cycles',
          'gbps',
          'scale',
          'color_value',
          'gpsimd',
          'framed',
          'efa',
        ]);
  });

  it('returns every cell the page draws, with the values the page draws', () => {
    for (const kind of HEATMAP_KINDS) {
      const rows = table(kind);
      const size = HEATMAP_SIZE[kind];
      let index = 0;
      for (let row = 0; row < size; row++)
        for (let column = 0; column < size; column++) {
          // The page draws `heatmapCell` and nothing on the diagonal.
          const cell = heatmapCell(kind, row, column);
          if (!cell) continue;
          const entry = rows[index++];
          expect([entry.row, entry.column]).toEqual([row, column]);
          expect(entry.triangle).toBe(row < column ? 'upper' : 'lower');
          expect(entry.class).toBe(cell.class);
          expect(entry.cycles).toBe(cell.cycles);
          expect(entry.gbps).toBe(cell.gbps);
          expect(entry.scale).toBe(cell.scale);
          expect(entry.color_value).toBe(cell.colorValue);
          expect([entry.gpsimd, entry.framed, entry.efa]).toEqual([
            cell.gpsimd,
            cell.framed,
            cell.efa,
          ]);
        }
      expect(index).toBe(rows.length);
      expect(heatmapRows(kind)).toEqual([...rows]);
    }
  });

  it('holds the measured rows of the topology result, cell by cell', () => {
    const corePairs = trainium3Chart(TOPOLOGY_RESULT, 'core-pairs');
    const dma = corePairs.series.find((series) => series.key === 'dma')!.rows;
    const gpsimd = corePairs.series.find((series) => series.key === 'gpsimd')!.rows[0];
    const chip = table('chip');
    for (const measured of dma) {
      const mask = measured.core_mask as number;
      // NC0 with NC(mask): the 512 B exchange above the diagonal, the 2 MiB one below.
      const upper = cellOf(chip, 0, mask);
      const lower = cellOf(chip, mask, 0);
      expect(upper.cycles).toBe(mask === 1 ? gpsimd.latency_cycles : measured.latency_cycles);
      expect(upper.gpsimd).toBe(mask === 1);
      expect(upper.gbps).toBeNull();
      expect(lower.cycles).toBe(measured.latency_2mib_cycles);
      expect(lower.gbps).toBe(measured.bandwidth_gbps);
      expect(upper.scale).toBe('core_latency_cycles');
      expect(lower.scale).toBe('core_latency_cycles');
    }
    // The four pairs inside an SEngine show GPSIMD; the eight diagonal pairs are framed twice.
    expect(chip.filter((entry) => entry.gpsimd)).toHaveLength(4);
    expect(chip.filter((entry) => entry.framed)).toHaveLength(16);
    expect(chip.every((entry) => entry.efa === false)).toBe(true);

    const ultraserver = table('ultraserver');
    for (const measured of CHIP_MASK_ROWS) {
      const partner = 16 * measured.node_mask + measured.chip_mask;
      const upper = cellOf(ultraserver, 0, partner);
      const lower = cellOf(ultraserver, partner, 0);
      expect(upper).toMatchObject({
        class: measured.class,
        cycles: measured.latency_cycles,
        gbps: null,
        scale: 'chip_latency_cycles',
        efa: false,
      });
      expect(lower).toMatchObject({
        class: measured.class,
        cycles: null,
        gbps: measured.bandwidth_gbps,
        scale: 'chip_bandwidth_gbps',
        efa: measured.efa,
      });
    }
    // The node matrix is the upper-left block of the UltraServer's: node mask 0.
    for (const entry of table('node'))
      expect(entry).toEqual(cellOf(ultraserver, entry.row as number, entry.column as number));
    // No pair inside a node goes over EFA; 39 offsets across nodes do, on 32 chip pairs each.
    expect(table('node').some((entry) => entry.efa)).toBe(false);
    expect(ultraserver.filter((entry) => entry.efa)).toHaveLength(39 * 32);
  });

  it('carries the colour ranges and the sizes the page uses', () => {
    expect(HEATMAP_RESULT.extras).toEqual({
      sizes: { chip: 8, node: 16, ultraserver: 64 },
      heatmap_scales: {
        core_latency_cycles: [500, 9500],
        chip_latency_cycles: [3500, 7000],
        chip_bandwidth_gbps: [0, 512],
      },
      clock_ghz: 1.2,
      message_bytes: TOPOLOGY_EXTRAS.sizes,
    });
    expect(TOPOLOGY_EXTRAS.sizes).toMatchObject({
      latency_bytes: 512,
      core_bandwidth_bytes: 2 * 1024 * 1024,
      chip_bandwidth_bytes_per_core: 64 * 1024 * 1024,
    });
  });

  it('exports the shown matrix as the API returns it', () => {
    for (const kind of HEATMAP_KINDS) {
      const csv = heatmapCsv(kind);
      expect(csv.headers).toEqual(Object.keys(table(kind)[0]));
      expect(csv.rows).toHaveLength(table(kind).length);
      expect(csv.rows.every((row) => row.length === csv.headers.length)).toBe(true);
    }
    const [first] = heatmapCsv('chip').rows;
    expect(first.slice(0, 4)).toEqual([0, 1, 'upper', 'seng']);
  });
});
