# Trainium3 intra-chip collectives

`/ubx/trainium3/intra-chip-collectives` and its `/zh` sibling plot the bus bandwidth of four collectives (all-gather, all-reduce, reduce-scatter, all-to-all) across the four logical NeuronCores of one AWS Trainium3, with the buffers in HBM and in SBUF. It is the second figure of the article section "Intra-Chip LNC Collective Communication", published upstream as `trn3_48xlarge_rev2_2026-11-19_prerelease_cc_lnc2_r4.png`.

Everything on the page is measured. There is no specification or model line for this benchmark.

## Source

Three result files of [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) at commit `4998be6aaa5d45258471178082ee7935ceb4fa60`, all under `ubenchX/trn3_intrachip_cc/results/`. The order matters: a later file replaces an earlier one at the same collective, memory and size.

| #   | File                                                                 | sha256                                                             | Rows at `lnc2_r4` | Holds                                                               |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------- |
| 0   | `trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv`          | `0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860` | 163               | The sweeps: HBM 8 B to 4 GiB, SBUF 512 B to 8 MiB, in doublings     |
| 1   | `trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv`      | `d50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e` | 40                | Extension runs: HBM 384 MiB to 4 GiB, SBUF 2 to 24 MiB              |
| 2   | `trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv` | `3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e` | 18                | SBUF all-to-all, run a day later on another node of the UltraServer |

`packages/app/scripts/ubenchx-trainium3/intra_chip_collectives.py` checks the clone's commit and each file's sha256 before it writes `data.json`. The result module adds the file name of every point (`source_file`) from its `source_index`.

The software is the pre-release Neuron build of 2026-11-18 (`ubenchX/trn3_internode_cc/README.md:99-100`): driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0. The page calls it "pre-release build, Neuron runtime 2.35+", the name in the title of the published figure, and gives the package versions in the chart's qualifier line. The runs with the Neuron SDK 2.33 image (`*_2026-11-11_*`, `*_2026-11-13_*`, `*_2026-11-14_*`) are superseded and are neither shown nor compared.

## Protocol

`nccom-test -r 4 -d bf16 -n 50 -w 10 --show-algorithm` runs each collective across 4 ranks on one chip of a trn3.48xlarge (revision-v2 silicon, one node of a 4-node UltraServer) at LNC=2: `NEURON_LOGICAL_NC_CONFIG=2` with four consecutive visible cores, so each rank is a logical core made of two physical NeuronCores and the four ranks cover the chip (`run_placement.sh:25-38`, `run_ext.sh:20-23`). This is the upstream placement `lnc2_r4`.

- Buffers are in HBM, or in SBUF with `--sb2sb`. SBUF tensors are `[F, 128]` bf16 and the sweep grows `F`; SBUF reduce-scatter splits along partitions (`--cc-dim 1`), the other three use `--cc-dim 0` (`run_placement.sh:54-59`).
- `time_us` is the average time of one collective over the 50 timed iterations that follow 10 warm-up iterations, as `nccom-test` reports it (`time:avg(us)`). It is not a profiler time, and the files carry no minimum, maximum or percentile.
- `algorithm_bandwidth_gbps` is the size divided by that time. `bus_bandwidth_gbps` is `nccom-test`'s bus bandwidth: the algorithm bandwidth times `(n-1)/n` for all-gather, reduce-scatter and all-to-all and `2(n-1)/n` for all-reduce (`parse.py:7-9`), which is 0.75 and 1.5 at 4 ranks. GB is 10^9 bytes.
- `size_bytes` follows `nccom-test` (`parse.py:5-6`): output bytes for all-gather, input bytes for reduce-scatter, buffer bytes per rank for all-reduce and all-to-all.
- `algorithm` is the algorithm the collectives library chose at that size: Mesh, RDH or Ring.
- Requested sizes: HBM `-b 8 -e 4GB -f 2` plus the extension runs, one process per size at 384, 512 and 768 MiB and one process over 1, 2 and 4 GiB (`-b 1GB -e 4GB -f 2`); SBUF `-b 512 -e 8MB -f 2` (all-gather from 2 KiB) plus one process per size at 2, 6, 8, 12, 16 and 24 MiB (`run_placement.sh:48-66`, `run_ext.sh:31-45`).

The runs request timing only. Nothing checks the transferred data.

## Reduction

The generator repeats `ubenchX/trn3_intrachip_cc/plot.py` with plain CSV parsing:

1. Read the three files in the order above and concatenate their rows (`plot.py:42`).
2. Keep `placement == "lnc2_r4"`: 163 + 40 + 18 = 221 rows (`plot.py:30`, `plot.py:43`).
3. Keep the last row per (op, buffer, bytes) (`plot.py:43`). File 1 replaces 22 rows of file 0: HBM 512 MiB, 1, 2 and 4 GiB for each collective, and SBUF 2 and 8 MiB for all-gather, all-reduce and reduce-scatter. 199 rows remain. The replaced values are kept in the table `replaced-points`; the two measurements of a size differ by at most 0.30% (all-reduce in SBUF at 8 MiB, 217.12 against 217.76 GB/s).
4. Group into eight series by collective and memory, sorted by size (`plot.py:28`, `plot.py:31`, `plot.py:50-51`).
5. Copy `bytes`, `busbw_GBps`, `algbw_GBps`, `time_us` and `algorithm` unchanged (`plot.py:54`). One CSV row is one `nccom-test` result line, so nothing is averaged or recomputed. The generator only checks that the bus factor is 0.75 or 1.5 on every row and that the algorithm bandwidth equals size over time within the rounding of `time_us`.
6. Per series, record the peak and the first point on Ring, the two labels the published figure prints (`plot.py:65-72`), in the table `series-summary`, and the consecutive sizes on one algorithm in `algorithm-ranges`.
7. Compare the sizes the run scripts request with the sizes that have a row. A failed size has no row in the CSVs (`parse.py:43-44`). Three requested sizes have none, all at 24 MiB in SBUF (`run_ext.sh:38`): all-reduce, reduce-scatter and all-to-all. They are listed in `sizes-without-result` and stay missing.

| Series               | Points | Sizes           | Algorithm by size                                               | Peak bus bandwidth  |
| -------------------- | ------ | --------------- | --------------------------------------------------------------- | ------------------- |
| all-gather, HBM      | 32     | 8 B to 4 GiB    | Mesh to 512 KiB, RDH 1 MiB to 2 GiB, Ring at 4 GiB (321 GB/s)   | 423 GB/s at 512 MiB |
| all-gather, SBUF     | 17     | 2 KiB to 24 MiB | Mesh                                                            | 261 GB/s at 24 MiB  |
| all-reduce, HBM      | 32     | 8 B to 4 GiB    | Mesh to 64 MiB, RDH at 128 and 256 MiB, Ring from 384 MiB (319) | 505 GB/s at 64 MiB  |
| all-reduce, SBUF     | 18     | 512 B to 16 MiB | Mesh                                                            | 222 GB/s at 6 MiB   |
| reduce-scatter, HBM  | 32     | 8 B to 4 GiB    | Mesh to 256 MiB, Ring from 384 MiB (255)                        | 530 GB/s at 256 MiB |
| reduce-scatter, SBUF | 18     | 512 B to 16 MiB | Mesh                                                            | 181 GB/s at 2 MiB   |
| all-to-all, HBM      | 32     | 8 B to 4 GiB    | Mesh                                                            | 294 GB/s at 2 GiB   |
| all-to-all, SBUF     | 18     | 512 B to 16 MiB | Mesh                                                            | 277 GB/s at 16 MiB  |

These are the eleven numbers printed on the published figure, and `result.test.ts` pins them.

## Presentation

One line chart, chart id `one-chip`. The x axis is the message size on a log scale with binary labels and ticks every fourth doubling (16 B to 4 GiB); a phone-width plot shows every other tick. The y axis is linear for bus bandwidth and logarithmic for latency. Lines join measured points with straight segments; nothing is interpolated or smoothed.

- Colour follows the collective, one palette slot each (all-gather 0, all-reduce 1, reduce-scatter 2, all-to-all 3), in every state. The memory is the dash pattern: HBM solid, SBUF dashed. The legend shows line swatches.
- Legend entries read `<name>: <peak bus bandwidth> GB/s @ <size>`, taken from `series-summary`. With one collective selected its name is in the title and the entries are `HBM: ...` and `SBUF: ...`, as in the panels of the published figure. With latency on the y axis the entries are the names alone, because the peak is a bus bandwidth. A series without any result would get no entry; every series here has results.
- The title names what is plotted and the build ("pre-release build, Neuron runtime 2.35+"); the qualifier gives the instance, `nccom-test` settings, the four package versions and the dates.
- Tooltip: size, collective, memory, bus bandwidth, average time, algorithm bandwidth, algorithm, what the size counts for that collective, the number of timed iterations and the source file. The last point of each SBUF series also says why the line ends there: the run script requests 24 MiB as well and it left no result, or, for all-gather, 24 MiB is the largest size the script requests.
- No point is flagged and no reference line is drawn. The algorithm is in the tooltip, not in the marker shape as upstream; see the notes below the chart for where it changes.
- Notes under the chart: what the plotted number is and that this is one placement on one chip; that steps in the HBM lines are algorithm changes and where and why SBUF lines end; and the difference from the article's text.

