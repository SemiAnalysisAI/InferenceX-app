# Trainium3 collectives (chip, node, rack and server scale)

`/ubx/trainium3/collectives` and its `/zh` sibling plot `nccom-test` collectives (all-reduce, all-gather, reduce-scatter, all-to-all) against message size on one graph, from the four logical NeuronCores of one chip to the 256 of a four-node UltraServer, on Trainium3 and on Trainium3n. It covers two sections of the SemiAnalysis Trainium3 article: "Intra-Chip LNC Collective Communication" (one chip, HBM and SBUF buffers) and the cross-node collectives with their Trainium3n comparison. It replaces the earlier `intra-chip-collectives` view; one chip is now one value of the Scale control.

Everything on the page is measured. There is no specification or model line for this benchmark.

## Source

Six result files of [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) at commit `4998be6aaa5d45258471178082ee7935ceb4fa60`. Their position in this list is the `source_index` of a row.

| #   | File                                                                                                   | sha256                                                             | Holds                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 0   | `ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv`          | `0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860` | One chip: HBM 8 B to 4 GiB and SBUF 512 B to 8 MiB, in doublings (163 rows at `lnc2_r4`)    |
| 1   | `ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv`      | `d50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e` | One chip, extension runs: HBM 384 MiB to 4 GiB, SBUF 2 to 24 MiB (40 rows)                  |
| 2   | `ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv` | `3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e` | One chip, SBUF all-to-all, a day later on another node of the UltraServer (18 rows)         |
| 3   | `ubenchX/trn3_internode_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_internode_cc.csv`          | `3e826431fc0c46eb06b157133900c01230d8de0e0b1b160de23c1be45c03bec4` | Trainium3, one to four nodes, one replica group: 451 HBM and 36 SBUF rows passed, 74 failed |
| 4   | `ubenchX/trn3_internode_cc/results/trn3_48xlarge_rev2_2026-11-20_prerelease_internode_cc_rgnode.csv`   | `bf1b607307d3bba57269c4b1e00f18330cbc28ece749f266998293875018aeb7` | Trainium3, all-to-all with one rank per node: 59 rows passed, 61 failed                     |
| 5   | `ubenchX/trn3_internode_cc/results/trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv`                    | `ca0b3e68af881a8b797978bf8eac7485c2f4d382e48ac4e465fc33769b6eb05b` | Trainium3n, one to four nodes: 291 HBM and 36 SBUF rows, none failed                        |

`packages/app/scripts/ubenchx-trainium3/collectives.py` checks the clone's commit and each file's sha256 before it writes `data.json`:

```bash
python3 packages/app/scripts/ubenchx-trainium3/collectives.py /path/to/InferenceX
bun run fmt:fix
```

Trainium3 is a four-node `trn3.48xlarge` UltraServer with revision-v2 silicon on the pre-release Neuron build of 2026-11-18 (driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0). The page calls it "pre-release build, Neuron runtime 2.35+", the name in the titles of the published figures. Trainium3n is a four-node `trn3n.48xlarge` UltraServer on another pre-release build (driver 2.x.13454.0, runtime-lib 2.x.x.x-0e2bc2e43, collectives 2.x.x.x-5444a3e6f, tools 2.0.32995.0); the page calls it "pre-release build". The exact versions, instance types and run dates are in the chart's qualifier line. The runs with the Neuron SDK 2.33 image are superseded and are neither shown nor compared: the page has no "before" state.

## Protocol

Every point is one `nccom-test` measurement on bf16 data at LNC=2 (`-d bf16 -n 50 -w 10 --show-algorithm`, sizes `-b <first> -e 4GB -f 2`), so a rank is one logical NeuronCore made of two physical NeuronCores and every NeuronCore of the job's chips belongs to a rank.

| Scale    | `configuration`      | Nodes | Ranks | Job                                                                                                                  |
| -------- | -------------------- | ----- | ----- | -------------------------------------------------------------------------------------------------------------------- |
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

## Reduction

