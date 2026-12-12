# uBenchX Trainium3 microbenchmark set

The uBenchX hub card has a benchmark-set switcher on every view, between its header and its control panels: the label "Benchmark set" and one segment per set. "Cross-hardware" is the set that compares accelerators on the same microbenchmarks (`/ubx/mem-bw`, `/ubx/tpc-skyline`, `/ubx/core-memory-profiles`); apart from the switcher, those pages and their controls are as they were. "Trainium3" opens `/ubx/trainium3/<page>`, where the Microbenchmark menu lists three pages: Memory Bandwidth, Compute Throughput (the tensor engine views and the transcendental functions) and Communication Bandwidth (the collectives, the topology and its heatmaps). A page draws the views of its group one after another, in the order of Section 2 (Microbenchmarks) of the SemiAnalysis Trainium3 article. Every view is a section of its page: a card with the view's name and its own "Chart config" panel, then its graph. The hub holds the set switcher and the menu alone. The view's slug is the anchor of its section (`/ubx/trainium3/compute-throughput#power-throttling`). `/ubx/trainium3` redirects to the first page. Every page has a `/zh` sibling and is `noindex`, like the rest of uBenchX.

The switcher is driven by `UBENCHX_SETS` in `UbenchxHub.tsx`, one entry per set in display order. `key` is the hub's `hardware` prop, the `hardware` value of the API and the end of the segment's test id (`ubenchx-set-<key>`); `path` is the page the segment opens, and the `/zh` prefix is kept; `label` is an accelerator's product name, while the cross-hardware set takes its name from the hub's strings. Choosing a set tracks `ubenchx_hardware_selected` with `gpu` set to the key. A page's own device filter (the Hardware select of core memory-access profiles) stays in that page's controls and has nothing to do with the switcher.

## Views

| Test                       | Page                                                                     | Notes                                                                       |
| -------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `hbm-bandwidth`            | `/ubx/trainium3/memory-bandwidth#hbm-bandwidth`                          | [HBM bandwidth](./ubenchx-trainium3/hbm-bandwidth.md)                       |
| `psum-sbuf-bandwidth`      | `/ubx/trainium3/memory-bandwidth#psum-sbuf-bandwidth`                    | [PSUM and SBUF bandwidth](./ubenchx-trainium3/psum-sbuf-bandwidth.md)       |
| `systolic-array`           | `/ubx/trainium3/compute-throughput#systolic-array`                       | [Systolic array model](./ubenchx-trainium3/systolic-array.md)               |
| `matmul-performance`       | `/ubx/trainium3/compute-throughput#matmul-performance`                   | [Matmul performance](./ubenchx-trainium3/matmul-performance.md)             |
| `power-throttling`         | `/ubx/trainium3/compute-throughput#power-throttling`                     | [Power throttling](./ubenchx-trainium3/power-throttling.md)                 |
| `transcendental-functions` | `/ubx/trainium3/compute-throughput#transcendental-functions`             | [Transcendental functions](./ubenchx-trainium3/transcendental-functions.md) |
| `intra-lnc-communication`  | `/ubx/trainium3/intra-lnc-communication` (its own page, not in the menu) | [Intra-LNC communication](./ubenchx-trainium3/intra-lnc-communication.md)   |
| `collectives`              | `/ubx/trainium3/communication-bandwidth#collectives`                     | [Collectives](./ubenchx-trainium3/collectives.md)                           |
| `topology`                 | `/ubx/trainium3/communication-bandwidth#topology`                        | [UltraServer topology](./ubenchx-trainium3/topology.md)                     |
| `heatmap`                  | `/ubx/trainium3/communication-bandwidth#heatmap`                         | [Heatmap](./ubenchx-trainium3/heatmap.md)                                   |

The two Trainium3 series on the cross-vendor `/ubx/mem-bw` chart (HBM-to-HBM copy) are documented in [Trainium3 copy bandwidth](./ubenchx-trainium3-bandwidth.md).

## Layout

Everything lives under `packages/app/src/components/ubenchx/trainium3/`:

