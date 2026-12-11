# uBenchX Trainium3 microbenchmark set

The uBenchX hub has a Hardware menu on every view. "All hardware" lists the cross-vendor microbenchmarks (`/ubx/mem-bw`, `/ubx/tpc-skyline`, `/ubx/core-memory-profiles`). "Trainium3" opens `/ubx/trainium3/<test>` and swaps the Microbenchmark menu for the Trainium3 set, grouped like Section 2 (Microbenchmarks) of the SemiAnalysis Trainium3 article: Memory, Tensor Engine, Transcendental Functions, Communication, Topology. `/ubx/trainium3` redirects to the first test. Every page has a `/zh` sibling and is `noindex`, like the rest of uBenchX.

A page that has its own device filter (core memory-access profiles) passes it to the hub as `hardwareFilter`, and its devices appear as extra options of the same Hardware menu.

## Views

| Test            | Page                           | Notes                                                 |
| --------------- | ------------------------------ | ----------------------------------------------------- |
| `hbm-bandwidth` | `/ubx/trainium3/hbm-bandwidth` | [HBM bandwidth](./ubenchx-trainium3/hbm-bandwidth.md) |

The two Trainium3 series on the cross-vendor `/ubx/mem-bw` chart (HBM-to-HBM copy) are documented in [Trainium3 copy bandwidth](./ubenchx-trainium3-bandwidth.md).

## Layout

Everything lives under `packages/app/src/components/ubenchx/trainium3/`:

- `tests.ts`: the menu. One `{ slug, group }` per test, in article order. It holds no data, so the hub can import it on every uBenchX route. `UbenchxHub.tsx` holds the English and Chinese titles.
- `dataset.ts`: the shape of a result. A data file keeps rows as compact tuples; `parseTrainium3Dataset` validates it at module load and `buildTrainium3Result` expands it once into `{ test, metadata, charts, tables?, extras? }`. A chart has an x axis, metrics with units, dimensions, references and series whose rows are objects keyed by column. Derivations (a share of a reference, a ratio) are declared per chart and marked `derived`.
- `<test>/data.json`, `<test>/result.ts`, `<test>/<Name>Content.tsx`: one folder per view. The view and the API both read the result module, so they cannot disagree; a view must not compute a displayed quantity anywhere else.
- `results.ts`: every result by slug, for the API. No page may import it, because it pulls in every data file.
- `Trn3LineChart.tsx`, `Trn3Select.tsx`, `Trn3Footer.tsx`, `palette.ts`: the shared chart (legend toggles, tooltips, zoom, CSV export, dotted reference lines, ringed flagged points), a labelled select for the "Chart config" panel, the notes/methodology/sources block, and a fixed eight-slot categorical palette validated for light and dark surfaces. A colour follows its entity: a series keeps its slot in every selector state.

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
2. The view component with a component-local `STRINGS = { en, zh }`, and the two pages under `src/app/ubx/trainium3/<slug>/` and `src/app/zh/ubx/trainium3/<slug>/`.
3. One line in `tests.ts`, the two titles in `UbenchxHub.tsx`, one line in `results.ts`.
4. The test's note in `src/lib/views-api/docs/ubenchx-trainium3.ts` (English and Chinese), the digests in `api-route-catalog.ts`, and its section in the skills reference (`packages/skills/skills/inferencex-api/references/dashboard-views.md`, then `node packages/skills/scripts/update-integrity.mjs`).
5. A suite in `packages/app/cypress/support/ubenchx-trainium3/`, called from `cypress/e2e/ubenchx.cy.ts`.
6. Route budgets for the two new routes, and a page under `docs/ubenchx-trainium3/`.
