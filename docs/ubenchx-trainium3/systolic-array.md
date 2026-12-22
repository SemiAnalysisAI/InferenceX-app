# Trainium3 systolic array model

`/ubx/trainium3/systolic-array` and its `/zh` sibling show, step by step, how a weight-stationary systolic array computes `z = xT @ y`, the way the Trainium3 Tensor Engine runs one `nki.isa.nc_matmul(stationary[K, M], moving[K, N])`. It is the "Systolic Array Model" entry of the Tensor Engine group in the Trainium3 microbenchmark menu.

**This view is an explanatory model, not a measurement.** It has no source data, no generator and no `data.json`. Nothing in it was observed on hardware. The measured matmul latency, initiation interval and throughput belong to the Matmul Performance view (`/ubx/trainium3/matmul-performance`); the page's notes link to it once that view is in the Trainium3 menu (`tests.ts`), and say nothing about measured values before.

## Source

The diagram is a port of the dashboard owner's own artifact, "Systolic array: xT @ y, step by step", a self-contained HTML and SVG animation. The port keeps its model, its step semantics, its controls, its keyboard behaviour, its isolate-a-cell interaction and its three role colours, and re-expresses them as a React view with the app's conventions.

The result object has `sources: []` and `run: {}`. `metadata.method` describes the model and `metadata.limitations` starts with "An explanatory model, not a measurement".

Instruction names follow the Neuron instruction set as AWS documents it. The NKI architecture guide says that for every `nc_matmul` call the Tensor Engine "executes two distinct Neuron ISA instructions", `LoadStationary` (LS) and `MultiplyMoving` (MM); the NKI performance guide uses the same two names and adds that `MultiplyMoving` is the `Matmul` opcode in the profiler. The benchmark code in InferenceX `ubenchX/` (commit `4998be6aaa5d45258471178082ee7935ceb4fa60`) writes `LoadStationary (LDWEIGHTS)` in `ubenchX/README.md:244` and `ubenchX/trn3_matmul/kernels.py:10`, and reads the profiler opcodes `LDWEIGHTS` and `MATMUL` in `ubenchX/trn3_matmul/parse.py:51-52`. Neither `MultiplyMoving` nor `MovingMultiply` occurs in `ubenchX/`.

## Model

`model.ts` holds the model as a pure function, `buildSystolicModel({ k, m, n })`. The array has K rows and M columns of processing elements (PEs).

- **LoadStationary.** The stored element `x[k][i]`, read as `xT[i][k]`, goes into the PE at row k, column i, and stays there.
- **MultiplyMoving.** `y[k][j]` enters row k at cycle `j + k` and moves one column to the right per cycle, so it reaches column i at cycle `i + j + k`. Each row starts one cycle after the row above: the queue is skewed.
- **Multiply-accumulate.** At cycle `i + j + k` the PE at row k, column i adds `xT[i][k] * y[k][j]` to the partial sum of `z[i][j]` and passes the sum down one row.
- **Write.** After row `K - 1` the sum holds all K products and is written to PSUM row i, column j, at the end of cycle `i + j + K - 1`.

The last output is written in cycle `N + K + M - 3`, so one matmul takes `N + K + M - 2` cycles: N to stream y, `K - 1` to fill the rows, `M - 1` to drain the columns. The page draws K = 4 and M = 4, where that is `N + 6`. For a 128 by 128 array it is `N + 254`.

The schedule has `steps + 2` frames: the empty array, LoadStationary, then one frame per MultiplyMoving cycle. Each frame lists the moving values still waiting with their queue slot, the values entering, the multiply-accumulate of every active PE with the number of products the output then holds, the outputs written, and an M by N matrix of products accumulated so far.

`runSystolicSchedule(model, x, y)` executes a schedule on numbers. The unit tests compare its result with `xT @ y` computed directly, for the page's three shapes and for non-square ones, and check that every output receives exactly K products, one per k, on consecutive cycles.

## Presentation

One card holds the diagram and, under it, the controls with a cycle counter. The counter is a live region; for a screen reader it also names the step's instruction (LoadStationary or MultiplyMoving), because the empty array and LoadStationary show the same counter. That name is not drawn. The card has no text description: no hint line, no box that describes the step, no notes, no methodology fold and, being a model, no source files to link.

