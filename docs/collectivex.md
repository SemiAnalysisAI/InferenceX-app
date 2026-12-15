# CollectiveX

Design rationale for the CollectiveX tab's data pipeline. CollectiveX keeps its own Neon
database, filled by uploading the benchmark results that `collectivex/run.sh` writes on a
cluster: a `results/` directory holding `cases.json` (the requested cases, with the contract
`version`) plus one `<sku>/<case_id>.json` per measured case. The results are not stored in
`SemiAnalysisAI/InferenceX` or any other git repository; the database is their only store.
The API routes only read that database.

## One run per upload

Each upload is one new stored run: the latest stored run of the same `version` with the
uploaded files laid over it, keyed by `(sku, case_id)`.

- An uploaded file replaces that case's stored document; every other stored document is kept.
- The upload's `cases.json` is the new run's matrix. A stored document that is not runnable in
  it, or whose `version` differs, is dropped, and the plan names each dropped `sku/case_id`.
  A case the new `cases.json` still requests but nobody has measured yet stays `pending`.
- The merged set is validated as a whole before anything is written (below), so a kept
  stored document that no longer passes the checks stops the upload.
- When nothing is stored yet, the run is just the upload.
- A run with nothing measured is refused, never stored as an empty run, and the read
  queries hide any row whose summary measures nothing.

The stored row:

- `run_id` is the upload time in epoch seconds, raised to one past the highest `run_id`
  stored in any version when it would not exceed it (a clock behind the newest run, or two
  uploads in one second), so "latest" is still `ORDER BY run_id DESC`. Ids stay below 10^10,
  which migration `005_remove_lazy_ingest_runs.sql` enforces with a CHECK after deleting the
  retired lazy ingest's rows (keyed by GitHub Actions run id, so they would otherwise outrank
  every later run); the bound is `RUN_ID_LIMIT` in `results-upload.ts`.
- `source_sha` is the one `collectivex/` commit every uploaded document was measured from
  (`provenance.source_sha` on EP results, `runtime.source_sha` on swap_blocks results). An
  upload whose documents name different commits is refused with the files of each sha
  listed; upload them separately. Kept stored documents keep their own `source_sha`.
- `run_attempt` is 1, `source_branch` is null, `conclusion` is `success`, `generated_at` is
  the upload time (UTC, whole seconds), `matrix` is the uploaded `cases.json` and `summary`
  is the shared reader's `buildRunSummary`. `cx_run_docs` holds the merged documents
  verbatim.
- One transaction takes a fixed advisory lock (`pg_advisory_xact_lock`, shared by every
  CollectiveX write) and then one statement inserts the row and its documents, so a reader
  sees the old latest run or the new one, never a mix. Under the lock the write first checks
  that the highest stored `run_id` is still the one the upload merged against; if another
  run landed in between, nothing is written and the CLI asks for a rerun, so two concurrent
  uploads cannot drop each other's cases.

The DB stores raw documents; the shared reader (`packages/db/src/collectivex/reader.ts`)
assembles the dataset at read time, so a reader fix applies to stored runs without
re-ingesting. A contract change is a reader change plus a bump of the numeric `version` that
`cases.json` and every EP result carry.

## Ingest

`packages/db/src/collectivex/results-upload.ts` reads the directory: `cases.json` and every
`*.json` exactly one level down (`<sku>/<file>.json`). Other files, dot entries such as
`.shards`, and deeper directories are ignored; a symlink anywhere on that path is rejected.
Files above 4 MiB, or results above 256 MiB in total, are rejected. It then checks every
file the way the benchmark repo's own test does: the path is `<sku>/<case_id>.json` matching
the document's identity (EP case attempts by `identity.case_id` and
`identity.case_factors.sku`; swap_blocks results by `schema: collectivex-swap-blocks-v1`,
`case_id` and `runtime.sku`), the case is runnable in `cases.json`, the result was measured
from committed code (`source_dirty: false` and a 40-hex `source_sha`), an EP result carries
exactly the `cases.json` version, and no string holds an IPv4 address and no key names a
machine (`host`, `hosts`, `hostname`, `nodelist`, `slurm_nodelist`, `master_addr`,
case-insensitive). Each document is then assembled alone, so every failure names its file.
Each `(sku, case_id)` may appear only once in the matrix, even without a result.
For uploaded and retained EP attempts, the reader checks `workload`, `routing`,
`hidden`, `topk` and `experts` against the request. A replacement must also agree with
the stored document on all five fields, including missing values. A conflict stops the merge.

