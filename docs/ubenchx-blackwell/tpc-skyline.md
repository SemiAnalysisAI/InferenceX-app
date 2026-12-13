# Blackwell TPC Skyline

`/ubx/blackwell/tpc-skyline` and its `/zh` sibling show how the SMs of a Blackwell GPU are grouped: first the measured TPCs of every GPC, then the heatmap of how much the L2 latency profiles of any two SMs of a B200 differ. It follows the floorsweep and die-to-die part of the article "Dissecting Nvidia Blackwell", and the heatmap is the figure at the top of the [microbench-blackwell](https://github.com/SemiAnalysisAI/microbench-blackwell) README.

The cross-hardware TPC Skyline page (`/ubx/tpc-skyline`) is a separate page and stays as it was: the same groupings table, followed by the Huawei 950PR SKU configurations. This page is the Blackwell set's own, with the heatmap in place of the Huawei table. Both draw the table with one component, `TpcGroupings`.

## Menu

"TPC Skyline" is an entry of its own in the Blackwell set's Microbenchmark menu, after the Memory Subsystem and Compute sections. It starts where the section titles start, not a step in like the views of a section. In `blackwell/tests.ts` it is the one test with `group: null`; `setMenu` in `UbenchxHub.tsx` puts such tests in `standalone`, and the menu renders them after the sections without the indent of a grouped item.

## Source

Unlike the other views of the set, nothing here is read from the result files of microbench-blackwell: that repository has the code of the benchmark (`sm_l2_distance/`) and the figure, but no result file. Both parts were measured through InferenceX `ubenchX/`, and the page reuses the data modules the cross-hardware set already had:

| Part             | Data module                                  | Measured with                                                                                   |
| ---------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| TPC grouping     | `src/components/ubenchx/tpc-skyline-data.ts` | [`ubenchX/gpc_query`](https://github.com/SemiAnalysisAI/InferenceX/tree/main/ubenchX/gpc_query) |
| SM-to-SM heatmap | `src/components/ubenchx/sm-l2-data.ts`       | [InferenceX PR #3881](https://github.com/SemiAnalysisAI/InferenceX/pull/3881)                   |

`blackwell/tpc-skyline/result.ts` builds the page's result from them with the transforms the cross-hardware API uses (`transformTpcSkylineRun`, `transformSmL2Run`). There is no generator and no `data.json`. Each entry carries its own `metadata`: device, driver, CUDA version, container, date and source link.

## TPC grouping

One table, "NVIDIA Measured TPC Groupings", with a row per product: H100 SXM, H200 SXM, B200 SXM, B300 SXM and GB200 NVL72. The Hopper rows are kept beside the Blackwell ones as a comparison, as on the cross-hardware page. The columns are the measured number of GPCs, the measured number of SMs and the TPCs of each GPC, sorted descending (B200 SXM: 11 GPCs, 148 SMs, `[10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1]`). A position in the list is not a physical GPC index.

`gpc_query` launches thread-block clusters of every size from 2 up to the hardware maximum and records the SM each block runs on. A cluster always runs within one GPC, so SMs that share a cluster are merged into one GPC. The table is as wide as its content and no wider. The source link is under it; the Methodology fold is on its right when the card has room for both, and under it otherwise. The fold holds a two-sentence form of that explanation and the environment of the runs: the values every run shares (CUDA and the container) once, on an "All devices" line, and a table with the hardware and the driver of each device. The table and the fold are the `TpcGroupings` component, which the cross-hardware TPC Skyline page renders too.

## SM-to-SM heatmap

One heatmap of the B200 SXM, "SM-SM L2 Latency Difference", 148 x 148 cells. Every SM walks a linked list through L2 cache lines and records the latency of each hop with `clock64()`. A cell is the mean absolute difference, in `clock64` cycles, between the latency profiles of two SMs at matching addresses. It is not a time to send data from one SM to another, and not a physical distance: SMs that reach the L2 through the same path have similar profiles, so the value is small within a GPC and large across the two dies.

Rows and columns are in the same order: die A first, then die B, and within a die the SMs of one GPC next to each other. As in the README figure:

- the colour scale is viridis, from 0 to the largest cell, with a colour bar on the right labelled "mean |diff| per address (clock64 cycles)";
- every GPC is outlined and labelled on both axes, and a GPC of one TPC is marked with `*`;
- a white line separates die A from die B, and both dies are named.

Hovering a cell shows the two SMs with the GPC and die of each and the value, with a crosshair over the row and column; a click pins the cell, and a click outside the heatmap releases it. Under the heatmap are the mean of pairs within a GPC (75.6 cycles), of pairs in different GPCs of one die (82.6) and of pairs on different dies (269.9), then the methodology fold, the device of the run and the source link.

Where the page differs from the README figure:

- **A different run.** The figure's own data is not published. The page draws the InferenceX run, whose largest cell is 290 cycles (the figure's scale ends near 350) and whose GPCs are numbered differently (die A holds GPC 0, 5, 6, 7 and the three single-TPC GPCs; in the figure die A holds GPC 2, 5, 6, 7). The pattern is the same: two blocks of low values on the diagonal, one per die, and high values between the dies.
- **The diagonal is blank.** An SM compared with itself has no difference; the figure draws those cells in the darkest colour.
- **The die names are above the plot**, over their columns, rather than inside the quadrants, so they do not cover cells a reader may hover.
- **Round colour-bar ticks** (0, 50, ..., 250), as in the figure, through the `roundColorTicks` option of `SmL2Content`. Without the option, the component's default, the colour bar has its ticks at the two ends and the middle.

`SmL2Content` takes the results to draw through its `views` prop here; without it the component draws the cross-hardware collection as before.

## View/API coverage

- `GET /api/v1/views/ubenchx?hardware=blackwell&test=tpc-skyline` returns `tpcSkyline.gpus` (the table: `gpu`, `tpcsPerGpc`, `gpcCount`, `tpcCount`, `smCount`, `metadata`) and `smL2Distance.gpus` (the heatmap: `matrix`, `orderedSms`, `smInfo`, `gpcBounds`, `dieACount`, `stats`, `metadata`). The page draws exactly this result. It has no `charts` and no top-level `metadata`, unlike the other tests of the set.
- `hardware=blackwell&test=all` holds the same object under `results['tpc-skyline']`.
- The cross-hardware requests are unchanged: `test=tpc-skyline` returns the same groupings plus the Huawei `skuConfigurations`, and `test=sm-l2-distance` the same heatmap entry.
- The page has no data controls. Hover, pinning and the methodology folds are presentation-only.

## Not included

- The Huawei 950PR SKU configuration table is not on this page. It is on the cross-hardware TPC Skyline page, under the NVIDIA table: see [Huawei SKU configurations](../ubenchx-huawei-skus.md).
- The per-address latency profiles of single SMs (`plot_latency_profile.py` in the repository) have no published data.
