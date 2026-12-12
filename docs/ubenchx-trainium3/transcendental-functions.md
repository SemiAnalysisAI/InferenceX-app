# Trainium3 transcendental functions

`/ubx/trainium3/compute-throughput#transcendental-functions` and its `/zh` sibling plot how fast one Trainium3 NeuronCore issues softmax exp and activation-function instructions on its Vector Engine (VectorE) and Scalar Engine (ScalarE), as the instruction width `fdim` grows from 8 to 4,096 elements per partition. The view and the read-only API both read `TRANSCENDENTAL_FUNCTIONS_RESULT` from `packages/app/src/components/ubenchx/trainium3/transcendental-functions/result.ts`.

## Source

All data comes from `ubenchX/trn3_exp_bw/results/` in [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) at commit `4998be6aaa5d45258471178082ee7935ceb4fa60`.

| File                                     | SHA-256                                                            | Rows                                              | Used for                                |
| ---------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------- | --------------------------------------- |
| `trn3_48xlarge_rev2_2026-11-06_act.csv`  | `35bb283c708dab252e360d8f858516ccf0b1074d880d99e3e386058ceacd4ab6` | 240 (8 kernels x 10 fdim x 3 profiled executions) | charts `softmax-fp32` and `activations` |
| `trn3n_48xlarge_rev2_2026-11-24_exp.csv` | `f0d035251fc5d71245dd9b906ba17e105902b3cffb2d5e855ea37ab41d210674` | 90 (3 kernels x 10 fdim x 3 profiled executions)  | chart `softmax-bf16`                    |

`packages/app/scripts/ubenchx-trainium3/transcendental_functions.py` checks the clone's commit and both hashes, applies the reduction below and writes `data.json`. The two upstream report files (`*_report.md`) are rounded tables derived from the same CSVs; they are used as a cross-check in the unit tests and are not a data source. Raw traces are not published upstream, so the CSVs are the lowest level available.

## Protocol

Each kernel is one burst of 1,024 back-to-back NKI instructions on one engine of NeuronCore 0 at LNC=1, compiled for the `trn3` target (silicon revision v2). Every instruction reads one `[128, fdim]` tile from SBUF and writes one `[128, fdim]` tile to SBUF, so there is no HBM traffic inside the burst.

| Kernel                                                             | Engine and call                    | Input to output | In the same instruction                        |
| ------------------------------------------------------------------ | ---------------------------------- | --------------- | ---------------------------------------------- |
| `exp_vector_softmax`                                               | VectorE `nisa.exponential`         | FP32 to BF16    | subtracts the row max, accumulates the row sum |
| `exp_vector_softmax_bf16`                                          | VectorE `nisa.exponential`         | BF16 to BF16    | the same; row max and row sum stay FP32        |
| `exp_scalar_softmax`                                               | ScalarE `nisa.activation(nl.exp)`  | FP32 to BF16    | the same                                       |
| `act_silu`                                                         | ScalarE `nisa.activation(nl.silu)` | FP32 to BF16    | nothing (no scale, bias or reduction)          |
| `act_sigmoid`, `act_rsqrt`, `act_softplus`, `act_sqrt`, `act_tanh` | ScalarE `nisa.activation`          | FP32 to FP32    | nothing                                        |

Each `(kernel, fdim)` point runs 12 executions, of which the 4th, 8th and 12th are profiled with `neuron-explorer`. Time is on-device: for one profiled execution the interval is `(last instruction start - first instruction start) / 1,023` in nanoseconds, and cycles are that interval times the engine clock recorded in the trace's metadata, 1.2 GHz for both engines (`1.2000000476837158` in the CSV, the float32 value of 1.2). The interval is start to start (an initiation interval), not the duration of one instruction; the profiler's median instruction duration is carried as `duration_ns`.

The first run (2026-11-06) is on a `trn3.48xlarge` and holds the two FP32 softmax kernels and the six activation kernels. The second (2026-11-24) is on a `trn3n.48xlarge`; it repeats the two FP32 softmax kernels and adds the BF16-input kernel. Upstream runs the kernels in its Neuron SDK 2.33 container image with NKI 0.7. The host driver, compiler, runtime and profiler versions were not recorded for either run.

## Reduction

The generator follows `plot.py`, `plot_act.py` and `report.py` of `ubenchX/trn3_exp_bw`:

