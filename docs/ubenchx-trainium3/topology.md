# Trainium3 UltraServer topology

`/ubx/trainium3/communication-bandwidth#topology` and its `/zh` sibling show what it costs to move data between any two NeuronCores of one AWS Trainium3 UltraServer: a latency in cycles for a 512 B message and a rate in GB/s for a large one. The page is an interactive 3D model in which every node is a NeuronCore, with a selection panel. The read-only API returns the same result as `hardware=trainium3&test=topology`. The same measurements drawn as matrices are a view of their own, [Heatmap](./heatmap.md).

## Source

All data come from `ubenchX/trn3_core_membw/` in [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) at commit `4998be6aaa5d45258471178082ee7935ceb4fa60`.

| File                               | SHA-256                                                            | Used for                                                                     |
| ---------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `results/core-sendrecv-xseng.json` | `25a2784d98522c3e708dc3abfe7b8af69b983db113c5258d046966f3d62bc45e` | Every value inside a chip (chart `core-pairs`)                               |
| `results/core-nccom.json`          | `a6e53355aac8e69ecaad7710ef3b0ad14f1e9b5c141e78cf9bbaa60ffce676fe` | 512 B latency and 64 MiB rates between chips (chart `chip-pairs`)            |
| `results/chain-steady.json`        | `0a3adbce4c3db1b9179998bb8b895d3210ac9aa33d6f9ab0b8da9bb8ade48e30` | Steady-state rates that replace the `core-nccom.json` rates where they exist |
| `results/core-xchip.json`          | `6c465d3cb8afc118325ffae538235c0d75d36a65fd1a27c68b6a025ab6ea2d6c` | The second 512 B clock inside node 0, and pairs with different core indices  |
| `c2c/figure_numbering.py`          | `536b3fb79a99ac3caff2b27878284ac051c84cd2c934e0420934504f96de30ab` | Logical-to-physical NeuronCore numbering                                     |
| `c2c/figure_rack_sketch.py`        | `86c25d60084f1f97410c0dbedf2af740549b0d38ea73192990e699b869da3d0c` | Rack and slot of each node                                                   |
| `README.md`                        | `b724481a663bfbeb1a63b9184705c8f28f676d7573607962a7db03d7bbc7129e` | Link budgets and the rate with the tray link and the switch plane at once    |

`packages/app/scripts/ubenchx-trainium3/topology.py` regenerates `data.json`:

```bash
python3 packages/app/scripts/ubenchx-trainium3/topology.py /path/to/InferenceX
bun run fmt:fix
```

It refuses to run unless the clone is at the commit above and every file has the SHA-256 above. The output is byte-identical between runs.

## Protocol

The machine is one four-node `trn3.48xlarge` UltraServer ("NL32x2 Switched", Gen1 switch trays, two switch planes per rack): 2 racks × 2 nodes × 8 trays × 2 chips × 8 NeuronCores = 512 NeuronCores. The software is Neuron SDK 2.33, NKI 0.7, runtime 2.35.30, driver `aws-neuronx-2.31.7.0` and GPSIMD firmware 1.25.36.0. The runs are dated 2026-11-11 to 2026-11-13.

A NeuronCore has the id `128 × node + 8 × chip + core`. Upstream measured one or two placements per XOR mask of the two ids, not every pair.

Two experiments are involved, and their numbers cannot be compared or subtracted:

- **Inside a chip.** `nisa.sendrecv` between logical NC0 and NCb of one chip, default DMA engine, at LNC=2. The stock runtime only pairs a NeuronCore with the other NeuronCore of its SEngine; the other six pairs were reached with an `LD_PRELOAD` shim that swaps entries of the driver's core map. Latency is the slope of profiled device time against the length of a chain of 512 B exchanges. Bandwidth is GB/s per NeuronCore pair, per direction, at 2 MiB per exchange; it is still latency-bound and is not a link rate. The GPSIMD engine was also timed inside an SEngine; it stops at 128 KiB.
- **Between chips.** An HBM `all_gather` between the same NeuronCore index of two chips, as 2-rank groups at LNC=1. Latency is the median time of one 512 B operation reported by `nccom-test` (50 operations after 10 warm-up operations): host and runtime time, not device time. Bandwidth is GB/s per chip, one direction, with all 8 NeuronCore pairs of the chip pair sending 64 MiB each.

