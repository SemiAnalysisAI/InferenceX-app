# OperatorX

OperatorX is available directly in primary dashboard navigation without an unlock.
CollectiveX remains in **Hidden**. `/opx` and `/zh/opx` share the
same reader, chart, filters, and coverage.

Each category has its own page at `/opx/<category>` and `/zh/opx/<category>`,
where the category is `gemm`, `moe`, `attention` or `model`. Bare `/opx` shows GEMM.
The category tabs swap the path in place without a reload. They drop `workload` and
`parallel`, which belong to one category, and keep every other query parameter. Older links
with `?op=<category>` redirect permanently (308) to the category path with their other
parameters intact. The proxy handles this in `operatorXCategoryRedirectUrl`
(`packages/app/src/lib/routing/operatorx-category.ts`). Unknown categories return 404.

中文：每个类别都有独立页面 `/opx/<category>` 与 `/zh/opx/<category>`，类别为
`gemm`、`moe`、`attention` 或 `model`。直接访问 `/opx` 显示 GEMM。切换类别标签会就地替换
路径而不重新加载页面，并去掉只属于单个类别的 `workload` 与 `parallel`，其他查询参数保持不变。
旧的 `?op=<category>` 链接会永久重定向（308）到对应类别路径，
并保留其他参数。未知类别返回 404。

The view compares single-GPU GEMM and routed MoE operator timings on NVIDIA and AMD. The
reader matches every requested case/backend against the stored shards, and ingest keeps each
shard's newest attempt, so partial reruns retain earlier shards. Rows are separated into
measured, unsupported, failed, and missing. Zero-size GEMMs have no throughput value.

Cross-run comparisons select the newest available result per GPU, case, and backend.
An explicit error or unsupported result remains visible; a missing result can be
filled by an older stored run. Kernel timelines are read from the result's stored
run, so opening a profile still works after a newer comparison replaces that row.
Timeline references include the stored revision. Re-ingesting the same run replaces
that revision, so a new comparison cannot open a cached timeline from the old data.

TFLOPS is derived by the shared comparison transform as useful FLOPs (`usefulFlops()` in
`packages/db/src/operatorx/describe.ts`, `2*M*N*K` for GEMM) divided by
`latency_us*1e6`, per GPU. An eight-GPU Slurm allocation does not multiply this number.
Charts plot only successful measurements. The coverage strip counts the other cases per GPU.

### Distribution normalization

The Distribution per GPU chart can show raw TFLOPS or TB/s, or normalize those
values by the documented peak for each hardware and case precision. Normalized
throughput is achieved TFLOPS divided by peak TFLOPS; normalized bandwidth is
achieved TB/s divided by peak TB/s. The axis and box tooltips show percentages.
Cases without a peak for their precision are excluded from normalized boxes;
values above 100% are retained. Matched only is recalculated after normalization
so every displayed box uses the same eligible case set. Latency has no peak
percentage, and already normalized metric choices keep their existing units.
The Normalized switch is offered for raw throughput and bandwidth metrics.
Ascend 950PR bandwidth normalization uses the derived 1.6384 TB/s basis (see below).

The page-owned `GET /api/v1/operatorx/compare` route accepts optional
`distributionMetric`, `distributionNormalized`, `distributionMatchedOnly`, and
`distributionHardware` query parameters. If any is present, it returns a
`distribution` projection with resolved controls, per-GPU quantiles, counts, and
case indices. The same pure helper produces the chart boxes and API projection;
the existing comparison response is unchanged when those parameters are absent.
The response's measurement columns retain statuses and source run/result identities.
OperatorX remains a page-owned API outside the published OpenAPI document.

| Distribution control | API parameter             | Returned data effect                                   |
| -------------------- | ------------------------- | ------------------------------------------------------ |
| GEMM/MoE tab         | `op`                      | Selects the operation                                  |
| Workload             | `workload`                | Selects cases before distribution                      |
| Metric               | `distributionMetric`      | Selects the value and peak basis                       |
| GPU legend toggles   | `distributionHardware`    | Selects distribution columns and matched cohort        |
| Matched only         | `distributionMatchedOnly` | Uses cases eligible on every selected GPU              |
| Normalized           | `distributionNormalized`  | Divides throughput or bandwidth by the applicable peak |

Box hover and expansion change presentation only; they retain these results.

中文：Distribution per GPU 可将实测 TFLOPS 除以对应硬件和精度的计算峰值，或将实测
TB/s 除以带宽峰值；纵轴与箱线图提示均显示峰值占比。缺少对应精度峰值的用例不计入归一化
统计，超过 100% 的实测值不会截断。“仅显示匹配用例”会按归一化后的有效数据重新
选取共同用例。归一化开关仅用于原始吞吐量和带宽指标；延迟没有对应的峰值百分比，
已是峰值占比的指标保持原有单位。
950PR 的带宽归一化使用推算得出的 1.6384 TB/s 参考值（见下文）。
页面专属 `/api/v1/operatorx/compare` 接口通过上述四个 `distribution*` 参数返回
筛选后的分布统计，并保留原始测量状态和 run/result 来源；未传这些参数时，响应保持不变。

## Compact comparison reads

Ingestion normalizes each run once and stores versioned per-run GEMM and MoE
comparisons in `opx_run_comparisons`, in the same transaction as the raw documents.
These projections contain timing rows and source identities, without profiling
payloads. `/api/v1/operatorx/compare` reads them directly and merges newest-first;
it no longer fetches and normalizes raw artifacts for a backfilled run. The API
response, selectors, calculations, missing/error handling, and timeline references
are identical to the legacy reader. Raw artifacts still serve run details and
kernel timelines on demand.

The projection is keyed by the database run revision and operator. Re-ingesting
replaces its raw documents and compact projections atomically; deletion cascades
to projections. `OPERATORX_COMPARISON_VERSION` must be bumped when the persisted
projection or its derivation changes. A missing table, missing projection, or old
format uses the raw reader with revision-keyed in-process normalization reuse.
Permission, network, and other storage errors remain failures; a partial comparison
is not cached. Local-directory sources keep the raw path.

### Bulk compact reads

Compact reads load the listed run revisions in batches of eight, since Neon's HTTP
driver rejects responses over 64 MiB and one run's GEMM comparison reaches ~5 MiB;
merging keeps newest-first order. Projections are written as JSON objects. Rows
written before that fix hold a double-encoded jsonb string and are parsed on read.
Missing/stale projections alone use bounded raw fallback; only a missing table
suppresses a SQL error. Responses and timeline identities are preserved.

中文：一次 SQL 查询读取所列 revision，按最新优先合并；仅缺失或过期的记录回退至原始数据，
仅缺表错误可触发整体回退。响应和时间线标识保持一致。

