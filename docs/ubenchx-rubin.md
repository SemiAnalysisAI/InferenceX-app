# uBenchX Rubin microbenchmark set

"Rubin" follows "Blackwell" in the uBenchX benchmark-set switcher. It has one view, SM-to-SM Latency (`/ubx/rubin/sm-l2-latency`, and the same path under `/zh`): the SM-to-SM L2 latency heatmap, with the measured TPC skyline of the same run as its subtitle.

The heatmap covers the 212 SMs of one Vera Rubin NVL72 GPU, ordered by die, GPC and SM id. A cell is the mean absolute difference between the latencies two SMs see on the same L2 lines, in SM clock cycles. One SM runs at a time, and before each timed load the line is cached only in the L2 of its home die. The B200 heatmap of the [Blackwell set](./ubenchx-blackwell.md) uses another method, so its values are not comparable.

- `rubin/tests.ts` lists the views, and `rubin/results.ts` serves them to the API (`hardware=rubin`).
- `rubin/sm-l2-latency/data.json` is written by `packages/app/scripts/ubenchx-rubin/sm_l2_latency.py` from `distance.csv` and `meta.json` of one GPU of a run, rounded to 0.1 cycles.
- The page reuses `SmL2Content`. `blockMeansMax` sets the blue scale from 0 to 500 and writes the mean of each die block on the cells.

## TPC skyline

The run's own SM map also gives the GPC grouping of the GPU, and the page carries it as the second half of the subtitle: `TPC skyline: 22 GPCs, 106 TPCs, TPCs per GPC die 0 [14, 12, 12, 8, 1, 1, 1, 1, 1], die 1 [14, 12, 12, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]`. The program groups SMs that share a thread-block cluster, as `gpc_query` does for the other devices, and two SMs make one TPC. A position in a list is not a physical GPC index. The groups are listed per die because no GPC spans the two dies: die 0 holds 9 of the 22 (102 SMs) and die 1 the other 13 (110 SMs).

The same grouping is a row of the cross-hardware TPC Skyline table (`/ubx/tpc-skyline`), as `VR NVL72`, beside H100 SXM, H200 SXM, B200 SXM, B300 SXM and GB200 NVL72. It is the first entry of that table with `tpcsPerGpcByDie` (the per-die lists; `tpcsPerGpc` keeps every die's groups together, largest first, as the other devices' lists are) and the first with no `sourceUrl`, because the program is not published. It is also the first whose driver, CUDA version and container differ from the others', so the Methodology fold states none of those fields once and gives each as a column of its device table.

- `RUBIN_TPCS_PER_GPC_BY_DIE` in `rubin/sm-l2-latency/result.ts` derives the lists from `data.json`; the table's literal entry in `tpc-skyline-data.ts` is checked against it in `rubin/sm-l2-latency/result.test.ts`, so the two cannot drift.
