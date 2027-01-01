# Compare existing CollectiveX runs

Use this cookbook to discover public communication sweeps, compare two returned
runs, and export the evidence. These are existing observations; no new benchmark
is run. Each run is one uploaded CollectiveX results directory laid over the
previous latest run; the service stores it when an operator uploads it, never on
read. No database credentials, admin operations, or launch tools are needed.

For a replayable contract 1 comparison, let the CLI discover the two latest measured runs.
以下命令自动选择最近两次有实测结果的运行，可回放契约版本 1 的对比。

```bash
mkdir -p evidence
node .agents/skills/inferencex-api/scripts/inferencex.mjs collectivex compare \
  --output-dir evidence/collectivex --min-comparable-pairs 1
```

No comparable rows is valid scoped output without the predicate. With it, the
bundle is retained and the command exits 3. Keep run attempts, revisions, source
pointers, and units with the comparison. See the [CLI contract](cli.md).

### Match a dashboard selection

Use the current run's `params.activeSeries` for EP. For the `swapSeries` filter, use
`params.swapSeedSeries` for individual curves or `params.swapSeries` for entire groups.
Dashboard visibility can survive a replacement upload. The dashboard preserves
compatible filters on pending cases and pins `cx_operation=roundtrip` for Token
rate. On swap-only runs it records `cx_suite=swap`. To reproduce EP lines, leave
gaps at recorded or requested token counts with no drawable value for that series or band.
Check `coverage[].coverage[].points` for pending token counts. A band stays connected if another member supplies a value.
Use `ep.series` to check for withheld values. An omitted point is not a zero.

EP 曲线使用当前运行的 `params.activeSeries` 中的 ID。设置 `swapSeries` 时，
单条曲线使用 `params.swapSeedSeries` 中的 ID，整组曲线使用 `params.swapSeries` 中的 ID。
仪表板可在运行更新后保留图例选择，也会按待测用例保留兼容的筛选条件。选择 token 速率时，
链接会指定 `cx_operation=roundtrip`。若运行仅含块交换数据，链接会指定 `cx_suite=swap`。
绘制 EP 曲线和色带时，若某个已记录或请求的 token 档位没有可绘制的值，应在该处断开。
可从 `coverage[].coverage[].points` 查看待测档位。若其他成员在该档位有值，色带仍会保持连续。
可在 `ep.series` 中查看哪些分位点的值未公布（`null`）。不要将图表中缺失的数据点视为零。

### Select the EP model

The Model control on `/colx` uses `cx_workload` for named models. Unidentified
cases can be selected locally. The page never pins `unknown` in a share link. The dashboard read
`GET /api/v1/views/collectivex?v=2&workload=kimi-k3.1-pro` returns
`options.workloads` and the resolved `params.workload`. Use the same key with
`inferencex collectivex compare --workload kimi-k3.1-pro --output-dir evidence/kimi`.
The CLI records the resolved model in `selection.workload`.
要与上述 API 查询保持一致，CLI 也应传入 `--workload kimi-k3.1-pro`。

The default is Kimi K3.1 Pro (`kimi-k3.1-pro`) when present in either run, then the first
available named workload. Requested cases count even when pending. Select the
same model for both runs. If only one run has Kimi K3.1 Pro, its rows have no DeepSeek V4 Pro
counterpart. Select DeepSeek V4 Pro explicitly to compare the shared older cases.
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

Use the recorded fields on each row. Unrecorded models use `unknown`. Missing
workload, routing or dimensions make EP rows incomparable. When a model has
multiple shapes or routings, series and range labels include the recorded fields.
With `backend=all`, `ep.ranges` groups by run, model, routing, shape, SKU and EP size. The range line uses `mid` and the best line uses `members[0]`. A specific
backend suppresses ranges.

With runs selected, omitting `workload` uses the bare dashboard default, Kimi K3.1 Pro when
present. A pending case counts. A blank or unavailable model key returns 400.
The API applies all EP filters strictly. If only MI355X has EP16, the query
`?epSize=16&sku=h200` returns no series. On Decode-only data `?phase=prefill`
also returns no series. Within that model, omitted EP controls use defaults
compatible with all explicit filters. For example, `?backend=deepep-v26`
selects BF16 if that backend has only BF16 measurements.

