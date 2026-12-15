# Compare existing CollectiveX runs

Use this cookbook to discover public communication sweeps, compare two returned
runs, and export the evidence. These are existing observations; no new benchmark
is run. Each run is one uploaded CollectiveX results directory laid over the
previous latest run; the service stores it when an operator uploads it, never on
read. No database credentials, admin operations, or launch tools are needed.

For a replayable contract 1 comparison:

```bash
mkdir -p evidence
node .agents/skills/inferencex-api/scripts/inferencex.mjs collectivex compare \
  --left 90071992547409930001 --right 90071992547409930002 \
  --output-dir evidence/collectivex --min-comparable-pairs 1
```

No comparable rows is valid scoped output without the predicate. With it, the
bundle is retained and the command exits 3. Keep run attempts, revisions, source
pointers, and units with the comparison. See the [CLI contract](cli.md).

### Select the EP model

The Model control on `/colx` uses `cx_workload`. The dashboard read
`GET /api/v1/views/collectivex?workload=kimi-k3.1-pro` returns
`options.workloads` and the resolved `params.workload`. Use the same key with
`inferencex collectivex compare --workload deepseek-v4-pro --output-dir evidence/deepseek`.
The CLI records the resolved model in `selection.workload`.

The default is `kimi-k3.1-pro` when present in either run, then the first
available named workload. Requested cases count even when pending. Select the
same model for both runs. If only one run has Kimi, its rows have no DeepSeek
counterpart. Select DeepSeek explicitly to compare the shared older cases.
Omit `--workload` to include archived KV rows alongside the default EP model.
An explicit `--workload` restricts the comparison to that EP model. Replay uses
the saved arguments. Bundles from the CLI before the selector compare all EP
and KV rows even if the responses already contain model fields. The CLI saves
the full run responses and retains original array indices in the source pointers.

省略 `--workload` 时，CLI 会同时比较默认 EP 模型和已归档的 KV 数据。显式指定
`--workload` 时只比较该 EP 模型。回放以保存的参数为准。旧版 CLI 尚未支持模型选择，
即使响应中已有模型字段，回放时也会比较全部 EP 和 KV 数据。CLI 保存完整响应，
来源指针保留数组中的原始下标。

| Model key         | Experts | Top-k | Token width | Routing                                                                                                   |
| ----------------- | ------- | ----- | ----------- | --------------------------------------------------------------------------------------------------------- |
| `kimi-k3.1-pro`   | 896     | 16    | 3584        | `speedbench-coding` replays Kimi K3.1 Pro's recorded expert choices on the 80 SPEED-Bench coding prompts. |
| `deepseek-v4-pro` | 384     | 6     | 7168        | `uniform` uses uniform random routing.                                                                    |

Routing follows the model. An unrecorded workload is grouped separately as
`unknown`. Missing workload, routing or dimensions make EP rows incomparable.
The view scopes EP series, points, fits, ranges, coverage and kernel support to
the selected model. With all backends selected, `ep.ranges` groups each run,
model, SKU and EP degree at each token count. The range line uses `mid` and the
best line uses `members[0]`. Only a resolved single backend suppresses
bands. If the legacy cascade drops the requested backend, `params.backend` is
`all` and the response can still include ranges.

The bare page and a view request with only `runs` prefer Kimi. Pending cases
keep the EP tab and Model selector available even if only swap has measurements.
Pass the share's `cx_workload` as `workload`. An unavailable key produces a page
notice and API status 400. With an explicit model, every supplied EP filter must
match. A pending Kimi EP16 request returns zero series.

Without a model, any `cx_*` control or its API equivalent selects DeepSeek V4 Pro.
Resolve EP degree, phase, modes, precision, SKU and backend in that order, dropping
incompatible later choices. For example, `?sku=h200&epSize=16` drops H200 if
only MI355X has DeepSeek EP16. Check `params.discardedFilters` before using the
result. It contains the dropped keys and parsed values (`{"sku":"h200"}` here),
or `{}` if none were dropped. Only when DeepSeek has no EP cases does the legacy
link use the default model. The page explains the switch and the API returns
`legacyWorkloadNotice` with `en` and `zh` messages, otherwise `null`.

