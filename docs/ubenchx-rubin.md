# uBenchX Rubin microbenchmark set

"Rubin" follows "Blackwell" in the uBenchX benchmark-set switcher. It has two views, both of one Vera Rubin NVL72 GPU and both under `/ubx/rubin` (and the same paths under `/zh`):

- **SM-to-SM Latency** (`sm-l2-latency`): the SM-to-SM L2 latency heatmap, with the measured TPC skyline of the same run as its subtitle.
- **Latency Sweep** (`latency-sweep`): pointer chase latency against list size, one SM at a time.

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
