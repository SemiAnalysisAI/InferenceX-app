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

Each new EP change carries the requested `workload`. The changelog API accepts
an optional `workload` key. Each comparison identifies the GPU pool and preserves the case ID. T is the number of tokens
per rank. The page matches the smallest and largest T in the new result to the corresponding
T in the previous result, regardless of row order. The page shows the first six matching changes per
entry for the selected EP model and counts any additional matches. The heading
lists distinct pools from all matching changes. The API preserves the original
`pools` list. Only results with `status=success` contribute timings. A failed
or invalid attempt shows its status, and a baseline rounded to zero has no
percentage change. Before filtering,
the reader looks up missing model keys by `(sku, case_id)` in the linked run's
request matrix, then in its result documents for the same run attempt. Only
changes that still lack an EP model appear under every model.
With no EP model selected, a swap-only run shows the history for the entire
version. Omit `workload` for that read. A blank key returns 400.
When linking or relinking runs, a reused pool and case ID counts as a new
observation (`before: null`) if the documents differ in `workload`, `routing`,
`hidden`, `topk` or `experts`, including missing values.

新增的 EP 用例变更会记录请求中的 `workload`。变更记录 API 可按 `workload` 筛选。
每项对比都标明 GPU 池并保留原始用例 ID。T 为每个 rank 的 token 数。页面选取新结果中最小和最大的 T，
按相同的 T 与上次结果对比，不依赖数据行的顺序。
页面按所选 EP 模型筛选后，展示每条记录的前六项变更，并注明其余变更的数量。
每条记录的标题列出所有匹配变更涉及的 GPU 池，API 的 `pools` 仍保留原始列表。
仅展示 `status=success` 的用例所测得的成对周期 p50。失败或无效的用例会标明状态。若基准值舍入后为零，则不计算变化百分比。
若记录缺少模型键，读取器会在筛选前按 `(sku, case_id)` 查找关联运行的用例矩阵。
若矩阵中也未记录模型，再查同一 run_attempt 的结果文件。只有仍无法确定 EP 模型的变更才会在所有模型下显示。
若运行仅含 swap_blocks，页面会展示整个版本的变更记录。此时查询应省略 `workload`，传入空值会返回 400。
关联或重新关联运行时，即使 GPU 池和用例 ID 相同，只要两份结果的 `workload`、`routing`、
`hidden`、`topk`、`experts` 中任一字段不同（包括仅一方缺失），就按新增用例处理（`before: null`）。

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
  including the `/api/v1/views/collectivex` projection. Use `v=2` on dataset,
  changelog and view requests to isolate responses from the pre-selector reader.
  This reader revision is independent of the stored `version=1` contract. The
  dashboard includes it in both React Query keys and request URLs. Run summaries
  remain version-wide. The current reader emits explicit nulls for missing EP
  identity fields and for changelog entries whose model could not be recovered.
  The dashboard reloads a response missing those keys before using it.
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
  it. Requested EP cases keep the EP tab and Model selector available even when all
  EP cases are pending and only swap_blocks has measurements. A swap-only run opens
  on swap_blocks. The kv-transfer suite was archived on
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
  chart and view prefer `pair_period` at p50. Both default to `roundtrip` when
  none of the matching series has a pair period, before legend visibility is
  applied. An explicit API `operation=pair_period` stays strict.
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

The dashboard and `GET /api/v1/views/collectivex` list models with measured or
requested EP cases, including pending cases. With runs selected, a bare visit
and every API query without `workload` prefer Kimi K3.1 Pro, then the first available model.
Missing model names use `unknown`. The view reports `options.workloads` and
`params.workload` (null if the selected runs have no EP cases). An unavailable model key returns
400 in the API. The dashboard preserves the link and offers the available models.

**Dashboard links.** With `cx_workload`, every supplied EP filter constrains the
result. Omitted controls can use compatible defaults. For example, a backend
available only in BF16 implies BF16. A pending Kimi K3.1 Pro EP16 selection stays empty.
Without `cx_workload`, the dashboard checks each EP filter value independently.
If a value occurs only in other models' measured or requested cases, the page
keeps all filters. It uses the default model unless the support tables and
loaded cases identify a single model other than DeepSeek V4 Pro. For example,
`?cx_backend=deepep-v26` selects Kimi K3.1 Pro even when a cached run has only DeepSeek V4 Pro.
The page then reports Kimi K3.1 Pro as unavailable and leaves the URL unchanged. When
the mixed run loads, the page pins Kimi K3.1 Pro and keeps the backend.
An incompatible combination
of individually valid DeepSeek V4 Pro choices still qualifies for legacy recovery.
An old link with other `cx_*` controls but no model selects DeepSeek V4 Pro
when present. Otherwise the page explains the switch to the default model.
Only the dashboard recovers old links by resolving EP degree, phase, modes,
precision, SKU and backend in that order, dropping incompatible choices as it
goes. It prefers EP8, Decode, all available modes, FP8, all SKUs and all backends,
using the first available value when needed.

