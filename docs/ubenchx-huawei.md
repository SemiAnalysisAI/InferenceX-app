# uBenchX Ascend 950PR microbenchmark set

"Ascend 950PR" is the fourth segment of the uBenchX hub's benchmark-set switcher, after "Rubin SM107", "Trainium3" and "Blackwell SM100", and before "Cross-hardware". It opens the first view of its menu, `/ubx/huawei/concurrent-pointer-chases`; `/ubx/huawei` and `/zh/ubx/huawei` redirect there. The set holds the microbenchmarks of Huawei's Ascend 950PR. The switcher and the shape of a result are those of the [Trainium3 set](./ubenchx-trainium3.md); this page covers what is particular to the Huawei set.

The segment is named by the product and carries Huawei's mark before the name: the plain mark while another set is selected (`huawei.svg` on a light surface, `huawei-dark.svg` on a dark one) and the red mark once the set is the selected one (`huawei-color.svg` for both surfaces, since the red reads on light and on dark). The red mark is the `selected` pair of the set's `logo` in `UBENCHX_SETS` and follows the button's pressed state, so it changes at the click. The key of the set is `huawei`: the hub's `hardware` prop, the `hardware` value of the API and the path segment. The Microbenchmark menu has two sections, Memory and Compute, with a view a step in from the name of its section; a section without a view is not drawn.

## Views

| Test                        | Page                                    | Section | Notes                                                                      |
| --------------------------- | --------------------------------------- | ------- | -------------------------------------------------------------------------- |
| `concurrent-pointer-chases` | `/ubx/huawei/concurrent-pointer-chases` | Memory  | [Concurrent pointer chases](./ubenchx-huawei/concurrent-pointer-chases.md) |
| `core-memory-profile`       | `/ubx/huawei/core-memory-profile`       | Memory  | [Core memory-access profile](./ubenchx-ascend-core-profiles.md)            |
| `die-sharing-groups`        | `/ubx/huawei/die-sharing-groups`        | Memory  | [Die sharing groups](./ubenchx-huawei/die-sharing-groups.md)               |
| `gemm`                      | `/ubx/huawei/gemm`                      | Compute | [GEMM](./ubenchx-huawei/gemm.md)                                           |
| `aicpu-offload`             | `/ubx/huawei/aicpu-offload`             | Compute | [AICPU vs host CPU](./ubenchx-huawei/aicpu-offload.md)                     |

The Ascend 950PR results that compare it with other accelerators stay in the cross-hardware set: its copy bandwidth on `/ubx/mem-bw` and its [SKU configurations](./ubenchx-huawei-skus.md) on `/ubx/tpc-skyline`.

## Views read from the article's figures

Four views (`concurrent-pointer-chases`, `die-sharing-groups`, `gemm`, `aicpu-offload`) show results of the SemiAnalysis article "The Huawei-DeepSeek Symbiosis" whose raw result files are not in a repository. Their data files are generated from the article's figures, which are files of this repository (`packages/app/public/images/huawei-deepseek/`), pinned by the commit that added them (`6297b9689692ec18052d6fb9bb24ac1a527b7d31`) and by SHA-256. The generators are in `packages/app/scripts/ubenchx-huawei/`:

```bash
python3 packages/app/scripts/ubenchx-huawei/die_sharing_groups.py
python3 packages/app/scripts/ubenchx-huawei/gemm.py
# The two digitizers need Pillow and NumPy.
python3 -m venv .venv && .venv/bin/pip install pillow numpy
.venv/bin/python packages/app/scripts/ubenchx-huawei/concurrent_pointer_chases.py
.venv/bin/python packages/app/scripts/ubenchx-huawei/aicpu_offload.py
bun run fmt:fix
```

A generator refuses to run unless its figure has the pinned SHA-256. Every one of these results states how its values were obtained under `extras.provenance`, which `huawei/provenance.ts` reads (`huaweiProvenance`):

| `kind`        | Meaning                                                                                                                                                                                                                                         | Views                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `transcribed` | Printed in the figure as a label or a number, and copied exactly.                                                                                                                                                                               | `die-sharing-groups`, `gemm`                 |
| `digitized`   | Read back from the plotted marks against axes calibrated on the grid lines. `columns` lists the digitized columns and `precision` gives one pixel of the figure in each column's unit. Values are stored a little finer than that and no finer. | `concurrent-pointer-chases`, `aicpu-offload` |
| `measured`    | From result files.                                                                                                                                                                                                                              | none yet                                     |