Pass explicit filters even when they equal today's defaults. EP enums ignore
case. The view supports `operation=stage` and `percentile=p90`. Use `modes=all`
or a comma-separated list of modes. Omit unused parameters. Empty and whitespace-only
values return 400, including `epSize=`, `phase=`, `precision=` and `runs=`.

Use the IDs in `params.activeSeries`. A repeated `runId:caseId` becomes
`runId@sku:caseId` with the URL-encoded pool name. Old IDs must be unambiguous.
Series labels and range members use the full pool name for these IDs. Use each
series' own `colorKey` even when both pools contribute to the same SKU range.
With only `activeSeries` and optional `runs`, IDs matching one model select it.
Within an explicit or ID-selected model, matching IDs guide omitted EP degree,
phase and precision. Visibility limits series, points and fits. Ranges and
winners use all matching series. If none of those series measures
`pair_period`, the page and view resolve the operation to `roundtrip`.

直接访问页面或 API 仅指定 `runs` 时，优先选用 Kimi。即使只有 swap 有实测数据，
只要有待测 EP 用例，页面仍会显示 EP 标签页并允许切换模型。将分享链接中的
`cx_workload` 作为 API 的 `workload` 参数。指定模型不可用时，页面会提示，API 返回 400。
指定模型后，实测序列必须满足全部 EP 筛选条件。例如，若 Kimi EP16 尚未测试，
按该条件查询时返回的序列为空。

未指定模型但含任意 `cx_*` 参数或对应 API 参数时，选用 DeepSeek V4 Pro。依次确定
EP 并行度、阶段、模式、精度、SKU 和后端，忽略与前面选项不兼容的后续条件。
例如，若只有 MI355X 有 DeepSeek EP16 结果，`?sku=h200&epSize=16` 会忽略 H200。
使用结果前先检查 `params.discardedFilters`。该字段列出被忽略的筛选条件及其解析后的值
（本例为 `{"sku":"h200"}`），未忽略任何条件时为 `{}`。仅当 `params.backend` 最终选定
单个后端时才不返回范围。若指定的后端被忽略，`params.backend` 为 `all`，仍可返回范围。
仅当没有 DeepSeek EP 用例时，旧链接才改用默认模型。页面会说明原因，API 在
`legacyWorkloadNotice` 中返回中英文提示（`en` 和 `zh`），其他情况下该字段为 `null`。

即使显式指定的选项与当前默认值相同，也要传入该选项。EP 枚举值不区分大小写。
视图支持 `operation=stage` 和 `percentile=p90`。`modes` 可设为 `all`，也可用逗号分隔多个模式。
不用的参数应省略。传入空值或仅含空白字符的值时返回 400，包括 `epSize=`、`phase=`、`precision=` 和 `runs=`。

请使用 `params.activeSeries` 中的 ID。同一次运行中重复的 `runId:caseId` 会改为
`runId@sku:caseId`，其中 `sku` 是经过 URL 编码的完整 GPU 池名。旧 ID 须能唯一确定序列。
用例 ID 重复时，序列标签和范围内各项的标签都保留完整池名。即使两个池共用同一 SKU 的范围，也应使用各自序列的 `colorKey`。
只指定 `activeSeries` 和可选的 `runs` 时，若 ID 只匹配一个模型，则选用该模型。
无论模型是显式指定的还是由 ID 确定的，都会根据满足筛选条件的 ID 确定未指定的
EP 并行度、阶段和精度。可见性筛选只影响序列、数据点和拟合结果。范围和最优值按所有
匹配序列计算。若这些序列均无 `pair_period` 数据，页面和 API 都会使用 `roundtrip`。