The page pins the resolved model and compatible filters together for named models.
An unrecorded model is a local selection. The page omits `cx_workload` for it
and removes stale `cx_workload=unknown` pins when reopening a link.
Checked modes can be removed even when unavailable. Removing the only checked
mode when it is unavailable restores all available modes. An edit fixes
the earlier controls and the requested choice. Among the remaining controls,
keep compatible explicit choices in order, then compatible inferred values.
Reselecting the current value leaves the URL unchanged. Omit only inferred
defaults that reproduce the same selection on reopen. If a legacy `cx_hidden`
series splits by pool or a `cx_range_hidden` band splits by recorded shape,
the old ID selects or hides all its successors. Changing models clears the
previous legend state. Blank, repeated or malformed page controls prompt the
reader to remove them. Unknown keys have no effect. When an edit leaves only
pending cases, their requested configurations determine which filters survive and supply missing defaults.
A checked unavailable mode can be removed but cannot replace the last available
mode. Choosing Token rate pins Round trip. Other operations clear a stale token-rate
axis. A swap-only visit records `cx_suite=swap`, even before an edit. If a requested
suite is missing, the dashboard identifies the fallback and records it in the link.
Legend visibility follows the latest upload for the same EP pool, case, model,
routing and shape or the same range identity. Swap uses pool, layout, count
and seed. Older run-qualified legend links still work. API selectors keep
their run-qualified IDs.

**API requests.** After choosing a model, the API fills omitted EP controls
like a dashboard link pinned to that model. It prefers EP8, Decode and FP8
among series compatible with all supplied filters. For example, `?backend=mori`
selects EP16 if that is the only degree with MoRI measurements. A backend
measured only in BF16 selects BF16. Every explicit filter is strict. On Decode-only data,
`?phase=prefill` returns no series. If only MI355X has EP16, `?epSize=16&sku=h200`
returns no series, while the old dashboard link `?cx_ep=16&cx_sku=h200` can show
DeepSeek V4 Pro EP16 on MI355X. The API returns empty points, fits and bands for
unmatched EP filters.

For compatibility, `suite` defaults to `all` for the API run list while the
dashboard opens a single suite. The API preserves source order for phase and
mode options and for the default `params.modes`. For example, if Low-latency
rows come first, a bare query returns `["low-latency", "normal"]`. The dashboard
lists Normal first. Both select the same series.

Omit `runs` for the latest measured run. Use `?runs=` to read kernel support with
no runs selected (HTTP 200). In this mode, `options.workloads` lists the curated
models. Specify `workload=kimi-k3.1-pro` or `workload=deepseek-v4-pro` for that
model's support tables. Omitting the key keeps `params.workload` null. Coverage
and measurements stay empty. Empty numeric and enum parameters use their defaults.
Empty `modes`, `activeSeries` and `swapSeries` lists select nothing. Empty `sku`
and `backend` match nothing. A blank `workload` returns 400. EP enums ignore case.
`cx_mode` (API `modes`) accepts `all` or comma-separated mode keys.

Each fit carries `r2`, `bandwidthShare` (the transfer term over the largest
measured latency) and `betaReliable`. `betaReliable` is false when `r2` is under
0.9 or `bandwidthShare` is under 0.25, the thresholds of `collectivex/bandwidth.py`
in the benchmark repository. `betaGbps` is then not a bandwidth and `alphaUs` is
not a measured floor. The API and chart fit the selected latency percentile (p50 by default). Series
point details show reliable estimates or explain why they are unavailable. Hover
cards flag unreliable fits. Range and Best combine configurations and have no fit.