### Precomputed kernel timelines

`opx_run_timelines` (migration 004) stores one row per result with its compact kernel
timeline (null when unprofiled), written in the same transaction as the comparisons.
`/api/v1/operatorx/timelines` answers refs from it in one query; only runs without rows
at the current `TIMELINE_VERSION` load raw documents. A GEMM case previously loaded
~300 MiB of raw documents across eight runs per click.

中文：`opx_run_timelines`（迁移 004）为每个结果存储一行精简的 kernel 时间线（未 profiling 时为 null），与比较数据在同一事务中写入。时间线接口通过一次查询读取；只有缺少当前版本记录的运行才回退读取原始文档。

### Rollout and backfill

1. Apply the migration: `bun run admin:db:migrate:operatorx -- --yes`.
2. Give the role used by `DATABASE_OPERATORX_READONLY_URL` SELECT access to
   `opx_run_comparisons` and `opx_run_timelines` if owner default privileges do not
   already cover new tables.
3. Preview existing runs: `bun run admin:db:backfill:operatorx-comparisons -- --all`.
4. Populate compact data: `bun run admin:db:backfill:operatorx-comparisons -- --all --yes`.
5. Deploy the reader and purge `/api/v1/invalidate?scope=operatorx`; then run the
   `Warm After Deploy` workflow, which requests the comparison of every workload and model.

The backfill requires `DATABASE_OPERATORX_WRITE_URL`; it loads one run at a time,
preserves run revisions and source indices, and locks the captured revision before
writing. A concurrent re-ingest causes stale work to be skipped. It is idempotent
and exits nonzero if a run fails. Ingest workflows request the comparison of every workload
and model after invalidating their cache, in a separate best-effort job: a failed warm-up does not
fail an ingest that stored its run. Warm-ups share one concurrency group, so when many
sweeps land at once they run one at a time and superseded waiting warm-ups are cancelled. No administrator credentials or mutation endpoint
are added to the public API.

### Benchmarking

The reproducible benchmark at `packages/app/scripts/benchmark-operatorx.ts`
compares raw/normalized reconstruction, compact per-run projections, and a
precomputed view snapshot, checking full response parity before timing. Run it with
the input flags shown by `--help`; captured normalized inputs exclude raw SQL and
normalization costs and must not be reported as an end-to-end production speedup.

中文：写入流程在同一事务中保存原始产物和按运行版本生成的 GEMM、MoE 对比数据。
对比接口优先读取不含 profiling 数据的精简记录，再按最新结果优先的规则合并，保留原有
筛选条件、计算、失败状态和时间线来源。缺少表、缺少精简记录或格式版本过旧时，使用原始
读取路径；权限、网络等错误不会被静默忽略，部分读取失败的响应也不会缓存。
迁移后需确保只读角色能读取新表，再使用上述 backfill 命令补齐历史运行；backfill 保留
原始 revision 和 result index，并在写入前锁定对应 revision，避免与重新写入的运行混用。
写入流程在清除缓存后，会把每个工作负载和模型的对比各请求一次。基准测试会先校验响应完全一致；
仅使用已归一化输入的本地结果不代表完整生产请求的性能。

## Median and best throughput bars

The Median and best throughput panel replaces Distribution per GPU and spans its own row; Metric vs size is the last chart. Its horizontal bars show median throughput as a fill and the
best measured throughput as an outline, sorted by the displayed median. They follow
the selected workload, hardware, precision and Normalized switch. Normalized bars
show a fraction of each accelerator's peak; absolute bars show TFLOPS.

**Shared cases only** is on by default: every bar uses the exact same cases, measured on every selected accelerator in the selected precision, and compute-bound on each: arithmetic intensity at or above its ridge point (peak TFLOPS / bandwidth TB/s) for a single-stage op; for staged MoE and attention cases and split cases with collectives, compute taking at least half the case's roofline time (see Roofline). An empty intersection stays empty; for example, FP8 cases measured only with fp32 block scales and only with ue8m0 block scales never overlap.

Turning the switch off gives each accelerator its own successful positive finite measurements that are compute-bound on it, by the same test. Each bar shows its case count. Case sets and quantization formats may differ; these medians are descriptive, not matched-shape speedup comparisons. Hardware lacking measurements or references is omitted without hiding other hardware. Even-sized cohorts average the middle two values. Best is maximum case throughput, not the fastest timing sample. Clicking opens the best case's timeline.

The page-owned comparison API accepts `rooflinePrecision=bf16|fp8|fp4`, `rooflineHardware=<comma-separated hardware keys>`, `rooflineNormalized=true|false`, and `rooflineSharedOnly=true|false`. Supplying any adds `rooflineSummary`, using the UI's pure helper. Defaults are workload precision, all hardware, normalized=true, sharedOnly=true. `cohort` is `per-hardware-compute-bound` or `shared-compute-bound`. `matchedCases` always counts shared cases before ridge filtering. `caseIndices` is the union of displayed bar indices; each bar also returns its own exact `caseIndices` and `n`. Other fields include `missingReferences`, `hardware`, `median`, `best`, `medianTflops`, `bestTflops`, and `bestCaseIndex`. Normalized values are fractions (1 = 100%); explicit TFLOPS fields remain absolute. Invalid selectors return 400. Without selectors the existing comparison response is unchanged.

中文：“仅共同用例”默认开启：所有柱使用完全相同的用例，即在所选精度下每个所选加速器都有实测值，且在每个所选加速器上均为计算受限：单阶段算子的算术强度不低于其 roofline 拐点（峰值 TFLOPS / 带宽 TB/s）；多阶段的 MoE 与注意力用例以及含集合通信的切分用例，则要求算力时间至少占该用例 roofline 时间的一半（见 Roofline 一节）。没有交集时仍显示空状态；例如，只用 fp32 block scale 测量的 FP8 用例与只用 ue8m0 block scale 测量的用例不会重叠。

关闭该开关后，各加速器使用所选精度下各自成功、为正且有限的实测值，并按同一标准筛选在该加速器上计算受限的用例。每条柱显示用例数量。用例集合和量化格式可能不同，中位数用于描述各自结果，不代表相同形状下的性能对比。缺少实测值或参考值的硬件不显示，但不会阻止其他硬件显示。用例数为偶数时，中位数取中间两项的平均值；最佳值是用例吞吐量的最大值，不是单次最快计时。点击可查看最佳用例的时间线。

