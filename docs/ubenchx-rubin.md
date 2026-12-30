# uBenchX Rubin microbenchmark set

"Rubin SM107" is the first segment of the uBenchX benchmark-set switcher (Rubin SM107, Trainium3, Blackwell SM100, Ascend 950PR, then Cross-hardware), and uBenchX opens on it: `/ubx`, `/ubx/rubin` and their `/zh` siblings redirect to `/ubx/rubin/mma-best-k`, the first view of its menu, and the header's UBenchX link points there. Pages that name no set (the cross-hardware views) still use the cross-hardware set. It has five views, all under `/ubx/rubin` (and the same paths under `/zh`). Four are of one Vera Rubin NVL72 GPU; Power Throttling loads the four GPUs of one tray at once:

- **MMA Best per K** (`mma-best-k`): the best rate of each format at each K, over every shape.
- **SM-to-SM Latency** (`sm-l2-latency`): the SM-to-SM L2 latency heatmap, with the measured TPC skyline of the same run as its subtitle.
- **Latency Sweep** (`latency-sweep`): pointer chase latency against list size, one SM at a time.
- **MMA Shapes** (`mma-shapes`): FLOPs per cycle per SM for every `tcgen05.mma` shape, against its marketed rate, with the SOL bound where shared memory sets it.
- **Power Throttling** (`power-throttling`): tensor core TFLOP/s per GPU over the first 10 s of a sustained `tcgen05.mma` load, one line per element format, on a log time axis with 0.1 s at its middle.

The heatmap covers the 212 SMs of one Vera Rubin NVL72 GPU, ordered by die, GPC and SM id. A cell is the mean absolute difference between the latencies two SMs see on the same L2 lines, in SM clock cycles. One SM runs at a time, and before each timed load the line is cached only in the L2 of its home die. The B200 heatmap of the [Blackwell set](./ubenchx-blackwell.md) uses another method, so its values are not comparable.

- `rubin/tests.ts` lists the views, and `rubin/results.ts` serves them to the API (`hardware=rubin`).
- `rubin/sm-l2-latency/data.json` is written by `packages/app/scripts/ubenchx-rubin/sm_l2_latency.py` from `distance.csv` and `meta.json` of one GPU of a run, rounded to 0.1 cycles.
- The page reuses `SmL2Content`. `blockMeansMax` sets the blue scale from 0 to 500 and writes the mean of each die block on the cells.

## Latency sweep

One SM chases a pointer list of 4 KiB to 64 GiB and the page draws the mean latency per hop, in SM clock cycles, against the list size on a log x axis. Three series differ only in where the list is placed: in the SM's **own** locality domain, in the **other** one, or by a plain `cudaMalloc` (**default**), whose lines land half in each domain. Only the mean is drawn: p25 and p75 are in the payload, the tooltip and the CSV, but not as a band.

The levels the chart shows are L1 hit 37, L2 hit on the SM's own die 313, HBM 720 mean (683 median) for the own domain, 1123 mean (1088 median) for the other one and 921 for the default placement. A dotted mark at 715 cycles is not part of the sweep: it is the first read of a line that an SM of its home die had just read, from a test of its own over lists of 1 to 8 MiB.

Two vertical marks give the cross-die penalty at one list size, as the figure's arrows do, each with the gap written beside it: **+402.3 cycles between the two HBM plateaus at 48 GiB, and +402.1 between an L2 hit on the SM's own die and the remote-L2 value at 8 MiB.** The HBM figure is the same +402 the heatmap reports as its different-die mean, measured another way.

Three marks stand on the x axis: the L1 of one SM (256 KiB), the L2 of one die (64 MiB) and both dies' L2 (128 MiB). They are the caches of the part, not boundaries this run measured, though the own curve does leave 37 cycles between 192 and 320 KiB. `cudaDevAttrL2CacheSize` reports 126 of the 128 MiB; the result keeps that as `l2AttrBytes`. The data is marked preliminary: the run had no second verifier.

