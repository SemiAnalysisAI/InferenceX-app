# Adding Models, GPUs, Precisions, Sequences and Frameworks

## Order and workflow

- Merge and deploy the `packages/constants` registry entry before the first official run with the new entity. Ingest skips rows it cannot map (CI reports them), and recovering them takes a re-ingest.
- `?unofficialrun=` overlays plot unregistered models and GPUs under their raw prefix and runner base. That is a preview, not a substitute for the registry entry.
- First ask for the PR or GitHub Actions run URL, before reading files or asking anything else; a run makes a first-try correct entry far more likely.
- Read the run with `gh api repos/<owner>/<repo>/actions/runs/<id> --jq '.name'` and `gh run view <id> --repo <owner>/<repo>` (not `--log`). Artifact and job names carry the DB key prefix (`glm5` in `bmk_glm5_1k1k_fp8_sglang_...`), HF path, GPU, precision, framework and sequence.
- Present what you inferred and ask only for what artifacts cannot show. No entity type needs a DB schema or ingest change.

## What only the user can supply

- Model: category (default, experimental, maintenance, deprecated or hidden), display-name preferences, extra HF or mount paths.
- GPU: vendor and architecture codename, display label, all-in power per GPU in kW, cost in $/GPU/hr (owning at large hyperscaler volume; renting on a 3-year commit), TDP, legend sort position, full specs for the GPU Specs tab.
- Framework: quote the exact artifact name with the framework segment marked, and ask whether to store it as-is or normalize it, citing the current normalizations `sglang-disagg` → `mori-sglang` and `dynamo-trtllm` → `dynamo-trt`.

## Registry judgment

- A point release of an existing model joins that model's `dbKeys`, with a `releaseNames` entry when it has its own name, instead of getting a new entry.
- `releaseDate` is the day the weights became public, with its source in a comment; omit it when it cannot be sourced.
- Add to `MODEL_TO_KEY` only paths seen in the run. `MODEL_PREFIX_ALIASES` is needed only when the prefix differs from the DB key after stripping the precision suffix (`gptoss` → `gptoss120b`).
- Unpublished all-in power or cost is `null`, never a placeholder, so dashboards omit that value. `tdp` cannot be null and shows on chip pages and the GPU power chart, so an unverified TDP carries an "unverified placeholder" comment.
- The `DESCRIPTION` SEO strings of `/compare` and `/compare-per-dollar`, and their `/zh` copies, hardcode a sample model list; add the model if it belongs there.
- `MODEL_ARCHITECTURES` is optional (no entry, no architecture diagram) but expected; use verified `config.json` values.
- A new engine family also updates `frameworkFamily()`, `FRAMEWORK_FAMILIES`, the framework enums in the inference and historical API docs, and the `packages/skills` dashboard-view guide, covering official and overlay filtering.

## Launches and follow-up

- Only an existing model can be featured. Each launch replaces the previous banner, modal and `*-launch` preset: use new storage keys so users who dismissed the last launch see this one, keep the old preset with `hidden: true` so old `?preset=` links in banners, shares and blog `DashboardCTA`s still resolve, and keep the `launch-banner` and `launch-modal` testIds.
- After adding any entity, offer to ingest the run and refresh the cache. Ask only whether the target is a local server or the public dashboard, then follow [Manual Run Ingest](./ingesting-runs.md).

## Not yet enforced

- `frameworkFamily()` (`packages/app/src/lib/catalog/framework-family.ts`) and `FRAMEWORK_FAMILIES` (`packages/app/src/components/inference/utils/quickFilters.ts`) are hand-synced; type the function's return as the list's keys.
- `PRECISION_SUFFIX` in `packages/db/src/etl/normalizers.ts` is a literal regex (`fp4`, `fp8`, `mxfp4`, `nvfp4`). A new precision that appears as a model-prefix suffix must be added to it, or the prefix stops resolving and ingest skips the rows.
- A GPU from a new vendor also needs the `Vendor` union, `getVendor()` (`packages/app/src/lib/charts/dynamic-colors.ts`) and the `VENDOR_OKLCH_ZONES` and `VENDOR_HSL_ZONES` colour zones extended; otherwise its chips draw in the `unknown` hue and no check fails.
