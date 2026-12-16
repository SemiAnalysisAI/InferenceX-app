# Trainium3 copy-bandwidth evidence

`/ubx/mem-bw` and its `/zh` sibling plot two Amazon Trainium3 series beside the GPU and Huawei curves:

| Key                        | Measured unit                                                               | MBU reference |
| -------------------------- | --------------------------------------------------------------------------- | ------------- |
| `Trainium3 (1 chip)`       | Full chip: four LNC=2 logical cores (all eight NeuronCores) copying at once | 4,900 GB/s    |
| `Trainium3 (1 NeuronCore)` | One physical NeuronCore at LNC=1, copying within its HBM stack              | 1,225 GB/s    |

The reference is Amazon's 4.9 TB/s per chip. A chip has four HBM stacks and two NeuronCores share each one, so one NeuronCore is normalized by its stack's quarter of the chip figure. Neither series changes the GPU specification catalog or inference-data normalization.

The keys live in `trainium3-keys.ts`, which the data module and the API reference both import. The Chinese API description interpolates them instead of spelling them out, because a key is an identifier and the mechanical Chinese-copy guard flags a bare `chip`.

## Source

`trainium3-bandwidth.json` is a subset of `ubenchX/trn3_core_membw/results/mem-bw.json` in [InferenceX](https://github.com/SemiAnalysisAI/InferenceX). Its `source` block pins the upstream commit and the SHA-256 of that file. `Trainium3 (1 chip)` is the upstream `gpus` series `Trainium3 (full chip)`: 390 points from 32 B to 16 GiB. `Trainium3 (1 NeuronCore)` is the upstream `otherSeries` series `Trainium3 (one NeuronCore)`: 431 points from 8 B to 8 GiB. Both have 16 sizes per octave, and `metadata.sourceSeries` keeps the upstream name. Each row is copied without rounding as `[bytes, timeMs, bandwidthGbps, bandwidthP10Gbps, bandwidthP90Gbps, observations, bytesCapturedFraction]`. `sizeLabel` and `mbuPercent` are not copied; `transformUbenchxRun` derives them, as it does for every other device.

Upstream keeps more than the page shows: an LNC=2 logical-core series (the two NeuronCores of one HBM stack together), every series again on a slower-bin chip, kernel variants and the per-chip survey. Only the summary in `chipVariation` is carried over (see below).

## Protocol

The kernel is an NKI `dma_copy` from HBM to HBM with static descriptors on float32 data. `timeMs` is the on-device execution time of the whole compiled kernel from the `neuron-explorer` profiler: the median of 14 profiled executions per size on the full chip, and of 6 or 18 on one NeuronCore. Bandwidth is `2 * bytes / time`. On the full chip each logical core copies a quarter of the bytes, the time is the slowest core's, and a size is kept only when the four runs overlapped. The one-NeuronCore kernel (`copy_h2h_static`) runs on one core of the chip at LNC=1.

One NeuronCore alone reaches a plateau of 1,064 GB/s (87% of its stack's 1,225 GB/s), and the full chip's 4,284 GB/s is 4.03 times that. The upstream LNC=2 series, both NeuronCores of one stack, plateaus at 1,079 GB/s, 1.4% above one NeuronCore alone, which is why the page plots one NeuronCore and one chip and leaves the stack series out.

The GPU series are timed from the host with `triton.testing.do_bench`, so latency-bound sizes (below about 1 MiB) are not like for like. The page says so above the methodology fold, labels Trainium3 tooltip times "On-device time", and `metadata.protocol` is `nki-dma-copy-static-device-time`.

`bytesCapturedFraction` is the share of the copied bytes that the profile's DMA packets recorded as read and as written. It is 1 on every row of both series. Copied values are not compared with a reference.

## Chip speed bins

Chips fall into two speed bins about 8% apart. A survey of 48 chips on three nodes (one 1 GiB copy by one NeuronCore on each HBM stack) puts 17 in the faster bin (1,068 to 1,073 GB/s per NeuronCore) and 31 in the slower one (973 to 988 GB/s). Both plotted series come from chip 0 of node 3, a faster-bin chip, so the page states the slower-bin plateau under the collapsed Methodology section: 3,947 GB/s (81% MBU) for a full chip against 4,284 GB/s (87%) on the plotted one. `chipVariation.slowBinPlateauGbps` also carries the one-NeuronCore plateau of that slower-bin chip, 973 GB/s against 1,064 GB/s. The plateau is the median bandwidth over sizes of 1 GiB and above. The note's numbers are computed from `chipVariation`, not typed into the copy.

## Presentation

Series with more than 64 points draw small markers without an outline, underneath the other series, so 16 points per octave do not cover their neighbours; this changes no data. Each one-NeuronCore size is a separate kernel load, and below about 16 MiB those points scatter by up to about 15% around the trend. They are plotted as measured. Size labels between powers of two keep three significant digits (`4.56 MiB`), which leaves every existing label unchanged. Trainium keys take the shared orange palette through `getVendor`. The legend's High Contrast switch gives every device the dashboard's high-contrast colour (`generateHighContrastColors`) on its line, markers, swatch and hover card; the choice is the `u_hc=1` URL parameter.

The device table under the chart has four columns, Device, Hardware, Driver and Runtime, and one row per device (`deviceSpecs`). The two Trainium3 series ran on the same chip, driver and runtime, so they share one `Trainium3` row; if those ever differ, each series keeps its own row. The PyTorch version, the container and the peak bandwidth are not on the page: they are in the API's `metadata` and `peakBandwidthGbps`.

## View/API coverage

- The bandwidth/MBU/latency selector and the legend toggles are presentation-only.
- The device table is presentation-only: it shows a subset of each run's `metadata`, and the API keeps a `gpus` entry for each Trainium3 series.
- `test=mem-bw&gpu=Trainium3 (1 chip)` or `gpu=Trainium3 (1 NeuronCore)` returns one series; `gpu=all` returns them after `Huawei 950PR`. Keys match case-insensitively, and the bare `Trainium3` is not a key.
- `test=all&gpu=<Trainium3 key>` leaves `smL2Distance`, `coreMemoryProfiles` and `tpcSkyline` empty; those tests reject the key when requested alone.
- Rows keep `observations`, `bandwidthP10Gbps`, `bandwidthP90Gbps` and `bytesCapturedFraction`. `metadata` keeps the Neuron stack versions, `unit` (`chip` or `core`), `chipIndex`, `node`, `kernel`, `sourceSeries`, `sourceSha256`, `plateauGbps`, `method`, `comparability` and `chipVariation`.
- The dashboard and API share `transformUbenchxRun`; the route test checks every row against the data file.
- No inference or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

The other Trainium3 microbenchmarks in `ubenchX/` are not on this chart. They have their own views under `/ubx/trainium3`; see [Trainium3 microbenchmark set](./ubenchx-trainium3.md).
