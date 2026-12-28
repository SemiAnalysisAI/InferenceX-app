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
  that the highest stored `run_id` is still the one the upload merged against, and that the
  run it merged over still exists and is still the latest visible run of its version. If
  another run landed in between, or the merge base was deleted, nothing is written and the
  CLI asks for a rerun, so two concurrent uploads cannot drop each other's cases and a
  deleted run's cases never come back. The upload's changelog links are written in the same
  transaction as the run, so a failed link write stores neither.

The DB stores the raw documents and, next to them, each run ready to serve. The shared reader
(`packages/db/src/collectivex/reader.ts`) assembles the dataset from the documents, and
`compactDataset` (`compact.ts`) keeps each measured value once, leaving out the rates that
follow from latency, bytes and token counts. The upload writes that compact form with the run,
as brotli-compressed JSON in `cx_runs.compact_br`, and `expandDataset` restores the dataset
exactly. The API reads only this form: about 0.5 MB for a full run instead of about 30 MB of
documents.

`compact_version` is the `COLLECTIVEX_READER_VERSION` that wrote the compact form. Raise it with
every reader or `compact.ts` change that alters the result. Runs stored under another version, or
by an older checkout, are assembled from their documents on each read until
`bun run admin:db:backfill:collectivex-compact -- --yes` rewrites them. A contract change is a
reader change plus a bump of the numeric `version` that `cases.json` and every EP result carry.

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
  (`migrate-collectivex.ts --yes`), purges the CollectiveX cache, for example after an upload
  made without the purge variables, and fills in missing compact forms. With `delete_run` it
  also deletes that run before purging, and that purge is `immediate`. Every run shares one
  concurrency group that queues rather than cancels, and it alerts Slack on failure, like
  `ingest-operatorx`. It reads no GitHub repository.

There is no prune, and the backfill only derives compact forms from stored documents: the
results exist only in the database, so nothing can rebuild a deleted run.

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
  The dashboard reloads a changelog response missing that key before using it.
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
  measured case; there is no run table or multi-run overlay. The page needs one request for it,
  `/api/v1/collectivex/latest` with `format=compact`, which returns the stored compact form
  unchanged and starts with the HTML, before the page's JavaScript. That format belongs to the
  dashboard and may change with `v`; other clients should omit it. The header's Suites control
  picks the one section shown: `EP` (the default) shows the EP chart controls and chart, and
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
Only the dashboard recovers old links by resolving EP size, phase, modes,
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

For strict API filters, defaults, series IDs and fit reliability, see [Select the EP model](../packages/skills/skills/inferencex-api/references/collectivex.md#select-the-ep-model).
The chart shows estimates or a reason in Series only. `bandwidthShare` is the transfer term at maximum payload divided by the largest measured latency, as in `collectivex/bandwidth.py`.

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
加载新运行后，GPU 池、用例、模型、路由和张量形状均相同的 EP 序列会沿用原来的显示或隐藏设置。色带则按分组标识沿用这些设置。
块交换按 GPU 池、布局、块数和 seed 保留可见性。旧图例链接仍可用，API 仍按运行 ID 区分序列。

API 筛选规则、默认值、序列 ID 和拟合可靠性见[选择 EP 模型](../packages/skills/skills/inferencex-api/references/collectivex.md#select-the-ep-model)。
仅序列视图显示估算值或原因。`bandwidthShare` 为最大载荷处的传输项与最大实测延迟之比，与 `collectivex/bandwidth.py` 一致。

## Display labels / 显示名称

See the [CollectiveX reference](../packages/skills/skills/inferencex-api/references/collectivex.md#display-labels--显示名称) for labels and selector IDs.
标签和筛选 ID 见 [CollectiveX 参考文档](../packages/skills/skills/inferencex-api/references/collectivex.md#display-labels--显示名称)。

## Known-support matrix

See [Kernel qualification](../packages/skills/skills/inferencex-api/references/collectivex.md#kernel-qualification) for model coverage and status codes.
模型覆盖范围和状态码见 [Kernel 验证说明](../packages/skills/skills/inferencex-api/references/collectivex.md#kernel-qualification)。

Update cells and numbered notes in `known-support.ts` by hand when upstream `platform_config.json` or kernel investigations change the qualification results.
上游 `platform_config.json` 或 Kernel 排查结果影响验证结论时，请手动更新 `known-support.ts` 中的单元格和编号注释。

## The raw-rows exception

CollectiveX routes return the **assembled** dataset (reader over stored matrix + docs, kept in
compact form) instead of raw rows. The reader is shared between the app and the CLI through the db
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

See [swap series and seeds](../packages/skills/skills/inferencex-api/references/collectivex.md#3-preserve-units-missing-values-and-sources).
块交换序列和 seed 选择规则见[参考文档](../packages/skills/skills/inferencex-api/references/collectivex.md#3-preserve-units-missing-values-and-sources)。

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