页面专属的对比 API 支持 `rooflinePrecision=bf16|fp8|fp4`、`rooflineHardware=<逗号分隔的硬件 key>`、`rooflineNormalized=true|false` 和 `rooflineSharedOnly=true|false`。传入任一参数时，响应会增加 `rooflineSummary`，与 UI 共用同一个纯函数计算。默认值为工作负载的 roofline 精度、返回的全部硬件、`normalized=true` 和 `sharedOnly=true`。`cohort` 为 `per-hardware-compute-bound` 或 `shared-compute-bound`。`matchedCases` 始终表示拐点过滤前的共同用例数；顶层 `caseIndices` 是所显示各柱用例的并集，每条柱另外返回自身的 `caseIndices` 和 `n`。其他字段包括 `missingReferences`、`hardware`、`median`、`best`、`medianTflops`、`bestTflops` 和 `bestCaseIndex`。归一化数值为比例（1 表示 100%），显式的 TFLOPS 字段始终为绝对值。无效参数返回 400；不传这些参数时，原有响应保持不变。

## Per-device FLOPs and bytes for sharded cases

A case with `parallel` runs on `tp × dp` devices of one node. Following InferenceX
`operatorx/core/parallel.py`, its args keep the full unsplit shape and each dp group's
batch, so MoE experts see `tokens × dp` tokens in total. Each case's `flops` and `bytes`
(the useful-FLOP and ideal-DRAM-byte counts behind TFLOPS, bandwidth, utilization,
roofline points and the median/best bars) are one device's share, which pairs with the
measured latency. FLOPs are the node total divided by `tp × dp`. Bytes follow how vLLM
shards the op: routed-expert weights and activations spread over all `tp × dp` devices;
router and shared-expert weights are replicated in each dp group and split over its `tp`
devices; a tensor-parallel GEMM reads `1/tp` of A and B but writes a full partial C before
its all-reduce. Collectives are counted separately (see Roofline). Cases without `parallel`
are unchanged. A malformed `parallel` value
gives null counts, so the case shows its latency but no derived throughput. Before
comparison format 2, sharded cases were credited with the whole node's work, which put
them above the roofline (up to 3.4× the B300 bandwidth roof for DeepSeek-V4.1-Flash EP8/TP8).

MoE weight bytes count the experts the tokens actually reach, following the forced
`routing.distribution` in InferenceX `operatorx/runners/common/vllm/moe.py`: `balanced` touches
`min(E, T × k)` experts; `single_hot` touches expert 0 plus `k − 1` uniform picks from the rest; a
zipf distribution (`p ∝ 1/rank^s`, k drawn without replacement) uses Rosén's inclusion-probability
approximation, which stays within 2% of simulation and errs high. `natural` routing is the router's
own choice and keeps the uniform-random estimate, so a few low-token sharded `natural` cases can
still sit slightly (≤7%) above the roof when the router concentrates tokens. Before format 2,
skewed routing used the uniform estimate too (Qwen3.5 zipf s=1.2 on H100 reached 1.09× the roof).

中文：MoE 权重字节数按 token 实际路由到的 expert 计算，与 InferenceX
`operatorx/runners/common/vllm/moe.py` 中强制指定的 `routing.distribution` 一致：`balanced`
覆盖 `min(E, T × k)` 个 expert；`single_hot` 覆盖 expert 0，以及从其余 expert 中均匀选出的
`k − 1` 个；zipf 分布（`p ∝ 1/rank^s`，每个 token 无放回地选取 k 个）采用 Rosén 近似计算入选概率，
与模拟结果的偏差不超过 2%，且只会偏高。`natural` 路由由 router 自行选择，仍沿用均匀随机估计，
因此少量低 token 数的切分 `natural` 用例在 router 集中路由时仍可能略高于 roofline（不超过 7%）。
对比格式 2 之前，偏斜路由同样使用均匀估计（Qwen3.5 zipf s=1.2 在 H100 上达到 roofline 的 1.09 倍）。

## Case labels and Metric vs size slices

Case `shape` labels name everything that separates otherwise equal shapes: a split case
appends its `parallel` axes (` · tp=8 ep=8`, in tp, dp, ep, dcp order) and a MoE case whose
router does not pick top-k experts appends its selection kind (` · hash routing`). Metric vs size
slices are the shape without the token count (MoE) or `N`/`K` plus any split (GEMM), followed by
the precision label, so every point on a line is the same operation at a different size. Before
comparison format 3, sharded and hash-routed DeepSeek-V4 and V4.1-Flash, MiniMax-M3 and Kimi-K3
MoE cases shared a line with single-device top-k cases of the same shape (up to 10 cases at one
token count). Router gate weights are counted at their stored `router.gate.dtype` width.

中文：用例的 `shape` 标签会标出区分同形状用例的全部差异：切分用例追加其 `parallel` 维度
（如 ` · tp=8 ep=8`，按 tp、dp、ep、dcp 顺序），router 不按 top-k 选择 expert 的 MoE 用例追加
其选择方式（如 ` · hash routing`）。Metric vs size 的分组键为去掉 token 数的形状（MoE），或 `N`、`K`
加上切分方式（GEMM），再加精度标签，因此同一条曲线上的点是同一个操作在不同规模下的结果。
对比格式 3 之前，DeepSeek-V4、V4.1-Flash、MiniMax-M3 和 Kimi-K3 中切分或 hash 路由的 MoE 用例，
会与同形状的单设备 top-k 用例画在同一条曲线上（同一 token 数下最多 10 个用例）。router gate
权重按 `router.gate.dtype` 的实际存储宽度计算字节数。

## Partly computed attention batches

Since vLLM 0.32, the last DeepSeek-V4.1 attention layers (compression ratio 1) compute only the last
`window` (128) tokens of each request. The layer that writes the KV cache the later ones reuse still
writes keys and values for every token. OperatorX stores the scheduled batch in `args` and the rows the
module received in `backend_meta.module_calls`. `computedArgs()` in
`packages/db/src/operatorx/normalize.ts` turns the scheduled batch into the computed one, so a case
stands for the work behind its latency: `1×q16384 ctx0` becomes `1×q128 ctx16256`, with ` kv16384`
for the layer that writes every token's keys and values.

vLLM 0.32 and newer do not skip tokens in every setup, so a run that did not record the rows leaves
open what it computed. Its timings and crashes count as missing for the scheduled batch, and an older
run that computed the whole batch can fill the case. A batch vLLM rejected stays `unsupported`. Before
comparison format 7, partial timings were credited with the whole batch, which put 232 of the 19,696
measured attention cases above the roofline (up to 40×).

中文：自 vLLM 0.32 起，DeepSeek-V4.1 最后几个 attention 层（压缩比为 1）只计算每个请求最后
`window`（128）个 token。负责写入 KV 缓存、供后续层复用的那一层，仍会为全部 token 写入 key 和
value。OperatorX 在 `args` 中保存调度的 batch，在 `backend_meta.module_calls` 中保存模块实际收到的
行数。`packages/db/src/operatorx/normalize.ts` 中的 `computedArgs()` 把调度的 batch 换算为实际计算的
batch，因此每个用例都对应其延迟背后的真实工作量：`1×q16384 ctx0` 变为 `1×q128 ctx16256`，为全部
token 写入 key 和 value 的层另加 ` kv16384`。