Only the dashboard migrates old `cx_*` links without `cx_workload` to DeepSeek
V4 Pro when present and drops incompatible downstream filters. For those
links, send the resolved model and filters. A value found only in other models'
measured or requested cases rules out legacy recovery. A value exclusive to a
single model other than DeepSeek V4 Pro in the support tables and loaded cases identifies that
model. For example, `?cx_backend=deepep-v26` keeps the original URL and reports
Kimi K3.1 Pro as unavailable on a run with only DeepSeek V4 Pro. To reproduce the selection, send
`workload=kimi-k3.1-pro&backend=deepep-v26` to the view API.
The API and dashboard default to
`pair_period` if any series matching the EP controls has it, otherwise
`roundtrip`. An explicit API operation stays strict. The view accepts `stage`
and `p90`. EP enums ignore case. Use `modes=all` or a comma-separated list.
Removing the only selected mode when it is unavailable restores `modes=all`.
Default modes follow source order in the API. The dashboard lists Normal first.
The API run list defaults to `suite=all` while the page shows one suite.

Omit `runs` for the latest measured run. Use `?runs=` for kernel support without
selecting runs (HTTP 200). Add `workload=kimi-k3.1-pro` or `workload=deepseek-v4-pro`
to get that model's curated tables. Without a key, `params.workload` stays null.
Coverage and measurements stay empty. Historical timings and bandwidth in
`knownSupportFootnotes` refer to DeepSeek V4 Pro. They do not establish Kimi K3.1 Pro
performance. Empty numeric and enum parameters use their defaults.
Empty `sku` and `backend` match nothing. Empty `modes`, `activeSeries` and
`swapSeries` lists select nothing. Omit unused filters.

Use `options` to identify compatible values. Disabled menu items may belong to
other selections in the run. All in the Kernel mode control means both modes.
To reproduce the Series legend before visibility filtering, omit `activeSeries`
and take distinct `seriesId` values from `ep.points`. A matching series may
have no positive, finite points at a given percentile. Use the returned values
for calculations even when the chart shows fewer ticks or rounds labels.

可用选项以 `options` 为准。灰色选项可能来自同一次运行的其他配置。Kernel 模式显示
“全部”时，两种模式均已选中。要还原隐藏曲线前的序列图例，请省略 `activeSeries`，
按 `ep.points` 中的 `seriesId` 去重。符合筛选条件的序列在某个分位点可能没有可绘制的
有限正值。图表可能会省略部分刻度，或对标签中的数值进行舍入。计算时请使用 API 返回的原始数值。

Use IDs from `params.activeSeries`. Repeated IDs use `runId@sku:caseId` with the
URL-encoded pool ID. Old `runId:caseId` IDs must match exactly one series
after explicit filters alone. If the ID spans models, specify `workload` or
another distinguishing filter. An ambiguous ID selects nothing. `activeSeries`
only limits series, points and fits after defaults resolve. Ranges and winners
use all matching series. To reproduce a legacy legend link, include or exclude
every pool or shape the old ID now represents. When two pools would share a
series label and color, use `display_pool` to distinguish them even if their case
IDs differ. Within one run, both pools contribute to the same SKU range.

Report a fit's `betaGbps` as a bandwidth only when its `betaReliable` is true.
When it is false (`r2` under 0.9 or `bandwidthShare` under 0.25), say the series
has no reliable bandwidth estimate and do not report its `alphaUs` as a fixed
cost. The measured points remain valid.

请以各行记录的字段为准。未记录模型的用例归入 `unknown`，仪表板不会将该值写入分享链接。
支持矩阵注释中的延迟和带宽数据来自 DeepSeek V4 Pro 测试，不能据此判断 Kimi K3.1 Pro 的性能。
若唯一选中的模式不可用，取消勾选后会恢复为全部可用模式（`modes=all`）。缺少模型、路由或维度信息的 EP 行
无法比较。同一模型有多种张量形状或路由时，序列和范围标签会显示相应字段。`backend=all`
时按运行、模型、路由、张量形状、SKU 和 EP 并行度计算范围，范围线取 `mid`，最佳值曲线取
`members[0]`。指定单个后端时不返回范围。

选定运行后，若省略 `workload`，视图与仪表板一样优先选用 Kimi K3.1 Pro，只有待测用例也算可选。
模型键为空或不可用时返回 400。API 严格应用全部 EP 筛选条件。若只有 MI355X 有 EP16 结果，
`?epSize=16&sku=h200` 返回空序列列表。若只有解码数据，`?phase=prefill` 也返回空序列列表。
选定模型后，API 根据全部显式条件补全省略的 EP 选项。例如，若 DeepEP V2.6 只有 BF16
的实测结果，`?backend=deepep-v26` 会选用 BF16。

