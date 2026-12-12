# Trainium3 collectives (by world size and by two-node connection)

`/ubx/trainium3/communication-bandwidth#collectives` and its `/zh` sibling plot `nccom-test` collectives (all-gather, all-reduce, reduce-scatter, all-to-all) against message size on one graph, on Trainium3 and on Trainium3n. The graph compares either world sizes, from the four logical NeuronCores of one chip to the 256 of a four-node UltraServer, or the three connections between two nodes. For all-gather the world sizes start one step lower, with the exchange between the two physical NeuronCores of one logical NeuronCore (intra-LNC), which comes from another benchmark. The view covers the article sections "Intra-Chip LNC Collective Communication" and the cross-node collectives with their Trainium3n comparison. It replaces the earlier `intra-chip-collectives` view.

Everything on the page is measured. There is no specification or model line for this benchmark.

## Source

Eight result files of [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) at commit `4998be6aaa5d45258471178082ee7935ceb4fa60`. Their position in this list is the `source_index` of a row.

| #   | File                                                                                                   | sha256                                                             | Holds                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 0   | `ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv`          | `0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860` | One chip: HBM 8 B to 4 GiB and SBUF 512 B to 8 MiB, in doublings (163 rows at `lnc2_r4`)    |
| 1   | `ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv`      | `d50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e` | One chip, extension runs: HBM 384 MiB to 4 GiB, SBUF 2 to 24 MiB (40 rows)                  |
| 2   | `ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv` | `3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e` | One chip, SBUF all-to-all, a day later on another node of the UltraServer (18 rows)         |
| 3   | `ubenchX/trn3_internode_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_internode_cc.csv`          | `3e826431fc0c46eb06b157133900c01230d8de0e0b1b160de23c1be45c03bec4` | Trainium3, one to four nodes, one replica group: 451 HBM and 36 SBUF rows passed, 74 failed |
| 4   | `ubenchX/trn3_internode_cc/results/trn3_48xlarge_rev2_2026-11-20_prerelease_internode_cc_rgnode.csv`   | `bf1b607307d3bba57269c4b1e00f18330cbc28ece749f266998293875018aeb7` | Trainium3, all-to-all with one rank per node: 59 rows passed, 61 failed                     |
| 5   | `ubenchX/trn3_internode_cc/results/trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv`                    | `ca0b3e68af881a8b797978bf8eac7485c2f4d382e48ac4e465fc33769b6eb05b` | Trainium3n, one to four nodes: 291 HBM and 36 SBUF rows, none failed                        |
| 6   | `ubenchX/trn3_lnc_comm/results/trn3_48xlarge_rev2_2026-11-11_lnc2_comm.csv`                            | `5f4d93eca6f81e6e214fb327ab504f205486ea3d763c937b713a2b043672989a` | Intra-LNC `nisa.sendrecv`, 512 B to 4 MiB per NeuronCore (48 of its rows are used)          |
| 7   | `ubenchX/trn3_lnc_comm/results/trn3_48xlarge_rev2_2026-11-11_lnc2_comm_8_14MiB.csv`                    | `31572155f8b0185af08fea54426e9975f8a88ef737271420afd348d1653c0141` | The same kernel at 8, 12 and 14 MiB per NeuronCore (18 rows used)                           |

`packages/app/scripts/ubenchx-trainium3/collectives.py` checks the clone's commit and each file's sha256 before it writes `data.json`. It imports the loader and the median reduction of `intra_lnc_communication.py` for files 6 and 7, so the intra-LNC series here and the `sendrecv` chart of the [intra-LNC view](./intra-lnc-communication.md) hold the same medians:

```bash
python3 packages/app/scripts/ubenchx-trainium3/collectives.py /path/to/InferenceX
bun run fmt:fix
```

Trainium3 is a four-node `trn3.48xlarge` UltraServer with revision-v2 silicon on the pre-release Neuron build of 2026-11-18 (driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0). The page calls it "pre-release build, Neuron runtime 2.35+", the name in the titles of the published figures. Trainium3n is a four-node `trn3n.48xlarge` UltraServer on another pre-release build (driver 2.x.13454.0, runtime-lib 2.x.x.x-0e2bc2e43, collectives 2.x.x.x-5444a3e6f, tools 2.0.32995.0); the page calls it "pre-release build". The exact versions, instance types and run dates are in the chart's qualifier line. The runs with the Neuron SDK 2.33 image are superseded and are neither shown nor compared: the page has no "before" state.