vLLM 0.32 及更新版本并非在所有配置下都会跳过 token，因此未记录行数的运行无法说明实际计算了多少。
对于调度的 batch，这类运行的耗时和崩溃均记为 missing，可由更早的、计算了完整 batch 的运行补上。
vLLM 拒绝执行的 batch 仍为 `unsupported`。对比格式 7 之前，只计算了一部分的结果按完整 batch 计算
工作量，19,696 个已实测的 attention 用例中有 232 个因此高于 roofline（最高达 40 倍）。

## Default MoE workload

When `workload` is absent or names no available workload (for example `workload=moe`), the MoE
view opens on `moe:DeepSeek-V4.1-Flash` (`DEFAULT_WORKLOADS` in
`packages/db/src/operatorx/compare.ts`). If that workload has no data, it falls back to the first
listed workload (most hardware, then label). GEMM keeps the first listed workload. An explicit
valid `workload` always wins.

中文：未传 `workload` 或其值不对应任何可用工作负载（例如 `workload=moe`）时，MoE 视图默认打开
`moe:DeepSeek-V4.1-Flash`（见 `packages/db/src/operatorx/compare.ts` 中的 `DEFAULT_WORKLOADS`）。
该工作负载没有数据时，回退到列表中的第一项（按硬件数量、再按名称排序）。GEMM 仍使用列表第一项。
显式传入的有效 `workload` 始终优先。

中文：带 `parallel` 的用例在单节点的 `tp × dp` 个设备上运行。按照 InferenceX
`operatorx/core/parallel.py` 的约定，参数保留未切分的完整形状和每个 dp 组的 batch，因此 MoE
expert 共处理 `tokens × dp` 个 token。每个用例的 `flops`（有效 FLOP 数）和 `bytes`（理想 DRAM
字节数）均为单个设备承担的份额，与实测延迟相对应。FLOP 数为节点总量除以 `tp × dp`。字节数按 vLLM
的切分方式计算：路由 expert 权重和激活值分摊到全部 `tp × dp` 个设备；router 与共享 expert 权重在每个
dp 组内复制，并在组内 `tp` 个设备间切分；张量并行 GEMM 读取 A 和 B 的 `1/tp`，但在 all-reduce 之前
写出完整的部分 C。集合通信单独计算（见 Roofline 一节）。TFLOPS、带宽、利用率、roofline 数据点以及
中位数/最佳值柱状图都由这两个计数推导。不带 `parallel` 的用例保持不变。
`parallel` 取值无效时计数为 null，只显示延迟，不计算派生吞吐量。对比格式 2 之前，切分用例按整个节点的
工作量计算，导致数据点高于 roofline（DeepSeek-V4.1-Flash EP8/TP8 在 B300 上最高达到带宽上限的 3.4 倍）。

## Ascend 950PR normalization