- **Diagram.** The stationary matrix (K by M) sits above the queue, the moving matrix (K by N) above the array, PSUM (M by N) below it. Cells are labelled with their index pair. x is green, y is orange, z is purple; `colors.ts` defines fill, outline, label and text colour per role for the light and the dark theme, and a unit test holds labels and text to 4.5:1 contrast and outlines to 3:1. The colours reach the drawing as CSS custom properties that the `dark:` variant switches, so the server-rendered page already has the right theme and does not repaint when it hydrates. Surfaces, lines and other text use theme tokens. A legend names the three roles.
- **Controls.** Reset, Back, Next, Play or Pause, and Show all, with a cycle counter (`Cycle: 3/10`), which is also the live region that announces a step to a screen reader. Play advances one step every 1.7 s and stops on the last frame; pressed on the last frame it starts over from the empty array. The left and right arrow keys step back and forward, and Esc shows everything again. The arrow keys are left alone while focus is in a control that uses them itself, such as an open select.
- **Isolating an output.** Clicking a z cell, in PSUM or in the array, fades everything that does not feed that output; stepping then shows its K products being added, one per cycle. Clicking the cell again, Show all or Esc ends it. The PSUM cells are buttons that take keyboard focus, and they stay mounted across steps so focus is not lost.
- **Motion.** A cell that moved slides in from where it was, a new cell grows in and a cell that left fades out. Nothing plays on load. With `prefers-reduced-motion: reduce` every step, including the ones Play takes, is drawn in its final state at once.
- **Size.** The drawing uses the chart type scale at its natural size and scales between 0.85 and 1.2 times of it with the card; narrower windows scroll it sideways, and a line under the drawing then says so. Its width depends on N, because the queue and both N-wide matrices grow.

## View/API coverage

- `hardware=trainium3&test=systolic-array` returns `charts: []` and `extras.model`: `k`, `m`, `n`, `steps`, `stationary` and `schedule` for the page's default, N = 5. `extras.variants` holds the same model at N = 3 and N = 8.
- **Moving columns (N)** changes which schedule is drawn. The API returns all three, so the control needs no parameter. The page animates the very objects that `result.ts` puts into `extras`, so it cannot draw a step the API does not return.
- Reset, Back, Next, Play, the arrow keys, Show all and isolating an output are presentation-only: they choose a frame, or dim parts of it.
- The page draws each frame of the schedule as it is and computes nothing from it. `systolicOutputTimeline` in `model.ts` reads the cycle of each product and of the write of one output off the schedule; the tests use it.
- Download PNG captures the diagram at the current step, with its cycle counter but without the playback buttons. There is no CSV export, since the view has no data series and the schedule is available from the API.
- No inference or unofficial-run overlay is involved.

## Not included

The model explains the order of operations. It does not predict timing.

- **Pipelining.** One step is one idealized cycle. The model has no pipeline stages inside a PE, no fixed per-instruction overhead and no time for LoadStationary. The engine keeps several matmuls in flight and can load the next stationary matrix during a multiply; the model shows one matmul alone.
- **Tiling.** One tile of one matmul is shown, at K = 4 and M = 4 where the engine's array is 128 by 128. Row tiling and accumulating several matmuls into one PSUM tile are not modelled.
- **Precision.** Cells are index pairs, not values. Data types, the FP8 double-row and MX modes, and their effect on K are not modelled.
- **Throttling** and anything else measured on hardware.

## Differences from the article

- The article spells the second instruction "MovingMultiply (MM)". The page writes `MultiplyMoving`, the name in AWS's NKI documentation and in the owner's diagram (see Source).
- The model's count for a 128 by 128 array is `N + 254` cycles, `N + (128 - 1) + (128 - 1)`. The page does not state it; the tooltip of the N selector gives the drawn array's `N + 6`.

## Differences from the original diagram

- The original builds a text readout in its script, but its page has no element to show it in, so no text appears. The port shows no readout either.
- Pressing Play on the last frame resets the original's counter without redrawing, so the empty array is skipped. The port draws the empty array, then plays.
- The port adds the N selector (the original is fixed at N = 5), keyboard focus on the PSUM cells, a live region on the cycle counter, and index subscripts as markup instead of Unicode subscript characters, which stop at 4 in the original.
- Labels of cells that are faded because they are not due yet stay readable; the original fades the whole cell to 30%.
- The two instruction arrows have more room, so the `LoadStationary` label no longer touches its arrowhead.
