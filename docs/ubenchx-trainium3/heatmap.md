# Trainium3 heatmap

`/ubx/trainium3/communication-bandwidth#heatmap` and its `/zh` sibling draw the latency and bandwidth between every two NeuronCores of one chip, and between every two chips of one node and of the whole AWS Trainium3 UltraServer, as three matrices. It is the result of the [UltraServer topology](./topology.md) view read cell by cell: the same run, the same measurements, nothing measured anew. The read-only API returns the cells as `hardware=trainium3&test=heatmap`.

The view is the last section of the Communication Bandwidth page, after UltraServer Topology.

## Source

The view has no data file and no generator. `heatmap/result.ts` builds its result from `TOPOLOGY_RESULT` (`topology/data.json`, written by `packages/app/scripts/ubenchx-trainium3/topology.py` from InferenceX commit `4998be6aaa5d45258471178082ee7935ceb4fa60`). `metadata.sources` names the three upstream files the cells come from, as the topology result pins them:

| File                                                       | What the cells take from it                                             |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ubenchX/trn3_core_membw/results/core-sendrecv-xseng.json` | The chip matrix: `nisa.sendrecv` at 512 B and 2 MiB, DMA and GPSIMD     |
| `ubenchX/trn3_core_membw/results/core-nccom.json`          | The 512 B `all_gather` latencies, the EFA flag and the EFA pairs' rates |
| `ubenchX/trn3_core_membw/results/chain-steady.json`        | The steady-state rates between chips (385, 245, 112, 149 and 100 GB/s)  |

Protocol and reduction are those of the topology view; see [its page](./topology.md#protocol).

## Reduction

A value is one measurement per XOR mask of its two endpoints, so every chip has the same chip matrix and every node the same node matrix. `heatmapCell(kind, row, column)` in `topology/measure.ts` gives a cell, as upstream draws it (`c2c/figure_xseng.py:110-127`, `c2c/figure_scale.py:155-187`); the page draws that cell and `heatmapRows` puts the same cell in the API table.

| Table         |  Rows | Row and column                         | Above the diagonal (`triangle: upper`)                                   | Below the diagonal (`triangle: lower`)                                       |
| ------------- | ----: | -------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `chip`        |    56 | Logical NeuronCores 0 to 7 of one chip | `cycles` of one 512 B exchange (GPSIMD inside an SEngine, DMA elsewhere) | `cycles` of one 2 MiB exchange and `gbps` per NeuronCore pair, per direction |
| `node`        |   240 | Chips 0 to 15 of one node              | `cycles` of one 512 B HBM `all_gather`, timed by nccom-test              | `gbps` per chip, one direction, 64 MiB per NeuronCore                        |
| `ultraserver` | 4,032 | Chips 0 to 63 (16 × node + chip)       | as `node`                                                                | as `node`                                                                    |

- `scale` and `color_value` say how a cell is coloured: both triangles of the chip matrix on `core_latency_cycles` (500 to 9,500), the upper triangle of the other two on `chip_latency_cycles` (3,500 to 7,000) and the lower on `chip_bandwidth_gbps` (0 to 512). The ranges are upstream's and are in `extras.heatmap_scales`. The EFA latencies (35,990 to 38,321 cycles) lie beyond their scale and take its darkest colour.
- `gpsimd` is true on the four upper cells inside an SEngine, which show the GPSIMD engine's 858 cycles; the default DMA engine takes 2,254 there.
- `framed` marks the 8 diagonal pairs of a chip, which have no route on the stock runtime (16 cells), and the two-hop pairs between chips.
- `efa` marks the 64 MiB cells that the stock runtime carried over EFA: 39 offsets across nodes, 32 chip pairs each, none inside a node.
- The node matrix is the upper-left 16 × 16 block of the UltraServer matrix.

## Presentation

One card: the matrix on the left, its colour scales and a reading key on the right, and the source links under them.

- **Scope** (Chart config): `Chip (8 × 8 NeuronCores)` (shown first), `Node (16 × 16 chips)` or `UltraServer (64 × 64 chips)`. The card's title names the matrix and its kernel.
- **Cells.** The chip matrix prints each cell's cycles, with GB/s below the diagonal; the node matrix prints one number per cell; the UltraServer's cells are too small for text. Wider gaps separate SEngines and dies, trays, and nodes and racks.
- **Key.** What the two halves mean and what a frame and hatching mark, per matrix. The colour scales are the upstream ranges; the UltraServer matrix adds the range of the EFA latencies that lie beyond the scale.
- **Hover and pin.** A cell under the pointer shows its pair, its class and its value. A click pins the pair: both of its cells are outlined, and its two halves (the latency and the large-message one) stay on show while the pointer is elsewhere, including over a cell of the diagonal, which has no values of its own (`shownHeatmapCell`). A click on the pinned cell lets it go, and another scope starts without a pin. Arrow keys move over the cells, Enter pins, Escape leaves the cell and then unpins.
- **Names.** NeuronCores are `NC0` to `NC7`; the chips of the node matrix are named by their place in the node (`chip 5`), because every node has the same matrix; the UltraServer's chips carry their node (`node 3 · chip 0`).
- The outlines of the active and the pinned cells are a second drawing on its own compositor layer, so moving over the 4,032 cells of the UltraServer matrix does not repaint them.
- The CSV download has one row per cell of the shown matrix, with the columns of the API table.
- The page shows no notes. What the figures are not (the article's newer unpublished core-to-core run, the missing Trainium3n node heatmap, the rates entered by hand upstream) is in the result's `limitations` and in the [topology page](./topology.md#differences-from-the-article).

## View/API coverage

- `hardware=trainium3&test=heatmap` returns `charts: []`, tables `chip` (56 rows), `node` (240) and `ultraserver` (4,032), and `extras` (`sizes`, `heatmap_scales`, `clock_ghz`, `message_bytes`). A row has `row`, `column`, `triangle`, `class`, `cycles`, `gbps`, `scale`, `color_value`, `gpsimd`, `framed` and `efa`.
- Scope picks the table that is drawn; the API always returns all three. Hover, pin and keyboard focus are presentation-only.
- `metadata.limitations` are the topology result's without the two that concern its scene only (the design link budgets and the schematic positions).
- UI/API parity: `heatmap/result.test.ts` checks every table row against `heatmapCell` and against the measured rows of the topology result; the Cypress suite checks every drawn cell's class and colour against the API row.
- No inference data or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

- The article's Trainium3n node heatmap (Gen2 switch tray, one switch plane). No file upstream holds its values.
- The second 512 B clock (`chain_latency_cycles`), the link budgets and the pairs with different core indices on two chips. They are in the topology result and its panel.
- A link from a cell to the same pair in the topology scene. The topology page takes a selection from its address (`?select=pair:0-6`), so such a link can be added.
