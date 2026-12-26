# uBenchX Rubin microbenchmark set

"Rubin" follows "Blackwell" in the uBenchX benchmark-set switcher. It has four views, all of one Vera Rubin NVL72 GPU and all under `/ubx/rubin` (and the same paths under `/zh`):

- **SM-to-SM Latency** (`sm-l2-latency`): the SM-to-SM L2 latency heatmap, with the measured TPC skyline of the same run as its subtitle.
- **Latency Sweep** (`latency-sweep`): pointer chase latency against list size, one SM at a time.
- **MMA Shapes** (`mma-shapes`): FLOPs per cycle per SM for every `tcgen05.mma` shape, against what the marketed rate would need, with the SOL bound where shared memory sets it.
- **MMA Best per K** (`mma-best-k`): the best rate of each format at each K, over every shape.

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
- **The marketed line**: NVIDIA's published rate for one Rubin GPU, over 212 SMs and the 2,424 MHz clock the runs quote. 4 PFLOP/s BF16, 17.5 FP8 (NVIDIA markets no MXFP8 figure of its own; the two share the tensor-core path and measure the same), 35 NVFP4 dense and **50 NVFP4 with the sparse instruction** — the figure NVIDIA headlines for inference.

**What the chart shows, and the caveat it carries.** The best shape of each format sits within half a percent of the ISA peak of its K, so the shapes are not the limit. BF16 (8,182.7 of 8,192) and sparse NVFP4 (98,109.9 of 98,304) clear their marketed lines. FP8 (32,730.1), MXFP8 (32,727.9) and dense NVFP4 (65,452.7) do not — and cannot at this clock, because those two marketed figures are **above the ISA peak itself** at 2,424 MHz: 17.5 PFLOP/s over 212 SMs and 512 x 64 FLOPs implies 2,519 MHz, as does 35 PFLOP/s for dense NVFP4. The legend key says so, so the gap is not read as a shortfall of the instruction.

**SOL bound.** A dotted line, in the colour of its shape, draws the speed-of-light bound of the model in the SemiAnalysis article [Dissecting NVIDIA Blackwell tensor cores](https://newsletter.semianalysis.com/p/dissecting-nvidia-blackwell-tensor): the MMA's FLOPs over the longer of the math time (at `512 x K` per SM and cycle) and the shared-memory time. The shared-memory time is the bytes the SM reads for one MMA over 128 B per cycle: B always (`N / cta_group` rows of K), and A only when it comes from shared memory (`M / cta_group` rows; a sparse A stores half its logical K). Scale factors and sparse metadata are read from tensor memory and cost nothing. The line is drawn only for shapes that shared memory binds at some N measured — every A-from-SMEM shape, and sparse K 192 `cta_group::1` M 128 from TMEM — since everywhere else it is the ISA peak. `mmaSolBound` in `result.ts` computes it, and `result.test.ts` checks that none of the 1,056 points exceeds it (371 are SMEM-bound). An M 64 shape takes the cycles of an M 128 one and reaches half its bound; the bound keeps the theoretical peak, as the article's does, and the legend key says so.

- `rubin/mma-shapes/data.json` is written by `packages/app/scripts/ubenchx-rubin/mma_shapes.py` from two runs: the dense sweep (one row per configuration) and the sparse NVFP4 run. The script selects the dense rows exactly as the benchmark repository's own throughput figures do — the plain form of the instruction, tier A or Ap, 1,024 MMAs per commit — so the page and those figures draw the same measurements.
- The dense formats come from a **verified** experiment. The sparse NVFP4 rows come from a **preliminary** one: one tray, one night, no second run. Choosing that format puts `preliminary` in the subtitle.
- A sparse MMA is counted dense-equivalent, `2 x M x N x logical K`, as NVIDIA counts it: logical K 192 stores 96, costs what dense K 128 costs, and so reaches 1.5x its FLOPs per cycle. The tooltip says this whenever a sparse point is read.
- The sparse run swept four values of N (64 to 256); the dense sweep ran 16 to 32 of them. `result.test.ts` holds both shapes of that fact.
- `marketedPflops` lives in `result.ts`, not in `data.json`: it is NVIDIA's marketing material, not something the runs measured, and the comment there says so.

## MMA best per K

Grouped bars, no control. One group per format (BF16, FP8, MXFP8, dense NVFP4, sparse NVFP4), one bar per K the format has, coloured by K, so the same K reads the same colour in every group. A bar is the best FLOPs per cycle per SM any shape, N and A source reached at that K. Each group carries a dashed **marketed** line: the format's tensor-core rate per SM and cycle, `512 x` its largest K (8,192 BF16, 32,768 FP8 and MXFP8, 65,536 dense NVFP4, 98,304 sparse NVFP4), as `marketedFlopPerCycleSm` in the result. The legend hides a K's bars or the marketed lines. The view is derived from the MMA shapes result (`mmaBestPerK` in `rubin/mma-shapes/result.ts`), so the two cannot disagree. Every bar is within 0.2% of `512 x K`, at N 256 with A in tensor memory: `cta_group::1` M 128 everywhere except sparse K 192, where `cta_group::2` M 256 wins. `RubinColumnChart.tsx` is the upright frame of the Huawei band chart that draws it.