只有仪表板会为缺少 `cx_workload` 的旧 `cx_*` 链接优先选用 DeepSeek V4 Pro，并忽略不兼容的
后续条件。要复现这类链接的图表，请传入页面解析后的模型和筛选条件。若某个筛选值仅出现在
其他模型的实测结果或请求用例中，页面会保留所有显式条件。若结合支持矩阵和已加载的用例
能确定该值仅适用于 DeepSeek V4 Pro 以外的某个模型，页面就选用该模型。例如，若本次运行只有 DeepSeek V4 Pro
的数据，页面会保留原链接 `?cx_backend=deepep-v26` 并提示 Kimi K3.1 Pro 暂无数据。
要通过视图 API 复现该选择，传入 `workload=kimi-k3.1-pro&backend=deepep-v26`。
只要符合 EP 筛选条件的
任一序列有成对周期数据，API 和仪表板就默认使用 `pair_period`，否则使用 `roundtrip`。
API 显式指定的操作不会自动切换。视图支持 `stage` 和 `p90`。EP 枚举值不区分大小写。
`modes` 可设为 `all`，也可用逗号分隔多个模式。API 默认按原始数据顺序返回模式，仪表板
将常规模式排在前面。API 的运行列表默认使用 `suite=all`，页面每次只展示一个套件。

省略 `runs` 时选择最新有实测数据的运行。传入 `?runs=` 可在不选择运行的情况下读取 Kernel 支持矩阵
（HTTP 200）。同时指定 `workload=kimi-k3.1-pro` 或 `workload=deepseek-v4-pro` 可读取相应模型
的支持矩阵。省略模型键时，`params.workload` 为 null。两种情况下覆盖记录和实测结果均为空。
数值和枚举参数留空时使用默认值。`sku` 或 `backend` 留空时没有匹配结果。
`modes`、`activeSeries` 和 `swapSeries` 传入空列表表示不选任何项。请省略不用的筛选条件。

请使用 `params.activeSeries` 中的 ID。重复的用例 ID 使用 `runId@sku:caseId`，其中 `sku`
为经过 URL 编码的 GPU 池 ID。旧格式 `runId:caseId` 在仅应用显式筛选条件后须能唯一确定一个序列。
若多个模型共用同一 ID，请指定 `workload` 或其他能区分序列的条件。仍有歧义的 ID 不会选中任何序列。
确定默认值后，`activeSeries` 仅筛选序列、数据点和拟合结果。范围和最佳值按所有匹配序列计算。
要复现旧图例链接，请选中或隐藏原 ID 对应的全部 GPU 池或张量形状。若两个 GPU 池的序列标签
和颜色相同，即使用例 ID 不同，也可通过 `display_pool` 区分。同一次运行中，这两个池仍计入同一 SKU 的范围。

仅当拟合结果的 `betaReliable` 为 true 时，才可将 `betaGbps` 作为带宽报告。为 false 时
（`r2` 低于 0.9 或 `bandwidthShare` 低于 0.25），应说明该序列没有可靠的带宽估算，也不要把
`alphaUs` 当作固定开销。实测数据点仍然有效。

### Display labels / 显示名称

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
shape identifiers to full names. Numbered keys map to the distinguishing labels in the caption. Shared block counts appear once above the swap legend.
Use `options.skus` after choosing precision and `options.backends` after choosing a SKU.
Both include `all`. Empty phase and precision choices retain Decode and FP8 defaults.
EP fits exclude missing or non-finite latency or payload values.