`activeSeries` limits series, points and fits after selection. With `backend=all`,
ranges and winners include all matching libraries. A specific backend suppresses
ranges. Repeated case IDs use `runId@sku:caseId` with the URL-encoded pool name.
The shorter `runId:caseId` must identify exactly one series across the requested
runs after applying only explicit filters. If two models share a case ID, an
inferred model cannot resolve it. The ambiguous ID selects nothing. Specify
`workload` or another distinguishing filter, or use the qualified ID.
Series labels, color keys and range members use the full pool name
(`display_pool`) when case IDs repeat or two pools share the same normalized
series key. Unique IDs keep their short form. Within a run, these pools still
share a SKU band. When a model
has multiple recorded routings or shapes, the series and band labels include
the routing, expert count, top-k and token width. Missing dimensions use a dash.

页面和视图 API 都列出有实测结果或请求用例的 EP 模型，包括只有待测用例的模型。选定运行后，直接访问页面或
查询 API 时省略 `workload`，均优先选用 Kimi K3.1 Pro，其次选用首个可用模型。
未记录模型的用例归入 `unknown`。API 在 `options.workloads` 中列出可选模型，在
`params.workload` 中返回实际选用的模型键，所选运行没有 EP 用例时返回 null。若指定的模型不可用，
API 返回 400，页面会保留原链接并列出可选模型。

**仪表板链接。** 指定 `cx_workload` 后，实测序列必须满足全部指定条件，页面会根据匹配结果
补全未指定的选项。例如，若所选后端仅支持 BF16，页面会自动选用 BF16。若 Kimi K3.1 Pro EP16 尚未测试，
选择该组合后不会显示其他结果。未指定 `cx_workload` 时，页面会逐项检查 EP 筛选值。
若某个值只出现在其他模型的实测结果或请求用例中，页面会保留所有显式条件。
若结合支持矩阵和已加载的用例能确定该值仅适用于 DeepSeek V4 Pro 以外的某个模型，页面就选用该模型，
否则选用默认模型。例如，即使缓存中只有 DeepSeek V4 Pro 的数据，`?cx_backend=deepep-v26`
仍指向 Kimi K3.1 Pro。此时页面会提示 Kimi K3.1 Pro 暂无数据，并保留原链接。加载包含两种模型的新运行后，
页面会将 Kimi K3.1 Pro 的模型键写入链接，并保留后端参数。
若每个值在 DeepSeek V4 Pro 中都有效，即使组合起来没有匹配结果，页面仍按旧链接处理。
旧链接含其他 `cx_*` 参数但缺少模型键时，优先选用 DeepSeek V4 Pro。
若没有该模型的用例，页面会改用默认模型并说明原因。只有页面会按旧链接规则依次确定 EP 并行度、
阶段、模式、精度、SKU 和后端，忽略与前面选项不兼容的后续条件。各项依次优先选用 EP8、解码、
全部可用模式、FP8、全部 SKU 和全部后端，首选值不可用时选第一项。

页面将已知模型的键和兼容的筛选条件一起写入链接。若用例未记录模型，选择仅在当前页面生效，
链接中不写入 `cx_workload`。打开带有 `cx_workload=unknown` 的旧链接时，页面会移除该参数。
已勾选的模式即使不可用也能取消勾选。若唯一选中的模式不可用，取消勾选后会恢复为全部可用模式。
修改某项时，保留前面的选项并应用新值。
对于后面的选项，先依次保留兼容的显式选择，再保留仍然兼容的自动推断值。重选当前值不会改变链接。
只有重新打开链接仍能恢复原选择时，才会省略自动推断的默认值。若旧链接中的 `cx_hidden` 序列
按 GPU 池拆分，或 `cx_range_hidden` 范围按张量形状拆分，原 ID 会选中或隐藏拆分后的全部条目。
切换模型会清除原有的图例状态。
页面会提示移除空值、重复或格式错误的参数，忽略未知参数。修改筛选条件后若只剩待测用例，
则根据请求的配置保留兼容选项并补齐默认值。可以取消勾选不可用的模式，但不能只留下不可用的模式。
选择 token 速率时，链接会同时指定单次往返。改用其他操作时，页面会清除不适用的 token 速率选项。
若只有块交换数据，页面会写入 `cx_suite=swap`。若链接指定的套件不可用，页面会提示当前显示的套件并更新链接。
加载新运行后，GPU 池、用例、模型、路由和张量形状均相同的 EP 序列会沿用原来的显示或隐藏设置。范围带则按分组标识沿用这些设置。
块交换按 GPU 池、布局、块数和 seed 保留可见性。旧图例链接仍可用，API 仍按运行 ID 区分序列。

