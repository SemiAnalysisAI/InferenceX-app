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
an optional `workload` key. The page shows the first six matching changes per
entry for the selected EP model and counts any additional matches. Older changes
without the key and cases with a null model appear under every model.
With no EP model selected, a swap-only run shows the history for the entire
version. Omit `workload` for that read. A blank key returns 400.
When linking or relinking runs, a reused pool and case ID counts as a new
observation (`before: null`) if the documents differ in `workload`, `routing`,
`hidden`, `topk` or `experts`, including missing values.

新增的 EP 用例变更会记录请求中的 `workload`。变更记录 API 可按 `workload` 筛选。
页面按所选 EP 模型筛选后，展示每条记录的前六项变更，并注明其余变更的数量。
旧记录中缺少模型键的用例和模型为 null 的用例在每个模型下都会显示。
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

The dashboard and `GET /api/v1/views/collectivex` share one EP selector. A model is
present if it has measurements **or requested cases**, including pending cases.

1. **Explicit model.** With `cx_workload` (API `workload`), every supplied EP filter
   constrains the results. Only omitted controls can take compatible defaults.
   For example, if Kimi EP16 is pending, `?cx_workload=kimi-k3.1-pro&cx_ep=16`
   keeps EP16 and shows the empty state. The API returns empty series, points,
   ranges and fits. If the model itself is absent, the page preserves the link,
   names the missing model and offers the available models. The API returns 400
   with the allowed keys.
2. **Legacy link.** Any other `cx_*` parameter without `cx_workload` selects
   DeepSeek V4 Pro. The API applies this rule to dashboard parameters other than
   `workload` (`runs` and `activeSeries` are API-only). Resolve controls in the
   original order of EP degree, phase, kernel mode, precision, SKU and backend.
   At each step keep a valid choice or use the default for the earlier choices.
   Prefer EP8, decode, all available modes, FP8, all SKUs and all backends.
   If a preferred value is unavailable, use the first available option. Later
   filters never change earlier choices. For example, `?cx_sku=h200&cx_ep=16`
   (API `?sku=h200&epSize=16`) keeps DeepSeek EP16 on MI355X and drops H200
   when only MI355X has EP16. The API reports `params.discardedFilters` as
   `{"sku":"h200"}` in this example. This object contains the parsed values of
   dropped EP filters, or `{}` when none were dropped. Even a Kimi-only backend
   cannot switch the model.
   Only if DeepSeek has no EP cases does a legacy link use the default model.
   The page explains the switch in the current language. The API returns both
   languages in `legacyWorkloadNotice` (`en` and `zh`), otherwise `null`.
3. **Bare visit.** Without CollectiveX controls, including API reads with only
   `runs`, use Kimi K3.1 Pro when present, then the first available workload.
   Unrelated page parameters have no effect.

API `activeSeries` IDs matching one model on an otherwise bare read select that
model. With an explicit or ID-selected model, matching IDs guide omitted EP degree,
phase and precision within the supplied filters. For example, the DeepSeek EP16 FP8
ID selects the same measurements with or without `workload=deepseek-v4-pro`.
Visibility limits series, points and fits. When `params.backend` resolves
to `all`, including after the legacy cascade discards a backend, ranges include
all matching libraries. A resolved single backend suppresses ranges.
Repeated case IDs use `runId@sku:caseId` with the URL-encoded pool name.
The usual `runId:caseId` must identify one series in scope.
For repeated IDs, the legend and range members show the full pool name and
each pool has a distinct series color. Pools on the same SKU still share a range.

When migrating a legacy link, the page writes the resolved model and filters
together. New shares always pin the model, even for a single-model run. Editing a
control fixes the earlier choices and discards incompatible later filters. The
page preserves explicit choices even when they match the current defaults.
A model switch uses compatible choices to fill omitted controls. Only inferred
defaults that can be recovered on reopen are omitted.

EP enum values are case-insensitive. `cx_mode` (API `modes`) accepts `all` or
comma-separated mode keys. The page identifies malformed filters and offers to
remove them. Omit unused parameters. An empty or whitespace-only value is invalid
on both surfaces, including `cx_ep=` and API `epSize=`. The view returns 400 for
blank values (including `runs=`), invalid enums, repeated parameters, invalid
EP degrees and empty mode lists.