## Protocol

Every point is one `nccom-test` measurement on bf16 data at LNC=2 (`-d bf16 -n 50 -w 10 --show-algorithm`, sizes `-b <first> -e 4GB -f 2`), so a rank is one logical NeuronCore made of two physical NeuronCores and every NeuronCore of the job's chips belongs to a rank.

| Scale    | `configuration`      | Nodes | Ranks | Job                                                                                                                  |
| -------- | -------------------- | ----- | ----- | -------------------------------------------------------------------------------------------------------------------- |
| `lnc`    | `lnc`                | 1     | 2     | The two physical NeuronCores of one logical NeuronCore: all-gather only, Trainium3 only, not an `nccom-test` run     |
| `chip`   | `chip`               | 1     | 4     | One chip (upstream placement `lnc2_r4`), Trainium3 only                                                              |
| `node`   | `1n`                 | 1     | 64    | One node: node 0 on Trainium3, node 2 on Trainium3n                                                                  |
| `rack`   | `2n_rack`            | 2     | 128   | The two nodes of one rack: nodes 0 and 1 on Trainium3, nodes 2 and 3 on Trainium3n                                   |
| `rack`   | `2n_cable`, `2n_efa` | 2     | 128   | Two nodes in different racks, Trainium3 only: peers 0 and 3 over the NeuronLink cable, or non-peers 0 and 2 over EFA |
| `server` | `4n`                 | 4     | 256   | The four-node UltraServer                                                                                            |

- `time_us` is the average time of one collective over 50 timed iterations after 10 warm-up iterations, as the tool reports it. It is not a profiler time, upstream does not say where the tool places its timer, and the files carry no minimum, maximum or percentile. The node, rack and server files do not record the iteration counts; they are those of the documented commands.
- `algorithm_bandwidth_gbps` is the message size divided by that time. `bus_bandwidth_gbps` is the nccl-tests bus bandwidth the tool reports: the algorithm bandwidth times `(n-1)/n`, doubled for all-reduce, where n is the number of ranks in one replica group. GB is 10^9 bytes. The generator checks both relations on every row.
- `message_bytes` follows `nccom-test`: output bytes for all-gather, input bytes for reduce-scatter, buffer bytes per rank for all-reduce and all-to-all. All-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group (8 B at 4 ranks, 128 B at 64, 256 B at 128, 512 B at 256).
- `algorithm` is the algorithm the collectives library chose at that size: Mesh, RDH, Kangaring, Hier or Ring.
- `buffer` is `hbm`, or `sbuf` with `--sb2sb`. The runtime rejects SBUF-to-SBUF collectives across nodes, so SBUF runs exist on one chip (Trainium3) and on one node (both generations, up to 4 MiB, no all-to-all).
- `replica_groups` is `one_group` (all ranks in one replica group) or `one_rank_per_node` (`--data-parallel-dimension <nodes>`: ranks i and i + 64 form a group, so 64 groups of 2 ranks run at once on two nodes). The second is the grouping AWS supports for all-to-all over EFA and was run for all-to-all on Trainium3 only.
- `efa_tx_gb` in the `runs` table is the largest per-node EFA transmit over a sweep. The EFA pair sent at least 257 GB in every sweep that passed a size; every other multi-node sweep sent at most 0.002 GB and therefore stayed on NeuronLink. The rack split and the peer pairs are read from the Neuron driver, not measured.
- Each configuration was run once. There are no repeats and no spread, and the runs do not check the transferred data.

### The intra-LNC series

The series `trainium3_lnc_sbuf` of the `all-gather` chart is the NKI kernel `nisa.sendrecv` over the standard DMA (`sr_dma`, bf16) of `ubenchX/trn3_lnc_comm`, read as a 2-rank all-gather. At LNC=2 the two physical NeuronCores that share an HBM stack run one kernel, and here each of them is a rank. Each loads a bf16 tile of 128 partitions into SBUF, sends it to its peer and receives the peer's tile, 64 times back to back.