矩阵中的每个 `(sku, case_id)` 只能出现一次，即使该用例尚无结果。读取器会按用例定义核对
新上传及保留的 EP 结果，逐项检查 `workload`、`routing`、`hidden`、`topk` 和 `experts`。
替换结果时，这五个字段还须与已存储的结果一致，包括字段缺失的情况。发现冲突即终止合并。

- **CLI**: `bun run admin:db:ingest:collectivex (--dir <results-dir> --pr <n>... |
  --link-run <run_id> --pr <n>... | --delete-run <run_id>) [--yes] [--no-ssl]`. `--dir` reads and
  validates the directory, merges it over the latest stored run, links the run to the changelog
  entries of the named PRs (see [Changelog](#changelog)), prints the plan (run_id, source sha,
  how many uploaded, replaced, kept and dropped, each dropped case, and each entry with the cases
  it changes) and asks for confirmation unless `--yes` is given. It writes
  through `DATABASE_COLLECTIVEX_WRITE_URL` and never prints that URL. `--delete-run` deletes
  one stored run and its documents. After a write, when `APP_URL` and
  `VERCEL_INVALIDATE_SECRET` are set, it purges the cache with
  `POST ${APP_URL}/api/v1/invalidate?scope=collectivex` (Bearer auth, plus
  `x-vercel-protection-bypass` when `VERCEL_PROTECTION_BYPASS_SECRET` is set). A deletion adds
  `immediate=true`. Otherwise it says the dashboard updates when its cache expires or after
  the workflow below runs.
- **Workflow**: `.github/workflows/ingest-collectivex.yml` (`Ingest CollectiveX Results`) runs
  only on `workflow_dispatch`. With no input it applies pending migrations
  (`migrate-collectivex.ts --yes`) and purges the CollectiveX cache, for example after an
  upload made without the purge variables. With `delete_run` it also deletes that run before
  purging, and that purge is `immediate`. Every run shares one concurrency group that queues rather than cancels, and it
  alerts Slack on failure, like `ingest-operatorx`. It reads no GitHub repository.

There is no backfill and no prune: the results exist only in the database, so nothing can
rebuild a deleted run.

## Changelog

Every PR that changes what CollectiveX measures appends an entry to InferenceX
`collectivex/perf-changelog.yaml`: the PR link, the date, the pools it affects, optional suite,
backend, mode, phase, EP-size and precision selectors, and a description. An upload must name the
merged PRs it publishes with `--pr`. The CLI reads the file from InferenceX `main` (with Bun's YAML
parser) and refuses the upload unless every PR has an entry, the entries select every uploaded case,
and the results' `source_sha` is one of each PR's commits or contains its merge commit (GitHub API,
`GITHUB_TOKEN` when set). Each entry is stored in `cx_changelog_entries` against the run, with
`changes`: the previous and new status, kernel generation, library version and pair-period p50 of
every selected case the run changed. A case changed when its document differs by value from the
previous run's; key order does not count, because jsonb returns a stored document with its keys
reordered. `--link-run <run_id> --pr <n>` links a stored run, comparing it with the run before it,
and only warns on a provenance gap. `GET /api/v1/collectivex/changelog` serves the entries that
changed at least one case, and the CollectiveX page lists them under the support matrix. An entry
whose run changed none of its selected cases stays stored, so a later `--link-run` can rewrite it,
but is not served or listed.

## Operator runbook

**Upload results** from a cluster checkout after `collectivex/run.sh` finishes:

1. Apply migrations once per schema change: `bun run admin:db:migrate:collectivex` (or run
   the workflow with no input).
2. `bun run admin:db:ingest:collectivex --dir <path/to/collectivex/results> --pr <n>`, naming
   every merged PR the results publish, read the plan, and confirm. Upload one `source_sha` at a
   time.
3. If the CLI could not purge the cache, run the `Ingest CollectiveX Results` workflow with no
   input.

**Retract a bad run** at once with `--delete-run <run_id>` (or the workflow's `delete_run`).
The previous run becomes the latest again, and the next upload merges over it. To fix one
case instead, upload its corrected result: the new run replaces that case and keeps the rest.

**Archive** before destructive maintenance, because the database is the only copy:
`pg_dump --table=cx_runs --table=cx_run_docs "$DATABASE_COLLECTIVEX_WRITE_URL" > cx-archive.sql`

## Serving

- **Reads use the primary**: every route reads through `DATABASE_COLLECTIVEX_WRITE_URL`, so a
  response cached right after an upload's purge never comes from a lagging replica.
  `DATABASE_COLLECTIVEX_READONLY_URL` is not read by the app routes.
- **Caching**: responses use the default API cache headers (`max-age=60`, a one-day
  `s-maxage` and `stale-while-revalidate`, plus an ETag) under the `collectivex` CDN tag,
  including the `/api/v1/views/collectivex` projection.
  The ingest CLI and workflow purge only that tag through
  `POST /api/v1/invalidate?scope=collectivex`. An upload marks it stale, so the CDN serves
  the previous response once while it refreshes. A deletion passes `immediate=true` so the
  retracted run is never served again. The main dashboard's blob cache is untouched by
  CollectiveX operations.
- **Partial results**: a run may hold results for only some pools (for example a first
  upload covering only `mi300x` and `mi325x`). Every runnable case in `cases.json` without a
  result stays in `coverage` with outcome `pending` (requested, not run), counts toward
  `requested_cases` but not `measured_cases`, and adds no series, so the SKU controls list
  only measured pools. A later upload of other pools is a new run with a later `run_id` that
  also keeps the earlier pools' results, so it becomes the latest run (a superset) while the
  earlier one stays listed in the API.
- **One run on the page**: `/colx` shows only the newest stored run with at least one
  measured case; there is no run table or multi-run overlay. The header's Suites control picks
  the one section shown: `EP` (the default) shows the EP chart controls and chart, and
  `swap_blocks` the swap_blocks section. swap_blocks is offered only when the shown run carries
  it, and a run without EP series opens on its first suite. The kv-transfer suite was archived on
  2026-11-10 and has no section: a stored run that still carries kv cases keeps them in the API
  (`kv`, `kv_cases`), and the page does not show them.
- **EP model**: `cx_workload` selects one model from the measured and requested EP
  cases. Kimi K3.1 Pro (`kimi-k3.1-pro`) leads when present. Its `speedbench-coding`
  routing replays the expert choices recorded on the 80 SPEED-Bench coding prompts.
  DeepSeek V4 Pro (`deepseek-v4-pro`) uses uniform random routing. The reader preserves
  missing workload, routing and shape fields as null. A missing model has its own
  `unknown` choice. The page counts EP coverage for the selected model. The views API
  resolves `workload` once across all requested runs, so a run without that model
  contributes no EP measurements. Run-list totals still cover the entire run.
- **Run list**: `/api/v1/collectivex/runs` always reports `discovery_complete: true`; the
  field stays for existing clients.
- **No deletion or ingest in the app**: the app exposes no CollectiveX mutation. Runs are
  added by the ingest CLI and removed with `--delete-run` or the workflow's `delete_run`
  (see the runbook).
- **Covered pools**: a run summary's `covered_skus` lists only pools with at least one
  measured result (EP, KV or swap_blocks); pools that are requested but have no result yet
  are not listed.
- **Vendor scope is explicit**: the shared reader accepts only `amd` and `nvidia` results
  (case-insensitive). Other vendor values are omitted from chart series, coverage, and SKU
  summaries; runs with no supported-vendor cases stay hidden.
- **Headline is the pair period**: the reader maps each result's `components.pair_period` (the
  chained steady-state period the methodology ranks on) into `series[].points[].components`
  beside `dispatch`, `stage`, `combine` and `roundtrip`, with the round trip's payload bytes. The
  EP chart and the views API default to `pair_period` at p50. When no series matching the
  current EP filters measures pair period, both use the fresh-entry round trip, even if
  another EP degree has pair periods. Legend visibility does not change this choice.
- **Withheld tails**: an EP result may publish p90/p95/p99 as `null` when too many of a
  series' samples were misaligned or host-stalled (p50 is always present). The reader keeps
  the derived rates `null` there, the alpha-beta fit skips them, and the tooltip shows them
  as unavailable. This is an API response-shape change: in `series[].points[]`,
  `components.*.latency_us`, `components.*.activation_data_rate_gbps_at_latency_percentile`,
  `components.*.payload_data_rate_gbps_at_latency_percentile` and
  `roundtrip_token_rate_at_latency_percentile` may now carry `null` for `p90`, `p95` and
  `p99`; the API documentation says so.
- **Links**: a run links to the `collectivex/` code and the methodology at its `source_sha`;
  the results themselves are not in the repository.

## EP links and model selection / EP 链接与模型选择

The dashboard and `GET /api/v1/views/collectivex` resolve one model before choosing
EP defaults. The following rules apply in order.

1. An explicit `cx_workload` (API `workload`) wins. If the run lacks that key, the page
   keeps the link, explains which model is unavailable and offers the available models.
   The API returns 400 and lists the allowed keys.
2. Without a model key, API `activeSeries` IDs matching measurements of a single model
   select it and guide compatible EP defaults. Visibility limits lines, points and fits.
   Ranges still include all matching libraries.
3. Links with any other `cx_*` parameter predate Kimi. Prefer DeepSeek V4 Pro whenever
   its measurements satisfy the EP filters, including when both models match or the
   link only changes the view. For example, `/colx?cx_backend=deepep-v2` and
   `?backend=deepep-v2` on the view API select DeepSeek. A filter unique to another
   model, such as `deepep-v26`, selects that model.
4. A bare page, a request with only `runs`, or a request with no model match uses
   Kimi K3.1 Pro when available, then the first available workload. Unrelated page
   parameters do not count as CollectiveX controls.

Once the page resolves a model, the URL and new shares include it, even in a single-model
run. Editing a filter keeps earlier controls fixed and drops incompatible later choices.
The page omits a default only if reopening the link restores the selection.
EP series normally use `runId:caseId`. Repeated case IDs in a run use
`runId@sku:caseId` with the full, URL-encoded pool name. A legacy ID is accepted only
when it identifies one series in scope.

页面和视图 API 先按以下顺序确定模型，再解析其余 EP 筛选项的默认值。

1. 优先使用链接中的 `cx_workload`（API 参数为 `workload`）。若本次运行没有该模型，
   页面会保留原链接，提示缺少哪个模型，并列出可选模型。API 返回 400 和可用的模型键。
2. 未指定模型时，如果 API 的 `activeSeries` 只匹配到一个模型的实测序列，
   则选用该模型，并据此确定匹配的 EP 默认值。可见性筛选只影响曲线、数据点和拟合结果，
   范围仍按所有匹配的通信库计算。
3. 含其他任意 `cx_*` 参数的旧链接按引入 Kimi 之前的规则处理。只要 DeepSeek V4 Pro 的
   实测序列满足 EP 筛选条件，即使两个模型都符合条件，或链接只指定了视图，也优先显示
   DeepSeek。例如，页面的 `cx_backend=deepep-v2` 与 API 的 `backend=deepep-v2`
   都会选用 DeepSeek。若只有另一个模型符合条件（如 `deepep-v26` 仅支持 Kimi），则选用该模型。
4. 页面没有 `cx_*` 参数、API 仅指定 `runs` 或没有模型符合筛选条件时，优先选用 Kimi K3.1 Pro，
   其次选用首个可用模型。页面上的其他参数不影响模型选择。

页面确定模型后，会把模型键写入地址栏和新分享的链接，即使本次运行只有一个模型。
修改筛选项时保留上游选项，清除不再适用的下游选项。只有重新打开链接仍能恢复原选择时，
才会省略默认值。EP 序列 ID 通常为 `runId:caseId`。同一次运行中若多个 GPU 池使用相同的
用例 ID，则改用 `runId@sku:caseId`，其中 `sku` 为经过 URL 编码的完整池名。
旧 ID 仅在当前范围内能唯一确定序列时有效。若当前 EP 筛选结果没有成对周期数据，
页面和 API 都使用单次往返延迟。隐藏图例中的序列不会改变这一选择。

## Known-support matrix

The bottom of the page carries the curated known-support matrix: every SKU × library pairing for
throughput (`normal`) and `low-latency` kernels at EP8 and EP16, for the selected EP model.
DeepEP V2.6 is a Kimi-only candidate with a single dispatch path on h200-dgxc,
b200-nscale, gb200 and gb300. The low-latency table marks it unavailable.
Recorded versions come only from the selected workload. Green degrees are known to work on the fleet; red degrees are known NOT to work, each
carrying a numbered note with the investigated reason (upstream issue references included, e.g.
ROCm/mori#610); gray degrees do not exist for that pairing (vendor-mismatched library, a kernel
with no such mode, or a pool the library was never brought up on). The table is maintained by hand
in `known-support.ts`, mirroring the InferenceX repo's `platform_config.json` registry plus its
wall investigations — when a registry row flips or a wall falls upstream, the cell and its note
change here.

## The raw-rows exception

CollectiveX routes return the **assembled** dataset (reader over stored matrix + docs)
instead of raw rows. The reader is shared between the app and the CLI through the db
package (`@semianalysisai/inferencex-db/collectivex/*`), so ingest-time validation and
read-time assembly can never drift; shipping raw docs to the client would only move the
same shared transform across the wire.

## vLLM swap_blocks

swap_blocks cases are requested in `cases.json` with `suite: "swap-blocks"` and answered by
`collectivex-swap-blocks-v1` documents at `<sku>/<case_id>.json`. Each result must answer
exactly one requested swap_blocks case of its own GPU pool; requested swap_blocks counts come
from `cases.json`, and those cases never enter the EP ladder parser. The shared reader
validates correctness, payload arithmetic, finite positive ordered latency percentiles and
sample counts. EP/KV documents keep their existing reader path. No database migration is
needed: raw JSON documents remain the source of truth.

The additive `swap_blocks` dataset field holds runtime provenance and measured points;
`swap_cases` labels their run summaries separately from EP/KV. One verified artifact counts
as one case; each measured (direction, layout, block bytes, block count, seed) is one point.
Budget-excluded combinations are reported separately and are never plotted as measurements.
The swap_blocks section appears when that suite is chosen in the Suites control, and the
methodology link then points at `swap-blocks.md`. The chart selects direction, layout and latency percentile,
plots block bytes in B/KiB/MiB/GiB, and keeps bandwidth linear with a zero baseline.
Latency is logarithmic. Bandwidth is copied payload divided by host-observed latency,
including submission and CUDA synchronization, counting payload once even for d2d.
Both `/colx` and `/zh/colx` expose the controls and tooltips.

Bandwidth charts draw dashed nominal hardware rooflines for visible GPUs. Host transfers use **64 GB/s one-way PCIe 5.0 x16** on the
registered x86 pools (including HGX B300's CPU uplink), except `h100-dgxc`: it runs on AWS
p5.48xlarge, whose AMD Milan hosts are PCIe 4.0, so its roofline is
**32 GB/s one-way PCIe 4.0 x16**. GB200/GB300 use **225 GB/s per GPU
per direction**: the 900 GB/s bidirectional Grace C2C link is split across two GPUs.
Same-GPU copies use half the GPU Specs HBM bandwidth because each payload byte is read
and written. These are hardware references, not measured limits: warm-cache copies may
exceed the HBM reference; host memory, placement and protocol overhead reduce host rates.
Unknown SKUs get no assumed roofline. Rooflines disappear in latency mode or when all
matching series are hidden; bandwidth stays linear and includes the reference in its domain.

References: [H200 specifications](https://www.nvidia.com/en-us/data-center/h200/),
[AMD MI355X specifications](https://www.amd.com/en/products/accelerators/instinct/mi350/mi355x.html),
[Grace C2C ports per GPU](https://docs.nvidia.com/dccpu/grace-perf-tuning-guide/measuring-performance.html#nvlink-c2c-maximum-transport-request-utilization),
[GB200 bidirectional C2C](https://developer.nvidia.com/blog/nvidia-gb200-nvl72-delivers-trillion-parameter-llm-training-and-real-time-inference/),
[HGX CPU uplink topology](https://docs.nvidia.com/enterprise-reference-architectures/whitepaper/hgx-servers-and-spectrum-x.pdf).

Every swap_blocks result carries `runtime.sku`, which must match its requested case.
Measurement identity includes SKU so equivalent grid points from different GPU pools remain
independent.
