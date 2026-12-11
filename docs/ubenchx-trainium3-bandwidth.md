# Trainium3 copy-bandwidth evidence

`/ubx/mem-bw` and its `/zh` sibling plot two AWS Trainium3 series beside the GPU and Huawei curves:

| Key                         | Measured unit                                                               | MBU reference |
| --------------------------- | --------------------------------------------------------------------------- | ------------- |
| `Trainium3`                 | Full chip: four LNC=2 logical cores (all eight NeuronCores) copying at once | 4,900 GB/s    |
| `Trainium3 (one HBM stack)` | One LNC=2 logical core: the two NeuronCores that share one HBM stack        | 1,225 GB/s    |

The reference is AWS's 4.9 TB/s per chip, and a quarter of it for one of the four HBM stacks. Neither series changes the GPU specification catalog or inference-data normalization.

## Source

`trainium3-bandwidth.json` is a subset of `ubenchX/trn3_core_membw/results/mem-bw.json` in [InferenceX](https://github.com/SemiAnalysisAI/InferenceX). Its `source` block pins the upstream commit and the SHA-256 of that file. The two series are the ones the upstream reducer marks for the site (its `gpus` array): 390 full-chip points from 32 B to 16 GiB and 431 one-stack points from 8 B to 8 GiB, 16 sizes per octave. Each row is copied without rounding as `[bytes, timeMs, bandwidthGbps, bandwidthP10Gbps, bandwidthP90Gbps, observations, bytesCapturedFraction]`. `sizeLabel` and `mbuPercent` are not copied; `transformUbenchxRun` derives them, as it does for every other device.

Upstream keeps more than the page shows: the same two series on a slower-bin chip, a one-NeuronCore series, kernel variants and the per-chip survey. Only the summary in `chipVariation` is carried over (see below).

## Protocol

The kernel is an NKI `dma_copy` from HBM to HBM with static descriptors on float32 data. `timeMs` is the on-device execution time of the whole compiled kernel from the `neuron-explorer` profiler: the median of 14 profiled executions per size on the full chip, and of 6 or 18 on one stack. Bandwidth is `2 * bytes / time`. On the full chip each logical core copies a quarter of the bytes, the time is the slowest core's, and a size is kept only when the four runs overlapped.

The GPU series are timed from the host with `triton.testing.do_bench`, so latency-bound sizes (below about 1 MiB) are not like for like. The page says so above the methodology fold, labels Trainium3 tooltip times "On-device time", and `metadata.protocol` is `nki-dma-copy-static-device-time`.

`bytesCapturedFraction` is the share of the copied bytes that the profile's DMA packets recorded as read and as written. It is at least 0.9995 on every row. Copied values are not compared with a reference.

## Chip speed bins

Chips fall into two speed bins about 8% apart. A survey of 48 chips on three nodes (one 1 GiB copy per HBM stack) puts 17 in the faster bin (1,068 to 1,073 GB/s per stack) and 31 in the slower one (973 to 988 GB/s). Both plotted series come from chip 0 of node 3, a faster-bin chip, so the page states the slower-bin plateau in an always-visible note: 3,947 GB/s (81% MBU) for a full chip against 4,284 GB/s (87%) on the plotted one. The plateau is the median bandwidth over sizes of 1 GiB and above. The note's numbers are computed from `chipVariation`, not typed into the copy.

## Presentation

Series with more than 64 points draw small markers without an outline, underneath the other series, so 16 points per octave do not cover their neighbours; this changes no data. Each one-stack size is a separate kernel load, and below about 16 MiB those points scatter by up to about 15% around the trend. They are plotted as measured. Size labels between powers of two keep three significant digits (`4.56 MiB`), which leaves every existing label unchanged. Trainium keys take the shared AWS orange family through `getVendor`.

## View/API coverage

- The bandwidth/MBU/latency selector and the legend toggles are presentation-only.
- `test=mem-bw&gpu=Trainium3` or `gpu=Trainium3 (one HBM stack)` returns one series; `gpu=all` returns them after `Huawei 950PR`. Keys match case-insensitively.
- `test=all&gpu=<Trainium3 key>` leaves `smL2Distance`, `coreMemoryProfiles` and `tpcSkyline` empty; those tests reject the key when requested alone.
- Rows keep `observations`, `bandwidthP10Gbps`, `bandwidthP90Gbps` and `bytesCapturedFraction`. `metadata` keeps the Neuron stack versions, `unit`, `chipIndex`, `node`, `kernel`, `sourceSeries`, `sourceSha256`, `plateauGbps`, `method`, `comparability` and `chipVariation`.
- The dashboard and API share `transformUbenchxRun`; the route test checks every row against the data file.
- No inference or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

The other Trainium3 microbenchmarks in `ubenchX/` (DMA, PSUM and activation throughput, TensorE matmul, core and chip collectives, core memory-access profiles) have no matching dashboard view yet.