**API 请求。** 选定模型后，API 与指定该模型的仪表板链接按相同规则补全省略的 EP 选项。
在满足全部指定条件的序列中，优先选择 EP8、解码和 FP8。例如，若只有 EP16 有 MoRI 的实测结果，
`?backend=mori` 会选用 EP16。若某后端只有 BF16 的实测结果，则默认选用 BF16。
API 严格应用显式指定的筛选条件。若只有解码数据，
`?phase=prefill` 返回空序列列表。若只有 MI355X 有 EP16 数据，`?epSize=16&sku=h200`
也返回空序列列表，旧页面链接 `?cx_ep=16&cx_sku=h200` 则可能显示 MI355X 上的 DeepSeek V4 Pro EP16 结果。
没有匹配的 EP 序列时，API 返回的数据点、拟合结果和范围也为空。

为兼容旧版客户端，API 的运行列表默认使用 `suite=all`，仪表板每次只展示一个套件。
API 按原始数据顺序返回阶段和模式选项，默认的 `params.modes` 也沿用这一顺序。例如，
若低延迟模式的记录排在前面，不带参数的查询会返回 `["low-latency", "normal"]`。
仪表板将常规模式排在前面，两者选中的序列相同。

省略 `runs` 时选择最新有实测数据的运行。传入 `?runs=` 可在不选择运行的情况下读取 Kernel 支持矩阵
（HTTP 200）。此时 `options.workloads` 列出有支持矩阵的模型，可传入 `workload=kimi-k3.1-pro`
或 `workload=deepseek-v4-pro` 读取相应模型的支持矩阵。省略模型键时，`params.workload` 为 null。
覆盖记录和实测结果均为空。数值和枚举参数留空时使用默认值。`modes`、`activeSeries` 和 `swapSeries`
传入空列表表示不选任何项。`sku` 或 `backend` 留空时没有匹配结果。`workload` 为空时返回 400。
EP 枚举值不区分大小写。`cx_mode`（API 参数为 `modes`）可设为 `all`，也可用逗号分隔多个模式键。

每个拟合结果带有 `r2`、`bandwidthShare`（最大载荷处的传输项与最大实测延迟之比）和
`betaReliable`。`r2` 低于 0.9 或 `bandwidthShare` 低于 0.25 时，`betaReliable` 为 false，
阈值与基准仓库的 `collectivex/bandwidth.py` 相同。此时 `betaGbps` 不是带宽，`alphaUs`
也不是实测的固定开销。API 和图表都使用所选延迟分位点（默认 p50）进行拟合。序列视图的数据点详情显示可靠的估算值或说明原因。
拟合结果不可靠时，提示框也会标明。按 SKU 汇总的范围和最佳视图不提供拟合结果。

确定筛选结果后，`activeSeries` 仅影响序列、数据点和拟合结果。`backend=all` 时，范围和最优值
按所有匹配的通信库计算，指定单个后端时不返回范围。同一次运行中重复的用例 ID 使用
`runId@sku:caseId`，其中 `sku` 是经过 URL 编码的完整 GPU 池名。旧格式 `runId:caseId`
在仅应用显式筛选条件后须能唯一确定一个序列。若两个模型共用同一用例 ID，自动选用的模型
不能消除歧义，该 ID 不会选中任何序列。请指定 `workload` 或其他能区分序列的条件，也可直接
使用带池名的 ID。若用例 ID 重复，或两个池的序列键在 SKU 归一化后相同，图例、颜色键和范围内
各序列的标签会使用完整池名（`display_pool`）。用例 ID 不重复时仍用短格式。每次运行中，同一 SKU 的各池仍共用一个范围。
同一模型有多种路由或张量形状时，序列和范围标签会列出路由、专家数、top-k 和 token 维度，
缺失的数值用横线表示。仪表板和 API 均在应用图例可见性之前判断筛选出的序列中是否有成对周期数据。
若都没有，默认使用 `roundtrip`。API 请求显式指定 `operation=pair_period` 时不会自动切换。

## Display labels / 显示名称

Use exact, case-sensitive `workload`, `backend` and normalized lowercase `sku` keys.
For example, use `b200`. Neither B200 nor the pool ID `b200-nscale` matches that filter.
Backend IDs include `deepep-v2` (DeepEP V2), `deepep-v26` (DeepEP V2.6), `nccl-ep` (NCCL EP),
`flashinfer-ep` (FlashInfer EP), `uccl-ep` (UCCL-EP) and `mori` (MoRI).