- `rubin/latency-sweep/data.json` is written by `packages/app/scripts/ubenchx-rubin/latency_sweep.py` from the sweep CSVs of a run, rounded to 0.1 cycles. It keeps the stable accessor SMs of 3 GPUs, 5 repeats each, and subtracts the measured timer overhead (3.0 cycles, kept in the file so a reader can put it back).
- `mean` is the mean over the runs of each run's mean hop; `median` is the mean over the runs of each run's median hop, while p25 and p75 are the **median** over the runs of each run's quartiles. Those are different aggregations, so the median can fall outside the quartiles where the runs disagree; `result.test.ts` records this.
- The page uses `Trn3LineChart`: three line series, the remote-L2 mark as a dotted two-point series, and each cross-die mark as a two-point series at one x, so it draws as a vertical between the two values, with its gap written beside it through the chart's new `annotations` prop (text at a point of the plot, which moves with a zoom and hides with its series). `Trn3LineChart` honours `labelAnchor` on a vertical reference line, which keeps the 128 MiB label clear of the 64 MiB one an octave to its left.

## TPC skyline

The run's own SM map also gives the GPC grouping of the GPU, and the page carries it as the second half of the subtitle: `TPC skyline: 22 GPCs, 106 TPCs, TPCs per GPC die 0 [14, 12, 12, 8, 1, 1, 1, 1, 1], die 1 [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]`. The program groups SMs that share a thread-block cluster, as `gpc_query` does for the other devices, and two SMs make one TPC. A position in a list is not a physical GPC index. The groups are listed per die because no GPC spans the two dies: die 0 holds 9 of the 22 (102 SMs) and die 1 the other 13 (110 SMs).

The same grouping is a row of the cross-hardware TPC Skyline table (`/ubx/tpc-skyline`), as `VR NVL72`, beside H100 SXM, H200 SXM, B200 SXM, B300 SXM and GB200 NVL72. It is the first entry of that table with `tpcsPerGpcByDie` (the per-die lists; `tpcsPerGpc` keeps every die's groups together, largest first, as the other devices' lists are) and the first with no `sourceUrl`, because the program is not published. It is also the first whose driver, CUDA version and container differ from the others', so the Methodology fold states none of those fields once and gives each as a column of its device table.

- `RUBIN_TPCS_PER_GPC_BY_DIE` in `rubin/sm-l2-latency/result.ts` derives the lists from `data.json`; the table's literal entry in `tpc-skyline-data.ts` is checked against it in `rubin/sm-l2-latency/result.test.ts`, so the two cannot drift.

## MMA shapes

One chart, with the element format as its only control: BF16, FP8 E4M3, MXFP8, NVFP4 dense and NVFP4 sparse. x is N, the columns of D of one MMA; y is **FLOPs per cycle per SM**, which is `2 x M x N x K` over the cycles one MMA took, divided by the SMs of its cluster, so a `cta_group::2` shape is comparable with a `cta_group::1` one. Every shape the sweep ran is a line: a shape is a (`cta_group`, M, K), drawn once with A from tensor memory (solid) and once with A from shared memory (dashed), in two legend groups.

Each format carries two kinds of reference line:

- **ISA peak**, one per K of that format: `512 x K` FLOPs per SM and cycle.
- **The marketed line**: the format's marketed tensor-core rate per SM and cycle, `512 x` its largest K: 8,192 BF16, 32,768 FP8 and MXFP8, 65,536 dense NVFP4, 98,304 sparse NVFP4. It is the ISA peak of that K, so it replaces that peak line.

**What the chart shows.** The best shape of each format sits within 0.2% of its marketed line: BF16 8,182.7 of 8,192, FP8 32,730.1 and MXFP8 32,727.9 of 32,768, dense NVFP4 65,452.7 of 65,536, sparse NVFP4 98,109.9 of 98,304. The shapes are not the limit.

