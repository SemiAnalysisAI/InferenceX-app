# uBenchX Blackwell microbenchmark set

"Blackwell" is the third segment of the uBenchX hub's benchmark-set switcher, after "Cross-hardware" and "Trainium3". It opens `/ubx/blackwell/async-copy-vs-tma`, the first view of its menu; `/ubx/blackwell` and `/zh/ubx/blackwell` redirect there. The set holds the microbenchmarks of one NVIDIA B200 that the SemiAnalysis article "Dissecting Nvidia Blackwell" discusses, read from the result files of the public [microbench-blackwell](https://github.com/SemiAnalysisAI/microbench-blackwell) repository. The switcher, the shared chart and the shape of a result are those of the [Trainium3 set](./ubenchx-trainium3.md); this page covers what is particular to Blackwell.

The segment carries the NVIDIA mark: plain until the set is selected (`nvidia.svg`, black, on a light surface and `nvidia-dark.svg`, white, on a dark one), then in NVIDIA green (`nvidia-color.svg` for both surfaces, since it reads on light and on dark), as the AWS logo of the Trainium3 set takes its colors when selected. The Microbenchmark menu has two sections, Memory Subsystem and Compute, with a view a step in from the name of its section. After them come TPC Skyline and the Core Memory-Access Profile, entries of their own that start where the section names start. One menu entry is one page and one graph, with the view's selectors in the hub's Chart config panel.

## Views

| Test                  | Page                                 | Section          | Notes                                                                                        |
| --------------------- | ------------------------------------ | ---------------- | -------------------------------------------------------------------------------------------- |
| `async-copy-vs-tma`   | `/ubx/blackwell/async-copy-vs-tma`   | Memory Subsystem | [Async Copy vs. TMA](./ubenchx-blackwell/async-copy-vs-tma.md)                               |
| `async-copy`          | `/ubx/blackwell/async-copy`          | Memory Subsystem | [Asynchronous Copy](./ubenchx-blackwell/async-copy.md)                                       |
| `tma`                 | `/ubx/blackwell/tma`                 | Memory Subsystem | [Tensor Memory Accelerator (TMA)](./ubenchx-blackwell/tma.md)                                |
| `tma-multicast`       | `/ubx/blackwell/tma-multicast`       | Memory Subsystem | [TMA Multicast](./ubenchx-blackwell/tma-multicast.md)                                        |
| `mma`                 | `/ubx/blackwell/mma`                 | Compute          | [Tensor Core 5th Generation MMA](./ubenchx-blackwell/mma.md)                                 |
| `mma-in-flight`       | `/ubx/blackwell/mma-in-flight`       | Compute          | [Performance at Different In-Flight Instruction Count](./ubenchx-blackwell/mma-in-flight.md) |
| `tpc-skyline`         | `/ubx/blackwell/tpc-skyline`         | none             | [TPC Skyline](./ubenchx-blackwell/tpc-skyline.md)                                            |
| `core-memory-profile` | `/ubx/blackwell/core-memory-profile` | none             | [Core memory-access profile](./ubenchx-blackwell/core-memory-profile.md)                     |

The floorsweep and die-to-die figures of the article are on the TPC Skyline page: the measured TPCs per GPC, then the heatmap of SM-to-SM L2 latency differences of the B200. Both were measured through InferenceX `ubenchX/`, not read from microbench-blackwell, so that page has a table and a heatmap in place of the shared chart and a result of its own shape. The cross-hardware TPC Skyline page (`/ubx/tpc-skyline`) stays as it was, with the same groupings table and the Huawei 950PR SKU configurations. The Core Memory-Access Profile entry after it is the SM matrix of the B200 on a page of its own, moved here from the former combined cross-hardware page; the legacy `/ubx/sm-l2-distance` redirects to it. It draws the same measurement as the heatmap of the TPC Skyline page, names no result file, keeps the methodology fold it had on the combined page, and is, like TPC Skyline, an exception to the conventions and to the data provenance below.

## Layout

Everything particular to the set lives under `packages/app/src/components/ubenchx/blackwell/`:

- `tests.ts`: the views, one `{ slug, group }` per test in menu order, with `group` the menu section (`memory` or `compute`), or `null` for an entry of its own after the sections (`tpc-skyline`, `core-memory-profile`). It holds no data, so the hub can import it on every uBenchX route. `UbenchxHub.tsx` holds the titles (`blackwellGroups`, `blackwellTests`) and builds the menu in `setMenu`.
- `<test>/data.json`, `<test>/result.ts`, `<test>/view-model.ts`, `<test>/<Name>Content.tsx`: one folder per view. The view and the API both read the result module; `view-model.ts` holds the pure functions that pick the drawn series, the reference line and the CSV table for a selection, and the page computes no displayed value itself.
- `results.ts`: every result by slug, for the API. No page may import it, because it pulls in every data file.
- `units.ts`: the SM clock the source plots convert cycles to nanoseconds with (1,965 MHz), the ticks of a bytes axis (powers of two by default, labelled as bare KiB numbers) and the number formats.
- `BytesInFlightView.tsx`: the page of a view drawn against bytes in flight per SM, which the four memory views share: the hub with a Y-axis select and the view's own selects, one line chart and the source links. A view supplies its series, words and tooltip.
- `load.ts` and `load-strings.ts`: what the three views of loads from HBM share (async copy, TMA and their comparison): the two Y-axis choices (throughput and latency), the derived column `latency_ns`, the HBM reference of a throughput chart, and the words of the Y-axis, the reference line and the tooltip.

The set reuses the Trainium3 set's shared modules without copies, so those keep their names: the result format (`trainium3/dataset.ts`: `parseTrainium3Dataset`, `buildTrainium3Result`, `Trainium3Result`), the chart (`Trn3LineChart`), the selectors (`Trn3Select`, `Trn3MultiSelect`), the palette and the source-link footer (`Trn3Footer`, whose `set` prop starts the test id: `blackwell-<test>-sources`). A change to one of them changes both sets.