The dashboard ignores malformed legend parameters. For models with only pending cases, inferred EP size, phase and precision are temporary and stay out of the URL.
仪表板会忽略格式错误的图例参数。若模型只有待测用例，自动推断的 EP 并行度、阶段和精度仅用于当前显示，不写入 URL。

EP and swap legends move shared dimensions into the caption before applying visibility.
Series use Normal (throughput) or Low-latency, Decode or Prefill, and BF16 or FP8.
A dagger after the backend marks a candidate. Uppercase SKUs include the pool in
parentheses when needed. Requested cases count when checking for multiple routings or shapes.
Tooltips, details, exports and the view's `ep.points[].seriesLabel`, band and member labels
retain full names. Swap exposes `swap.points[].systemLabel`, `swap.points[].seriesLabel`
(including block count) and `swap.ranges[].label`. Equal best values share the lead. Use IDs for selection, never compact text.
Activation-data rate is aggregate GB/s. Payload bandwidth is GB/s per chip.
Token rate (tokens/s) requires `roundtrip`. For other operations it resolves to latency.
EP fits use the selected latency percentile, default p50.
The view adds `coverage[].coverage[].displayLabel` for each requested EP case and keeps the
original `label` and `case_id`. The dashboard caption maps compact pool and routing or
shape identifiers to full names. Numbered keys map to the distinguishing labels in the caption. Series, Range and Best show a shared block count once above the swap legend.
Use `options.skus` after choosing precision and `options.backends` after choosing a SKU.
Both include `all`. Empty phase and precision choices retain Decode and FP8 defaults.
EP fits exclude missing or non-finite latency or payload values.

`workload`、`backend` 和归一化后的小写 `sku` 必须精确匹配，区分大小写。例如应传入 `b200`，
显示名称 B200 和 GPU 池 ID `b200-nscale` 均匹配不到该 SKU。后端 ID 与显示名称的对应关系见上文。
EP 和块交换图例先将共同维度移至副标题，再应用可见性设置。EP 序列使用常规（吞吐量优先）或低延迟模式、
解码或预填充阶段，以及 BF16 或 FP8 精度。后端名后的 † 表示候选配置。SKU 用大写，必要时在括号中
附上 GPU 池名。判断路由或张量形状是否有多种取值时也考虑请求用例。提示框、数据点详情和导出结果均保留完整名称。
视图 API 的 `ep.points[].seriesLabel`、范围标签和成员标签也保留完整名称。块交换的系统标签见 `swap.points[].systemLabel`，
含块数的序列标签见 `swap.points[].seriesLabel`，范围标签见 `swap.ranges[].label`。最优值相同的配置并列最佳。筛选时请使用 ID。
激活数据速率为总速率，有效载荷带宽按每芯片计算，单位均为 GB/s。仅 `roundtrip` 支持 token 速率
（tokens/s），其他操作选择该指标时返回延迟。EP 拟合使用所选延迟分位点，默认 p50。
视图在每个 EP 请求用例中增加 `coverage[].coverage[].displayLabel`，保留原始 `label` 和 `case_id`。
图例副标题列出 GPU 池、路由或张量形状的简写及其全称，并列出编号对应的区分标签。块数相同时，块交换的序列、范围和最佳值视图都只在图例副标题中标明一次块数。
选定精度后，从 `options.skus` 读取可选 SKU。选定 SKU 后，从 `options.backends` 读取可选后端。
两者均包含 `all`。阶段或精度没有可选项时，相应的默认值仍为解码或 FP8。
延迟或载荷字节数缺失或非有限的点不参与 EP 拟合。

### Reading the chart / 读图说明

EP controls stay in place when a choice is unavailable. The mode summary shows All
when both modes are selected. Choosing a backend temporarily shows Series.
Disabled entries can come from elsewhere in the run. For compatible values, read the
view's `options`. For the Series legend, use distinct `seriesId` values in `ep.points`
before hiding lines. A series can remain in `ep.series` without a positive, finite
measurement at the selected operation, metric and percentile. The log chart omits
it. Lines and band edges break at recorded or requested token counts with no drawable value for that series or band.
This includes pending rungs in coverage. A band stays connected if another member supplies a value. Axis ticks are a subset of the measurements on the X axis. Zooming, line
patterns, colors and label rounding do not change the measurements returned by the API.
Use the arrow keys to navigate points, Enter to inspect one and Escape to close details.
During refresh the page keeps the previous results and source together only while that run remains listed. A 404 removes the missing dataset and triggers a run-list
refresh. Refresh also waits for the changelog and flags stale history on failure.