**SOL bound.** A dotted line, in the colour of its shape, draws the speed-of-light bound of the model in the SemiAnalysis article [Dissecting NVIDIA Blackwell tensor cores](https://newsletter.semianalysis.com/p/dissecting-nvidia-blackwell-tensor): the MMA's FLOPs over the longer of the math time (at `512 x K` per SM and cycle) and the shared-memory time. The shared-memory time is the bytes the SM reads for one MMA over 128 B per cycle: B always (`N / cta_group` rows of K), and A only when it comes from shared memory (`M / cta_group` rows; a sparse A stores half its logical K). Scale factors and sparse metadata are read from tensor memory and cost nothing. The line is drawn only for shapes that shared memory binds at some N measured — every A-from-SMEM shape, and sparse K 192 `cta_group::1` M 128 from TMEM — since everywhere else it is the ISA peak. `mmaSolBound` in `result.ts` computes it, and `result.test.ts` checks that none of the 1,056 points exceeds it (371 are SMEM-bound). An M 64 shape takes the cycles of an M 128 one and reaches half its bound; the bound keeps the theoretical peak, as the article's does, and the legend key says so.

- `rubin/mma-shapes/data.json` is written by `packages/app/scripts/ubenchx-rubin/mma_shapes.py` from two runs: the dense sweep (one row per configuration) and the sparse NVFP4 run. The script selects the dense rows exactly as the benchmark repository's own throughput figures do — the plain form of the instruction, tier A or Ap, 1,024 MMAs per commit — so the page and those figures draw the same measurements.
- The dense formats come from a **verified** experiment. The sparse NVFP4 rows come from a **preliminary** one: one tray, one night, no second run. Choosing that format puts `preliminary` in the subtitle.
- A sparse MMA is counted dense-equivalent, `2 x M x N x logical K`, as NVIDIA counts it: logical K 192 stores 96, costs what dense K 128 costs, and so reaches 1.5x its FLOPs per cycle. The tooltip says this whenever a sparse point is read.
- The sparse run swept four values of N (64 to 256); the dense sweep ran 16 to 32 of them. `result.test.ts` holds both shapes of that fact.
- `marketedFlopPerCycleSm` lives in `result.ts`, not in `data.json`: it is not something the runs measured.

## MMA best per K

Grouped bars, no control. One group per format (BF16, FP8, MXFP8, dense NVFP4, sparse NVFP4), one bar per K the format has, coloured by K, so the same K reads the same colour in every group. A bar is the best FLOPs per cycle per SM any shape, N and A source reached at that K. Each group carries a dashed **marketed** line: the format's tensor-core rate per SM and cycle, `512 x` its largest K (8,192 BF16, 32,768 FP8 and MXFP8, 65,536 dense NVFP4, 98,304 sparse NVFP4), as `marketedFlopPerCycleSm` in the result. The legend hides a K's bars or the marketed lines. The view is derived from the MMA shapes result (`mmaBestPerK` in `rubin/mma-shapes/result.ts`), so the two cannot disagree. Every bar is within 0.2% of `512 x K`, at N 256 with A in tensor memory: `cta_group::1` M 128 everywhere except sparse K 192, where `cta_group::2` M 256 wins. `RubinColumnChart.tsx` is the upright frame of the Huawei band chart that draws it.

## Power throttling

One chart, no control. x is the time since the load started, in seconds on a **log axis** from 10 ms to 10 s with **0.1 s at its middle**; y is **TFLOP/s per GPU**. There is one line per element format, ten in all, each at one K per MMA: TF32 (K 8), BF16 and FP16 (K 16), FP8 E4M3 and FP6 E2M3 (K 32), FP8 E4M3, MXFP8 and NVFP4 (K 64), NVFP4 and MXFP4 (K 128). FP8 E4M3 and NVFP4 ran at two K: both K share the format's colour and the smaller K is dashed. The legend lists the lines by sustained throughput, highest first.

The load is the `tcgen05.mma` loop on all 212 SMs with random operands and no memory traffic, run for 180 s on the four GPUs of one tray at once. A software power cap holds the board power of each GPU to its 2,300 W limit, and it does so by lowering the SM clock: an MMA keeps its cycle count. So a line starts at or near its dense roofline (`212 SMs x 512 x K x 2,424 MHz`, the nominal SM clock) and falls to its sustained level within a few seconds.

**The time axis.** The axis is log base 10 in two pieces that meet at 0.1 s. The first 100 ms, where the cap cuts in, takes the left half of the plot; 0.1 s to 10 s takes the right half. A decade before 0.1 s is therefore twice as wide as a decade after it, and a line changes slope at 0.1 s for that reason alone. A dotted rule labelled "Time scale changes" stands at the join so the change is not hidden. The axis stops at 10 s: the load ran for 180 s, but every line is flat from there on. The sustained level, from the last 60 s, is in the tooltip of every point.

- `piecewiseLogAxis` in `rubin/power-throttling/time-axis.ts` maps a time to its share of the axis (0 at 10 ms, 0.5 at 0.1 s, 1 at 10 s) and back. `time-axis.test.ts` holds those three values, the log spacing inside each piece and the round trip.
- The page gives `Trn3LineChart` those shares on a **linear** axis and labels the ticks with the times. So no shared chart code knows about the two pieces, and zoom, pan, hover and the image export work as on any linear axis: a zoom keeps the join on 0.1 s.
- Ticks are the decades and half decades (0.01, 0.03, 0.1, 0.3, 1, 3, 10). A narrow plot keeps the middle and the two ends first, then 1 s, then the half decades that still have room.
- The CSV and the table hold the points that are drawn. The API holds the whole 180 s.

**What the chart shows.** Sustained is each GPU's mean over the last 60 s of its load, then the mean of the four GPUs:

| Format   | K   | Sustained TFLOP/s per GPU | Of the dense roofline | Sustained SM clock (MHz) |
| -------- | --- | ------------------------- | --------------------- | ------------------------ |
| TF32     | 8   | 1,866                     | 88.7%                 | 2,155                    |
| BF16     | 16  | 3,556                     | 84.5%                 | 2,053                    |
| FP16     | 16  | 3,334                     | 79.2%                 | 1,924                    |
| FP8 E4M3 | 32  | 7,009                     | 83.2%                 | 2,024                    |
| FP6 E2M3 | 32  | 7,246                     | 86.1%                 | 2,096                    |
| FP8 E4M3 | 64  | 9,593                     | 57.0%                 | 1,385                    |
| MXFP8    | 64  | 9,428                     | 56.0%                 | 1,361                    |
| NVFP4    | 64  | 14,681                    | 87.2%                 | 2,118                    |
| NVFP4    | 128 | 20,679                    | 61.4%                 | 1,493                    |
| MXFP4    | 128 | 22,663                    | 67.3%                 | 1,635                    |

Sustained board power is 2,285 to 2,296 W for every format: the cap binds them all, and what differs is the clock it leaves. The first 10 ms window is at 98% to 100% of the roofline for seven formats, and at 87% to 94% for FP8 E4M3 K 64, MXFP8 K 64 and NVFP4 K 128, which are already slowed inside that window; the cause of that cut is not identified. Every line also dips at about 0.6 s and recovers part of it by 1 s. The loop covers those windows fully and the SM clock it measures drops in them, so the dip is in the GPUs and not a gap in the measurement.

- `rubin/power-throttling/data.json` is written by `packages/app/scripts/ubenchx-rubin/power_throttling.py` from the per-GPU time series of the run in which all four GPUs are loaded: 10 ms windows for the first second, 100 ms windows up to 10 s and 1 s windows up to 180 s. A point is the mean over the four GPUs in one window, with the lowest and the highest GPU beside it (in the tooltip, the CSV and the API, not as a band).
- A point's time is the **end** of its window, so the first point is at 0.01 s and none is at zero, which a log axis could not draw. The page draws the points up to 10 s, 176 to 187 per format.
- A window is left out unless the loop covers at least 98% of it on every one of the four GPUs. The harness relaunches its kernel a few times in a load, and a window that holds a relaunch reads low for that reason alone. This leaves 346 to 357 points per format.
- `sustained` is the run's own number, not one computed from the points: each GPU's mean over the last 60 s, then the mean, the lowest and the highest of the four, with the mean SM clock the loop measured and the mean board power. `result.test.ts` checks that the plotted tail agrees with it within 0.1%.
- `rooflineTflops` is computed in `result.ts` and `boardPowerLimitW` is the power limit of one GPU: neither is a measurement.
- The result is **preliminary**: one tray, one night, no repeat on another tray, and board power as the driver reports it, with no external meter. The subtitle says so.