- `tests.ts`: the views and the pages. `TRAINIUM3_TESTS` has one `{ slug, group }` per view, in article order (the API's `test` values); `TRAINIUM3_PAGES` has one `{ slug, group }` per page of the menu (`memory-bandwidth`, `compute-throughput`, `communication-bandwidth`). `trainium3PageTests(page)` gives the views a page draws and `trainium3TestPath(view)` the address of a view (`<page>#<view>`). It holds no data, so the hub can import it on every uBenchX route. `UbenchxHub.tsx` holds the English and Chinese names of the pages, `Trn3View.tsx` those of the views. A view marked `unlisted: true` is on no page of the menu and keeps a page of its own at its slug, its `/zh` sibling and its API test; on that page the menu lists it after the three pages (`trainium3MenuEntries`). Intra-LNC communication is unlisted: the Collectives view draws its `sendrecv` measurement as the intra-LNC world size of all-gather. No page links to it.
- `Trn3Page.tsx`, `Trn3View.tsx`, `pages/`: a page (`Trn3Page`) is the hub and then the views of its group in registry order; its `views` prop must hold every view of the group, so a view added to `tests.ts` does not compile until its page draws it. A view wraps its content in `Trn3View`: a `<section id="<slug>">` with the view's name as an `h2`, its selectors in a "Chart config" panel of its own, and then its chart card, whose title is an `h3`. Several charts share a page, so a legend entry's checkbox id carries its chart's id (`idScope`).
- `Trn3AnchorHold.tsx`: a page opened at a view's anchor keeps that section where it stands while the page settles (the views above it draw their charts, and Power Throttling fetches its timelines after the first paint and then grows). Safari has no scroll anchoring, and Chrome's did not hold this page in the tests. The component is the first of the page and reads the section's place in a layout effect, before a view has drawn; every time the page changes height it scrolls by as much as the section moved, with the browser's own scroll anchoring off for the page meanwhile. A scroll moves the place to keep by as much as the page scrolled, so the reader is never pulled back; a wheel, a touch, a click or a key ends the hold, and so do ten seconds.
- `dataset.ts`: the shape of a result. A data file keeps rows as compact tuples; `parseTrainium3Dataset` validates it at module load and `buildTrainium3Result` expands it once into `{ test, metadata, charts, tables?, extras? }`. A chart has an x axis, metrics with units, dimensions, references and series whose rows are objects keyed by column. Derivations (a share of a reference, a ratio) are declared per chart and marked `derived`.
- `<test>/data.json`, `<test>/result.ts`, `<test>/<Name>Content.tsx`: one folder per view. The view and the API both read the result module, so they cannot disagree; a view must not compute a displayed quantity anywhere else.
- A view may draw another view's result in a second form and then has no data file of its own: the Heatmap view builds its result (`heatmap/result.ts`) from the topology's, cell by cell, with the lookup its page draws from.
- `results.ts`: every result by slug, for the API. No page may import it, because it pulls in every data file.
- `Trn3LineChart.tsx`, `Trn3Select.tsx`, `Trn3MultiSelect.tsx`, `Trn3Footer.tsx`, `legend-name.ts`, `motion.ts`, `palette.ts`: the shared chart (legend toggles, small legend headings that group the series of one scope, engine, condition or switch tray, with the heading added to an entry's accessible name by `trainium3LegendName` (also used by the matmul chart) so that the same label under two headings reads differently, tooltips, zoom, CSV export, dotted reference lines, ringed flagged points, a band above a line up to a second value of each point, a fixed axis range, series drawn as a line without markers, a key under the legend, and, where a view asks for it (`motion`), lines and bands that glide to their new values when the points of a series are replaced while the chart stays on the page), a labelled select and a labelled multi-select dropdown for the "Chart config" panel (the dashboard's `MultiSelect`, as on the Precision control of the inference charts: one removable chip per selected option, and at least one option stays selected), the line of source links under a chart, and a fixed eight-slot categorical palette validated for light and dark surfaces. A colour follows its entity: a series keeps its slot in every selector state.
- Under its chart a view shows only the links to its source files at the pinned commit (`Trn3Footer`). It has no notes and no methodology fold: what a result measures, how it was measured and its limitations are in the API's `metadata` and in the view's page under `docs/ubenchx-trainium3/`. A model without source files (the systolic array) shows nothing there. Control hints and the tooltips stay.
- A graph that draws several API charts at once puts them in a `<test>/view-model.ts`: pure functions that pick the drawn series (keyed `<API chart id>/<API series key>`), their references and the CSV table from the result, tested against the API rows. `merge-tables.ts` stacks the charts' tables into one CSV table.
- Chart conventions: a dash pattern distinguishes a second scope or condition of the same entity; a series may name the series a reference line belongs to, so the line and its share of the y range leave with them; `marker: 'open'` draws rings instead of filled dots for a series that lies on another one, and `marker: 'none'` draws the line alone for a series sampled so densely that markers would hide its dash pattern (each point keeps its tooltip); a log y axis (`log-axis.ts`) labels 1, 2 and 5 of each decade while that gives at most ten labels, and whole decades beyond, with a margin past the outermost label when a point sits on it; and when points of several series sit at the same place, the tooltip of the topmost one is followed by a short card for each point under it (`coincident.ts`), because the pointer reaches only the topmost.

## Data provenance

Every data file is generated from result files of [InferenceX](https://github.com/SemiAnalysisAI/InferenceX) `ubenchX/` at one pinned commit, and records each file's path and SHA-256 under `sources`. The generators are in `packages/app/scripts/ubenchx-trainium3/` (Python 3.10+, standard library only):

```bash
python3 packages/app/scripts/ubenchx-trainium3/hbm_bandwidth.py /path/to/InferenceX
bun run fmt:fix
```

A generator refuses to run unless the clone is at the pinned commit and each source file has its pinned SHA-256. It applies the reduction of the upstream plot script and writes values without rounding. Reference lines are specification or model values and are labelled as such; a measurement that upstream flags (for example a partial capture) keeps its flag, and a missing measurement stays missing.

## API

`GET /api/v1/views/ubenchx?hardware=trainium3&test=<slug>` returns the result of one test: `hardware`, `test`, `params`, `metadata` (sources with `url`, `run`, `method`, `limitations`), `charts`, and `tables`/`extras` where a test has them. `test=all` (the default with `hardware=trainium3`) returns `tests` and `results` keyed by slug. `gpu` is rejected with `hardware=trainium3`. `hardware=all` (the default) is the cross-vendor API as before, and `params` reports the resolved `hardware`.

Selectors on a Trainium3 page (scope, metric, comparison, legend) choose which of the returned charts, columns and series are drawn. They are presentation-only: the API returns all of them in one response.

## Adding a view

1. Generator in `packages/app/scripts/ubenchx-trainium3/`, then `data.json`, `result.ts` and a result test that pins values from the upstream files.
2. The view component with a component-local `STRINGS = { en, zh }`, wrapped in `Trn3View`, and one entry in the `views` of its group's page component under `pages/`.
3. One line in `tests.ts`, the two names in `Trn3View.tsx`, one line in `results.ts`.
4. The test's note in `src/lib/views-api/docs/ubenchx-trainium3.ts` (English and Chinese), the digests in `api-route-catalog.ts`, and its section in the skills reference (`packages/skills/skills/inferencex-api/references/dashboard-views.md`, then `node packages/skills/scripts/update-integrity.mjs`).
5. A suite in `packages/app/cypress/support/ubenchx-trainium3/`, called from `cypress/e2e/ubenchx.cy.ts`.
6. The route budgets of its page (`/ubx/trainium3/<page>` and the `/zh` sibling), and a page under `docs/ubenchx-trainium3/`.

## Adding a set

A set for another accelerator follows the Trainium3 one: its own folder with a test registry like `trainium3/tests.ts`, pages under `/ubx/<key>/<page>`, one entry in `UBENCHX_SETS`, and its branch of the hub's props and Microbenchmark menu. The API takes the same key as a `hardware` value in the same PR; `UbenchxHub.test.ts` fails until it does.
