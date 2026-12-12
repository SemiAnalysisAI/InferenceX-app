# Trainium3 intra-LNC communication

`/ubx/trainium3/intra-lnc-communication` and its `/zh` sibling show how fast the two physical NeuronCores of one AWS Trainium3 logical NeuronCore (LNC=2) exchange a message. The view redraws the five intra-LNC figures of the Trainium3 article as states of one interactive line chart. The read-only API returns the same result as `hardware=trainium3&test=intra-lnc-communication`.

The view is not in the Microbenchmark menu (`unlisted` in `tests.ts`). Its `sendrecv` series over the standard DMA is drawn on the Collectives view as the intra-LNC world size of all-gather, and the note under that graph links here for the other kernels. The page, its `/zh` sibling and the API test are unchanged, and on this page the selector still names the view.

## Source

All data come from `ubenchX/trn3_lnc_comm/` in [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) at commit `4998be6aaa5d45258471178082ee7935ceb4fa60`. The raw run directories are not tracked upstream, so the CSVs written by `parse.py` are the lowest level available.

| File under `results/`                                  | SHA-256                                                            | Rows | Charts                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------ | ---: | --------------------------------------------------------- |
| `trn3_48xlarge_rev2_2026-11-11_lnc2_comm.csv`          | `5f4d93eca6f81e6e214fb327ab504f205486ea3d763c937b713a2b043672989a` |  366 | `sendrecv`, `all-reduce`, `shared-hbm`, `partition-bytes` |
| `trn3_48xlarge_rev2_2026-11-11_lnc2_comm_8_14MiB.csv`  | `31572155f8b0185af08fea54426e9975f8a88ef737271420afd348d1653c0141` |   78 | `sendrecv`, `all-reduce`, `shared-hbm`                    |
| `trn3_48xlarge_rev2_2026-11-12_lnc2_tile_shape.csv`    | `51bd7fa2e983e23484aad971185d069bc09e7e1d32be05007e77d9c763e9bfbc` |   84 | `tile-shape`, `partition-bytes`                           |
| `trn3_48xlarge_rev2_2026-11-12_lnc2_tile_shape_r1.csv` | `9cf83729130f8074da8088a2884c5f668cb82882850467d5d572d477a9d3e728` |   54 | `tile-shape`                                              |
| `trn3_48xlarge_rev2_2026-11-12_lnc2_fine128.csv`       | `f837cb847acf97c32ac8f68848ce898558f6fdecfa967c79247ada96f58c8fb5` |   60 | `partition-bytes`                                         |

`packages/app/scripts/ubenchx-trainium3/intra_lnc_communication.py` regenerates `data.json`:

```bash
python3 packages/app/scripts/ubenchx-trainium3/intra_lnc_communication.py /path/to/InferenceX
bun run fmt:fix
```

It refuses to run unless the clone is at the commit above and every CSV has the SHA-256 above. It also checks the SHA-256 of the eight upstream scripts whose lines its comments cite (`kernels.py`, `run_point.py`, `sweep.sh`, `parse.py`, `plot.py`, `plot_shape.py`, `plot_fine128.py`, `check_sim.py`), and it checks every row: 64 operations, a tile that holds exactly the message, and a cycles-to-nanoseconds ratio of 1.2. The output is byte-identical between runs.

## Protocol

At LNC=2 the two physical NeuronCores that share an HBM stack are presented as one logical NeuronCore and run one NKI kernel; each core is a rank and the other core is its peer. Each rank loads a tile of `P` partitions by `F` elements into SBUF and issues 64 identical operations back to back inside `nl.no_reorder()`. The message is the bytes of that tile. `P` is 128 unless the chart varies it, and the data type is bf16, with fp32 also measured for the two all-reduce kernels up to 4 MiB.

Six kernels are measured:

| Method key    | Operation                                                                                                                                          |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sr_dma`      | `nisa.sendrecv` over the standard DMA                                                                                                              |
| `sr_gpsimd`   | `nisa.sendrecv` over GpSimd's internal DMA (`dma_engine=gpsimd_dma`)                                                                               |
| `sr_add`      | 2-rank all-reduce: `nisa.sendrecv`, then a VectorE `nisa.tensor_tensor` add                                                                        |
| `src_add`     | 2-rank all-reduce: `nisa.sendrecv_compute`, which adds in the DMA engine                                                                           |
| `shm_barrier` | 2-rank all-gather: copy the tile into the rank's half of an `nl.shared_hbm` tensor, wait at `nisa.core_barrier`, copy the peer's half back to SBUF |
| `local_copy`  | The same two copies into private HBM, with no barrier and no peer                                                                                  |

Each point is one run on one chip of a trn3.48xlarge with revision-v2 silicon, at logical core `4 x chip`, on chips 0 to 9. The node is not recorded. The runs are dated 2026-11-11 (message-size sweeps) and 2026-11-12 (tile-shape and 128-partition sweeps). The software is the `trn3-ubench` image built from the `torch-neuronx:2.14.0-neuronx-py314-sdk2.33.0` container (Neuron SDK 2.33) with NKI 0.7. The exact driver, runtime and compiler builds are not recorded with these results.

Time comes from the `neuron-explorer` profile on the device, not from the host. Of 12 executions the 4th, 8th and 12th are profiled. The runs pass `--ignore-exec-errors` and do not compare outputs; results were checked only in NKI's CPU simulator, at 32 KiB.

## Reduction

A CSV row is one profiled execution on one physical core. Upstream `parse.py` has already reduced the trace to these columns:

- An operation runs from the start of its first DMA packet to the end of its last. For `sr_add` it runs to the end of the add. `sr_gpsimd` makes no DMA packets, so its window is the GpSimd instruction.
- The first 8 of the 64 operations are discarded.
- `xfer_ns` is the median operation window. `op_ns` is the median interval between consecutive operation ends, which is the published op latency. It includes the cross-core synchronization before each transfer.
- `op_cycles` and `xfer_cycles` are those times multiplied by the NeuronCore clock in the trace metadata, 1.2 GHz.
- `bw_GBps` is the message bytes divided by `op_ns`: the bytes one core receives per operation, one direction, with 1 GB = 10^9 bytes.

The generator groups the rows as the upstream plot scripts do and takes medians the way pandas does (the mean of the two middle values for an even count). The median bandwidth is the median of `bw_GBps`, not the bytes divided by the median latency.

| Chart             | Upstream figure script | Files pooled                    | Group                                                                               | Points |
| ----------------- | ---------------------- | ------------------------------- | ----------------------------------------------------------------------------------- | -----: |
| `sendrecv`        | `plot.py`              | `comm`, `comm_8_14MiB`          | kernel, data type, message bytes                                                    |     16 |
| `all-reduce`      | `plot.py`              | `comm`, `comm_8_14MiB`          | kernel, data type, message bytes                                                    |     36 |
| `shared-hbm`      | `plot.py`              | `comm`, `comm_8_14MiB`          | kernel, data type, message bytes                                                    |     22 |
| `tile-shape`      | `plot_shape.py`        | `tile_shape`, `tile_shape_r1`   | kernel, message bytes, partitions                                                   |     23 |
| `partition-bytes` | `plot_fine128.py`      | `fine128`, `comm`, `tile_shape` | bytes per partition (local copy, bf16, 128 partitions, at most 256 B per partition) |     13 |

Every point is the median of 6 observations (2 physical cores by 3 profiled executions), except three points of `partition-bytes` (4, 16 and 64 B per partition) that pool two runs on two chips and have 12. Each chart pools the files its article figure used, so one configuration can read slightly differently in different charts: the local copy of 512 B at 128 partitions is 9,491 cycles in `shared-hbm`, 9,637 in `tile-shape` and 9,592 in `partition-bytes`.

Each row carries `message_bytes`, `partitions`, `elements_per_partition`, `partition_bytes`, `latency_cycles` with its minimum and maximum, `latency_ns`, `bandwidth_gbps` with its minimum and maximum, `transfer_cycles`, `observations`, `runs`, `chips`, `dma_queue_family` and `source_files`.

`result.ts` adds the derived columns, so the page and the API read the same numbers:

| Column                                                   | Charts                     | Meaning                                                                               |
| -------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| `peak_bandwidth`                                         | all                        | True on the row with the highest bandwidth of its series                              |
| `queue_family_differs`                                   | all                        | True when the row was timed from another DMA queue family than its method's usual one |
| `main_dma_over_gpsimd_latency_ratio`                     | `sendrecv`                 | Main DMA latency divided by GpSimd DMA latency at the same size                       |
| `fused_vs_unfused_latency_pct`                           | `all-reduce`               | `sendrecv_compute` latency against `sendrecv` + add at the same size and data type    |
| `fp32_vs_bf16_latency_pct`, `other_dtype_latency_cycles` | `all-reduce`               | The other data type's latency at the same size, and the fp32 difference from bf16     |
| `shared_hbm_vs_local_copy_latency_pct`                   | `shared-hbm`, `tile-shape` | Shared-HBM latency against the local copy of the same message and tile                |
| `other_method_latency_cycles`                            | `tile-shape`               | The other method's latency for the same message and tile                              |
| `latency_over_32_byte_partition_ratio`                   | `tile-shape`               | Latency divided by the same series' latency at 32 B per partition                     |

A derived value is null where its counterpart was not measured. `extras.summary` holds the ranges the page's notes quote (for example the shared-HBM difference from 8 KiB to 128 KiB), each with its chart, series, column and the x range it covers. `extras.annotations` records the two marks the upstream figures draw: the 16 to 32 B band of the tile-shape figure and the 32 B grid of the 128-partition figure. They are annotations, not measurements.

## Presentation

One chart card with two selectors in the hub's "Chart config" panel.

**Comparison** picks one of the five article figures:

| Option                               | Chart id          | x axis                      | Series drawn                                                                      |
| ------------------------------------ | ----------------- | --------------------------- | --------------------------------------------------------------------------------- |
| sendrecv: main DMA vs GpSimd DMA     | `sendrecv`        | Message size, log           | `sr_dma_bf16` (11 points), `sr_gpsimd_bf16` (5)                                   |
| All-reduce: sendrecv + add vs fused  | `all-reduce`      | Message size, log           | `sr_add_bf16` (9), `src_add_bf16` (11)                                            |
| All-gather: shared HBM vs local copy | `shared-hbm`      | Message size, log           | `shm_barrier_bf16` (11), `local_copy_bf16` (11)                                   |
| Local copy: tile shapes              | `tile-shape`      | Bytes per partition, log    | `local_copy_bf16_512` (8), `local_copy_bf16_2048` (8)                             |
| Local copy: bytes per partition      | `partition-bytes` | Bytes per partition, linear | `local_copy_bf16_p128_multiple_of_32_bytes` (5), `local_copy_bf16_p128_other` (8) |

The default is the article's first figure, sendrecv over the main DMA against GpSimd's DMA.

**Y-axis** switches between op latency in cycles (log scale, the default, as in the article figures) and bandwidth per NeuronCore in GB/s (linear scale). Both are measured columns in every chart.

Measured series that are not drawn are still in the result, the API and the CSV export, and the tooltip of their drawn twin shows them: the fp32 runs of the two all-reduce kernels (16 points) on the bf16 point of the same size, and the shared-HBM runs of seven tile shapes on the local-copy point of the same message and tile.

Colour follows the method: each of the six methods keeps one palette slot in every state. The tile-shape state draws one method at two message sizes, so the 2 KiB series uses a second, stronger step of the local-copy hue, defined for both themes in the view. The bytes-per-partition state draws one method in two classes, so "other sizes" is dashed. The upstream figure draws a single line with hollow markers for the unaligned sizes; the shared legend cannot draw hollow markers, so the view uses two series.

Points are joined by straight segments; nothing is smoothed or interpolated. The x ticks of the message-size charts follow the article: every other measured size, then 14 MiB. On narrow screens every other x tick is labelled.

The tile-shape state draws a dotted vertical line at 32 B per partition, where the slowdown ends, labelled as such and described in the note as an annotation. Its points with 2 and 4 partitions were timed from DMA queue family `qSyncSpillReload0-Q0` instead of `Q1`; they are ringed, their tooltips say so, and the note says they read higher than the points beside them.

A legend entry is the name of its series and quotes no value, on either y axis. The card title carries the build name, "Neuron SDK 2.33 build", and the qualifier carries the instance, silicon revision, LNC, data type, partitions, container and NKI versions and the run date. These runs predate the pre-release build that the collective views plot, and no later run of this family is public.

A tooltip gives the message size, the method and data type, op latency in cycles with its range, the time per operation in nanoseconds, bandwidth, the tile as partitions by elements with the bytes per partition, the transfer window, the state's comparison value, the number of observations, the chip or chips, and the source files.

Three notes are always visible: what the numbers mean, including that LNC=2 presents two physical NeuronCores as one logical NeuronCore and that cycles use the 1.2 GHz NeuronCore clock recorded in each profile; what the selected comparison shows, with measured ranges; and the caveats. The methodology fold holds the full method.

The view draws with the shared `Trn3LineChart`, whose log axis labels 1, 2 and 5 times each power of ten on a short range such as these latencies.

## View/API coverage

- `hardware=trainium3&test=intra-lnc-communication` returns all five charts with every series, including the fp32 and shared-HBM tile-shape series that the page does not draw, every measured and derived column, `extras.summary` and `extras.annotations`.
- **Comparison** is presentation-only: it picks which chart of the result is drawn. The option values are the chart ids.
- **Y-axis** is presentation-only: `latency_cycles` and `bandwidth_gbps` are both columns of every row.
- Legend toggles, zoom and pan are presentation-only.
- No control changes the returned data, and the page computes no plotted or quoted number outside `result.ts`.
- No inference data or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

- A data-type selector. The fp32 all-reduce runs are in the data and in tooltips but are not drawn as lines; their latency is within 0.9% of bf16 for `sendrecv` + add and within 2.9% for `sendrecv_compute`.
- The shared-HBM tile-shape runs as lines (seven points, in tooltips and the data).
- The upstream figures' shaded 16 to 32 B band and 32 B grid lines. The tile-shape state draws one line at 32 B; both annotations are in `extras.annotations`.
- Exact driver, runtime and compiler versions, the node, and each chip's speed bin: none is recorded with these results.
- The cause of any latency feature. The article attributes the dip near 8 KiB to HBM burst writes and the shared-HBM overhead to the core barrier; the files record latency only.
- A check of output data on hardware.

## Differences from the article

- The article gives the core barrier a latency overhead of 10 to 20%. In the public files the shared-HBM all-gather is 15.6% to 19.4% slower than the local copy only from 8 KiB to 128 KiB. It is 7.2% slower at 512 B, 60.4% slower at 2 KiB and 4.0% slower at 512 KiB, and from 2 MiB to 14 MiB it is 4.4% to 14.7% faster than the local copy. The page states the measured range in every state.
- The article says bandwidth saturates at 14 MiB at 572 GB/s. The files give 572.4 GB/s at 14 MiB, which is the largest size measured and still 1.1% above 12 MiB (566.1 GB/s), so the data do not show a plateau.
- The article gives the SBUF size as 32 MiB as the reason larger messages were not run. That size is not in the upstream files and is not stated on the page.
- The article's other statements reproduce from the files: GpSimd's DMA has 2.60 times lower latency at 512 B, the two sendrecv paths are level at 32 KiB (1.01 times), latency falls 2.71 times (512 B message) and 2.30 times (2 KiB message) between 16 B and 32 B per partition, and the 128-partition copy is fast only at multiples of 32 B.

One difference from the view's own specification, not from the article: the specification said the two series of every pair ran on different chips at each size. In the files that holds for every pair except the two sendrecv series, which share a chip at each size they have in common. The page, the dataset's `limitations` and a unit test state the files' version.