1. A CSV without a `src_dtype` column is FP32 input; rows with `pdim == 128` are kept, which is every row.
2. Rows are grouped by `(kernel, fdim)`; every group has exactly the three profiled executions.
3. `throughput_elements_per_cycle` is `128 x median(elem_per_cycle)`: input elements per cycle for all 128 partitions (lanes) of the engine.
4. `interval_cycles` is `median(II_cycles)`, and `interval_ns`, `input_gbps` and `duration_ns` are the medians of `II_ns`, `GBps` and `dur_ns`. With three samples the median is the middle one, so nothing is averaged or rounded. `interval_min_cycles` and `interval_max_cycles` are the range of the three.
5. The `linear-fits` table is the model of the upstream reports, `interval_cycles = overhead_cycles + fdim x slope_cycles_per_element`, by least squares over the medians at `fdim >= 256` for the 2026-11-06 run and `fdim >= 512` for the 2026-11-24 run, as each report was made.
6. The `activation-agreement` table holds, per `fdim`, the mean of the six activation functions (the single line upstream draws), their lowest and highest value, `max / min - 1` and the spread in cycles. The generator refuses to run if the relative spread exceeds `1e-3`, as upstream does.

The generator also checks that every burst instruction read one full source tile and wrote one full destination tile, on the intended engine and opcode.