`workload`、`backend` 和归一化后的小写 `sku` 必须精确匹配，区分大小写。例如应传入 `b200`，
显示名称 B200 和 GPU 池 ID `b200-nscale` 均匹配不到该 SKU。后端 ID 与显示名称的对应关系见上文。
EP 和块交换图例先将共同维度移至副标题，再应用可见性设置。EP 序列使用常规（吞吐量优先）或低延迟模式、
解码或预填充阶段，以及 BF16 或 FP8 精度。后端名后的 † 表示候选配置。SKU 用大写，必要时在括号中
附上 GPU 池 ID。判断路由或张量形状是否有多种取值时也考虑请求用例。提示框、数据点详情和导出结果均保留完整名称。
视图 API 的 `ep.points[].seriesLabel`、范围标签和成员标签也保留完整名称。块交换的系统标签见 `swap.points[].systemLabel`，
含块数的序列标签见 `swap.points[].seriesLabel`，范围标签见 `swap.ranges[].label`。最佳值相同的配置并列最佳。筛选时请使用 ID。
激活数据速率为总速率，有效载荷带宽按每芯片计算，单位均为 GB/s。仅 `roundtrip` 支持 token 速率
（tokens/s），其他操作选择该指标时返回延迟。EP 拟合使用所选延迟分位点，默认 p50。
视图在每个 EP 请求用例中增加 `coverage[].coverage[].displayLabel`，保留原始 `label` 和 `case_id`。
图例副标题列出 GPU 池、路由或张量形状的简写及其全称，并列出编号对应的区分标签。块数相同时，块交换图例只在副标题中标明一次块数。
选定精度后，从 `options.skus` 读取可选 SKU。选定 SKU 后，从 `options.backends` 读取可选后端。
两者均包含 `all`。阶段或精度没有可选项时，相应的默认值仍为解码或 FP8。
延迟或载荷字节数缺失或非有限的点不参与 EP 拟合。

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
`run.source_sha` identifies the last upload. Retained EP series can have a different `source_sha`.
The CLI keeps that revision as evidence and matches on `kernel_generation` and `cuda_graph_replay` (false means eager).
`components.pair_period` adds `origin` and `trials` (`count`, `multimodal`, `level_range_fraction`, `tail_excluded_count`). Missing metadata is null.
Flag multimodal trials as unstable. Precision applies to dispatch. Combine uses BF16 and pair period excludes FP8 staging.
Rank by lower pair-period latency. GB/s includes library-specific copies and padding.

`run.source_sha` 对应最近一次上传，沿用的 EP 序列可能有不同的 `source_sha`。CLI 保留该版本供核查，按 `kernel_generation` 和 `cuda_graph_replay`（false 表示即时执行）等配置匹配。
`components.pair_period` 提供 `origin` 和 `trials`（试验次数、是否多峰、相对极差、尾部统计排除的试验次数）。缺失的元数据为 null。多峰表示各次试验的延迟水平不稳定。
精度仅指分发，合并使用 BF16，成对周期不含 FP8 中间处理。各通信库的复制和填充量不同，请按成对周期延迟从低到高排名。

The conclusion remains in the export. EP tail percentiles (`p90`, `p95`, `p99`) of latencies and derived rates can be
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

Use `version=1` for the stored contract. Add `v=2` to dataset, changelog and
view URLs to bypass cached responses from before model selection. The run list
is unchanged. Current EP rows use explicit nulls for unrecorded fields. If all
five identity keys are absent, refetch before interpreting the response.

