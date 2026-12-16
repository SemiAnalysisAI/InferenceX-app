# Ascend 950PR GEMM

`/ubx/huawei/gemm` and its `/zh` sibling show the median and the best BF16 GEMM of Ascend 950PR beside seven GPUs (H100, H200, B300, B200, MI355X, MI325X, MI300X), as FLOP utilization or as throughput. They are the bar panels of the article's two GEMM figures, "BF16 GEMM across eight accelerators" and its throughput counterpart, in "The Huawei-DeepSeek Symbiosis".

## Source

The values are **transcribed from the numbers printed on the bars** of two figures, by `packages/app/scripts/ubenchx-huawei/gemm.py`:

| Figure                                 | SHA-256            | Used for                                                   |
| -------------------------------------- | ------------------ | ---------------------------------------------------------- |
| `ascend-gemm-utilization.png`          | `013acf6f…741b49`  | `median_flop_utilization_pct`, `best_flop_utilization_pct` |
| `ascend-gemm-absolute-performance.png` | `81f01f5d…b301412` | `median_tflops`, `best_tflops`                             |

Both are under `packages/app/public/images/huawei-deepseek/` at commit `6297b9689692ec18052d6fb9bb24ac1a527b7d31`. `extras.provenance.kind` is `transcribed`. Nothing is recomputed: a percentage and its TFLOPS are two printed numbers, kept as printed. The labels were read again on enlarged crops of both panels.

The generator checks each pair against the dense BF16 peak the dashboard holds for the accelerator (`extras.peak_bf16_tflops`: 378 for Ascend 950PR, which counts its 28 Cube cores; 989 for H100 and H200; 2,250 for B300 and B200; 2,516 for MI355X; 1,307 for MI325X and MI300X). All pairs agree to the rounding of both numbers except B300's median, printed as 68.3% and as 1,539 TFLOPS, which is 68.4% of 2,250; both are kept as printed and the result says so under `limitations`.

## Protocol

What the article states: stock `torch.matmul` (on Ascend it resolves to `aclnnMatmul_MatMulV3Common_MatMulV3`), over 1,055 BF16 GEMM shapes from several open-sourced models. "GEMM MFU" is the achieved throughput as a share of the accelerator's dense BF16 peak. Some NVIDIA results were power-limited below the maximum SM clock (median power 690 to 698 W of a 700 W limit, median sampled SM clocks 1,335 to 1,470 MHz against 1,830 MHz), and Ascend ran near 600 W at 1,500 to 1,550 MHz against its 1,650 MHz reference.

The article does not state over which shapes a median is taken.

## Printed values

| Accelerator  | Median MFU | Best MFU | Median TFLOPS | Best TFLOPS |
| ------------ | ---------- | -------- | ------------- | ----------- |
| Ascend 950PR | 86.0%      | 99.7%    | 325           | 377         |
| H100         | 75.5%      | 84.8%    | 747           | 839         |
| H200         | 74.3%      | 82.7%    | 735           | 818         |
| B300         | 68.3%      | 83.4%    | 1,539         | 1,876       |
| B200         | 65.4%      | 74.4%    | 1,472         | 1,674       |
| MI355X       | 51.9%      | 61.7%    | 1,307         | 1,552       |
| MI325X       | 45.3%      | 58.9%    | 592           | 770         |
| MI300X       | 39.7%      | 48.8%    | 519           | 638         |

## Reproduction from OperatorX runs

The per-shape measurements behind these figures are OperatorX runs (`/opx/gemm`, `GET /api/v1/operatorx/runs/<runId>`). The page does not draw them, and the result does not substitute them for a printed value. This section records how far the printed bars can be rebuilt from the stored runs, so that a reader knows which bars rest on public data. It was computed on 2026-12-13 from a snapshot of the public API; the snapshot and the script are not in the repository.

The current comparison (`GET /api/v1/operatorx/compare?op=gemm`) cannot reproduce the article: it serves the newest measurement of each case, and GPU runs of November 2026 have replaced the values the article drew. The stored runs of the article's date can:

- Runs: the seven GPU runs of 2026-09-27 (`36292793223` H100, `36292836739` H200, `36292808221` B300, `36292800567` B200, `36292829769` MI355X, `36292822877` MI325X, `36292815221` MI300X; H200 also has a small second run that day, `36292319950`, superseded where both hold a case) and the one stored Ascend 950PR BF16 run, `external-ascend950pr-20261023-queued-v1`.
- Cohort: BF16 x BF16 -> BF16 cases of the test lists `gemm_deepseek_v4` and `gemm_kimi_k3` with a successful measurement on all eight accelerators: 1,056 shapes (the article says 1,055).
- A median or a best is taken over the shapes at or above the accelerator's own roofline ridge: FLOP per byte >= peak TFLOPS / bandwidth TB/s, with FLOP = 2mnk and bytes = 2(mk + nk + mn), and bandwidths 1.6384 (Ascend 950PR), 3.35 (H100), 4.8 (H200), 8 (B300, B200, MI355X), 6 (MI325X) and 5.3 TB/s (MI300X). This rule is inferred from the fit, not stated by the article.