Conventions the views share:

- Under its chart a view shows only the links to its source files at the pinned commit. What a result measures, how and with which limitations is in the API's `metadata` and in the view's page under `docs/ubenchx-blackwell/`.
- A legend names the series only, under a small heading that says what the series stand for (for example "Load size"); it carries no values.
- A reference is a dotted labelled line, not a legend entry. A throughput chart of loads from HBM has the 8 TB/s of B200 HBM, the "Theoretical Max" of the source plots; the multicast view has none, as its figure.
- Bytes in flight are in KiB: the axis label carries the unit and the ticks are bare numbers at the measured sizes, as in the source figures. The axis is logarithmic where the sizes double (the comparison, TMA, async copy latency) and linear where the figure's is (async copy throughput, the multicast sweep). On a plot too narrow for every tick label, ticks that would collide are left out. Throughput is in TB/s on every view, also where a source figure prints GB/s.
- The tensor core view (`mma`) is drawn against N, with the six measured N values at even steps as in the source figures, and against FLOPs per cycle, FLOP utilization (the share of the hardware peak of a precision and MMA mode, with a dotted line at 100%) or latency in SM cycles. On the throughput axis a dotted line marks each hardware peak of the drawn series. Its legend lists the precisions under one heading per selected combination of MMA mode, AB layout and M size; a precision keeps its colour, and line styles follow the article's figures (TS solid and SS dashed, the larger M solid and the smaller dashed).
- Where several configurations were measured at one bytes in flight, all of them are drawn: the line goes through the best (the highest throughput, the lowest median latency) and the others are faint dots in the series colour (`Trn3Series.scatter`), each with its own tooltip.
- Under its title a view prints only the benchmark configuration its plotted points share (CTAs per SM, threads per CTA and the like), composed from `extras.configuration` of its result, which the API serves too.
- The Chinese pages exist and are served, with English copy for now: the strings of a view are one `EN` object used for both locales (`STRINGS = { en: EN, zh: EN }`) until the copy is translated in one pass.

## Data provenance

Every data file is generated from result files of microbench-blackwell at one pinned commit (`9a068d853d5c3676939eb46fe21ff6d6a2a4133b`) and records each file's path and SHA-256 under `sources`. The generators are in `packages/app/scripts/ubenchx-blackwell/` (Python 3.10+, standard library only):

```bash
python3 packages/app/scripts/ubenchx-blackwell/async_copy.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/tma.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/async_copy_vs_tma.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/tma_multicast.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/mma.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/mma_in_flight.py /path/to/microbench-blackwell
bun run fmt:fix
```

The clone is data, not code to trust: to keep Python from importing anything from it or from the current directory, run a generator isolated, with only the scripts folder on the module path, for example `python3 -I -c 'import sys, runpy; d = "packages/app/scripts/ubenchx-blackwell"; sys.path.insert(0, d); sys.argv = [d + "/tma.py", "/path/to/microbench-blackwell"]; runpy.run_path(sys.argv[0], run_name="__main__")'`.

A generator refuses to run unless the clone is at the pinned commit and each source file has its pinned SHA-256. It keeps every row of a result file and writes values without rounding. Where the repository's plot draws an envelope over several configurations (the highest throughput, or the lowest latency, at each bytes in flight), the generator keeps all of them and marks the drawn one with `best`, so the API serves the whole sweep and the page draws the plot's line.

The result files record no driver, CUDA or Nsight Compute version and no run date; each result says so under `limitations`. The benchmarks that have code but no result file in the repository (`dsmem_throughput`, `elementwise_throughput`, `sm_l2_distance`, `tma_throughput`) have no view.

## API

`GET /api/v1/views/ubenchx?hardware=blackwell&test=<slug>` returns the result of one test, with the shape of a Trainium3 result: `hardware`, `test`, `params`, `metadata` (sources with `url`, `run`, `method`, `limitations`) and `charts`. `tpc-skyline` is the exception: it returns `tpcSkyline.gpus` and `smL2Distance.gpus`, with no `charts` and no top-level `metadata`. `core-memory-profile` has the common shape with no chart: `charts` is empty and the matrix is under `extras.profile`. `test=all` (the default with `hardware=blackwell`) returns `tests` and `results` keyed by slug. `gpu` is rejected with `hardware=blackwell`, and a test of another set is rejected with 400. The route serves every accelerator set through one function (`setResponse` in `src/app/api/v1/views/ubenchx/route.ts`).

Selectors on a Blackwell page choose which of the returned charts, columns and rows are drawn. They are presentation-only: the API returns all of them in one response.

## Adding a view

1. Generator in `packages/app/scripts/ubenchx-blackwell/`, then `data.json`, `result.ts` and a result test that pins values from the upstream files.
2. `view-model.ts` with its test, the view component, and the two pages under `src/app/ubx/blackwell/<slug>/` and `src/app/zh/ubx/blackwell/<slug>/`.
3. One line in `tests.ts`, the title in `UbenchxHub.tsx` (both locales), one line in `results.ts`.
4. The test's note in `src/lib/views-api/docs/ubenchx-blackwell.ts` (English and Chinese), the digests in `api-route-catalog.ts`, and its section in the skills reference (`packages/skills/skills/inferencex-api/references/dashboard-views.md`, then `node packages/skills/scripts/update-integrity.mjs`).
5. A suite in `packages/app/cypress/support/ubenchx-blackwell/`, called from `cypress/e2e/ubenchx.cy.ts`.
6. Route budgets for the two new routes, a row in the table above and a page under `docs/ubenchx-blackwell/`.
