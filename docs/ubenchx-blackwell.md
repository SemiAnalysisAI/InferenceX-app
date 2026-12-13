# uBenchX Blackwell microbenchmark set

"Blackwell" is the third segment of the uBenchX hub's benchmark-set switcher, after "Cross-hardware" and "Trainium3". It opens `/ubx/blackwell/async-copy`; `/ubx/blackwell` and `/zh/ubx/blackwell` redirect there. The set holds the microbenchmarks of one NVIDIA B200 that the SemiAnalysis article "Dissecting Nvidia Blackwell" discusses, read from the result files of the public [microbench-blackwell](https://github.com/SemiAnalysisAI/microbench-blackwell) repository. The switcher, the shared chart and the shape of a result are those of the [Trainium3 set](./ubenchx-trainium3.md); this page covers what is particular to Blackwell.

The segment carries NVIDIA's green mark (`nvidia-color.svg` for both surfaces, since it reads on light and on dark). The Microbenchmark menu has two sections, Memory and Compute, with a view a step in from the name of its section. One menu entry is one page and one graph, with the view's selectors in the hub's Chart config panel.

## Views

| Test                | Page                               | Section | Notes                                                          |
| ------------------- | ---------------------------------- | ------- | -------------------------------------------------------------- |
| `async-copy`        | `/ubx/blackwell/async-copy`        | Memory  | [Async copy (LDGSTS)](./ubenchx-blackwell/async-copy.md)       |
| `tma`               | `/ubx/blackwell/tma`               | Memory  | [TMA](./ubenchx-blackwell/tma.md)                              |
| `async-copy-vs-tma` | `/ubx/blackwell/async-copy-vs-tma` | Memory  | [Async copy vs. TMA](./ubenchx-blackwell/async-copy-vs-tma.md) |
| `tma-multicast`     | `/ubx/blackwell/tma-multicast`     | Memory  | [TMA multicast](./ubenchx-blackwell/tma-multicast.md)          |

The floorsweep and die-to-die figures of the article are not in this set: the TPCs per GPC of B200 are on the cross-hardware TPC Skyline page and the SM to L2 distances on `/ubx/sm-l2-distance`, both measured through InferenceX `ubenchX/`.

## Layout

Everything particular to the set lives under `packages/app/src/components/ubenchx/blackwell/`:

- `tests.ts`: the views, one `{ slug, group }` per test in article order, with `group` the menu section (`memory` or `compute`). It holds no data, so the hub can import it on every uBenchX route. `UbenchxHub.tsx` holds the titles (`blackwellGroups`, `blackwellTests`) and builds the menu in `setMenu`.
- `<test>/data.json`, `<test>/result.ts`, `<test>/view-model.ts`, `<test>/<Name>Content.tsx`: one folder per view. The view and the API both read the result module; `view-model.ts` holds the pure functions that pick the drawn series, the reference line and the CSV table for a selection, and the page computes no displayed value itself.
- `results.ts`: every result by slug, for the API. No page may import it, because it pulls in every data file.
- `units.ts`: the SM clock the source plots convert cycles to nanoseconds with (1,965 MHz), the power-of-two ticks of a bytes axis and the number formats.
- `BytesInFlightView.tsx`: the page of a view drawn against bytes in flight per SM, which the four memory views share: the hub with a Y-axis select and the view's own selects, one line chart and the source links. A view supplies its series, words and tooltip.
- `load.ts` and `load-strings.ts`: what the three views of loads from HBM share (async copy, TMA and their comparison): the Y-axis choices (throughput, MBU, latency), the derived columns `mbu_pct` and `latency_ns`, the HBM reference in the unit of the Y-axis, and the words of the Y-axis, the reference line and the tooltip.

The set reuses the Trainium3 set's shared modules without copies, so those keep their names: the result format (`trainium3/dataset.ts`: `parseTrainium3Dataset`, `buildTrainium3Result`, `Trainium3Result`), the chart (`Trn3LineChart`), the selectors (`Trn3Select`, `Trn3MultiSelect`), the palette and the source-link footer (`Trn3Footer`, whose `set` prop starts the test id: `blackwell-<test>-sources`). A change to one of them changes both sets.