Cycles are at the 1.2 GHz NeuronCore clock. That clock is a configured value: every time was measured in nanoseconds and multiplied by 1.2.

Inside node 0 a second 512 B clock exists between chips: a dependent chain of `all_gather` operations under the profiler. It reads about 1,800 cycles above the `nccom-test` value and is kept in separate columns (`chain_latency_*`).

## Reduction

The generator follows the upstream figure scripts, and its comments cite their lines.

- **Inside a chip** (`c2c/figure_xseng.py`): one row per core mask 1 to 7 from the rows with `kernel == "xchg_dma"` and `deviceOk`, at 512 B, 128 KiB and 2 MiB; one more row for the GPSIMD engine on mask 1. GB/s = bytes × 1.2 / cycles.
- **Between chips** (`c2c/figure_scale.py`): rows with `kernel == "ag_hbm"`, `coreMask == 0`, checked outputs and the default scopes. The 512 B latency is the mean of `cyclesP50` over the rows of a mask. For the 64 MiB rate, the fastest forced-ring row replaces the mean of the rows, and a `chain-steady.json` value replaces both. GB/s per chip = 8 × 67,108,864 B / operation time.
- **Classes**: the 7 core masks and 63 (node mask, chip mask) pairs fall into 12 classes. A class value is the median over its masks; the table also holds the minimum and maximum.