The OperatorX-only hardware reference for `ascend950pr` uses the 28-Cube
Ascend950PR_9579 basis in `Ascend-ubench.md` (hardware configuration and section 5):
378 dense BF16 TFLOPS, 756 dense FP8 TFLOPS and a **derived** HBM bandwidth of 1.6384 TB/s.
The compute values are Cube-only ([Huawei Ascend 950 white paper, table 3-1](https://public-download.obs.cn-east-2.myhuaweicloud.com/ascend/%E6%98%87%E8%85%BE950%20NPU%E6%9E%B6%E6%9E%84%E7%99%BD%E7%9A%AE%E4%B9%A6.pdf)),
excluding Vector compute in the combined figures. Peak memory bandwidth is 1.6384 TB/s:
8 HBM stacks × 256 bits × 6.4 Gbps per pin (`npu-smi` HBM clock 3200 MHz), which Huawei
rounds to 1.6 TB/s. FP4 remains null.
The normalized roofline divides arithmetic intensity by 230.712890625 FLOP/byte for BF16
or 461.42578125 for FP8, and throughput by 378 or 756 TFLOPS respectively. Raw measurements
and the inclusion of activation quantization in measured FP8 latency are unchanged.

`GET /api/v1/operatorx/compare?op=gemm` includes an optional `hardware[].reference`
object with `label`, nullable `peakTflops.{bf16,fp8,fp4}`, `memoryBandwidthTBs`,
`memoryBandwidthAssumed`, `source`, and `qualification`. UI helpers and the
page-owned API use the same reference. This endpoint remains a `page-bff`, outside
the published OpenAPI contract. Unknown hardware gets no reference. Ascend uses a
cool crimson in light/dark charts, distinct from AMD's warm reds; color is a
presentation-only control with no numerical API effect.

### Initial chart selections

The display label is `950PR` (the stored hardware key remains `ascend950pr`).
The comparison API returns `defaults.metricVsSizeSlice`, `defaults.rooflinePrecision`,
and `defaults.rooflineNormalized`, resolved for the selected workload by the same
pure helper the UI uses. Metric vs size prefers the highest-ranked slice with
successful, positive finite 950PR latency at two or more distinct positive sizes;
otherwise it keeps the existing largest-slice fallback. Missing, failed and
unsupported rows cannot qualify a slice. Roofline starts with BF16 when FLOP/byte
counts exist, otherwise the most represented supported precision, and starts with
Normalized enabled. Explicit shape/precision choices and normalization toggles
still win; no data, hardware selection, or measurement is changed.

### 中文说明

`ascend950pr` 的参考值仅用于 OperatorX，依据 `Ascend-ubench.md` 的硬件配置说明和第 5 节，
以 28 个 Cube 核的 Ascend950PR_9579 为基准：BF16 和 FP8 的稠密计算峰值分别为 378 和
756 TFLOPS，HBM 带宽为**推算值** 1.6384 TB/s。计算峰值仅计入 Cube 算力，来源为
[华为 Ascend 950 白皮书表 3-1](https://public-download.obs.cn-east-2.myhuaweicloud.com/ascend/%E6%98%87%E8%85%BE950%20NPU%E6%9E%B6%E6%9E%84%E7%99%BD%E7%9A%AE%E4%B9%A6.pdf)，
不包含白皮书合计值中的 Vector 算力。峰值内存带宽为 1.6384 TB/s：8 个 HBM stack × 256 位 ×
每引脚 6.4 Gbps（`npu-smi` 报告 HBM 时钟 3200 MHz），Huawei 将其取整为 1.6 TB/s。FP4 的峰值保留为 null。归一化时，BF16 的算术强度除以 230.712890625 FLOP/byte，
吞吐量除以 378 TFLOPS；FP8 则分别除以 461.42578125 FLOP/byte 和 756 TFLOPS。实测数据不变，FP8 延迟仍包含
激活量化耗时。

`GET /api/v1/operatorx/compare?op=gemm` 的响应在 `hardware[].reference` 中提供可选的参考值对象：
`label`、允许为 null 的 `peakTflops.{bf16,fp8,fp4}`、`memoryBandwidthTBs`、
`memoryBandwidthAssumed`、`source` 和 `qualification`。UI 与页面专属 API 共用参考值。
该接口仍属于 `page-bff`，不纳入公开 OpenAPI 契约；未知硬件不返回参考值。
Ascend 在浅色和深色图表中使用偏冷的深红色，与 AMD 的暖红色区分；颜色仅影响展示，不改变 API 数值。

硬件显示名称为 `950PR`，数据库中存储的硬件标识仍为 `ascend950pr`。对比 API 通过
`defaults.metricVsSizeSlice`、`defaults.rooflinePrecision` 和 `defaults.rooflineNormalized`
返回当前工作负载的初始选择，计算逻辑与 UI 共用同一个纯函数。Metric vs size 在已排序的分组中
选择排名最高的一个，条件是 950PR 在至少两个不同的正尺寸上有成功测量，且延迟为有限正数；
若没有分组满足条件，则沿用原有逻辑，选择最大的分组。missing、error 和 unsupported 结果不计入该条件。
Roofline 在 BF16 有 FLOP/byte 计数时默认选择 BF16，否则选择数据点最多的受支持精度；
Normalized 默认开启。用户主动选择的形状、精度和 Normalized 开关仍优先生效，不修改数据、硬件选择或测量值。

## Roofline

MoE and attention ops run several stages (projections, the attention core or
recurrence, router, experts, shared experts), each at its own precision and
intensity, and split cases add collectives. A case's roofline time on a GPU is
the sum over its stages of the slower of compute (FLOPs at that GPU's peak for
the stage's precision) and memory (bytes at peak bandwidth), plus each
collective's bytes at the GPU's scale-up bandwidth: a tensor-parallel GEMM's
all-reduce, an MoE's all-reduce, all-gather/reduce-scatter or expert-parallel
dispatch/combine, and attention's dcp merge. Attention's own tensor-parallel
all-reduce runs outside the op. Share of roofline is that time over measured
latency. The roofline chart plots each case at its effective intensity: where
the GPU's roofline reaches the case's bound, so the gap under the roof is the
case's share of roofline. For a single-stage op this is plain FLOP/byte. The x axis
reads "Arithmetic Intensity" (FLOP/byte, or over the ridge point when normalized) either
way; the tooltip gives plain FLOP/byte and, for staged cases, the effective value.

中文：MoE 与注意力算子包含多个阶段（投影、注意力核心或线性递归、路由、专家、共享专家），
各阶段精度与算术强度不同，多卡切分还会引入集合通信。某用例在某 GPU 上的 roofline
时间为各阶段中算力时间（按该阶段精度的峰值算力计算 FLOPs）与访存时间（按峰值带宽
计算字节数）取较慢者之和，再加上各集合通信按 scale-up 带宽计算的时间：张量并行
GEMM 的 all-reduce，MoE 的 all-reduce、all-gather/reduce-scatter 或专家并行的
dispatch/combine，以及注意力的 dcp 合并。注意力自身的张量并行 all-reduce 不在算子
内。Roofline 占比为该时间与实测延迟之比。Roofline 图按等效算术强度放置每个用例，
即 GPU roofline 达到该用例上界的位置，因此点与屋顶之间的差距即为 roofline 占比；
单阶段算子的等效强度就是普通的 FLOP/byte。横轴统一标为“算术强度”
（FLOP/byte，归一化时为与拐点之比）；提示框给出普通 FLOP/byte，多阶段用例另给等效值。

## Model View

Beside each measured op, Model View shows one row per selected GPU at the token count
the slider picks (half-octave size bins; each value is the GPU's median over the op's
cases in that bin). GPUs ran different test lists, so a bin only uses cases that all of
the op's GPUs with results there measured or, without one, the shapes they all measured
in some number format; a GPU that shares no shape with the others gets no value. A GEMM
op stays on one shard size, which its tooltip names: the one with results for the most
GPUs and sizes, the largest on a tie. A size without results for it shows the next one.

The slider has one more step past the largest size, **All**: there
a shared token axis appears under it and each row's bars become line charts: one line
per GPU over every size bin, log tokens across and log metric up, scaled to the row,
with the row's largest and smallest values beside it. A GPU measured at one size shows
as a dot. The tooltip then gives each GPU's range across sizes. Sliding back to a size
restores the bars.

Clicking an op opens its detail for one shape swept over the token count (`m` for GEMM,
`tokens` for MoE and attention). A layer runs at several shard sizes across the serving
configs, one per tensor-parallel degree (DeepSeek-R1 `o_proj` has `k` 16384, 4096, 2048
and 1024), so the detail picks one, largest first, and lists the others to switch to.

中文：Model View 在每个已测量算子旁，按滑块选择的 token 数为每个所选 GPU 显示一行
（按半个倍频程分组；数值为该 GPU 在该组内各用例的中位数）。各 GPU 运行的测试列表不同，因此每组只使用
该算子在组内有结果的 GPU 都测过的用例；没有共同用例时，使用它们以某种数值格式都测过的形状，与其他 GPU
没有共同形状的 GPU 不显示数值。GEMM 算子固定使用一种切分尺寸，并在提示框中标明：取在最多 GPU 和规模上
有结果的那种，相同时取最大的；某个规模没有该尺寸的结果时，改用下一种。

滑块在最大规模之后还有一档
**全部**（英文页面为 All）：拖到这一档时，滑块下方出现共享的 token 坐标轴，各行的柱形换成折线图：每个 GPU
一条线，覆盖全部规模分组，横轴为对数 token 数，纵轴为对数指标并按行缩放，旁边标出该行的
最大值和最小值。只在一个规模上测量的 GPU 显示为一个点。此时提示框给出每个 GPU 在各规模上
的取值范围。拖回任一规模即恢复柱形。

点击算子打开其详情，只显示一个形状随 token 数（GEMM 为 `m`，MoE 和注意力为 `tokens`）
变化的数据。同一层在不同服务配置中按张量并行度切分为不同大小（如 DeepSeek-R1 `o_proj` 的
`k` 为 16384、4096、2048 和 1024），因此详情默认显示最大的一种，并可切换到其他切分。

## Data API

`GET /api/v1/views/operatorx` is the public, read-only OperatorX feed, listed in
the API reference and OpenAPI document. It returns one row per case and GPU,
from that GPU's newest stored result. Each row has the case key, op type,
device split, testlist, the models and layers the case comes from, shape and
precision labels, dimensions, per-GPU useful FLOPs and bytes, status, latency,
TFLOPS, TB/s, roofline time and share (see Roofline), kernel, and the stored run ID
and result index. `roofline_compute_us`, `roofline_memory_us` and `roofline_link_us` split
the roofline time by what limits it. `flop_per_byte` is plain FLOPs over bytes;
`effective_flop_per_byte` is the roofline chart's x position (the page's CSV calls it
`flop_per_byte`). `ridge_fraction`, `peak_fraction` and `peak_bandwidth_fraction` place
the case against that GPU's ridge and peaks, and `slice` names its Metric vs size shape.

- `op`: `gemm` (default), `moe` or `attention`.
- `workload` (from `options.workloads`) or `model` (from `options.models`).
- `parallel`: `1` for one device (tp=dp=ep=dcp=1), or a split such as `tp8`.
- `hardware`, `status` (`ok` by default, or `all`), `page` (100 rows), `format=csv`.
- `precision`, `bin`, and `slice` (an exact key from `options.slices`).

Unknown or repeated parameters and values outside the listed options return 400.
Responses are cached until new results are ingested. A response built without an
unreadable run is not cached. The other `/api/v1/operatorx/*` routes serve the
page and may change with it.

Three more views on the same path are beta while the /opx UI is redesigned:

- `view=compare` takes the same `op`, `workload` or `model`, `parallel` and
  `hardware`, plus `metric`, `matchedOnly`, `normalized` (quantile boxes) and
  `summaryPrecision`, `summaryNormalized`, `summarySharedOnly` (median and best
  bars, the page's share-link keys). It returns per-GPU peak references
  (`peakTflops` by precision, `memoryBandwidthTBs`, `scaleUpTBs`, and the 950PR
  `reference` note), the `cases` that `caseIndices` and `bestCaseIndex` point into,
  `distribution` from `distributionView` and `rooflineSummary` from
  `rooflineSummary`, the functions the page and the compare route call. GPUs default
  to those with at least one ok result, as on the page. `baseline` adds `advantage`, the
  bars from `advantageBars`; `groupBy=precision|size` splits them.
- `view=model` returns the model page's blocks, nodes, edges and ops, with each GPU's
  median at one size, or at every size with `sweep=true`. It takes `model`, `parallel`,
  `hardware`, `metric`, `precision`, `bin` and `unfold` (keys from `options.folds`, or
  `all`), not `op`. `lib/operatorx/model-breakdown.ts` assembles it from the functions
  `ModelView` calls.
- `view=timeline&run=<run_id>&index=<result_index>[&revision=]` returns the kernel
  timeline the case detail draws, read through the same `getTimelines`, plus `kernelTimes`,
  the time and share its kernel table shows. `revision`
  defaults to the run's current revision. An unknown run or a result that is gone,
  replaced or of another `op` is a 404; a result without a stored trace returns
  `timeline: null`.

All three are JSON only and reject parameters of the other views.

中文：`GET /api/v1/views/operatorx` 是公开的只读 OperatorX 数据接口，列于 API 参考与
OpenAPI 文档中。每个用例与 GPU 返回一行，取该 GPU 最新存储的结果，包含用例键、算子类型、
设备切分、testlist、所属模型与层、形状与精度标签、维度、每 GPU 有效 FLOPs 与字节数、
状态、延迟、TFLOPS、TB/s、roofline 时间与占比、kernel，以及运行 ID 与结果索引。`roofline_compute_us`、`roofline_memory_us` 与
`roofline_link_us` 将 roofline 时间按限制因素拆分；`flop_per_byte` 为 FLOPs 除以字节数，
`effective_flop_per_byte` 为 roofline 图的横坐标（页面导出的 CSV 将其命名为 `flop_per_byte`）；
`ridge_fraction`、`peak_fraction` 与 `peak_bandwidth_fraction` 表示用例相对该 GPU 拐点及峰值的位置；
`slice` 标识“指标随尺寸变化”图中的形状。参数：
`op`、`workload` 或 `model`、`parallel`（`1` 表示单卡）、`hardware`、`status`、`page`、
`format=csv`、`precision`、`bin`，以及 `slice`（须与 `options.slices` 中的键完全一致）。未知或重复的参数及不在可选项中的取值返回 400。在新结果入库前保持缓存；
缺少无法读取的运行时不缓存。其余 `/api/v1/operatorx/*` 接口服务于页面，可能随页面变化。

同一路径下另有三个 Beta 视图，/opx 界面重新设计期间可能变化。`view=compare` 接受相同的
`op`、`workload` 或 `model`、`parallel` 和 `hardware`，以及箱线统计参数 `metric`、
`matchedOnly`、`normalized` 和中位数/最佳柱参数 `summaryPrecision`、`summaryNormalized`、
`summarySharedOnly`（即页面分享链接的参数名）。它返回各 GPU 峰值参考（按精度的
`peakTflops`、`memoryBandwidthTBs`、`scaleUpTBs` 以及 950PR 的 `reference` 说明）、
`caseIndices` 与 `bestCaseIndex` 所指向的 `cases`、由 `distributionView` 计算的
`distribution` 和由 `rooflineSummary` 计算的 `rooflineSummary`，与页面及对比接口调用同一函数。
GPU 默认取至少有一个 ok 结果的 GPU，与页面一致。传入 `baseline` 时附上由 `advantageBars` 计算的
`advantage`，可用 `groupBy=precision|size` 分组。`view=model` 返回模型页的层模块、节点、连线和算子，
以及各 GPU 在某一尺寸下的中位数；`sweep=true` 时附上所有尺寸。它接受 `model`、`parallel`、`hardware`、
`metric`、`precision`、`bin` 和 `unfold`（`options.folds` 中的键或 `all`），不接受 `op`；结果由
`lib/operatorx/model-breakdown.ts` 调用 `ModelView` 所用的同一组函数生成。`view=timeline&run=<run_id>&index=<result_index>`
（可选 `revision`）通过同一个 `getTimelines` 返回用例详情绘制的内核时间线，并附上 `kernelTimes`，即内核表格显示的耗时与占比；`revision` 默认取该运行的
当前修订。运行未知，或结果已不存在、被替换或属于其他 `op` 时返回 404；结果未存储追踪时
`timeline` 为 null。两者仅支持 JSON，并拒绝其他视图的参数。

## Persistence and deployment

### Queued Ascend 950PR replacement

`packages/db/scripts/prepare-ascend950pr-bundle.py` converts the 23 October 2026
queued-timing SQLite journal to an external OperatorX bundle. It checks the
SQLite hash against `data-bf16.json`, every Ascend plot latency against the raw
upper-median timing samples, before/after correctness, the 3,936 plotted BF16-input
cases, 32 additional BF16/FP32-input cases, and the eight-hardware counts in
`audit-bf16.json`. The bundle retains each completed raw record, including its ten
event samples and correctness evidence. The other GPU points remain in their
original OperatorX runs; the plot snapshot records their run URLs and is used for
validation, not duplicate ingestion.

The queued bundle is about 81 MB. Raw drilldowns read its documents in batches of
eight so Neon never has to return the whole bundle as one JSON aggregate (its
single-response limit is 64 MB). The compact comparison continues to read the
stored projection, without loading those raw records.

Generate the bundle with the four positional arguments `latest.sqlite3`,
`data-bf16.json`, `audit-bf16.json`, and an output JSON path. After reviewing its
manifest and counts, the holder of `DATABASE_OPERATORX_WRITE_URL` can atomically
replace the old external run:

```sh
bun run admin:db:ingest:operatorx -- --bundle /path/to/external-ascend950pr-20261023-queued-v1.json \
  --replace-run external-ascend950pr-20261002-linear
```

Invalidate `scope=operatorx` and warm the comparisons after the write, as in the
ingest workflow. Replacement is one database transaction: if the new documents or
projections fail, the previous run remains. The runner and old target are both
checked as Ascend 950PR runs. The public GPU graph, launch-shield, cache, and
throttle policies differ from queued NPU timing; the source qualification is kept
in the manifest. Do not infer an identical protocol from the combined plots.

中文：上述脚本从 2026 年 10 月 23 日的 SQLite 原始记录生成 OperatorX bundle，并核对
文件哈希、每条延迟与十次 event timing 样本、计时前后的正确性检查，以及 BF16 图表的
3,936 条记录和额外 32 条 BF16/FP32 输入记录。其他 GPU 的数据沿用原有 run，不重复导入。
`--replace-run` 在同一事务中替换旧 950PR run；写入失败时旧数据仍保留。NPU queued
timing 与公开 GPU 结果的 graph、launch-shield、cache 和 throttle 策略不同，
比较时应保留这一限定。
原始记录约 81 MB；详情接口按每批八份文档读取，避免触发 Neon 单次响应 64 MB 的限制。
对比图仍读取精简数据，不加载这些原始记录。

Runs live in a separate OperatorX database (`opx_runs` and `opx_run_docs`) as raw
documents: each run's manifest and every shard's operatorx results JSON, verbatim.
The normalizer runs once during ingest to prepare compact comparisons; detail and
legacy reads still normalize raw documents on demand. A run that cannot be read is
never stored. Runs arrive by push:

- `bun run admin:db:ingest:operatorx -- --download <run-url-or-id>` stores a completed
  `operatorx-sweep.yml` run (any branch), downloading its manifest and shard artifacts.
- `admin:db:ingest:operatorx:ci` (no flag) reads pre-downloaded artifacts from
  `INGEST_ARTIFACTS_PATH` for `INGEST_RUN_ID`.
- `bun run admin:db:ingest:operatorx -- --bundle <file.json> ...` stores raw bundles
  as they are, for runs collected outside a sweep.

Re-ingesting a run replaces it.

When a dispatched InferenceX `operatorx-sweep.yml` run finishes, including one with
failed shards, it sends an `ingest-operatorx` repository dispatch with its run ID, and
the `Ingest OperatorX Results` workflow stores that run. GitHub delivers repository
dispatches only to workflows on the default branch. Run the workflow manually with a run
ID to backfill or re-ingest a run. OperatorX API responses stay cached until the workflow,
after storing a run, purges them with `/api/v1/invalidate?scope=operatorx`.

Setup:

1. `DATABASE_OPERATORX_WRITE_URL`: the owner connection (direct, non-pooled), for
   migrations and ingest only.
2. `DATABASE_OPERATORX_READONLY_URL`: a read-only role on the pooled endpoint; the
   only connection the app uses.
3. Run `bun run admin:db:migrate:operatorx -- --yes` before deployment.

## Local verification

With `OPERATORX_SOURCE=local`, `OPERATORX_LOCAL_ARTIFACT_DIR` points at a directory of
`<runKey>.json` raw bundles. This works only in development; production ignores it.
Do not replace measured latencies with synthetic values for manual verification.

### Landing-page Huawei link

The English and Chinese landing pages link Huawei Ascend 950PR results to
`/ubx/huawei/core-memory-profile` and `/zh/ubx/huawei/core-memory-profile`, respectively,
with a uBenchX subtitle. This entry no longer opens or prefetches OperatorX.
OperatorX remains available through its own navigation and API.

中文：英文和中文首页的华为 Ascend 950PR 入口显示 uBenchX 副标题，分别链接至
`/ubx/huawei/core-memory-profile` 和 `/zh/ubx/huawei/core-memory-profile`，
不再打开或预取 OperatorX。OperatorX 仍可通过自身导航入口和 API 访问。

### Cross-backend case alignment

The comparison API and all charts align cases by the full serialized operation
arguments, including precision, quantization, layout, and shape, rather than the
vendor-specific backend name. For each hardware/case, the view selects the fastest
successful finite positive latency across backends; ties keep the first result.
If no backend succeeds, the first explicit status is retained without inventing a
measurement. The newest-per-hardware/case/backend raw selection is unchanged.
`measurements[hardware].backend` identifies the selected backend alongside its
original run, revision, result index, kernel, and CUDA Graph flag. Chart points and
timeline inspection use these same selected measurements. Thus identical
BF16 cases measured by `torch_npu_linear` and `vllm` can be compared, while different
precision or quantization arguments remain separate. This adds no OpenAPI
operation; the compare route stays page-owned.

中文：对比 API 与所有图表按完整算子参数匹配测试用例，保留精度、量化、布局和形状差异，
不再要求不同设备使用相同 backend。同一设备、同一用例有多个 backend 时，选择成功且延迟为
有限正数的最快结果；延迟相同则保留首条结果。若没有成功结果，则保留首条明确状态，不补造测量值。
原始数据仍按设备、用例和 backend 分别选取最新结果。`measurements[hardware].backend`
记录所选 backend，并保留原始 run、revision、result index、kernel 和 CUDA Graph 标记；
图表数据点与时间线使用同一条测量记录。OperatorX 仍使用页面专属 API，不新增公开 OpenAPI 接口。

### Parallel timeline reads

Timeline reads share one raw fetch per run, with at most four runs concurrent.
Request order, revision checks, missing/null results, and error handling are preserved.

中文：时间线按运行复用读取，最多四个运行并发；保留请求顺序、revision 校验、缺失结果和错误处理。

## Shared merged-comparison cache

`BLOB_CACHE_PREFIX` and `BLOB_READ_WRITE_TOKEN` enable shared database comparisons
above Next's 2 MB limit. Keys include op, ordered revisions, format version, and
namespace; distinct deployments need distinct namespaces or prefixes. Partial or
replaced revisions remain uncached/no-store. Blob failures retain the source path.
A merged comparison is 40–90 MB of JSON and takes seconds to unpack, so
`/api/v1/operatorx/compare` reads `comparisonScope` instead: the rows of one workload
or model at every device split, stored under the same rules the first time someone
asks for it. The ingest and deploy workflows ask for each of them once, so visitors rarely
wait for that. Unknown names are answered but never stored. `comparisonView` still runs
on every request, so changing the view needs no version bump.
Scope invalidation awaits OperatorX Blob deletion and clears its CDN tag. A full
purge, which every results ingest triggers, keeps OperatorX's CDN tag and Blob
subtree, so only an OperatorX ingest makes its cached responses cold.
Vercel's CDN cache key includes the deployment, so each production promotion
starts cold. The `Warm After Deploy` workflow runs on Vercel's
`vercel.deployment.promoted` dispatch (automatic deploys, manual promotions, and
rollbacks) and fetches both OperatorX pages, `/runs`, and the comparison of every
workload and model in full. The CDN cache is per region, so this fills the runner's
region and leaves a warm function for the others. Warm process caches remain until
revision or code/version changes. The run-list query remains; measure benefits in the deployment
region, and bump `OPERATORX_COMPARISON_VERSION` when changing derivation.

中文：配置上述 Blob 环境变量后，可共享超过 2 MB 的对比数据，按算子、revision、版本和
namespace 分隔。不同部署需使用独立 namespace 或前缀。部分失败或被替换的 revision
不会缓存；Blob 失败时仍可读取来源数据。合并后的对比数据是 40–90 MB 的 JSON，解包需要数秒，因此
`/api/v1/operatorx/compare` 改为读取 `comparisonScope`：单个工作负载或模型在所有设备切分下的数据行，
在首次请求时按相同规则存储。写入和部署工作流会各请求一次，因此访问者通常无需等待。未知名称照常返回结果，但不会存储。每次请求仍会执行 `comparisonView`，
因此修改视图无需提升版本号。定向清除等待 Blob 删除并清除 CDN 标签。每次结果数据
写入都会触发完整清除，但完整清除不影响 OperatorX 的 CDN 标签和 Blob 子目录，因此只有
OperatorX 自身的写入才会使其缓存失效。Vercel 的 CDN 缓存键包含部署本身，因此生产环境每次切换到新部署后
缓存都为空。`Warm After Deploy` 工作流由 Vercel 的 `vercel.deployment.promoted` 事件触发（涵盖自动部署、
手动 promote 和回滚），完整拉取两个 OperatorX 页面、`/runs` 以及每个工作负载和模型的对比数据。CDN 缓存按区域
划分，因此该流程只填充 runner 所在区域的缓存，其他区域则可复用已预热的函数实例。内存缓存由 revision 或代码版本变化更新。仍需查询运行列表，并在部署区域测量收益。

### Progressive rendering and intent prefetch

The first chart mounts eagerly; others mount within 300px of the viewport or on
focus, then retain their controls. Without IntersectionObserver all charts render.
Links to `/opx` and its categories, including the category switcher, prefetch the
route and warm its comparison or model-view queries on intent (`prefetchRouteData`).
API selectors, results, and click analytics are unaffected.

### Share-link control coverage

OperatorX share links keep the category path (including `/zh`) and `workload`,
`parallel`, `metric`, `model`, `hardware`, and `baseline`. Changing the workload drops
`hardware` and `baseline`. Chart controls use separate URL keys, so the summary and
scatter charts never overwrite each other. Scatter keys use the `scatter` prefix so they
never collide with the compare API's `roofline*` summary selectors.

| Control                           | URL key                                                      | Read-only API coverage                                                                                                  |
| --------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| GPU picks                         | `hardware=a,b`                                               | `/api/v1/views/operatorx?hardware=`                                                                                     |
| Model precision                   | `modelPrecision=fp4\|fp8\|bf16`                              | `/api/v1/views/operatorx?precision=` (filters `compute_precision`)                                                      |
| Model token size                  | `modelBin=<integer>`                                         | `/api/v1/views/operatorx?bin=`, the same `sizeBin` half-octave function (`round(log2(x) * 2)`)                          |
| Model all sizes                   | `modelSweep=true\|false`                                     | `view=model&sweep=true`; for rows, omit `bin`                                                                           |
| Summary precision / norm / cohort | `summaryPrecision`, `summaryNormalized`, `summarySharedOnly` | View API `view=compare` with the same keys; compare API `rooflinePrecision`, `rooflineNormalized`, `rooflineSharedOnly` |
| Scatter precision / norm          | `scatterPrecision`, `scatterNormalized`                      | View API `precision=` returns the plotted cases; normalization divides by the hardware peaks in the comparison response |
| Baseline                          | `baseline`                                                   | `/api/v1/views/operatorx?view=compare&baseline=`                                                                        |
| Scatter log scale                 | `scatterLog`                                                 | Presentation only; returned rows do not change                                                                          |

Unknown or malformed URL values fall back to the existing defaults in the UI; the APIs
reject them with 400. Legend expansion, open dialogs and diagram folds are
presentation-only and are not persisted.

中文：OperatorX 分享链接保留类别路径（包括 `/zh`）以及 `workload`、`parallel`、`metric`、
`model`、`hardware` 和 `baseline`；切换工作负载时会清除 `hardware` 和 `baseline`。
图表控件使用各自独立的 URL 参数，汇总柱状图与散点图互不覆盖；散点图参数统一以
`scatter` 为前缀，避免与对比 API 的 `roofline*` 汇总参数重名。模型视图的
`modelPrecision` 和 `modelBin` 分别对应只读 API `/api/v1/views/operatorx` 的 `precision`
和 `bin`（与 UI 共用 `sizeBin`，即 `round(log2(x) * 2)`）；`modelSweep=true` 对应
`view=model&sweep=true`，查询数据行时则不传 `bin`。
汇总图的 `summaryPrecision`、`summaryNormalized`、`summarySharedOnly` 对应对比 API 的
`rooflinePrecision`、`rooflineNormalized`、`rooflineSharedOnly`，GPU 选择对应
`rooflineHardware`；只读 API `view=compare` 直接使用同名参数。`baseline` 对应 `view=compare&baseline=`；
`scatterLog` 仅影响展示，不改变返回的数据行。
UI 遇到无效值时沿用默认设置，API 则返回 400。图例展开、详情弹窗和模型结构折叠仅影响展示，
不写入分享链接。