Nothing is aggregated, recomputed or smoothed: one row of an upstream CSV with a result is one point.

1. One chip: the rows with placement `lnc2_r4` of files 0, 1 and 2, read in that order; a later file replaces an earlier one at the same collective, buffer and size, as upstream's intra-chip `plot.py` does. That gives 199 points, and the table `replaced-points` keeps the 22 replaced values (the two measurements agree within 0.30%).
2. Node, rack and server: the rows with `status` `ok` of files 3, 4 and 5. A row with `status` `failed` has no values and becomes a row of the table `sizes-without-result`.
3. A series is one sweep: collective, generation, configuration, buffer and replica grouping. Its key is `<generation>_<configuration>` plus `_sbuf` and `_g<ranks per group>`. A sweep in which no size passed has no series.
4. The table `runs` lists all 72 sweeps of the measured configurations on both generations with their status: `ok` (40), `partial` (4: some requested sizes have no result), `failed` (5: none has) and `not_run` (23: no such run exists in the public files). `sizes-without-result` lists the 138 requested sizes without a measurement: 135 failed rows and the three one-chip SBUF runs at 24 MiB that left no row.
5. The result module (`collectives/result.ts`) adds to each row its `source_file` and `run_date`, the flags `peak_bus_bandwidth` and `lowest_time` (the first maximum and the first minimum of the series), and the derived `trainium3n_vs_trainium3_bus_bandwidth_ratio` and `trainium3n_vs_trainium3_time_ratio`: the Trainium3n value divided by the Trainium3 value of the same configuration, buffer, replica grouping, collective and size, `null` where the other generation has no such measurement.

In total: 4 charts, 44 series, 1,072 points.

## Presentation

One chart card with one graph. x is the message size on a logarithmic axis; y is the chosen metric. The controls are in the hub's "Chart config" panel, in this order:

| Control    | Kind         | Options                                                                                 | Default       |
| ---------- | ------------ | --------------------------------------------------------------------------------------- | ------------- |
| Collective | select       | All-reduce, All-gather, Reduce-scatter, All-to-all                                      | All-reduce    |
| Scale      | multi-select | Chip (4 ranks), Node (64 ranks), Rack (128 ranks), Server (256 ranks)                   | all four      |
| Y-axis     | select       | Bus bandwidth (GB/s), Algorithm bandwidth (GB/s), Latency (µs)                          | Bus bandwidth |
| Generation | multi-select | Trainium3, Trainium3n                                                                   | Trainium3     |
| Also show  | multi-select | SBUF buffers, Cross-rack paths, and for all-to-all One rank per node; may be left empty | none          |

- A selection draws the sweeps of the chosen collective whose generation and scale are checked. A sweep that is not a scale's main line (SBUF buffers, a cross-rack path, one rank per node) is drawn only when its "Also show" options are all checked; all-to-all over EFA with one rank per node needs both "Cross-rack paths" and "One rank per node". The variants are off by default because the default graph is the scaling comparison of four lines: with them it has eight lines for all-reduce (twelve with both generations), the open markers of the SBUF lines pile up on the main lines below 1 MiB, and the cross-rack NeuronLink line runs along the rack and server lines up to about 64 MiB.
- Colour is the configuration and is the same in every state: one palette slot for each of chip, node, rack and server and one each for cross-rack NeuronLink and cross-rack EFA (six of the eight slots). The line pattern is the generation: Trainium3 solid, Trainium3n dashed. An SBUF run or a run with one rank per node is dotted with open markers in the colour of its scale.
- The bandwidth axes are linear, because the comparison is between plateaus and peaks. The latency axis is logarithmic, because the times run from under 4 µs to 0.19 s. The lines join measured points with straight segments.
- A legend entry reads `<name>: <peak bus bandwidth> GB/s @ <size>` (three significant digits), or the lowest time and its size for latency. With both generations checked each name starts with its generation. A click on an entry hides its series.
- The title names what is drawn: the metric, the generations and scales that have a line, and the readable build name. The qualifier line holds the instance type, package versions, the benchmark setup and the run dates of the drawn runs.
- A tooltip gives the three measured values with units, the algorithm, the ranks and their grouping, the buffer location, the iteration counts, the Trainium3n to Trainium3 ratio where both generations measured the point, the link between the nodes, the EFA transmit of the sweep, the run date and the source file. On the last point of a sweep that stopped early it names the larger sizes that left no result.
- A sweep without a result has no line and no legend entry. The notes under the graph say in one sentence which sweeps of the selection are not drawn and why: "failed at all N sizes" or "not run". When a selection has no line at all (Trainium3n at chip scale alone), the card says so instead of drawing an empty graph.
- Earlier figures as states: one chip, HBM against SBUF (Scale: Chip only; Also show: SBUF buffers); scaling by scale (the default); two nodes by link type (Scale: Rack only; Also show: Cross-rack paths); Trainium3 against Trainium3n (Generation: both).