A digitized or transcribed value is never presented as a raw measurement: `metadata.method` and `metadata.limitations` say what it is, a digitized view says so in its caption, in its tooltips and in the notes of its CSV export, and a gap in a figure (a whisker end hidden under its marker) stays `null`. The digitized files are provisional. When the raw runs are available, a generator that reads them replaces the digitizer with the same chart id and columns, `kind` becomes `measured`, and the view, which reads the provenance from its result, drops the wording by itself.

`huawei/figure-sources.ts` holds the pinned commit for the result tests.

Two of these views are not line charts, and share `huawei/HuaweiBandChart.tsx`: the frame of the Trainium3 line chart (caption, Chart / Table switch, sidebar legend with toggles and a key under it, hover card, CSV and PNG export, attribution and source links) round an axis of named rows, with the marks drawn by the view (the GEMM bars, the AICPU markers and whiskers). Its hint line stands small at the top right above the plot, where the line chart has its zoom hint, and under the plot when the plot is too narrow for it or when the view draws above the plot (`hint="below"`). On a drawing narrower than 480 px a view may give shorter row labels (`shortBandLabel`); a row keeps its full name for a screen reader. The die sharing groups view is an HTML schematic in the frame of the Trainium3 heatmap. The pointer-chase view is the Trainium3 line chart itself.

## Layout

Everything particular to the set lives under `packages/app/src/components/ubenchx/huawei/`:

- `tests.ts`: the views, one `{ slug, group }` per test in menu order, with `group` the menu section (`memory` or `compute`). It holds no data, so the hub can import it on every uBenchX route. `UbenchxHub.tsx` holds the titles (`huaweiGroups`, `huaweiTests`) and builds the menu in `setMenu`.
- `<test>/result.ts` and `<test>/<Name>Content.tsx`: one folder per view (the figure views also have `data.json` and a `view-model.ts` of pure functions with its test). The view and the API both read the result module, so they cannot disagree, and the page computes no displayed value itself.
- `results.ts`: every result by slug, for the API. No page may import it, because it pulls in every data file.

A result has the shape of a Trainium3 one (`trainium3/dataset.ts`: `Trainium3Result`), and a view may use the Trainium3 set's shared chart, selectors and source-link footer, as the [Blackwell set](./ubenchx-blackwell.md) does. A view without a chart, such as the core memory-access profile, returns `charts: []` and puts its data under `extras`.

The Chinese pages exist and are served. A string that has no Chinese copy yet carries its English text with a `zh pending` comment until the copy is translated in one pass.

## API

`GET /api/v1/views/ubenchx?hardware=huawei&test=<slug>` returns the result of one test, with the shape of a Trainium3 result: `hardware`, `test`, `params`, `metadata` (sources with `url`, `run`, `method`, `limitations`), `charts` and, where a test has them, `tables` and `extras`. `test=all` (the default with `hardware=huawei`) returns `tests` and `results` keyed by slug. `gpu` is rejected with `hardware=huawei`, and a test of another set is rejected with 400. The route serves every accelerator set through one function (`setResponse` in `src/app/api/v1/views/ubenchx/route.ts`).

## Adding a view

1. The data file, `result.ts` and a result test that pins values from the source.
2. The view component, rendering `<UbenchxHub hardware="huawei" current="<slug>" />`, and the two pages under `src/app/ubx/huawei/<slug>/` and `src/app/zh/ubx/huawei/<slug>/`.
3. One line in `tests.ts`, the title in `UbenchxHub.tsx` (`huaweiTests`, both locales), one line in `results.ts`.
4. The test's note in `src/lib/views-api/docs/ubenchx-huawei.ts` (English and Chinese), the digests in `api-route-catalog.ts`, and its section in the skills reference (`packages/skills/skills/inferencex-api/references/dashboard-views.md`, then `node packages/skills/scripts/update-integrity.mjs`).
5. A suite in `packages/app/cypress/support/ubenchx-huawei/`, called from `cypress/e2e/ubenchx-huawei.cy.ts`.
6. Route budgets for the two new routes, and a row in the table above.

The switcher opens the first test of `tests.ts`. A view placed before `core-memory-profile` becomes the set's first page: the `/ubx/huawei` redirect in `next.config.ts`, its case in `next-config.test.ts` and the set's path in `UbenchxHub.test.ts` then name that view.