The page and the API read one result module, `topology/result.ts`. It adds `latency_ns` (cycles / 1.2) and `budget_share_pct` (the measured rate as a share of the link's design budget).

| Class            | Pair                                                    | 512 B latency (cycles) | Bandwidth (GB/s)          |
| ---------------- | ------------------------------------------------------- | ---------------------: | ------------------------- |
| `seng`           | The two NeuronCores of one SEngine                      |                  2,254 | 405 per NeuronCore pair   |
| `r`              | Two SEngines of one die (R link)                        |                  2,682 | 378 per NeuronCore pair   |
| `d2d`            | Facing SEngines of the two dies (D2D link)              |                  2,706 | 289 per NeuronCore pair   |
| `diagonal`       | Different die and column: no direct link, two hops      |                  3,142 | 281 per NeuronCore pair   |
| `tray`           | The two chips of one tray                               |                  5,167 | 385 per chip (budget 512) |
| `plane-node`     | Same-parity chips of one node, through the switch plane |                  4,058 | 245 per chip (budget 512) |
| `twohop-node`    | Different-parity chips in different trays of one node   |                  6,108 | 112 per chip              |
| `plane-rack`     | Same-parity chips in the two nodes of one rack          |                  4,058 | 149 per chip (budget 512) |
| `twohop-rack`    | Different-parity chips in the two nodes of one rack     |                  6,113 | 34.4 per chip, over EFA   |
| `cable`          | Same chip index, same slot, other rack                  |                  5,497 | 100 per chip (budget 128) |
| `efa-same-slot`  | Other rack, same slot, another chip index               |                 37,817 | 34.6 per chip, over EFA   |
| `efa-other-slot` | Other rack, other slot                                  |                 36,193 | 27.4 per chip, over EFA   |

## Presentation

One card holds the scene, which takes the whole width of the card, with its legend under it. The view has no Chart config box: the controls of the view are in the scene's menu.

- **The scene** draws 512 NeuronCores on 64 chips, in 32 trays, 4 nodes and 2 racks, with 1,088 links: 256 inside SEngines, 128 R links, 128 D2D links, 64 tray lines (two per tray), 224 switch-plane paths inside a node, 256 switch-plane paths between the nodes of a rack and 32 rack-to-rack cables. Switch trays are not drawn. Classes with no direct link (`diagonal`, the two-hop classes and the EFA classes) have no line; a dashed chord joins such a pair while it is selected.
- **Arrangement of the 3D model.** Flat plates are stacked to show the hierarchy: the two NeuronCores of an SEngine stand on one plate, the four SEngine plates of a chip on the chip's plate, and the 16 chips of a node on the node's board. On a board the eight trays lie side by side, the even chip of a tray at the back edge and the odd chip at the front edge. The two nodes of a rack are two boards one above the other, and the two racks stand side by side. A link between chips leaves its chip at the middle of the plate's outer edge, which is at the edge of the board. A rack-to-rack cable runs from there in a lane of its own outside the boards, so it crosses no NeuronCore; the switch-plane paths bow outward from the board edge. The 2D schematic keeps the front view of the rack as it is built: a node is eight trays one above another.
- **See-through over a selection.** In the 3D model, what stands over a selected component is drawn see-through: the node in the higher slot of the same rack, with its board, chips and NeuronCores at 10% and the links that end on it at 12%. A selected component of that node and a selected link stay solid, so a selection that spans both nodes of a rack shows both ends. The pointer passes through a see-through box to what is solid behind it. Hovering changes nothing. `seeThrough` in `layout.ts` holds the rule.
- **Class measurement.** A value measured for one mask is shown on every link or pair with that mask, and the panel says where it was measured.
- **3D model and 2D schematic.** The 3D model uses three.js, which is fetched only when the model is shown. A flat schematic of the same structure is the first render and the fallback: with `?view=2d`, when reduced motion is requested, and where WebGL 2 is unavailable. The **View** control switches between them.
- **Menu.** A panel over the left edge of the scene, and under the scene on a narrow screen. It opens when something is selected and closes when the selection is cleared; the Menu button at the top left of the scene opens and closes it by hand. It holds Return to last view and Reset view, which stay at its top while its contents scroll, the view settings (Colour links by, Show links, View, Zoom to selection, Auto-rotate) and the details of the selection. The settings are folded away while the menu shows a selection it opened for. While the menu is open on a wide screen, the 3D model is framed in the part of the scene that the menu leaves free, and the schematic is drawn beside the menu.
- **Colour links by**: link class (seven colours), 512 B latency, or bandwidth. The value modes use two one-hue scales, one for links inside a chip and one for links between chips, because the two are different experiments.
- **Show links**: all classes, inside chips only, or between chips only. The legend turns single classes on and off, and lists them in two titled groups: `Inside a chip` (same SEngine, R link, D2D link) and `Between chips` (tray link, the two switch-plane classes, rack-to-rack cable).
- **Selection.** Clicking a link, a chip, or one NeuronCore and then another fills the panel in the menu: class, 512 B latency with its clock, bandwidth with its definition, the range in the class, the link budget, the other clock where it exists, and where the value was measured. The schematic can be driven from the keyboard.
- **Selection in the address.** The selection is the `select` parameter of the page's address, written as `selectionKey` writes it: `core:<id>`, `chip:<id>`, `pair:<a>-<b>`, `chips:<a>-<b>` or `link:<id>` (NeuronCore id = 128 × node + 8 × chip + core, chip id = 16 × node + chip). A link such as `/ubx/trainium3/communication-bandwidth?select=pair:0-6#topology` opens the view on that pair, a selection made in the scene replaces the parameter, clearing removes it, and Back and Forward move between addressed selections. `parseSelection` (`view-model.ts`) checks every id against the structure; anything else selects nothing. Two chips that are not tray partners have no gesture in the scene, so `chips:<a>-<b>` is reached through the address, or as two NeuronCores with the same core index.
- **Zoom to selection.** In the 3D model, a selection moves the camera in about half a second to the selected link, chip or NeuronCore, or to both ends of a pair, and as close as its size allows; the direction of view stays. Return to last view goes back one move at a time (the last 24 are kept), and Reset view returns to the opening view and forgets them. With reduced motion the camera is placed without the move. A drag that is still coasting when the move starts is ended first (`settleControls` in `camera.ts`), so its rest is not applied where the camera arrives. With the switch off, the camera stays where it is, which keeps the whole UltraServer in view for picking two NeuronCores that are far apart. The camera coming closer does not lower the number of draw calls: the model is a few merged meshes, and all of them are submitted from any distance. What it saves is the rasterising of the parts that fall outside the picture and the placing of the labels that do.
- **Auto-rotate** is off when the page opens. While it turns an untouched home view, opening or closing the menu or resizing the window fits the model again from the angle the camera stands at (`refitDirection`), not from the opening angle. It, Zoom to selection, Return to last view and Reset view act on the 3D camera only.
- **Camera.** Dragging turns the 3D model; right-drag or Shift-drag pans it. The plain wheel always scrolls the page and never zooms the model. Zoom with Ctrl + wheel (⌘ + wheel on a Mac), a trackpad pinch, the + and − buttons in the scene, or the + and − keys while the scene has focus. A hint names the gesture when the plain wheel is turned over a resting scene. The schematic has no zoom.
- **Drawing on demand.** The 3D model draws a frame only when its camera, selection, colours or size change, and continuously only while auto-rotate turns it. It draws nothing off screen or in a hidden tab, and auto-rotate rests while the page scrolls. The marks raised by the pointer and the selection are a separate layer in the schematic, so moving the pointer does not repaint the 1,088 links. The schematic's own drawing is a layer too, so a repaint elsewhere on the page does not draw its links again. `data-loop`, `data-frames`, `data-distance`, `data-azimuth`, `data-polar`, `data-target` and `data-views` on the model's element report the frame loop and the camera to the tests, and `data-faded` the nodes that are see-through.
- The CSV download has one row per drawn link, with the measurement of its class.

Positions are schematic: rack membership and node numbering come from the driver source, but the order of trays, the side of each chip, the place of the SEngines on a die and the cable port are not known.

## View/API coverage

- `hardware=trainium3&test=topology` returns chart `core-pairs` (series `dma` with 7 rows and `gpsimd` with 1), chart `chip-pairs` (series `node-mask-0` to `node-mask-3`, 63 rows), table `classes` (12 rows), table `cross-chip-core-pairs` (9 rows) and `extras` (structure, clock, message sizes, link budgets, the rate with both links at once and the heatmap scales).
- Every control is presentation-only: colour mode, shown classes, 3D or 2D, the menu, zoom to selection, return to last view, reset view, auto-rotate, camera, legend toggles and the selection (in the scene or in the address) pick rows and columns of that one result.
- The scene's layout (where a NeuronCore is drawn) is presentation and is not in the API; the structure counts and the id rule are in `extras.structure`.
- No inference data or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

- Switch trays, by the product owner's decision.
- The heatmaps. They are the [Heatmap](./heatmap.md) view, `hardware=trainium3&test=heatmap`.
- A per-link or per-chip spread. Upstream measured one or two placements per mask.
- Per-NeuronCore shares of a chip-to-chip rate. They were not published as data.
- Chip-to-chip values between different core indices as lines. They exist for three chip offsets of node 0 only and are in table `cross-chip-core-pairs` and in the panel.

## Differences from the article

- The article's core-to-core figure was drawn from a newer run that is not published. 14 of its 15 cycle values and 5 of its 7 GB/s labels differ from `core-sendrecv-xseng.json`, by up to 0.47%. The pages show the public file; the result's `limitations` say so.
- The article's node figure reproduces exactly from the files (5,167, 4,058 and 6,108 to 6,113 cycles; 385, 245 and 112 GB/s).
- The steady-state rates (385, 245, 112, 149 and 100 GB/s) were entered by hand upstream; their raw captures are not in the repository. 112 GB/s was measured on one two-hop offset and entered for all seven, and 149 GB/s on two same-plane offsets and entered for all eight. The page states this.
- The link budgets (512, 512 and 128 GB/s per chip) are design values quoted from an earlier SemiAnalysis article, not measurements.