`result.ts` derives the remaining columns once, for the page and the API alike: `datapath_utilization_pct` (throughput over the series' data-path width), `lane_elements_per_cycle` (throughput over 128), `fit_interval_cycles` and `fit_residual_cycles` (the model at this `fdim` and the measurement minus it), and `fit_extrapolated` (true below the fitted range).

It also derives a fourth chart, `activations-mean`, with the one series `act_mean`: the six activation functions as the single curve upstream draws (`plot_act.py:30-33`). At each `fdim` its `throughput_elements_per_cycle`, `interval_cycles`, `interval_ns` and `input_gbps` are the mean of the six functions' medians, `functions` is 6, and the lowest and highest of the six stay on the row (`interval_lowest_cycles`, `interval_highest_cycles`, `throughput_lowest_elements_per_cycle`, `throughput_highest_elements_per_cycle`).

## Presentation

One chart card with one graph and one selector in the "Chart config" panel.

- **Y-axis**: elements per cycle (linear, the default), data-path utilization in percent (linear; elements per cycle over the modelled data-path width of the curve's engine and input precision) and cycles per instruction (logarithmic).

The graph draws four curves:

| Legend heading | Legend entry            | API chart and series                   | Run                        |
| -------------- | ----------------------- | -------------------------------------- | -------------------------- |
| `VectorE`      | `Softmax exp (FP32 in)` | `softmax-bf16/exp_vector_softmax`      | trn3n.48xlarge, 2026-11-24 |
| `VectorE`      | `Softmax exp (BF16 in)` | `softmax-bf16/exp_vector_softmax_bf16` | trn3n.48xlarge, 2026-11-24 |
| `ScalarE`      | `Softmax exp (FP32 in)` | `softmax-bf16/exp_scalar_softmax`      | trn3n.48xlarge, 2026-11-24 |
| `ScalarE`      | `Activations (FP32 in)` | `activations-mean/act_mean`            | trn3.48xlarge, 2026-11-06  |

The legend groups the curves under the small heading of their engine. A point's tooltip gives the curve's full name, for example `Softmax exp, VectorE (FP32 in)`.

The three softmax exp curves come from one run, the only one with BF16 input, so BF16 and FP32 input are compared like for like. The earlier FP32-only run (`softmax-fp32`) agrees with its repeats within one cycle; it and the six separate activation functions (`activations`) are not drawn, and stay in the API and the CSV export. The caption names the instance and date of each group of curves.

The x axis is `fdim` on a logarithmic scale with a tick at every measured size; narrow screens label every other size. Lines join the points with straight segments, as the upstream figures do.

Colour follows the curve on every Y-axis. Two pairs of curves lie on top of each other over part of the range: VectorE with BF16 input on VectorE with FP32 input up to `fdim` 64, and the activation functions on ScalarE softmax exp. The second curve of each pair is dashed with open markers and drawn after its partner, so both stay visible.

Reference lines are dotted and labelled as a model: 512 elements per cycle for VectorE with BF16 (the same 1,024 bytes per cycle as 256 FP32 elements), 256 for VectorE with FP32 and 128 for ScalarE with FP32 (Trainium3 architecture guide). Each line belongs to the curves that have that width and is hidden with them. As data-path utilization they become one line at 100%. The cycles axis has none. The linear fit is not drawn; the tooltip of a softmax point gives its formula, the measurement minus the fit, and whether the point lies below the fitted range. The tooltip of an activation point gives the lowest and highest of the six functions and how closely they agree at that `fdim`.

No point is flagged: every `(kernel, fdim)` has three complete profiled executions. No error bars are drawn, because the three executions differ by at most 0.023 cycles.

Under the graph the page shows only the links to the source files; it has no notes and no methodology fold. The API's `metadata` and this page carry the rest: which clock converts time to cycles, that the reference lines are a model, that VectorE holds about 56 cycles per instruction up to `fdim` 64 (128 with BF16 input) while ScalarE has no latency floor, which runs the curves come from, and that gelu, the GpSimd engine and ScalarE with BF16 input are not in the public data.

`view-model.ts` builds the drawn curves, the references and the CSV table from the result module; the page computes no displayed value itself.

## View/API coverage

- The Y-axis selector is presentation-only: every row carries all three metrics (`throughput_elements_per_cycle`, `datapath_utilization_pct`, `interval_cycles`).
- A drawn curve has the key `<API chart id>/<API series key>`, as in the table above. `GET /api/v1/views/ubenchx?hardware=trainium3&test=transcendental-functions` returns all four charts: the three measured ones and the derived `activations-mean`.
- Legend toggles, zoom and the tooltip are presentation-only. The CSV export writes every row of the four charts, drawn or not, with a `chart` column and the source file URLs.
- The result carries, per measured row: `fdim`, `partitions`, `tile_elements`, `input_bytes`, `output_bytes`, `interval_ns`, `interval_cycles`, `interval_min_cycles`, `interval_max_cycles`, `throughput_elements_per_cycle`, `datapath_width_elements_per_cycle`, `input_gbps`, `duration_ns`, `clock_ghz`, `executions`, `extra_instructions` and the derived columns above. Series dimensions are `function`, `engine`, `nki_call`, `input_dtype`, `output_dtype`, `instance` and `run_date`.
- No inference data or unofficial-run overlay is involved: this is static microbenchmark evidence.

## Not included

- gelu, any function on the GpSimd engine, ScalarE with BF16 input and activation functions on VectorE: none of them was measured upstream.
- LNC=2, fewer than 128 partitions, and `fdim` above 4,096 or not a power of two.
- The profiler's wait time (`wait_ns`) and elements per second (`Gelem_per_s`) columns of the CSV.
- A numerical check of the results: upstream does not compare outputs with a reference, and the inputs are constant tiles.

## Differences from the article

The page plots the public files. Where the article's Transcendental Functions section says otherwise, the public data read as follows.

- "Latency saturates at fdim=16 on ScalarE": the public data show no floor on ScalarE. Its interval is linear at every measured size down to `fdim` 8: 31.1, 39.1 and 55.1 cycles at `fdim` 8, 16 and 32 for softmax exp (`fdim + 23.1`), and 30.1, 38.1 and 54.1 for the activation functions (`fdim + 22.1`). The fixed overhead exceeds the per-element time below `fdim` of about 23. The page does not use the word "saturates" for ScalarE.
- `nl.gelu` and sigmoid on GpSimd are named in the article as APIs. Neither has a measurement in the public files: every activation kernel runs on ScalarE, and gelu is not among the six functions.
- "Near theoretical by fdim=256" for FP32 input: ScalarE is at 117.4 of 128 elements per cycle (91.7%) at `fdim` 256; VectorE is at 214.0 of 256 (83.6%) in the 2026-11-06 run and 215.4 (84.2%) in the 2026-11-24 run, and passes 91% at `fdim` 512.
- The article's FP32 figure is the 2026-11-06 run and its BF16 figure is the 2026-11-24 run on another instance type. The repeated FP32 kernels agree within 0.003 cycles on ScalarE and are 1.0 cycle faster on VectorE from `fdim` 256 in the second run (at most 0.66% in elements per cycle). The page draws the three softmax exp curves from the 2026-11-24 run, so that BF16 and FP32 input are compared within one run; the 2026-11-06 softmax curves are in the API and the CSV export.
- The remaining statements match the public data: 1, 2 and 4 elements per partition per cycle from the fitted slopes (ScalarE FP32, VectorE FP32, VectorE BF16); a VectorE floor of about 56 cycles up to `fdim` 64 with FP32 input and up to `fdim` 128 with BF16 input; BF16 input at 90.7% of 512 at `fdim` 1,024; and the six activation functions identical to within 0.002 cycles per instruction.

The article text itself was not available when this page was built; the statements above are the ones relayed with the build task.
