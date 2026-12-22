/**
 * The heatmap view's result: the three matrices of the UltraServer as tables of cells. A cell is
 * `heatmapCell` of the topology result, the lookup the page draws from, so the page and the
 * read-only API cannot disagree. Nothing is measured or stored here.
 */
import type { Trainium3Result, Trainium3Row } from '../dataset';
import {
  HEATMAP_SIZE,
  heatmapCell,
  TOPOLOGY_EXTRAS,
  type HeatmapCell,
  type HeatmapKind,
} from '../topology/measure';
import { TOPOLOGY_RESULT } from '../topology/result';

/** The matrices in the order of the Scope selector: one chip, one node, the UltraServer. */
export const HEATMAP_KINDS = [
  'chip',
  'node',
  'ultraserver',
] as const satisfies readonly HeatmapKind[];

/** The upstream result files behind the cells; the topology's other sources draw its scene. */
const SOURCE_FILES = ['core-sendrecv-xseng.json', 'core-nccom.json', 'chain-steady.json'];

/** Limitations of the topology result that concern its scene and its link budgets only. */
const NOT_ABOUT_CELLS = ['Link budgets', 'Rack membership'];

const METHOD =
  'The three matrices of the Trainium3 UltraServer topology result (test topology), one table each: a row is one cell, and nothing is measured anew. A value is one measurement per XOR mask of its two endpoints, so every chip has the same chip matrix and every node the same node matrix. Table chip (56 rows): row and column are the logical NeuronCores 0 to 7 of one chip. Above the diagonal (triangle upper) cycles is the 512 B nisa.sendrecv exchange of the pair (the GPSIMD engine on the four cells inside an SEngine, gpsimd true; the default DMA engine elsewhere); below it cycles is the 2 MiB exchange and gbps its GB/s per NeuronCore pair, per direction. Both triangles are coloured on the scale core_latency_cycles. Table node (240 rows): row and column are the 16 chips of one node. Table ultraserver (4,032 rows): row and column are the 64 chips, 16 x node + chip. In both, above the diagonal cycles is the median time of one 512 B HBM all_gather reported by nccom-test, on the scale chip_latency_cycles; below it gbps is GB/s per chip, one direction, with all 8 NeuronCore pairs of the two chips sending 64 MiB each, on the scale chip_bandwidth_gbps. color_value is the value that sets the colour of a cell on its scale, and extras.heatmap_scales holds the range of each scale; the EFA latencies lie beyond theirs. framed marks a pair without a route on the stock runtime inside a chip and a two-hop pair between chips; efa marks a 64 MiB cell that the stock runtime carried over EFA. Cycles are at the configured 1.2 GHz NeuronCore clock.';

/** One cell as the API returns it: the fields of `HeatmapCell` in snake case. */
const cellRow = (cell: HeatmapCell): Trainium3Row => ({
  row: cell.row,
  column: cell.column,
  triangle: cell.triangle,
  class: cell.class,
  cycles: cell.cycles,
  gbps: cell.gbps,
  scale: cell.scale,
  color_value: cell.colorValue,
  gpsimd: cell.gpsimd,
  framed: cell.framed,
  efa: cell.efa,
});

/** Every cell of a matrix in reading order, without the diagonal. */
export function heatmapRows(kind: HeatmapKind): Trainium3Row[] {
  const size = HEATMAP_SIZE[kind];
  const rows: Trainium3Row[] = [];
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      const cell = heatmapCell(kind, row, column);
      if (cell) rows.push(cellRow(cell));
    }
  return rows;
}

const { metadata } = TOPOLOGY_RESULT;

export const HEATMAP_RESULT: Trainium3Result = {
  test: 'heatmap',
  metadata: {
    sources: metadata.sources.filter((source) =>
      SOURCE_FILES.some((file) => source.path.endsWith(`/${file}`)),
    ),
    run: metadata.run,
    method: METHOD,
    limitations: metadata.limitations.filter(
      (limitation) => !NOT_ABOUT_CELLS.some((start) => limitation.startsWith(start)),
    ),
  },
  charts: [],
  tables: HEATMAP_KINDS.map((kind) => ({ id: kind, rows: heatmapRows(kind) })),
  extras: {
    sizes: HEATMAP_SIZE,
    heatmap_scales: TOPOLOGY_EXTRAS.heatmap_scales,
    clock_ghz: TOPOLOGY_EXTRAS.clock_ghz,
    message_bytes: TOPOLOGY_EXTRAS.sizes,
  },
};