EP 控件的位置固定，不可用的选项会置灰。选中两种 Kernel 模式时，控件显示“全部”。
指定后端后，图表暂时切换到“序列”视图。灰色选项可能来自同一次运行的其他配置。
可用选项以视图 API 返回的 `options` 为准。要还原隐藏曲线前的序列图例，请按
`ep.points` 中的 `seriesId` 去重。对于选定的操作、指标和延迟分位点，若某个序列
没有可绘制的有限正值，`ep.series` 仍会保留该序列，但对数图不显示它。
若某个已记录或请求的 token 档位没有可绘制的值，对应的曲线或范围带会在该处断开。这也适用于覆盖记录中标为待测的档位。若其他成员在该档位有值，范围带仍会保持连续。X 轴按可用空间标注部分实测值。缩放、线型、颜色及标签的舍入均不影响 API 返回的实测值。
可用方向键切换数据点，按 Enter 查看详情，按 Esc 关闭。刷新时，只有上次加载的运行仍在列表中，页面才会保留其结果和源代码链接。若数据集返回 404，页面会移除该结果并重新获取运行列表。刷新时也会等待变更记录加载完成，若失败则提示当前显示的是上次加载的记录。

## Known-support matrix

The bottom of the page carries the curated known-support matrix: every SKU × library pairing for
Normal and Low-latency kernels at EP8 and EP16 for the selected EP model.
With no EP selection, the DeepSeek V4 Pro matrix is labeled as a reference.
未选择 EP 模型时，页面会注明所示矩阵为 DeepSeek V4 Pro 的参考数据。
For unrecorded or uncurated models, both `knownSupport` matrices retain every cell, marked `na` with the `unqualified-model` note.
未记录模型或暂无验证结果时，`knownSupport` 保留两个完整矩阵，所有单元格均标为 `na`，并附有 `unqualified-model` 注释。
DeepEP V2.6 is a candidate exclusive to Kimi K3.1 Pro with a single dispatch path on H200 (`h200-dgxc`),
B200 (`b200-nscale`), GB200 and GB300. The Low-latency table marks it unavailable.
Recorded versions come only from the selected workload. Timings and bandwidth
quoted in support notes are historical DeepSeek V4 Pro measurements. They do
not qualify Kimi K3.1 Pro performance. Green degrees are known to work on the fleet; red degrees are known NOT to work, each
carrying a numbered note with the investigated reason (upstream issue references included, e.g.
uccl-project/uccl#1110). Gray degrees are unavailable or awaiting qualification (vendor-mismatched library, a kernel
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

Swap lines separate seeds at the same block count. When several seeds occur for
a pool, direction, layout and count, the labels, `swap.points[].seed` and
`swap.ranges[].points[].members[].seed` identify them. The original `seriesId`, `colorKey` and `params.swapSeries` remain unchanged.
A `swapSeries` filter using an original ID selects every seed in the group. To select
individual lines, pass IDs from `params.swapSeedSeries` instead. Points and range members
expose `seedSeriesId`, which always appends `__seed_<seed>`. Tied range members retain input order in the API. Points also expose
`seedColorKey` for drawing separate seeds. Best lists every tied winner in block count and seed order. Best and Range combine
the visible series, counting each seed separately. A partially visible SKU shows
its visible and total series counts. Rounded binary sizes include exact bytes.

相同块数下，不同 seed 的块交换结果分开绘制。若同一 GPU 池、方向、布局和块数下有多个 seed，
标签、`swap.points[].seed` 和 `swap.ranges[].points[].members[].seed` 会标明对应的 seed。
原有的 `seriesId`、`colorKey` 和 `params.swapSeries` 均保持不变。向 `swapSeries` 传入原 ID 会选中该组的所有 seed。
若需单独选择某条曲线，请传入 `params.swapSeedSeries` 中的 ID。数据点和范围成员的 `seedSeriesId` 始终追加 `__seed_<seed>`。范围成员并列时，API 保留输入顺序。
绘制各个 seed 对应的曲线时，可使用数据点的 `seedColorKey`。最佳视图按块数和 seed 排序，列出所有并列最佳的序列。
最佳值和范围仅按可见序列计算，每个 seed 单独计入。若某个 SKU 只有部分序列可见，图例会标明可见数和总数。
用二进制单位表示的大小若有舍入，还会列出准确的字节数。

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