Conventions the views share:

- Under its chart a view shows only the links to its source files at the pinned commit. What a result measures, how and with which limitations is in the API's `metadata` and in the view's page under `docs/ubenchx-blackwell/`.
- A legend names the series only, under a small heading that says what the series stand for (for example "Load size"); it carries no values.
- A reference is a dotted labelled line, not a legend entry. Throughput in TB/s has the 8 TB/s of B200 HBM, the "Theoretical Max" of the source plots; as memory bandwidth utilization (MBU, the name the Trainium3 memory views use) the line is at 100%.
- Bytes are on a log axis with ticks at powers of two; the multicast sweep, which runs in even steps, is on a linear axis. On a plot too narrow for every tick label, every second or third tick is kept. Throughput is in TB/s, as in the article.
- Where several configurations were measured at one bytes in flight, a line goes through the best of them (the highest throughput, the lowest median latency), and the tooltip says how many there were.
- The Chinese pages exist and are served, with English copy for now: the strings of a view are one `EN` object used for both locales (`STRINGS = { en: EN, zh: EN }`) until the copy is translated in one pass.

## Data provenance

Every data file is generated from result files of microbench-blackwell at one pinned commit (`9a068d853d5c3676939eb46fe21ff6d6a2a4133b`) and records each file's path and SHA-256 under `sources`. The generators are in `packages/app/scripts/ubenchx-blackwell/` (Python 3.10+, standard library only):

```bash
python3 packages/app/scripts/ubenchx-blackwell/async_copy.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/tma.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/async_copy_vs_tma.py /path/to/microbench-blackwell
python3 packages/app/scripts/ubenchx-blackwell/tma_multicast.py /path/to/microbench-blackwell
bun run fmt:fix
```

A generator refuses to run unless the clone is at the pinned commit and each source file has its pinned SHA-256. It keeps every row of a result file and writes values without rounding. Where the repository's plot draws an envelope over several configurations (the highest throughput, or the lowest latency, at each bytes in flight), the generator keeps all of them and marks the drawn one with `best`, so the API serves the whole sweep and the page draws the plot's line.

The result files record no driver, CUDA or Nsight Compute version and no run date; each result says so under `limitations`. The benchmarks that have code but no result file in the repository (`dsmem_throughput`, `elementwise_throughput`, `sm_l2_distance`, `tma_throughput`) have no view.

## API

`GET /api/v1/views/ubenchx?hardware=blackwell&test=<slug>` returns the result of one test, with the shape of a Trainium3 result: `hardware`, `test`, `params`, `metadata` (sources with `url`, `run`, `method`, `limitations`) and `charts`. `test=all` (the default with `hardware=blackwell`) returns `tests` and `results` keyed by slug. `gpu` is rejected with `hardware=blackwell`, and a test of another set is rejected with 400. The route serves every accelerator set through one function (`setResponse` in `src/app/api/v1/views/ubenchx/route.ts`).

Selectors on a Blackwell page choose which of the returned charts, columns and rows are drawn. They are presentation-only: the API returns all of them in one response.

## Adding a view

1. Generator in `packages/app/scripts/ubenchx-blackwell/`, then `data.json`, `result.ts` and a result test that pins values from the upstream files.
2. `view-model.ts` with its test, the view component, and the two pages under `src/app/ubx/blackwell/<slug>/` and `src/app/zh/ubx/blackwell/<slug>/`.
3. One line in `tests.ts`, the title in `UbenchxHub.tsx` (both locales), one line in `results.ts`.
4. The test's note in `src/lib/views-api/docs/ubenchx-blackwell.ts` (English and Chinese), the digests in `api-route-catalog.ts`, and its section in the skills reference (`packages/skills/skills/inferencex-api/references/dashboard-views.md`, then `node packages/skills/scripts/update-integrity.mjs`).
5. A suite in `packages/app/cypress/support/ubenchx-blackwell/`, called from `cypress/e2e/ubenchx.cy.ts`.
6. Route budgets for the two new routes, a row in the table above and a page under `docs/ubenchx-blackwell/`.