| Accelerator  | Shapes at or above its ridge | Median, printed | Median, reconstructed | Best, printed | Best, reconstructed | Reproduces                |
| ------------ | ---------------------------- | --------------- | --------------------- | ------------- | ------------------- | ------------------------- |
| Ascend 950PR | 457                          | 86.0% / 325     | 89.45% / 338.1        | 99.7% / 377   | 99.72% / 377.0      | best only                 |
| H100         | 427                          | 75.5% / 747     | 75.45% / 746.2        | 84.8% / 839   | 84.83% / 839.0      | yes, median 1 TFLOPS off  |
| H200         | 475                          | 74.3% / 735     | 74.34% / 735.2        | 82.7% / 818   | 82.74% / 818.3      | yes                       |
| B300         | 431                          | 68.3% / 1,539   | 68.09% / 1,532.1      | 83.4% / 1,876 | 83.38% / 1,876.1    | best; median one rank off |
| B200         | 431                          | 65.4% / 1,472   | 65.41% / 1,471.7      | 74.4% / 1,674 | 74.38% / 1,673.6    | yes                       |
| MI355X       | 420                          | 51.9% / 1,307   | 51.94% / 1,306.9      | 61.7% / 1,552 | 61.67% / 1,551.6    | yes                       |
| MI325X       | 460                          | 45.3% / 592     | 45.31% / 592.3        | 58.9% / 770   | 58.93% / 770.2      | yes                       |
| MI300X       | 441                          | 39.7% / 519     | 39.73% / 519.2        | 48.8% / 638   | 48.79% / 637.7      | yes                       |

What reproduces and what does not:

- All eight bests reproduce to the printed precision.
- Five medians reproduce to the printed precision (H200, B200, MI355X, MI325X, MI300X). H100's comes out at 746.2 TFLOPS against the printed 747, with the percentage matching.
- B300's median comes out at 1,532.1 TFLOPS against the printed 1,539. The next value in sorted order is 1,539.3, so the printed number is one rank from the reconstructed median: a cohort that differs by one shape (1,055 against 1,056) would explain it.
- **Ascend 950PR's median does not reproduce**: 338.1 TFLOPS (89.45%) against the printed 325 (86.0%). Only 32% of its shapes at or above the ridge are below 325 TFLOPS, and no ridge threshold or cohort variant that was tried moves the median there. The stored Ascend BF16 run is dated 2026-10-23, two days after the article, so the run the article drew is most likely an earlier one that is not stored. The printed value is kept, and the result says under `limitations` that this bar rests on the figure alone.
- The article's sentence on the shapes below Ascend's ridge (median achieved over attainable 41.5%, against 46.8% for H100) comes out at 40.7% and 46.7% with a 1.6384 TB/s bandwidth, and at 41.6% and 46.7% with 1.6 TB/s.

## Presentation

One graph of horizontal bars, a row per accelerator. The fill of a bar runs to the median and its outline on to the best value; the median is printed inside the fill and the best after the outline, as the article draws them. A median is printed only where it fits inside its fill with room at both ends (the labels are a size smaller on a phone); where it does not, the bar has no median label and the tooltip and the CSV give the value. The Chart config panel has one control:

- **Metric** (a dropdown): FLOP Utilization (%, the default) or Throughput (TFLOPS).

The rows follow the order of the article's figure of the selected metric (`utilization_rank`, `throughput_rank`): by median, highest first. The axis is fixed for a metric (0 to 100%, 0 to 2,000 TFLOPS), so hiding an accelerator does not move the others.

Colour follows the dashboard's vendor colours (`generateVendorColors`): Ascend 950PR in Huawei's amber at full strength with its values in bold, the NVIDIA parts in greens and the AMD parts in reds at reduced strength. The legend lists the accelerators under the headings Huawei, NVIDIA and AMD; an entry hides its row, and at least one stays. The key under the legend reads "Fill: median" and "Outline: best". The legend's High Contrast switch gives every accelerator the dashboard's high-contrast colour (`generateHighContrastColors`) on its bar, swatch and hover card; the choice is the `u_hc=1` URL parameter.

A tooltip gives all four printed values of the accelerator and says that they are as printed in the figures.

Under the graph the page shows only the links to the two figures.

## View/API coverage

- Metric and the legend toggles are presentation-only: `GET /api/v1/views/ubenchx?hardware=huawei&test=gemm` returns `charts: []` and the table `accelerators` with every row and column.
- A bar is a row of `tables[accelerators]`: its fill is `median_<metric>` and its outline `best_<metric>`, with `<metric>` `flop_utilization_pct` or `tflops`.
- The CSV export writes the whole table, and the provenance note and the figure URLs.

## Not included

- The per-shape roofline scatter of the figures' left panels. The current per-shape measurements are on `/opx/gemm`; they are newer runs and differ from the figures.
- The reconstructed values above: they are in this page only.