页面与视图 API 使用相同的 EP 筛选逻辑。只要运行中有某个模型的实测序列或请求用例，
就可以选择该模型。即使只有 swap_blocks 有实测结果，所有 EP 用例都还在等待测试，
页面仍会显示 EP 标签页，并允许切换模型。

1. **指定模型。** 链接含 `cx_workload`（API 参数为 `workload`）时，实测序列必须满足
   所有指定的 EP 筛选条件。只有未指定的选项才会按匹配结果取默认值。例如，若 Kimi EP16
   尚未测试，`?cx_workload=kimi-k3.1-pro&cx_ep=16` 会保留 EP16，页面提示没有匹配的实测序列，
   API 返回的序列、数据点、范围和拟合结果均为空。若运行中没有指定的模型，页面会保留链接，
   提示缺少哪个模型并列出可选模型。API 返回 400 和可用的模型键。
2. **旧链接。** 未指定 `cx_workload` 但含其他任意 `cx_*` 参数时，选用 DeepSeek V4 Pro。
   API 对相应的页面参数采用同一规则，API 专用参数 `runs` 和 `activeSeries` 不触发该规则。
   按原页面的顺序依次确定 EP 并行度、阶段、Kernel 模式、精度、SKU 和后端。每一步只保留
   与前面选项兼容的值，否则使用当前可选范围内的默认值。各项依次优先选用 EP8、解码、
   全部可用模式、FP8、全部 SKU 和全部后端。首选值不可用时选第一项。后面的筛选条件不会
   改变前面的选择。例如，若仅 MI355X 有 EP16 实测结果，`?cx_sku=h200&cx_ep=16`
   （API 为 `?sku=h200&epSize=16`）会忽略 H200，显示 MI355X 上的 DeepSeek EP16 结果。
   此时 API 返回的 `params.discardedFilters` 为 `{"sku":"h200"}`。该字段列出被忽略的
   EP 筛选条件及其解析后的值，未忽略任何条件时为 `{}`。
   即使指定了仅 Kimi 支持的后端，也不会切换模型。仅当运行中没有任何 DeepSeek EP 用例时，
   才改用默认模型。页面会用当前语言说明原因，API 在 `legacyWorkloadNotice` 中返回英文
   （`en`）和中文（`zh`）提示，其他情况下该字段为 `null`。
3. **默认模型。** 页面没有 `cx_*` 参数，或 API 不带参数或仅指定 `runs` 时，优先选用
   Kimi K3.1 Pro，其次选用首个可用模型。页面上的其他参数不影响模型选择。

若 API 只指定了 `activeSeries` 和可选的 `runs`，且序列 ID 只匹配一个模型，则选用该模型。
无论模型是显式指定的还是由 ID 确定的，都会根据满足筛选条件的 ID 确定未指定的 EP 并行度、
阶段和精度。例如，按 DeepSeek EP16 FP8 序列 ID 查询时，加上 `workload=deepseek-v4-pro`
仍会得到同一组实测结果。可见性筛选只影响序列、数据点和拟合结果。当 `params.backend` 为
`all` 时，范围按所有匹配的通信库计算，包括旧链接指定的后端被忽略的情况。最终选定单个后端
时不返回范围。若同一次运行中多个 GPU 池的用例 ID 相同，则使用 `runId@sku:caseId`，其中 `sku`
为经过 URL 编码的完整池名。常规格式 `runId:caseId` 须在当前范围内唯一确定一条序列。
用例 ID 重复时，图例和范围内各序列的标签会显示完整池名，各池的曲线颜色不同。同一 SKU 的各池仍共用一个范围。

打开旧链接时，页面会将解析后的模型和筛选项一起写入地址栏。新分享的链接始终包含模型键，
即使运行中只有一个模型。修改筛选项时，保留前面的选择，清除后面不再适用的选项。
显式指定的选项即使与当前默认值相同也会保留。切换模型时，按兼容的筛选条件补全未指定的选项。
只有重新打开链接仍能恢复原选择时，才会省略自动推断的默认值。

EP 枚举值不区分大小写。`cx_mode`（API 参数为 `modes`）可设为 `all`，也可用逗号分隔多个模式键。
页面会指出无效的筛选条件，并提供移除按钮。不用的参数应省略。页面和 API 均不接受空值或仅含空白字符的值，
例如 `cx_ep=` 和 `epSize=`。参数值为空（包括 `runs=`）、枚举值或 EP 并行度无效、参数重复或模式列表为空时，视图 API 返回 400。

若当前 EP 筛选结果没有成对周期数据，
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