## View/API coverage

| Control                   | Options                                                             | Kind              |
| ------------------------- | ------------------------------------------------------------------- | ----------------- |
| Collective                | All collectives, All-gather, All-reduce, Reduce-scatter, All-to-all | presentation-only |
| Y-axis                    | Bus bandwidth (GB/s), Latency (µs)                                  | presentation-only |
| Legend toggles, zoom, CSV |                                                                     | presentation-only |

The result (`INTRA_CHIP_COLLECTIVES_RESULT`) always carries all eight series with every column, so both selectors only choose which series and which column are drawn. It holds:

- chart `one-chip`: x `size_bytes` (B, log); metrics `bus_bandwidth_gbps` (GB/s), `algorithm_bandwidth_gbps` (GB/s), `time_us` (µs); dimensions `collective` and `memory`; further row columns `algorithm`, `timed_iterations`, `source_index` and the derived `source_file`; no references.
- table `series-summary`: per series its point count, smallest and largest size, peak bus bandwidth with its size and algorithm, and the first Ring point.
- table `algorithm-ranges`: per series the consecutive sizes on one algorithm.
- table `sizes-without-result`: the three requested SBUF sizes that have no row.
- table `replaced-points`: the 22 values a later file replaced, with both source indices.

The algorithm bandwidth, the tables `algorithm-ranges` and `replaced-points` are not drawn as series; the algorithm bandwidth is in the tooltip and the CSV export. No inference data or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

- The six other placements in the same files (LNC=1 with 2, 4 and 8 ranks, same-stack and cross-stack pairs, LNC=2 with 2 ranks). The article prints only `lnc2_r4`.
- The RDH channel-buffer sweep (`*_prerelease_intrachip_cc_rdh.csv`), made with `NEURON_RT_DBG_INTRA_RDH_CHANNEL_BUFFER_SIZE`. It is not an input of the published figure, and its rows share keys with the plain runs.
- The Neuron SDK 2.33 runs, and any before/after comparison with them.
- The `cycles` column, which upstream derives as `time_us` x 1,200 (`parse.py:48`).
- A size between 16 and 24 MiB in SBUF. None is published, so the largest SBUF size of all-reduce, reduce-scatter and all-to-all is only bracketed.
- SBUF capacity. No file of this benchmark states it.

## Differences from the article

The page plots the public files. Four statements of the article's prose are not what these files show:

| #   | Article text                                                         | Public files (`lnc2_r4`, pre-release build)                                                                                                                                                            |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | HBM bandwidth plateaus at about 256 MiB and is held to 4 GiB         | Only all-to-all holds (289 to 294 GB/s from 64 MiB to 4 GiB). All-reduce and reduce-scatter fall at 384 MiB, to 319 and 255 GB/s (63% and 48% of their peaks); all-gather falls at 4 GiB, to 321 GB/s. |
| 2   | All-gather uses Mesh up to 2 MiB and RDH from 4 MiB                  | Mesh up to 512 KiB, RDH from 1 MiB to 2 GiB, Ring at 4 GiB.                                                                                                                                            |
| 3   | All-reduce, reduce-scatter and all-to-all stay on Mesh at every size | True for all-to-all. All-reduce is on RDH at 128 and 256 MiB and on Ring from 384 MiB; reduce-scatter is on Ring from 384 MiB.                                                                         |
| 4   | SBUF-to-SBUF runs up to 24 MiB for reduce-scatter and all-to-all     | Both end at 16 MiB. 24 MiB is requested by `run_ext.sh:38` and has no row.                                                                                                                             |

The four statements are consistent with one another and with a later run on a newer build, but no public result file contains such a run, so the page cannot show it. The always-visible note says that the article's text appears to describe a newer run and names what the files show instead. The statements that the files do support (SBUF all-gather up to 24 MiB, SBUF all-reduce up to 16 MiB) need no note. The eleven numbers printed on the published figure all reproduce from these files.
