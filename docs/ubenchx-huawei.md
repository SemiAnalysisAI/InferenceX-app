# uBenchX Ascend 950PR microbenchmark set

"Ascend 950PR" is the fourth segment of the uBenchX hub's benchmark-set switcher, after "Cross-hardware", "Trainium3" and "Blackwell". It opens the first view of its menu, `/ubx/huawei/core-memory-profile`; `/ubx/huawei` and `/zh/ubx/huawei` redirect there. The set holds the microbenchmarks of Huawei's Ascend 950PR. The switcher and the shape of a result are those of the [Trainium3 set](./ubenchx-trainium3.md); this page covers what is particular to the Huawei set.

The segment is named by the product and carries Huawei's mark before the name: the plain mark while another set is selected (`huawei.svg` on a light surface, `huawei-dark.svg` on a dark one, in the ink of the plain AWS logo) and the red mark once the set is the selected one (`huawei-color.svg` for both surfaces, since the red reads on light and on dark). The red mark is the `selected` pair of the set's `logo` in `UBENCHX_SETS` and follows the button's pressed state, so it changes at the click. The key of the set is `huawei`: the hub's `hardware` prop, the `hardware` value of the API and the path segment. The Microbenchmark menu has two sections, Memory and Compute, with a view a step in from the name of its section; a section without a view is not drawn.

## Views

| Test                  | Page                              | Section | Notes                                                           |
| --------------------- | --------------------------------- | ------- | --------------------------------------------------------------- |
| `core-memory-profile` | `/ubx/huawei/core-memory-profile` | Memory  | [Core memory-access profile](./ubenchx-ascend-core-profiles.md) |

The Ascend 950PR results that compare it with other accelerators stay in the cross-hardware set: its copy bandwidth on `/ubx/mem-bw` and its [SKU configurations](./ubenchx-huawei-skus.md) on `/ubx/tpc-skyline`.

## Layout

Everything particular to the set lives under `packages/app/src/components/ubenchx/huawei/`:

- `tests.ts`: the views, one `{ slug, group }` per test in menu order, with `group` the menu section (`memory` or `compute`). It holds no data, so the hub can import it on every uBenchX route. `UbenchxHub.tsx` holds the titles (`huaweiGroups`, `huaweiTests`) and builds the menu in `setMenu`.
- `<test>/result.ts` and `<test>/<Name>Content.tsx`: one folder per view. The view and the API both read the result module, so they cannot disagree, and the page computes no displayed value itself.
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
5. A suite in `packages/app/cypress/support/ubenchx-huawei/`, called from `cypress/e2e/ubenchx.cy.ts`.
6. Route budgets for the two new routes, and a row in the table above.

The switcher opens the first test of `tests.ts`. A view placed before `core-memory-profile` becomes the set's first page: the `/ubx/huawei` redirect in `next.config.ts`, its case in `next-config.test.ts` and the set's path in `UbenchxHub.test.ts` then name that view.