- `message_bytes` is twice the bytes one NeuronCore sends (upstream's "bytes per rank per operation"), which is the output of a 2-rank all-gather: 1 KiB to 28 MiB for tiles of 512 B to 14 MiB.
- `bus_bandwidth_gbps` is the median over 6 observations (2 NeuronCores by 3 profiled executions) of the tile bytes divided by the time per operation. That is output ÷ time × (n−1)/n with n = 2, the all-gather bus bandwidth. `algorithm_bandwidth_gbps` is twice that.
- `time_us` is the median interval between the ends of consecutive operations, read from the device profile, with the first 8 of the 64 operations discarded.
- `algorithm` is `sendrecv`, `buffer` is `sbuf`, `benchmark` is `nki-sendrecv`. `timed_iterations` and `warmup_iterations` of its run are `null`.
- It ran on one chip of a `trn3.48xlarge` on the Neuron SDK 2.33 container with NKI 0.7, on 2026-11-11, not on the pre-release build of the `nccom-test` runs.

So the line is not on the same footing as the others: another tool, a profiler median instead of a host-side average, SBUF instead of HBM and another software build. The page says so in the tooltip of every point of the line and names the kernel, software and date in the qualifier line of the graph. No intra-LNC run of this kind exists for Trainium3n. The 2-rank all-reduce kernels of the same benchmark are in the intra-LNC view and are not drawn here.

## Reduction

For the `nccom-test` runs nothing is aggregated, recomputed or smoothed: one row of an upstream CSV with a result is one point.

1. One chip: the rows with placement `lnc2_r4` of files 0, 1 and 2, read in that order; a later file replaces an earlier one at the same collective, buffer and size, as upstream's intra-chip `plot.py` does. That gives 199 points, and the table `replaced-points` keeps the 22 replaced values (the two measurements agree within 0.30%).
2. Node, rack and server: the rows with `status` `ok` of files 3, 4 and 5. A row with `status` `failed` has no values and becomes a row of the table `sizes-without-result`.
3. Intra-LNC: the `sr_dma` bf16 rows of files 6 and 7, grouped by size, with the medians described above (11 points). This is the one series that is aggregated.
4. A series is one sweep: collective, generation, configuration, buffer and replica grouping. Its key is `<generation>_<configuration>` plus `_sbuf` and `_g<ranks per group>`. A sweep in which no size passed has no series.
5. The table `runs` lists all 74 sweeps of the measured configurations on both generations with their status: `ok` (41), `partial` (4: some requested sizes have no result), `failed` (5: none has) and `not_run` (24: no such run exists in the public files). Its column `benchmark` is `nccom-test` or `nki-sendrecv`, and `world_size_comparison` and `two_node_comparison` say which sweeps the page's two comparisons draw. `sizes-without-result` lists the 138 requested sizes without a measurement: 135 failed rows and the three one-chip SBUF runs at 24 MiB that left no row.
6. The result module (`collectives/result.ts`) adds to each row its `source_file` and `run_date`, the flags `peak_bus_bandwidth` and `lowest_time` (the first maximum and the first minimum of the series), and the derived `trainium3n_vs_trainium3_bus_bandwidth_ratio` and `trainium3n_vs_trainium3_time_ratio`: the Trainium3n value divided by the Trainium3 value of the same configuration, buffer, replica grouping, collective and size, `null` where the other generation has no such measurement.

In total: 4 charts, 45 series, 1,083 points.

## Presentation

One chart card with one graph. x is the message size on a logarithmic axis; y is the chosen metric. The controls are in the view's "Chart config" panel, in this order:

| Control              | Kind         | Options                                                         | Default       |
| -------------------- | ------------ | --------------------------------------------------------------- | ------------- |
| Collective operation | select       | All-gather, All-reduce, Reduce-scatter, All-to-all              | All-gather    |
| Comparison type      | select       | World size, 2-node connection                                   | World size    |
| Switch tray          | multi-select | Trainium3 (dual switch plane), Trainium3n (single switch plane) | Trainium3     |
| Y-axis               | select       | Bus bandwidth (GB/s), Latency (µs)                              | Bus bandwidth |

- **World size** draws the sweeps with `world_size_comparison`: one replica group of every rank with the buffers in HBM on one chip (4 ranks), one node (64), the two nodes of one rack (128) and the four-node server (256), and for all-gather the intra-LNC exchange (2 ranks) before them.
- **2-node connection** draws the sweeps with `two_node_comparison`: the 128-rank job on two nodes of one rack over NeuronLink (`2n_rack`), on two peer nodes in different racks over the NeuronLink cable (`2n_cable`) and on two nodes in different racks over EFA (`2n_efa`). For all-to-all it draws both replica groupings, because across racks that collective ran only with one rank per node.
- **Switch tray** is the generation, in a multi-select dropdown (the shared `Trn3MultiSelect`: one removable chip per selected tray). Trainium3 has the article's Gen1 switch trays, with two switch planes in each rack; the driver of Trainium3n (Gen2 switch trays) reports one switch plane. One of the two always stays selected. With Trainium3n alone, a line under the control says what it lacks: no run below one node, and no cross-rack run.
- **Both switch trays selected.** Trainium3n ran a subset of the Trainium3 jobs: one node, the two nodes of one rack and the server, and for all-to-all the node and the rack. It has no intra-LNC exchange, no one-chip run, no cross-rack pair and no run with one rank per node. With both trays selected the graph therefore draws only the jobs that have a result on both (`drawnRuns` in `view-model.ts`: the same `configuration`, `buffer` and `replica_groups` with `sizes_passed > 0` on each), so every line has its counterpart on the other tray. A comparison is offered only while at least two of its jobs are shared (`collectiveComparisons`): between two nodes only the same-rack job is, so Comparison type offers World size alone and the graph draws it. The reader's own choice is kept and comes back when one tray is removed. A line under the Switch tray control says this and names the shared jobs.
- Every choice the four controls offer has at least one line (a unit test checks this), so the page has no empty state.
- Colour is the job and is the same in every state: one palette slot for each of intra-LNC, chip, node, rack and server and one each for cross-rack NeuronLink and cross-rack EFA (seven of the eight slots). The two-node job inside one rack keeps the rack's colour in both comparisons. The slots were chosen with the palette validator so that neighbouring legend entries of either comparison stay apart under protanopia and deuteranopia (ΔE of at least 10) and under full colour vision (at least 19), in both themes; not every non-neighbouring pair does, so the legend, the tooltips and the CSV export carry identity as well. The line pattern is the switch tray: Trainium3 solid, Trainium3n dashed. A run with one rank per node is dotted with open markers.
- The bandwidth axis is linear, because the comparison is between plateaus and peaks. The latency axis is logarithmic, because the times run from under 2 µs to 0.19 s. The lines join measured points with straight segments.
- A legend entry is the name of its line and no value: `Chip (4 ranks)` or `Cross-rack EFA`, with `, 2-rank groups` for one rank per node. The entries are grouped under a small heading that names the switch tray's generation, `Trainium3` or `Trainium3n`; with both trays selected the legend has both groups, each listing the same jobs. A click on an entry hides its series.
- The title names the metric, the comparison, the switch trays that have a line and the readable build name. The qualifier line holds the instance type, package versions, the benchmark setup and the run dates of the drawn runs, and the kernel, software and date of the intra-LNC line when it is drawn.
- A tooltip gives the measured values with units, the algorithm, the ranks and their grouping, the buffer location, the iteration counts, the Trainium3n to Trainium3 ratio where both measured the point, the link between the nodes, the EFA transmit of the sweep, the run date and the source file. On the last point of a sweep that stopped early it names the larger sizes that left no result. For the intra-LNC line it gives instead the bytes each NeuronCore sends, the kernel, the number of observations and a sentence that the point is not an `nccom-test` run.
- A sweep without a result has no line and no legend entry, and the page does not list it. The API's `runs` table has every sweep with its `status` and `sizes_passed`, so a sweep that failed at every requested size is read from there; a sweep that a switch tray did not run has no row.
- Under the graph the page shows only the links to the source files; it has no notes and no methodology fold.
- Earlier figures as states: scaling from one chip to the server (World size); two nodes by link type (2-node connection); Trainium3 against Trainium3n (both switch trays selected).

## View/API coverage

`GET /api/v1/views/ubenchx?hardware=trainium3&test=collectives` returns the whole result in one response: the four charts with every series and column, the tables `runs`, `sizes-without-result`, `replaced-points` and `source-files`, and `extras` (`scales`, `software`, `intra_lnc`).

| Page control         | In the API                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| Collective operation | `charts[].id`                                                                                    |
| Comparison type      | columns `world_size_comparison` and `two_node_comparison` of the table `runs`                    |
| Switch tray          | series dimension `generation`                                                                    |
| Y-axis               | row columns `bus_bandwidth_gbps` and `time_us`                                                   |
| Runs without a line  | table `runs` (`status`, `sizes_passed`, `sizes_without_result`) and table `sizes-without-result` |

All four controls, the legend toggles and zoom are presentation-only: they choose charts, series and a column of that one response. So is the rule for both switch trays: the page then draws only the sweeps whose job (`configuration`, `buffer`, `replica_groups` of the table `runs`) has `sizes_passed > 0` on both generations and offers World size alone, while the API returns every sweep of both generations whatever the page draws. `collectives/view-model.ts` holds the selection logic as pure functions over the result module, and the Cypress suite compares the drawn series with the `runs` table and every drawn point with the API's rows in each state it visits.

The API also returns what the page does not draw: `algorithm_bandwidth_gbps` (in tooltips only), the ten series with the buffers in SBUF (`trainium3_chip_sbuf`, `trainium3_1n_sbuf`, `trainium3n_1n_sbuf`), which belong to neither comparison, and the row flags `peak_bus_bandwidth` and `lowest_time`.

## Not included

- Six other one-chip placements (LNC=1 with 2, 4 and 8 ranks, same-stack and cross-stack pairs, LNC=2 with 2 ranks) and a tuning sweep of the RDH channel buffer, which are in the upstream files.
- The runs with the Neuron SDK 2.33 image, which the pre-release runs supersede.
- Replica groups of one rank per chip (`RG=chip`), which upstream's README describes for all-to-all; the six result files above hold no such rows.
- Any Trainium3n run inside one logical NeuronCore, on one chip, across racks or with one rank per node: none exists in the public files.
- Lines for the runs with the buffers in SBUF, a control for the buffer location, and algorithm bandwidth as a y axis. The values stay in the API.
- An intra-LNC line for all-reduce, reduce-scatter or all-to-all. The intra-LNC view has 2-rank all-reduce kernels; they are not drawn here.

## Differences from the article and the published figures

- The text of the article section on one chip appears to describe a newer run than the public files: it has the HBM plateau held to 4 GiB, all-gather moving to RDH at 4 MiB, all-reduce and reduce-scatter on Mesh at every size, and SBUF reduce-scatter and all-to-all up to 24 MiB. In the public files all-gather moves to RDH at 1 MiB and to Ring at 4 GiB, all-reduce moves to RDH at 128 MiB and to Ring at 384 MiB, reduce-scatter moves to Ring at 384 MiB, and SBUF reduce-scatter and all-to-all end at 16 MiB. The page shows the public files.
- The published cross-node figure draws its one-chip line from file 0 alone, so it has 30 sizes where this page has 32 and prints an all-to-all peak of 293 GB/s where this page has 294 GB/s. The page uses the three-file reduction of the intra-chip figure so that one chip is the same line in every state.
- The article gives 8 GB/s as the all-to-all maximum over EFA; the public data peak at 7.23 GB/s at 4 MiB.
- The published figures have one panel per collective and separate figures for scaling, link types and the two generations. The page puts them on one graph behind the controls above.
- The one-node SBUF runs of both generations are in the public files but in none of the published figures; the API returns them and the page does not draw them.
- The article shows the intra-LNC exchange in its own figure, against the bytes one NeuronCore sends (572 GB/s at 14 MiB). On this page the same point sits at 28 MiB, the output of the 2-rank all-gather, so that the x axis means output bytes for every line.
