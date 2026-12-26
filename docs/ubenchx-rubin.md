# uBenchX Rubin microbenchmark set

"Rubin" follows "Blackwell" in the uBenchX benchmark-set switcher. It has two views, both of one Vera Rubin NVL72 GPU and both under `/ubx/rubin` (and the same paths under `/zh`):

- **SM-to-SM Latency** (`sm-l2-latency`): the SM-to-SM L2 latency heatmap, with the measured TPC skyline of the same run as its subtitle.
- **Latency Sweep** (`latency-sweep`): pointer chase latency against list size, one SM at a time.

The heatmap covers the 212 SMs of one Vera Rubin NVL72 GPU, ordered by die, GPC and SM id. A cell is the mean absolute difference between the latencies two SMs see on the same L2 lines, in SM clock cycles. One SM runs at a time, and before each timed load the line is cached only in the L2 of its home die. The B200 heatmap of the [Blackwell set](./ubenchx-blackwell.md) uses another method, so its values are not comparable.

- `rubin/tests.ts` lists the views, and `rubin/results.ts` serves them to the API (`hardware=rubin`).
- `rubin/sm-l2-latency/data.json` is written by `packages/app/scripts/ubenchx-rubin/sm_l2_latency.py` from `distance.csv` and `meta.json` of one GPU of a run, rounded to 0.1 cycles.
- The page reuses `SmL2Content`. `blockMeansMax` sets the blue scale from 0 to 500 and writes the mean of each die block on the cells.

## Latency sweep

One SM chases a pointer list of 4 KiB to 64 GiB and the page draws the mean latency per hop, in SM clock cycles, against the list size on a log x axis. Three series differ only in where the list is placed: in the SM's **own** locality domain, in the **other** one, or by a plain `cudaMalloc` (**default**), whose lines land half in each domain. A band around the own and other lines is the middle half of the hops; the default list has no band, because its hops are bimodal and the band would span both plateaus rather than show a spread.

The plateaus the chart labels are L1 hit 37, L2 hit on the SM's own die 313, HBM 720 mean (683 median) for the own domain, 1123 mean (1088 median) for the other one and 921 for the default placement — a cross-die penalty of about +402 cycles, the same figure as the heatmap's different-die mean. A dotted mark at 715 cycles is not part of the sweep: it is the first read of a line that an SM of its home die had just read, from a test of its own over lists of 1 to 8 MiB.

Two vertical marks sit on the x axis. 126 MiB is `cudaDevAttrL2CacheSize`, both dies' L2 together. 63 MiB is half of it, where one die's share would end; **it is an inference from the device attribute, not a measured boundary**, and the chart says so. The data is marked preliminary: the run had no second verifier.

- `rubin/latency-sweep/data.json` is written by `packages/app/scripts/ubenchx-rubin/latency_sweep.py` from the sweep CSVs of a run, rounded to 0.1 cycles. It keeps the stable accessor SMs of 3 GPUs, 5 repeats each, and subtracts the measured timer overhead (3.0 cycles, kept in the file so a reader can put it back).
- `mean` is the mean over the runs of each run's mean hop; `median` is the mean over the runs of each run's median hop, while the band is the **median** over the runs of each run's p25 and p75. Those are different aggregations, so the median can fall outside the band where the runs disagree; `result.test.ts` and the chart's tooltip both record this.
- The page uses `Trn3LineChart`: three line series, two band-only series (`line: false`, y at p25 and `bandTo` at p75) grouped under one legend section, and the remote-L2 mark as a dotted two-point series.

## TPC skyline

The run's own SM map also gives the GPC grouping of the GPU, and the page carries it as the second half of the subtitle: `TPC skyline: 22 GPCs, 106 TPCs, TPCs per GPC die 0 [14, 12, 12, 8, 1, 1, 1, 1, 1], die 1 [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]`. The program groups SMs that share a thread-block cluster, as `gpc_query` does for the other devices, and two SMs make one TPC. A position in a list is not a physical GPC index. The groups are listed per die because no GPC spans the two dies: die 0 holds 9 of the 22 (102 SMs) and die 1 the other 13 (110 SMs).

The same grouping is a row of the cross-hardware TPC Skyline table (`/ubx/tpc-skyline`), as `VR NVL72`, beside H100 SXM, H200 SXM, B200 SXM, B300 SXM and GB200 NVL72. It is the first entry of that table with `tpcsPerGpcByDie` (the per-die lists; `tpcsPerGpc` keeps every die's groups together, largest first, as the other devices' lists are) and the first with no `sourceUrl`, because the program is not published. It is also the first whose driver, CUDA version and container differ from the others', so the Methodology fold states none of those fields once and gives each as a column of its device table.

- `RUBIN_TPCS_PER_GPC_BY_DIE` in `rubin/sm-l2-latency/result.ts` derives the lists from `data.json`; the table's literal entry in `tpc-skyline-data.ts` is checked against it in `rubin/sm-l2-latency/result.test.ts`, so the two cannot drift.