## View/API coverage

`GET /api/v1/views/ubenchx?hardware=trainium3&test=collectives` returns the whole result in one response: the four charts with every series and column, the tables `runs`, `sizes-without-result`, `replaced-points` and `source-files`, and `extras` (`scales`, `software`).

| Page control        | In the API                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Collective          | `charts[].id`                                                                                    |
| Scale               | series dimension `scale`                                                                         |
| Y-axis              | row columns `bus_bandwidth_gbps`, `algorithm_bandwidth_gbps`, `time_us`                          |
| Generation          | series dimension `generation`                                                                    |
| Also show           | series dimensions `buffer`, `configuration` (`2n_cable`, `2n_efa`) and `replica_groups`          |
| Legend peaks        | row flags `peak_bus_bandwidth` and `lowest_time`                                                 |
| Runs without a line | table `runs` (`status`, `sizes_passed`, `sizes_without_result`) and table `sizes-without-result` |

All five controls, the legend toggles and zoom are presentation-only: they choose charts, series and a column of that one response. `collectives/view-model.ts` holds the selection logic as pure functions over the result module, and the Cypress suite compares every drawn point with the API's rows in each state it visits.

## Not included

- Six other one-chip placements (LNC=1 with 2, 4 and 8 ranks, same-stack and cross-stack pairs, LNC=2 with 2 ranks) and a tuning sweep of the RDH channel buffer, which are in the upstream files.
- The runs with the Neuron SDK 2.33 image, which the pre-release runs supersede.
- Replica groups of one rank per chip (`RG=chip`), which upstream's README describes for all-to-all; the six result files above hold no such rows.
- Any Trainium3n run on one chip, across racks or with one rank per node: none exists in the public files.

## Differences from the article and the published figures

- The text of the article section on one chip appears to describe a newer run than the public files: it has the HBM plateau held to 4 GiB, all-gather moving to RDH at 4 MiB, all-reduce and reduce-scatter on Mesh at every size, and SBUF reduce-scatter and all-to-all up to 24 MiB. In the public files all-gather moves to RDH at 1 MiB and to Ring at 4 GiB, all-reduce moves to RDH at 128 MiB and to Ring at 384 MiB, reduce-scatter moves to Ring at 384 MiB, and SBUF reduce-scatter and all-to-all end at 16 MiB. The page shows the public files and says so in a note whenever the chip scale is drawn.
- The published cross-node figure draws its one-chip line from file 0 alone, so it has 30 sizes where this page has 32 and prints an all-to-all peak of 293 GB/s where this page has 294 GB/s. The page uses the three-file reduction of the intra-chip figure so that one chip is the same line in every state.
- The article gives 8 GB/s as the all-to-all maximum over EFA; the public data peak at 7.23 GB/s at 4 MiB.
- The published figures have one panel per collective and separate figures for scaling, link types and the two generations. The page puts them on one graph behind the controls above.
- The one-node SBUF runs of both generations are in the public files but in none of the published figures; the page offers them with "SBUF buffers".