## 1. Discover and export

Example request: "Find two recent measured communication runs and compare their
matching configurations. Save the complete source responses, include unavailable
cases, and explain which observations cannot be compared."

Run from a project with the npm skill installed for Codex:

```bash
mkdir -p evidence
node .agents/skills/inferencex-api/scripts/inferencex.mjs collectivex compare \
  --output-dir evidence/collectivex
```

For Claude Code, use the corresponding installed path:

```bash
mkdir -p evidence
node .claude/skills/inferencex-api/scripts/inferencex.mjs collectivex compare \
  --output-dir evidence/collectivex
```

Requires Node 24 or 26. The command checks the current OpenAPI operations, reads the run
list **once**, and selects its two newest runs with `measured_cases > 0`, ordered
by numeric run ID. The older selection is `left`; the newer is `right`. This is a
bounded example selection, not a representative sample. The run ID is the upload
time in epoch seconds (raised past the newest stored run when needed) and the dataset's
`run.source_sha` is the `collectivex/` commit the uploaded results were measured with;
the conclusion remains in the export. EP tail percentiles (`p90`, `p95`, `p99`) of latencies and derived rates can be
`null` where the harness withheld them; `p50` is always a number. Report a `null` tail as
unavailable, never as zero.

Run-list counts identify candidate pairs; exact EP and KV identities in the returned
details establish whether they have matched groups. For a requested pair, supply
both exact string IDs from discovery:

```bash
node .agents/skills/inferencex-api/scripts/inferencex.mjs collectivex compare \
  --left <left-run-id> --right <right-run-id> --output-dir evidence/collectivex-pair
```

### Request boundary

The command has a 120-second total deadline and a shared 32 MiB response budget.
An explicit pair uses three logical reads; discovery uses at most four. Retry
attempts and output handling follow the [CLI contract](cli.md). A failed read
never substitutes a different run.

The public operations require `version=1`:

| Operation                                                                                              | Meaning                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| [`/collectivex/latest`](https://inferencex.semianalysis.com/api/v1/collectivex/latest?version=1)       | Newest stored run by run ID; only runs with a measured result are stored.                            |
| [`/collectivex/runs`](https://inferencex.semianalysis.com/api/v1/collectivex/runs?version=1)           | Retained summaries and `discovery_complete`; the helper uses this for selection.                     |
| `/collectivex/runs/{runId}`                                                                            | One run dataset; a re-ingest of the same commit can replace its contents.                            |
| [`/collectivex/changelog`](https://inferencex.semianalysis.com/api/v1/collectivex/changelog?version=1) | The perf-changelog.yaml PR entries linked to stored runs, with each changed case's before/after p50. |

The changelog lists an entry only for a run that changed at least one of the cases it selects.
Pass `workload` to `/collectivex/changelog?version=1` to reproduce the dashboard
filter. Keep changes with missing or null `workload` for every model. Only the
page limits each filtered entry to the first six changes.
When `params.workload` is null on a swap-only run, omit `workload` to read the
whole version's history. A blank key returns 400. A reused case with a different
`workload`, `routing`, `hidden`, `topk` or `experts` has `before: null`. Treat
it as new and skip the percentage change.

查询变更记录时传入 `workload`，即可按仪表板所选的模型筛选。所有模型都保留 `workload`
缺失或为 null 的用例变更。只有页面会在筛选后将每条记录的展示数量限制为六项。
若运行仅含 swap_blocks，`params.workload` 为 null。此时应省略 `workload`，读取整个版本的变更记录。
传入空值会返回 400。复用用例时，若 `workload`、`routing`、`hidden`、`topk`、`experts` 中任一字段发生变化，
`before` 为 null。请按新增用例处理，不计算变化百分比。

All paths above are under `/api/v1`. Consult the [public API reference](https://inferencex.semianalysis.com/api)
and [OpenAPI document](https://inferencex.semianalysis.com/api/openapi.json) for the
current contract. A missing/unsupported version is HTTP 400. HTTP 404, a 5xx,
malformed data, a redirect, or an interrupted response is a failed read,
not an empty comparison. The command exits nonzero without a completed manifest on
those failures; it never substitutes a different run.

The service now always reports `discovery_complete=true`; a `false` value would mean
further passes may reveal more runs. Report the flag as returned. The route has no
documented `limit`, `offset`, or cursor: do not invent pagination parameters. If
fewer than two measured summaries were returned, the helper exports
`fewer_than_two_measured_runs` and makes no detail requests. Further discovery, if
needed, should have an explicit small request budget and retain each response.

Even `discovery_complete=true` does **not** prove complete history: the stored runs
are whatever uploads the service still holds (an operator can delete a run). The export
therefore always sets `history_complete=false`. Compare each detail's returned
`run_attempt` with its summary; equal attempt numbers do not prove identical snapshots,
because a stored run's contents can be rewritten under the same run ID and attempt.

## 2. Check comparability before interpreting differences

The helper creates groups using exact returned identities, with no interpolation,
aggregation, best-of selection, or hardware ranking:

| Suite       | Required matching identity                                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| EP          | Full series configuration, including `series_id`, `workload`, `routing`, `hidden`, `topk`, `experts`, backend, phase, kernel mode, precision (dtype), hardware/vendor, and every `system` topology field; operation; `tokens_per_rank`; `global_tokens`; component `payload_bytes`.  |
| KV-transfer | Case configuration including `case_id`, backend, hardware/vendor, fabric, workload, precision, and topology; row `kind`, `isl`, `page_tokens`, `batch`, `op`, `descs`, and `req_bytes`. Cosmetic labels and outcome/reason text are retained as evidence but excluded from matching. |

The kv-transfer suite was archived on 2026-11-10. Runs uploaded since then request no KV
case and return an empty `kv` array; the KV-transfer rules in this cookbook apply only to
earlier stored runs that still carry KV cases.

Topology includes EP/rank count (`ep_size`), nodes, GPUs per node, scale-up domain,
scale-up and scale-out transports, and topology class. Keep a declared null
scale-out transport distinct from a missing topology field. Tokens per rank alone
do not identify a message size; EP compares the returned aggregate payload bytes
as well. KV keeps bytes per request separate from burst size (`batch`). Comparing
different SKUs, backends, dtypes, operations, or topologies requires a separate,
explicitly qualified analysis; this helper leaves them unmatched.

Read every comparison status:

- `matched`: exactly one observation on each side has the same complete public
  identity. Only these groups receive metric differences and ratios.
- `only_left` / `only_right`: no exact counterpart was returned. This does not
  prove the other system failed, is unsupported, or has zero performance.
- `ambiguous`: an identity occurs more than once on either side. All source
  pointers remain; the helper selects none of the duplicates.
- `incomparable`: an identity field or byte count is missing/invalid, an EP
  component is unavailable, or a KV case/verification is not successful.

Determine a group's side from its non-empty `left[]` and `right[]` source-pointer
arrays, not its status. `incomparable` and `ambiguous` groups can contain pointers
from either or both sides. For per-run series or topology counts, count that
selected source dataset's `series[]`; unavailable component groups do not add
measured series.

Report returned points and source-reported `skipped_points` as separate counts.
Their sum describes those two categories only; an execution count needs explicit
per-point execution evidence. Keep the source's outcome and disposition labels.

`summary` counts comparison groups, including EP operation groups, not runs or
requested cases. Cases with **no measured rows** have no comparison group. Inspect
the complete datasets' `coverage` and optional `kv` arrays for their outcome,
disposition, reason, detail, and per-point terminal status. Retain pending,
unsupported, failed, invalid, diagnostic, and unavailable cases in the answer's
coverage statement. A successful workflow does not imply complete measurement
coverage; an empty or absent `kv` array does not imply a failed KV suite.
Pending data and a cancelled run do not establish whether a case started or why
measurements are missing. Keep those returned states separate from explanations.

For the selected model, filter raw `coverage[]` to that workload before
counting outcomes. An EP case is terminal when all its points have non-pending
`terminal_status`. Count pending points separately from terminal points without
measurements. A partial upload can leave some requested cases pending.

Run totals cover every EP model, archived KV cases and swap results. Reconcile
them separately using all of `coverage[]`, `kv[]`, `swap_requested_cases` and
`swap_measured_cases`. Run point counts include EP and measured swap points.
`failed_cases` includes failed, invalid and diagnostic outcomes. Run-list
summaries report KV and swap counts under `kv_cases` and `swap_cases`.
Report any discrepancy and keep partial counts scoped to their model.

Matching is deliberately conservative: a changed case ID remains unmatched even
if visible labels look alike. `comparison_scope.basis=exact_public_identity`
describes the fields exposed by this API, not proof of a controlled experiment.
The API returns an **assembled dataset**, not the original matrix/shard artifacts,
software build manifests, or every runtime setting. Preserve each `source_sha`;
`source_sha_equal=false` is a revision difference, not evidence of its causal
effect. Equal SHAs also do not establish identical runtime conditions.

## 3. Preserve units, missing values, and sources

| Metric family                                                    | Meaning and unit                                                                                                                              |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| EP `latency_us`                                                  | Operation latency in microseconds. Compare the same percentile.                                                                               |
| EP `activation_data_rate_gbps_at_latency_percentile`             | Aggregate activation-data rate in **GB/s**, excluding FP8 scale bytes.                                                                        |
| EP `payload_data_rate_gbps_at_latency_percentile`                | Full payload rate in **GB/s per GPU**, including recorded scale bytes. `payload_bytes` is aggregate bytes across the EP world.                |
| EP `roundtrip_token_rate_at_latency_percentile`                  | Aggregate tokens/s at the named latency percentile.                                                                                           |
| KV `latency_ms` / `request_ms`                                   | Whole-burst latency / per-request completion latency in milliseconds; `n` is sample count. A missing `request_ms` is not whole-burst latency. |
| KV `prep_ms`, `gbps_p50`, `gbps_p50_incl_prep`                   | Preparation time in ms per burst, GB/s excluding preparation, and GB/s including preparation.                                                 |
| Swap `swap_blocks[].points[].latency_us`                         | Copy latency in microseconds at the named percentile.                                                                                         |
| Swap `swap_blocks[].points[].payload_gbps_at_latency_percentile` | Payload GB/s at the named latency percentile, with bytes counted once.                                                                        |

EP p90, p95 and p99 are null where the harness withheld that tail: too many of the
series' samples were misaligned across ranks or host-stalled. The rates at a
withheld tail are null too; p50 is always present. Report a null tail as withheld,
not as zero or as a missing measurement.

The saved OpenAPI operation description defines the optional swap metrics even
when their property schemas omit descriptions. Swap points remain in the raw
datasets, outside the formal EP/KV comparison groups. For supplemental summaries,
prefer the recorded point percentiles. A requested median across point p50 values
uses the middle value for odd counts and the mean of the two middle values for even
counts after sorting. Name that population and count; this is a median of point
statistics, not the p50 of pooled timing samples.

The swap chart defaults to **Best by SKU**. `GET /api/v1/views/collectivex`
with `swapView=best` (the default) or `swapView=range` returns `swap.ranges`: one
entry per run and SKU, holding at each block size the lowest (`lo`), median
(`mid`) and highest (`hi`) value across that SKU's block counts, plus each block
count's value in `members`, best first (highest bandwidth, lowest latency). The
best view plots `members[0]` and names its block count; the range view plots the
band and median. The median uses the same odd/even rule. `swapView=series` returns
an empty `swap.ranges`, and `swap.points` always keeps every block-count series.
The best value is a maximum (or minimum latency) over block counts, not a tuned
optimum, and the range is a spread across block counts, not a confidence interval.

`roundtrip_token_rate_at_latency_percentile` belongs to each point, beside
`components`. The latency, activation/payload data rates, and `payload_bytes`
belong inside each component. Check availability at the field's documented object
path: absence from a component does not mean a point-level metric is absent.

The spelling `gbps` in field names does not mean gigabits/s. Rate-at-latency-p99 is
a rate derived at p99 latency, not an independently measured p99 bandwidth.
Keep EP microseconds and KV milliseconds distinct. The reader can use wire-byte
provenance when present and legacy logical/activation-byte fallbacks otherwise;
the public dataset does not expose all of that provenance. Equal reported bytes
alone do not prove equal physical wire traffic. Describe reported payload rates,
not link saturation, bus bandwidth, or a reconstructed raw message distribution.

Each metric retains `status: value`, `null`, or `missing`; real zero is a value.
`difference_right_minus_left` and `ratio_right_over_left` use only two finite
values. A zero left denominator yields a null ratio. Null ratios/differences do
not mean equality. Raw response text preserves omitted fields and additional
returned fields without inventing defaults. The server's shared reader has its
own compatibility fallbacks, so returned defaults are not independently verified
artifact provenance.

Follow the shared [delivery rules](../SKILL.md#deliver-the-requested-result) for
bundle metadata, retention, and verification. The manifest includes the OpenAPI
capture. Inspect original datasets in the decoded `responses/*.body` files; the
result's `sources[]` entries and comparison pointers identify their response
indices and JSON Pointers. Run IDs remain exact strings, and `runs[].run` retains the returned
attempt, `generated_at`, conclusion, and source SHA. Retrieval time and generated
time describe different events. Use URLs and timestamps from **this bundle**,
never from another selection or an older example.

Report the selected runs and attempts, discovery coverage, matched/unmatched/
ambiguous/incomparable counts, the specific metric/percentile and units, and
relevant unmeasured coverage. Summarize numerical differences only from the
complete requested set of `matched` groups. Derive shared and differing runtime
fields from each saved left/right value pair, including equal software versions.
With no matches, distinguish empty candidate arrays from actual identity differences
and unavailable fields. Do not invent relaxed counterpart
counts or performance pairs unless the user requests that separate analysis.
Keep the result scoped to the two
returned snapshots and state that no new benchmarks were run.

## Kernel qualification

`GET /api/v1/views/collectivex` returns `knownSupport` (mode → SKU → library →
`ep8`/`ep16`, each with `status` and optional `note`) and `knownSupportFootnotes`
(note id → English `en` and Chinese `zh` text), shared with the website. These are
curated fleet qualifications for the selected model. DeepEP V2.6 (`deepep-v26`)
is a Kimi-only candidate in normal mode on h200-dgxc, b200-nscale, gb200 and
gb300 at EP8 and EP16. Its single dispatch path has no low-latency mode.
DeepSeek and low-latency cells show `na`.
Read the notes: NCCL EP v0.2 fixes the old GIN and low-latency fence blockers.
B300 throughput EP16 is verified too. NCCL EP qualification is BF16 only.

此接口的 `knownSupport` 与网站共用支持矩阵，`knownSupportFootnotes` 提供中英文注释。
这些是所选模型在集群上的验证结论，由人工维护。DeepEP V2.6（`deepep-v26`）仅用于 Kimi K3.1 Pro，
在 h200-dgxc、b200-nscale、gb200 和 gb300 上作为常规模式的候选后端，支持 EP8 和 EP16。
它只有一条 dispatch 路径，不单独提供低延迟模式。DeepSeek 和低延迟模式对应的单元格均标为 `na`。
NCCL EP v0.2 已修复旧版 GIN 和低延迟栅栏问题，B300 吞吐量 EP16 也已验证通过；
NCCL EP 当前仅验证 BF16。