| Operation                                                                                                  | Meaning                                                                                              |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [`/collectivex/latest`](https://inferencex.semianalysis.com/api/v1/collectivex/latest?version=1&v=2)       | Newest stored run by run ID; only runs with a measured result are stored.                            |
| [`/collectivex/runs`](https://inferencex.semianalysis.com/api/v1/collectivex/runs?version=1)               | Retained summaries and `discovery_complete`; the helper uses this for selection.                     |
| `/collectivex/runs/{runId}?version=1&v=2`                                                                  | One run dataset; a re-ingest of the same commit can replace its contents.                            |
| [`/collectivex/changelog`](https://inferencex.semianalysis.com/api/v1/collectivex/changelog?version=1&v=2) | The perf-changelog.yaml PR entries linked to stored runs, with each changed case's before/after p50. |

The changelog lists an entry only for a run that changed at least one of the cases it selects.
Pass `workload` to `/collectivex/changelog?version=1&v=2` to reproduce the dashboard
filter. The API recovers missing model keys by matching `(sku, case_id)` in the
linked run's matrix or result documents. Only changes that still lack an EP
model appear under every model. The page shows the first six matches per entry.
When `params.workload` is null on a swap-only run, omit `workload` to read the
whole version's history. A blank key returns 400. A reused case with a different
`workload`, `routing`, `hidden`, `topk` or `experts` has `before: null`. Treat
it as new and skip the percentage change. Build pool headings from all matching
`changes[].sku` values before truncating. Compare only successful results at
the same token count. Report failed and invalid statuses, and omit the
percentage when the previous p50 rounded to zero.

读取数据集、变更记录和视图时，传入 `v=2` 可避开支持模型选择之前缓存的响应。数据契约版本仍为 `version=1`。
查询变更记录时传入 `workload`，即可按仪表板所选的模型筛选。若旧记录缺少模型键，API 会先按
`(sku, case_id)` 在关联运行的用例矩阵或结果文件中查找。只有仍无法确定 EP 模型的变更才会
在所有模型下显示。页面只展示每条记录中符合条件的前六项变更。
若运行仅含 swap_blocks，`params.workload` 为 null。此时应省略 `workload`，读取整个版本的变更记录。
传入空值会返回 400。复用用例时，若 `workload`、`routing`、`hidden`、`topk`、`experts` 中任一字段发生变化，
`before` 为 null。请按新增用例处理，不计算变化百分比。
截取前六项变更前，先从所有匹配的 `changes[].sku` 汇总 GPU 池。只比较相同 token 数下测量成功的结果。
失败或无效的用例应标明状态。若上次的 p50 舍入后为零，则不计算变化百分比。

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

The CLI compares dispatch, stage, combine and roundtrip only. The chart and view API also
offer `pair_period`, which the CLI comparison omits.
CLI 只对比分发、中间处理、合并和往返。图表和视图 API 另提供成对周期（`pair_period`），CLI 不对比这一项。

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
from either or both sides.

When the saved `selection` includes `workload`, filter **both** raw `series[]`
and `coverage[]` by that key before counting series, grouping by topology or
counting outcomes. Use the same key on both sides, even if one run has no
matching rows. Legacy evidence omits `selection.workload`, so count all EP
models in each run. With one saved run response as `dataset`, group by EP size.

```js
const selected = (row) =>
  !Object.hasOwn(selection, 'workload') || (row.workload ?? 'unknown') === selection.workload;
const series = dataset.series.filter(selected);
const coverage = dataset.coverage.filter(selected);
const byEpSize = Object.groupBy(series, (row) => row.system.ep_size);
```

Use `series.length` for the measured series count, `byEpSize[8]?.length ?? 0`
for EP8 and `coverage.length` for requested EP cases. For finer topology
breakdowns, group those same filtered series by the relevant `system` fields.
Keep original indices for evidence pointers. Unavailable component groups do
not add measured series.

若保存的 `selection` 含有 `workload` 字段，先用该模型键筛选原始 `series[]` 和
`coverage[]`，再统计序列数、按拓扑分组或汇总用例结果。两次运行须使用同一模型键。
若其中一次没有匹配项，该模型的计数为零。旧版证据包没有 `selection.workload` 字段，
应分别统计两次运行中所有 EP 模型的数据。引用原始数据时保留筛选前的数组下标。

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

Within the filtered coverage, an EP case is terminal when all its points have non-pending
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
(`mid`) and highest (`hi`) value across the selected series, plus each series’ value in `members`, best first (highest bandwidth, lowest latency). The
best view plots the value of `members[0]`. The range view plots the
band and median. The median uses the same odd/even rule. `swapView=series` returns
an empty `swap.ranges`, and `swap.points` keeps every selected block-count series.
Copy IDs from `params.swapSeries`. The filter applies before ranges and rooflines.
For the same pool, direction, layout and block count, distinct seeds contribute
separate series to Best and Range. The labels, points and range members include
`seed` in that case. The original `seriesId`, `colorKey` and `params.swapSeries` remain unchanged.
A `swapSeries` filter using an original ID selects every seed in the group. To select
individual lines, pass IDs from `params.swapSeedSeries` instead. Points and range members
expose `seedSeriesId`, which always appends `__seed_<seed>`. Tied range members retain input order in the API. Points also expose
`seedColorKey` for drawing separate seeds. Best lists every tied winner in block count and seed order. The legend shows
visible and total series counts for a partially hidden SKU.
请从 `params.swapSeries` 复制 ID。筛选后，`swap.points` 只保留选中的块数序列，范围和硬件参考线也据此计算。
同一 GPU 池、方向、布局和块数下的不同 seed 分别作为一个序列参与最佳值和范围计算，此时标签、数据点和范围成员均会标明 `seed`。原有的 `seriesId`、`colorKey` 和 `params.swapSeries` 均保持不变。向 `swapSeries` 传入原 ID 会选中该组的所有 seed。
若需单独选择某条曲线，请传入 `params.swapSeedSeries` 中的 ID。数据点和范围成员的 `seedSeriesId` 始终追加 `__seed_<seed>`。范围成员并列时，API 保留输入顺序。
绘制各个 seed 对应的曲线时，可使用数据点的 `seedColorKey`。最佳视图按块数和 seed 排序，列出所有并列最佳的序列。若某个 SKU 只有部分序列可见，图例会标明可见数和总数。
Best reports the highest measured bandwidth or lowest measured latency across visible series. The range spans their measured values at each block size.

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
relevant unmeasured coverage. An incomparable group did not match, so give the matched
count together with the number of all groups. Summarize numerical differences only from
the complete requested set of `matched` groups. A series can have its own `source_sha`.
If it differs between the runs, name that beside the changed values, without calling it
the cause. Derive shared and differing runtime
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
curated fleet qualifications for the selected model. With `params.workload=null`, the reference matrix is for DeepSeek V4 Pro. For unrecorded or uncurated models, both `knownSupport` matrices retain every cell, marked `na` with the `unqualified-model` note. DeepEP V2.6 (`deepep-v26`)
is a Kimi K3.1 Pro candidate in Normal mode only on H200 (`h200-dgxc`), B200 (`b200-nscale`), GB200 and
GB300 at EP8 and EP16. Its single dispatch path has no Low-latency mode.
For DeepEP V2.6, all DeepSeek V4 Pro and Low-latency cells show `na`. DeepEP V2.6 and DeepEP V2 differ in NCCL version and
dispatch handle-copy settings, so compare the full library stacks.
On MI300X and MI325X, Low-latency UCCL-EP (`uccl-ep`) is `na` at EP8 and EP16 for Kimi K3.1 Pro.
DeepSeek V4 Pro supports EP16 on both pools, including FP8.
NCCL EP v0.2 fixes the old GIN and Low-latency fence issues.
B300 Normal EP16 is verified too. NCCL EP qualification covers BF16 only in Normal
mode and both BF16 and FP8 for Low-latency Decode and Prefill.
`knownVersions` lists the library versions recorded in the loaded EP series, keyed
`mode/sku/library` with the `knownSupport` keys (`normal/b200/deepep-v2`). Versions are
complete; the website shortens commit hashes and drops build flags. A missing key means no
version was recorded, not that the library is unsupported. `runs=` returns an empty object.

此接口的 `knownSupport` 与网站共用支持矩阵，`knownSupportFootnotes` 提供中英文注释。
这些是所选模型在集群上的验证结论，由人工维护。`params.workload` 为 null 时，返回 DeepSeek V4 Pro 的参考矩阵。未记录模型或暂无验证结果时，`knownSupport` 保留两个完整矩阵，所有单元格均标为 `na`，并附有 `unqualified-model` 注释。DeepEP V2.6（`deepep-v26`）仅用于 Kimi K3.1 Pro，
在 H200（`h200-dgxc`）、B200（`b200-nscale`）、GB200 和 GB300 上作为常规模式的候选后端，支持 EP8 和 EP16。
它只有一条分发路径，不单独提供低延迟模式。DeepSeek V4 Pro 和低延迟模式对应的单元格均标为 `na`。
DeepEP V2.6 和 DeepEP V2 的 NCCL 版本及分发阶段的句柄复制设置均不同，因此应对比两套通信库栈的整体性能。
在 MI300X 和 MI325X 上，Kimi K3.1 Pro 的 UCCL-EP（`uccl-ep`）低延迟模式在 EP8 和 EP16 下均标为 `na`。
DeepSeek V4 Pro 在这两个 GPU 池上均支持低延迟 EP16，包括 FP8。
NCCL EP v0.2 已修复旧版 GIN 和低延迟栅栏问题，B300 常规模式 EP16 也已验证通过。
NCCL EP 在常规模式下仅验证了 BF16，在低延迟模式的解码和预填充阶段验证了 BF16 和 FP8。
`knownVersions` 列出已加载 EP 序列中记录的库版本，键为 `mode/sku/library`，各部分与 `knownSupport`
的键一致（例如 `normal/b200/deepep-v2`）。返回完整版本号；网站显示时会缩短 commit 哈希并省略构建选项。
缺少某个键表示没有版本记录，不代表不支持该库。传入 `runs=` 时返回空对象。
