# Dashboard read-only views

Use `/api/v1/views/*` for dashboard-calculated values. Read the deployed
[OpenAPI contract](https://inferencex.semianalysis.com/api/openapi.json) first:
these routes become available only after the corresponding app change deploys.
Do not assume an installed skill proves server availability.

## A100 unofficial runs

Use `gpus=a100` with `model=DeepSeek-V4.1-Flash&scenario=agentic-traces&unofficialrun=42940055863`
on `/api/v1/views/inference` to inspect the A100 overlay. The shared hardware registry
normalizes both `cluster:a100-cw` benchmark rows and `CLUSTER:A100-CW` evaluation rows
to `a100`; `/api/v1/views/options` exposes the same hardware and hourly assumptions
used by the dashboard. Ownership (`h`) uses the requested $0.78 per GPU-hour.
This is an assumed rate, not a market quote. A100 has no published rental rate
or modeled all-in power yet, so rental is `r=null` and the dashboard shows no
rental cost or modeled-energy values for it. Measured GPU power from the artifacts
is still available.

## Mixed prefill/decode hardware and unpriced tiers

A disaggregated result can run its prefill pool on one chip and its decode pool
on another. Such a row keeps one `hardware`/`hwKey` (the decode chip) and names
both chips: raw rows carry `metrics.prefill_hw` and `metrics.decode_hw`, and each
`/api/v1/views/inference` point and CSV row carries `prefillHw` and `decodeHw`
(null on every other point) next to `prefillGpus` and `decodeGpus`. Pricing
follows the pools: cost per input token uses the prefill chip's hourly rate,
cost per output token the decode chip's, and total cost, tokens per dollar,
modeled energy and provisioned power use the chip-count-weighted average of the
two. With `chipBasis=total` all three use that average. Do not reprice such a
point from `hwKey` and the chip counts alone. Rated-power views do the same:
% of TDP per pool reads that pool's own chip, the whole deployment reads the
weighted average, a headroom or power-fit line whose points mix the chips in
different proportions has no single rating and is left out, the cross-model
rating view skips mixed rows, and the modeled system power estimate is
unavailable for them. `memoryBasis=by-use` drops owning-cost metrics on mixed
rows.

A cost tier a chip does not publish is unavailable, never $0. If either pool's
chip lacks the selected tier, the whole row has no cost on that tier: the
inference view omits the point for that metric, the calculator returns null
cost fields, a null `fleet` and a `costCap` row with null numbers, and CSV cells
are empty. SambaNova SN50 has an assumed ownership rate and all-in power but no
rental rate (`costPerHour.r=null` in `/api/v1/views/options`), so rental metrics
are unavailable for SN50 rows and for rows that pair SN50 with another chip. Its
registry power figure is a modeling assumption, not a vendor TDP:
`options.hardware[].tdpW` is null for it and the cross-model rating view lists
it under `excludedGpus` once it has measured points. The dashboard marks
SN50 results, including rows whose decode chip is SN50, as an "InferenceX
Official Non-Standard Preview": they do not follow the standard precision rules
for the model and may have numerical accuracy issues. The notice is a dashboard
label keyed on hardware `sn50`; no API or CSV field carries it, so say so when
reporting SN50 numbers.

分离式部署的预填充池与解码池可以使用不同芯片。此类数据行仍只有一个
`hardware`/`hwKey`（解码芯片），并同时给出两种芯片：原始数据行带有
`metrics.prefill_hw` 和 `metrics.decode_hw`，`/api/v1/views/inference` 的每个数据点和
CSV 行在 `prefillGpus`、`decodeGpus` 之外带有 `prefillHw` 和 `decodeHw`（其他数据点为
null）。计价按池进行：输入 token 成本使用预填充芯片的小时费率，输出 token 成本使用
解码芯片的小时费率，总成本、每美元 token 数、建模能耗和配置功率使用两者按芯片数量
加权的平均值；`chipBasis=total` 时三者均使用该平均值。不要仅凭 `hwKey` 和芯片数量
重新计价。额定功率相关视图同理：各池的 TDP 占比按该池自身芯片计算，整套部署按加权
平均值计算；同一条余量或功耗拟合曲线上各点的芯片配比不一致时没有统一额定值，因此不
返回该曲线；跨模型额定值视图跳过混合硬件数据行，系统功耗建模对其不可用。
`memoryBasis=by-use` 下混合硬件数据行不返回持有成本指标。

芯片未公布的成本档位视为不可用，而不是 $0。任一池的芯片缺少所选档位时，整行在该
档位下没有成本：推理视图在该指标下不返回该数据点，计算器返回 null 成本字段、null
`fleet` 以及数值为 null 的 `costCap` 行，CSV 单元格留空。SambaNova SN50 有假设的持有
费率和全口径功率，但没有租赁费率（`/api/v1/views/options` 中 `costPerHour.r=null`），
因此 SN50 数据行以及 SN50 与其他芯片搭配的数据行没有租赁指标。其注册表功率为建模
假设而非厂商 TDP：`options.hardware[].tdpW` 对它返回 null，跨模型额定值视图在它有实测
数据点后将其列入 `excludedGpus`。仪表板将 SN50 结果（包括解码芯片为 SN50 的数据行）
标为“InferenceX 官方非标准预览”：这些结果未遵循该模型的标准精度规则，数值准确性可能存在
问题。该提示按硬件 `sn50` 显示，仅为仪表板标注，API 和 CSV 没有对应字段；引用 SN50 数据时
请一并说明。

The Chip reliability dashboard page has been retired in English and Chinese.
Use `/api/v1/views/reliability` for aggregated run success rates or
`/api/v1/reliability` for raw counts; both API contracts remain unchanged.
Do not direct users to `/infx/reliability` or `/zh/infx/reliability`.

The bare `/infx/inference` and `/zh/infx/inference` entry routes temporarily redirect to
their `/deepseek-v41-flash` pages unless `g_model` explicitly selects a model. Other query
parameters are preserved. This is a navigation default, not an API default:
`/api/v1/views/inference` still requires `model`; pass `model=DeepSeek-V4.1-Flash&scenario=agentic-traces` to match
the landing page. Existing model-specific links and historical results remain available.
The evaluation, historical, calculator, fleet, first-token and cache-reuse pages also open on
DeepSeek V4.1 Flash. `defaults` in `/api/v1/views/options` keeps `DeepSeek-V4-Pro` with `8k/1k`.
DeepSeek V4.1 Flash is first in the shared model selector and `/api/v1/views/options` model list;
the remaining models keep their relative order.
The homepage compares accelerators using official DeepSeek V4.1 Flash results.
The comparison page also lists this model first and links to its dashboard.
Locked model routes and relocked selections also fall back to DeepSeek V4.1 Flash.
This is a UI feature gate, not an API access restriction.

`/infx/inference` 和 `/zh/infx/inference` 在未通过 `g_model` 指定模型时，会临时重定向到
各自的 `/deepseek-v41-flash` 页面，并保留其他查询参数。这只改变页面入口；
`/api/v1/views/inference` 仍要求显式传入 `model`，使用 `model=DeepSeek-V4.1-Flash&scenario=agentic-traces`
可查询入口页面对应的模型。已有模型链接和历史结果不受影响。
准确率评估、历史趋势、TCO 计算器、集群生命周期、首 token 延迟约束和前缀缓存复用页面同样默认打开 DeepSeek V4.1 Flash。
`/api/v1/views/options` 的 `defaults` 仍为 `DeepSeek-V4-Pro` 和 `8k/1k`。
共享模型选择器和 `/api/v1/views/options` 返回的模型列表均将 DeepSeek V4.1 Flash 排在首位，
其余模型的相对顺序不变。
首页使用 DeepSeek V4.1 Flash 的官方结果对比加速器。
比较页也将此模型排在首位，并提供仪表板链接。
被功能开关拦截的模型页面和重新锁定后的模型选择也回退到 DeepSeek V4.1 Flash。
这是 UI 功能开关，不限制 API 访问。

In the Inference dashboard’s Full controls, Model, Workload (Scenario) and Precision
stay above the plot on desktop and mobile. When several scenarios are available,
use the Workload menu beside Precision, even if the plot is empty. A single
workload appears as text. On mobile, open Controls or More chart controls for
axes, run details and history. Desktop shows the axes directly and puts run
details under Runs & history. Cost Tier, TCO Basis and chip prices appear below
the plot when applicable. Other comparison charts keep Scenario in the caption.

PowerX keeps Model and Precision visible, with Scenario beside Model on desktop
or under Filters or Advanced on mobile. Use Runs for run details when available.
Embedded charts retain their own run controls. Expanding a panel has no API
parameter. Scenario, precision, run and date parameters, defaults, measurements
and unofficial overlays are unchanged.

在推理仪表板的“全部设置”中，桌面和手机都在图表上方显示模型、工作负载（场景）和精度。
有多个场景时，即使图表暂无数据，也可以在精度旁切换工作负载。只有一个场景时，直接显示名称。
手机上可展开“设置”或“更多图表设置”调整坐标轴、查看运行信息和历史对比。桌面上可直接调整
坐标轴，通过“运行记录与历史对比”查看运行信息。适用时，成本层级、TCO 口径和芯片价格
显示在图表下方。其他对比图表仍在图注中提供场景选择。

PowerX 始终显示模型和精度。桌面上的场景选择紧邻模型，手机上可展开“筛选”或“高级”。
有运行信息时，可在“运行记录”中查看。嵌入式图表保留原有的运行控件。面板展开状态没有
对应的 API 参数。场景、精度、运行和日期参数、默认值、测量数据及非官方叠加数据均不变。

## Router-aware labels

Inference series and table `label` values include `SMG SGLang` or `SMG vLLM`
when runtime `router_name` is `smg`. If any point in a series uses SMG, the
entire series label uses that SMG framework name, with no mixed-name suffix.
A TokenSpeed series uses `SMG TokenSpeed` only if it includes a P/D point with
`router_name=smg`. Aggregate-only TokenSpeed series keep `TokenSpeed`, even if
the aggregate points use SMG. Table labels use each point's own metadata.
These labels match the chart legends and line labels, including unofficial overlays. Continue
using canonical `framework` and `hwKey` values for filtering and identity;
router labels do not change measurements or add filter parameters.

## PNG export aspect ratio

PNG aspect ratio (Auto / 16:9 / 1:1) is an export-only setting in the download
menu. Fixed ratios re-layout the graph in an offscreen clone, reserving room
for captions and the source footer. They do not stretch the captured image or
add letterbox bars. The live chart, official and unofficial data,
CSV/MP4 exports, share links, and read-only API responses do not change.
API clients choose their own image dimensions.

The chart footer omits the inference-optimization note and prefix-cache link.
Selected ATOM series retain their complete disclaimer below the plot in every
PNG layout, including unofficial overlays and history comparisons. These are
presentation-only changes: benchmark data, cache-reuse views, and API parameters
are unchanged.

PNG 宽高比（自动 / 16:9 / 1:1）是下载菜单中仅用于图片导出的设置。固定宽高比
会在离屏副本中重新布局图表，并为标题和来源页脚预留空间，不拉伸截图或添加边条。页面图表、官方及非官方
数据、CSV/MP4 导出、分享链接和只读 API 响应均不变。API 客户端自行设置图片尺寸。

## Dismissible chart notices

Official-preview and known-issue boxes on inference charts have a close
button. Dismissal is stored per notice in the reader's browser and applies to
every chart. Dismissal is presentation-only: points, series, selectors, defaults and
read-only API responses are unchanged, and no API parameter represents it.

The `inference` view returns the content of both boxes in JSON, whether or not a reader
dismissed them. `knownIssues[]` lists each issue that applies to a returned point: `hwKey`,
optional `precisions` and `affectedRuns`, `summary`, `filed`, `url`, `issueRef`, and `points[]`
with the affected `source` (`official`, a comparison entry or an unofficial run URL), `id`,
`concurrency`, `runId`, `x` and `y`. `previews[]` gives each Official Preview notice: `id`,
`hwKeys`, `title`, `description` and their `titleZh` / `descriptionZh`. Both arrays are empty
when nothing applies. `preview: true` on a series, point or `tableRows` row marks a preview
result that may change before publication. It is always `false` on unofficial runs. CSV has
none of these fields, so read JSON before quoting a value that may carry a notice.

推理图表上的 Official Preview 与已知问题提示框提供关闭按钮。关闭状态按提示保存在读者浏览器中，
并对所有图表生效。关闭操作只影响展示：数据点、序列、选择器、默认值和只读 API 响应均不变，也没有对应的
API 参数。

无论读者是否关闭提示框，`inference` 视图的 JSON 响应都会返回这两类提示的内容。`knownIssues[]` 列出
影响所返回数据点的已知问题，包括 `hwKey`、可选的 `precisions` 与 `affectedRuns`、`summary`、`filed`、
`url`、`issueRef`，以及受影响的 `points[]`（含 `source`：`official`、对比条目或非官方运行 URL，另有
`id`、`concurrency`、`runId`、`x` 和 `y`）。`previews[]` 给出各条 Official Preview 提示的 `id`、`hwKeys`、
`title`、`description` 及中文版 `titleZh` / `descriptionZh`。没有适用内容时，两个数组均为空。序列、数据点或
`tableRows` 行上的 `preview: true` 表示该结果为预览，正式发布前可能变动；非官方运行始终为 `false`。
CSV 不含这些字段，引用可能带有提示的数值前请先查看 JSON。

## TCO basis

Use `tcoBasis=internal` (the default) or `tcoBasis=external` in cost-aware
read-only views. Qwen3.5 and Kimi K3 expose the corresponding dashboard toggle
on 8K/1K and Agentic Traces; Muse Spark 1.3/Open, GLM-5.2, GLM-5.3 Flash,
Qwen3.8 Flash Next and Kimi K3.1 Pro expose it on Agentic Traces. Inference
charts show it for cost metrics when TPUv7 data is visible. The API accepts the pricing basis independently of control
visibility. It changes configured ownership costs, not measured throughput;
explicit custom costs remain user-controlled.

Inference and historical charts place TCO Basis beside Cost Tier in the caption
below the graph, including eligible unofficial overlays. PNG captions retain the
selected basis as text. This placement is presentation-only; it adds no API
parameter and changes no defaults, returned values or visibility rules.

## Engine split

MiniMax-M4 has separate SGLang and vLLM graphs. The dashboard lists the
model once, with an engine switch that shows one graph at a time. Dashboard views
default to `engine=sglang`. Use `engine=vllm` for the vLLM graph or share the
dashboard with `g_engine=vllm`. Only Kimi-K3.1-Pro offers `csplash`.

Kimi-K3.1-Pro's vLLM results (Inferact's DSpark drafter) and SGLang results
(RadixArk's DFlash drafter) have different golden acceptance lengths, so the
dashboard lists the model once per engine and never plots them on one graph.
SGLang is the default. An SGLang row belongs to the SGLang graph whatever its
speculative method, and a vLLM row to the vLLM graph unless its spec method is
`draft_model` (see CSplash below). Wrappers such as `dynamo-`, `llmd-` and
`-disagg` count as their engine. TokenSpeed serves both drafters, so its
rows follow their spec method: `draft_model` rows plot on the SGLang graph and
`mtp` rows on the vLLM graph. vLLM also serves the Celeris CSplash draft as a
separate draft model: those rows report `draft_model` and plot only on a third
graph, `csplash`, never on the vLLM graph. Rows from other engines (ATOM,
TRT-LLM), and TokenSpeed rows with any other spec method, appear on every graph.
AgentX updates the two TokenSpeed drafter curves independently. Within each
drafter, a full sweep still replaces both single-node and disaggregated points.

The `inference`, `calculator`, `cache-reuse`, `first-token`, `profit-estimator`,
`profit-estimator-per-gigawatt`, `fleet` and `historical` views take `engine`
(`sglang`, `vllm` or `csplash`),
default to `sglang` as the dashboard does, apply it to unofficial-run overlays
too, and echo the resolved `params.engine` (`null` for other models, which
reject the parameter). `/api/v1/views/options` lists each model's graph ids,
default first, in `models[].engines` (empty for a model with one graph).
`/api/v1/benchmarks` and `/api/v1/pareto` accept the same
`engine` but return every row when it is omitted. The dashboard stores the
choice as `g_engine=vllm` or `g_engine=csplash` in share URLs.

On every other model's official data, the dashboard never shows vLLM and
SGLang configurations of the same SKU together; selecting one engine removes the
other on that SKU.

## Disaggregated chip basis

`chipBasis` chooses which chips divide a disaggregated configuration's input and
output throughput in the `inference`, `historical`, `calculator`, and
`first-token` views. `pool` (the default, matching stored rows) divides input by
prefill chips and output by decode chips; `total` divides both by every chip in
the deployment, the basis aggregated configurations and `tput_per_gpu` always use.
Every metric derived from those rates follows the basis: input/output tok/s/chip,
input/output $/M tok and tokens per $1, input/output tok/s/MW, J/input and
J/output token, and the calculator's Input and Output token types. Total
throughput, total-token cost, measured and provisioned power boundaries, and
aggregated rows are identical under both. Responses echo the resolved
`params.chipBasis`; other views reject the parameter. The dashboard exposes the
same choice as a toggle in the disaggregated-config note below the chart and
stores it in the share URL as `g_chips=total`; on the total basis, chart titles and
axis labels add "(All Chips)". It applies to unofficial-run overlays and to every
page that embeds the inference chart (PowerX and the comparison pages). The
`compare` view and comparison-page tables stay on the stored per-pool basis.

## Token basis and host memory basis

`tokenBasis` and `memoryBasis` are `inference`-view parameters that match two
dashboard controls. `tokenBasis=total` (the default) or `uncached` follows
`i_tokens`: `uncached` removes each AgentX trace's theoretically cacheable
prompt prefix from token-rate metrics (throughput, cost and energy per token)
and drops points with no theoretical cache hit rate or input throughput.
Metrics that count no input tokens, such as output tok/s/chip, stay on `total`,
and `params.tokenBasis` reports the basis the metric actually used. Fixed-sequence
rows are the same under both. `memoryBasis=provisioned` (the default) or
`by-use` follows `i_mem`: `by-use` reprices owning-cost metrics for the host
DRAM and NVMe an AgentX point used (16 GB DRAM per GPU plus its declared
KV-offload pools) instead of what the SKU provisions, and points whose pools are
unknown lose those metrics. Other scenarios always report
`params.memoryBasis=provisioned`. `/api/v1/views/options` lists both domains as
`tokenBases` and `memoryBases`, with their defaults in `defaults`.

Each `inference` point, and each `format=csv` row, also carries the inference
table columns: `parallelism` (e.g. `TP8`, `4xTP1+1xDEP8`), `dp`,
`physicalChips`, `prefillGpus` and `decodeGpus` (null on aggregated points),
`prefillHw` and `decodeHw` (chip keys, set only when the two pools run on
different chips), `p90TtftS` and `p90E2elS` (seconds; null when the row did not
record them).
Token revenue and the measured input/output token mix are identical under both
bases.

CSV exports whose columns depend on the basis (every inference chart export, which
always carries input/output throughput columns; historical charts on those metrics;
the throughput calculator; and First-Token Limits on Input or Output tokens) end with
a `Chip basis:` note naming it. Embedded charts
(`/embed/model/<slug>`) accept `chips=total` (or `g_chips=total`) and show the
basis note, without the toggle, below metrics that depend on it.

Embedded charts also accept `hw=<hardware keys>` (or the dashboard's `i_active`), for
example `hw=gb200_vllm`, to show only those official lines. A bare GPU such as
`hw=gb200` keeps every engine on it, and unknown SKUs are ignored. A request turns off
the best-per-SKU default, so a requested engine is not swapped for its SKU's best one.
With `unofficialrun=`, the overlay keeps all of its own hardware next to the requested
official lines, and `i_active` limits the official lines on the dashboard the same way.
This is a visibility selection. The read-only `inference` view's `gpus` parameter
accepts the same keys but filters overlay series too. To reproduce such an embed, read
the official series with `gpus=gb200_vllm&best=false` and the overlay without `gpus`.

Legacy fixed-sequence Dynamo rows (2025-09-29 to 2025-12-05) are marked
disaggregated but record no workers and the whole deployment in both
`num_prefill_gpu` and `num_decode_gpu`. Most October 2025 rows store input and
output per deployment chip; later ones store them per pool with unrecorded pool
sizes. The total basis uses the former as stored and solves the prefill share of
the latter exactly from `tput_per_gpu = input × p + output × (1 − p)`. Their chip
count and provisioned power use the deployment once rather than once per pool.

Stored raw rows (`/api/v1/benchmarks`) keep the per-pool basis for fixed-sequence
and AgentX runs alike. The AgentX producer divides all three rates by every chip; ingest and a
backfill move those rows to the per-pool basis and keep the producer's original
rates as `input_tput_per_total_gpu` and `output_tput_per_total_gpu`.

## Glossary terminology

Read `/glossary` and `/glossary/<slug>` for static definitions; Chinese siblings use
`/zh/glossary` and `/zh/glossary/<slug>`. The glossary now distinguishes arrival
rate (`request-rate`) from completions (`request-throughput`), queue counts
(`request-queue-depth`) from wait time (`queueing-latency`), and draft acceptance
fractions (`acceptance-rate`) from per-step lengths (`acceptance-length`).
Other serving diagnostics include `open-loop-benchmark`, `kv-working-set`,
`kv-cache-eviction`, `preemption`, and `inter-chunk-latency`.
The TPU AgentX follow-up adds `decode-megakernel`, `kernel-launch-overhead`,
`decode-context-parallelism`, `prefill-context-parallelism`,
`attention-head-dimension`, `hicache`, `decode-admission-control`, and
`kv-cache-affinity`. DCP can also shard state used during prefill; FP4 weight
storage does not imply native FP4 arithmetic. The TPU, TorchTPU, TPU-Sync, and
llm-d entries distinguish the September preview from the November AgentX results.

The Huawei and Blackwell ports add accelerator execution and microbenchmark
terminology: Ascend/CANN, Cube/vector cores, TileLang, DeepGEMM/DeepEP, URMA,
SM/GPC/CTA clusters, PTX/SASS, TMEM/TMA, multicast, MMA, occupancy, bytes in flight,
and warm-cache testing. Memory bandwidth must identify its storage level; summed
task durations are not exclusive physical-unit utilization. Hardware rooflines
in the Blackwell article differ from the dashboard's empirical Pareto envelopes.

These are editorial definitions, not additional measurements or view API fields.
The existing glossary search, categories, and alphabet controls only filter
static entries. No benchmark selector, calculation, response schema, or API
contract changes with this content update. Glossary pages expose `DefinedTerm`
JSON-LD and localized sitemap URLs; `/llms-full.txt` remains an article and
hardware-results feed, not a glossary export. Use the existing view contracts for
measured data rather than treating an example formula as a measured result.

## Historical editorial articles

`/blog/huawei-deepseek` (October 21, 2026) and
`/blog/dissecting-nvidia-blackwell-tensor` (March 31, 2026), with matching `/zh`
routes, preserve the two newsletters' public sections and 24/27 figures.
Subscriber continuations remain at the original publications, not in local
pages, feeds, or APIs. Editorial notes label the Huawei release-timeline
inconsistency and the Blackwell arithmetic and bytes/KiB discrepancies without
silently changing the historical claims. These static articles and glossary
definitions add no benchmark fields, selectors, calculations, or API schemas.

`/blog/tpu-strikes-the-king` and `/zh/blog/tpu-strikes-the-king` preserve the public
portion of the November 5, 2026 TPU AgentX newsletter, with its 25 source figures.
The original publication's precision, external-versus-internal TCO, decode-versus-
end-to-end comparisons, and Rubin preview qualifications remain historical.
The subscriber-only continuation stays at the original publication; this port
does not expose it through pages, feeds, or APIs. New glossary links explain the
serving techniques without adding measured fields or changing view contracts.

The GLM-5.3 article at
`/blog/sparse-savings-persistent-demand-inside-glm53` (Chinese:
`/zh/blog/sparse-savings-persistent-demand-inside-glm53`) preserves the newsletter's
September 28, 2026 snapshot, original figures, and framework/TTFT qualifications.
Discover public article text through `/llms.txt` and `/llms-full.txt`; the
subscriber-only continuation is linked, not exposed by those feeds.
This is static editorial content, not a new view API. For fresh measurements use
the existing `inference`, `first-token`, and `cache-reuse` contracts below, with
explicit selectors. Do not replace the article's historical costs with current
results or treat its interpolated values as separately measured operating points.

## Capture and select

Qwen3.5 workload-retirement coverage:

| Surface                                     | Read-only behavior                                                                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Inference and historical scenario selectors | `options.models[].deprecatedScenarios` includes Qwen3.5 `8k/1k`; explicit inference and historical requests still return stored results. |
| Current-image dashboard                     | Its shared active-row filter excludes Qwen3.5 `8k/1k`, while AgentX stays active. Raw latest-image responses retain historical rows.     |
| Unofficial overlays and exports             | Explicit Qwen3.5 `8k/1k` selections remain available; no calculation or export format changes.                                           |

1. Resolve the view and missing selectors from the table below. Read `options`
   for static model, hardware, scenario and metric registries; use each specialized
   view's `options`, `configurations`, `workloads`, or raw run-list operation for
   data-dependent choices.
   Kimi K3, MiniMax M3, DeepSeek V4 Pro and Qwen3.5 have `category=deprecated` in `options.models`.
   They remain selectable through explicit model parameters and overview
   `modelScope=all`. MiniMax M3.1 Flash and DeepSeek V4.1 Flash remain in the default
   model group. Historical data and unofficial-run overlays remain available;
   current-image views exclude these retired models. Kimi K3's existing links,
   profit-estimator defaults, model metadata and raw API identities remain unchanged.
   Qwen3.5 is fully retired, including AgentX; its 8K/1K workload was retired first.
   Read `options.models[].deprecatedScenarios` for each model's deprecated
   scenario keys, including global retirements. The global
   `options.scenarios[].deprecated` flag alone does not capture per-model
   retirement. Qwen3.5 8K/1K stays selectable in the inference and historical
   scenario selectors under Deprecated, including explicit links and unofficial
   overlays, but is excluded from current-image views. The raw benchmark and
   latest-image APIs keep historical rows; no data is deleted.
   Preserve `options.models` order within each category when rendering model
   selectors. The default group is DeepSeek V4.1 Flash, GLM5.2/GLM5.3,
   MiniMax M3.1 Flash, Muse Spark 1.3/Open, then
   Qwen3.8 Flash Next. This presentation order does not change `defaults.model`
   or the overview's model order.
   GLM5.2/GLM5.3 groups raw keys `glm5.2` and `glm5.3` as interchangeable releases
   (`interchangeableReleases: true`). A hardware, framework and precision line that both
   have run shows only the one that ran there last in the dashboard and
   `/api/v1/views/*`; a line only one has run shows that one. `/api/v1/benchmarks` still
   returns both keys' rows. Other grouped models keep every key's latest curve.
   GLM-5.3-Flash supports `8k/1k` and `agentic-traces` with raw key `glm5.3flash`,
   distinct from the historical GLM-5.2/5.3 bucket. The inference model selector
   lists it after GLM5.2/GLM5.3. It can be selected before published observations exist and preserves an
   empty chart; shared calculator/TCO choices require its own observations.
   Static `options.models` membership does not establish measured availability,
   hardware qualification, prices or a verified weights-publication date.
   Use `i_seq=8k%2F1k` for fixed-sequence dashboard links, including
   `unofficialruns=42434823430`; the read-only inference view uses
   `model=GLM-5.3-Flash&scenario=8k%2F1k`.
   Run 42434823430 (InferenceX PR #4914) is H200 FP8 MTP5 synthetic
   throughput with golden acceptance length 3.60, not free-generation quality
   evidence. Enabling the workload does not publish the run or promote it into
   the curated overview, which remains AgentX-only for Flash.
   For models with `category=deprecated`, inference charts append `(Deprecated)`
   to the source attribution, or `(已弃用)` in Chinese. The suffix is also included
   in PNG exports and unofficial-run overlays; there are no deprecated background
   watermarks. This is presentation only: view API values and filters are unchanged.

   中文：对于 `category=deprecated` 的模型，推理图表在来源署名后添加 `(已弃用)`，
   英文页面显示 `(Deprecated)`。PNG 导出和非官方 run overlay 中也保留该后缀，
   不再显示“已弃用”背景水印。此变更仅影响展示，不改变视图 API 的数值或筛选行为。

2. Build one public HTTPS GET URL using `URLSearchParams`, especially for JSON
   costs, commas, slashes, and run-specific comparison dates. No credentials are
   required. Unknown or repeated parameter names return 400.
3. Save the complete decoded response and capture sidecar using
   [public API capture](public-api-examples.md). Retain the resolved `params`,
   source run IDs, dates, pricing, missing values and omitted-point reasons.
4. Compare the returned selection with the request before interpreting values.
   A 204 video response means no published artifact is available; do not publish
   or ingest an artifact to satisfy a read request. HTTP errors are incomplete
   evidence, not an empty successful dataset.

These are raw API captures, outside the six formal CLI bundle families.
`inferencex verify` does not convert a view capture into a formal evidence bundle.
The inference dashboard resets manual legend selections and Best per SKU overrides
when the reader chooses a different model in the model selector; same-model axis
changes preserve manual selections. Initial
share links and explicit presets still apply their selections. View API requests
are stateless: omit `best` for the default ranking, or send `best=false` explicitly
for each model to retain all selected series. Do not infer a destination model's
default from a manual engine selection made on another model.

On `/api/v1/views/inference` and `/api/v1/views/historical`, omit `precisions`
to match the dashboard. For AgentX (`scenario=agentic-traces`) on Qwen3.8-Flash-Next,
Qwen3.5, GLM-5.2 and GLM-5.3-Flash, this selects both FP4 and FP8 when available.
Pass `precisions=fp8` to restrict the comparison to available FP8 results.

Best per SKU scores only points in the selected precisions. For example,
`precisions=fp8&best=true` limits the candidates to FP8. The dashboard applies
the same scope to both official results and unofficial overlays.

Within a SKU, each candidate’s score is the area dominated by its whole measured
Pareto frontier, measured from the origin. Lower-is-better axes use reciprocals,
so `$/M tok` and `tok/$` pick the same line. A curve earns nothing where it has
no measurement. The filter keeps the winner per SKU and eligible TileRT curves.
Only then does `systemRank` select the highest reading per accelerator from the
displayed curves covering the target speed. To compare all matching software
configurations, explicitly choose `best=false` and report that scope.

In the JSON response, `series[].points[].date` is the day of the measurement.
The optional `curveDate` identifies its plotted snapshot when different. Group
points by `curveDate ?? date` within the same source, series and precision.
This keeps stitched measurements together for `frontier` and `readAt`. Preserve
each point’s own `date` and `runId` when citing the underlying tests. A reading’s
`date` names the snapshot, which may include earlier runs.

Qwen3.5 and GLM-5.2 default to `xmode=e2e`. PowerX energy and power metrics
include every compatible accelerator when `gpus` is omitted. For other metrics
Qwen3.5 excludes MI300X, MI325X, H100 and H200 by default. Set `gpus=` to
include all hardware or pass a list to narrow the selection.

To reproduce the Y-axis menu, read `primaryYAxisMetrics` from
`GET /api/v1/views/options`. Keep that order for the first five dashboard
choices and show only those five on news detail charts. Look up each key in
`metrics[].configKey` for labels and units. The list uses ownership (`H`) for
cost metrics. Preserve the active cost tier when matching a dashboard selection.
Use the full `metrics` catalog for other choices and `defaults.metric` for the default.

Example URLs (check deployed availability before use):

```text
https://inferencex.semianalysis.com/api/v1/views/options
https://inferencex.semianalysis.com/api/v1/views/inference?model=DeepSeek-V4-Pro&scenario=agentic-traces&optimal=false&best=false
https://inferencex.semianalysis.com/api/v1/views/first-token?model=DeepSeek-V4-Pro&caps=2,5,10&minInteractivity=150
https://inferencex.semianalysis.com/api/v1/views/profit-estimator?model=DeepSeek-V4-Pro&priceSource=custom&inputPrice=1&cachedInputPrice=0.1&outputPrice=1
```

## Profit estimator defaults

Both profit views also support `model=Muse-Spark-Open` (dashboard slug
`muse-spark-open`, label Muse Spark 1.3/Open). They default to `target=100`,
`priceSource=list`, and `labCut=30`. The list price uses Meta's Muse Spark 1.3
endpoint rates published by [Vercel AI Gateway](https://vercel.com/ai-gateway/models/muse-spark-1.3):
$1.25 uncached input, $0.15 cached input reads, and $4.25 output per million tokens.
These estimates price Open checkpoint measurements, not Meta's production costs
or profits. The target and license fee are editable scenario assumptions, not
Meta endpoint P90 measurements or actual license terms. Explicit custom pricing,
targets and unofficial-run overlays retain the same behavior as other models.

中文：两个利润视图均支持 `model=Muse-Spark-Open`，默认采用 100 tok/s/user
工作点、Muse Spark 1.3 API 价格和 30% 模型许可费假设。实测数据来自 Open
checkpoint，并非 Meta 生产环境成本或利润。工作点和许可费均可修改，
不代表 Meta 服务的 P90 实测值或实际许可条款。

Both views price cache reads using the theoretical hit rate for an infinite
cache. They use the measured rate only when the trace lacks a theoretical
rate. The response field `params.cacheHitMode` always reports `theoretical`,
even when a row uses the fallback.

The earlier models below use the lowest multiples of 5 tok/s/user
that reached each model's maximum priced official SKU count in a 5–300 sweep
of the public view API on 2026-10-25:

| Model               | Previous `target` | Default `target` | Priced rows before → default |
| ------------------- | ----------------: | ---------------: | ---------------------------: |
| Kimi K3             |                45 |               60 |                        6 → 8 |
| GLM-5.2/5.3         |               100 |              135 |                       8 → 10 |
| MiniMax M3          |                83 |              115 |                       7 → 10 |
| DeepSeek V4 Pro     |                35 |              170 |                       6 → 16 |
| DeepSeek V4.1 Flash |               125 |              150 |                      17 → 18 |

Both profit views returned the same counts. DeepSeek V4 Pro reaches 16 rows
only at 170 in this sweep; the adjacent steps return 15. The defaults favor
measured SKU coverage, not hosted API speed. Explicit targets override them;
list pricing and model-license assumptions remain unchanged. The Kimi K3
MI355X whitepaper retains its historical 45 tok/s/user target in its links.

## Staged-run Pareto links

A `/stage-results` response contains one chart link per ingested model, workload,
precision and hardware/framework line. Follow its complete query string: the
run date alone does not identify that line. Dashboard links combine
`i_dates=YYYY-MM-DD~rRUN_ID` with `i_gpus`, `g_model`, `i_seq` and `i_prec`.
`RUN_ID` is the GitHub Actions run ID, not an internal `workflow_run_id`.
Agentic lines may combine speculative methods and parallelism settings; do not
split those points into separate lines merely because their recipes differ.

For the corresponding read-only `inference` view, retain the link's deployment
origin and translate its selectors as follows:

| Chart parameter         | Inference view parameter |
| ----------------------- | ------------------------ |
| `g_model`               | `model`                  |
| `i_seq`                 | `scenario`               |
| `i_prec`                | `precisions`             |
| `i_gpus`                | `gpus`                   |
| `i_dates`               | `dates`                  |
| `i_metric=y_tpPerGpu`   | `metric=tpPerGpu`        |
| `i_xmode=interactivity` | `xmode=interactivity`    |

`scenario` names the workload on the view, calculator-benchmark and Pareto
endpoints. Its older name `sequence` is still accepted, and `scenario` wins when
both are sent. Responses carry `scenario`, `scenarios` and `deprecatedScenarios`
next to the older `sequence`, `sequences` and `deprecatedSequences`, with equal
values.

Use `optimal=true&best=false` to retain the selected line's Pareto points.
Read the `comparisons` item whose `entry` equals the requested
`YYYY-MM-DD~rRUN_ID`; the response's top-level `series` has its own primary selection.
Alternatively, use `runId=RUN_ID` with the same model/workload/precision/hardware
selectors to request that exact snapshot in the top-level `series`.

A run-qualified comparison stays present even when `runId` selects that same
run as the primary series. Each comparison is independently evaluated; it is not
replaced with a date-wide merged curve. An append-only run's snapshot can include
carried-forward points, whose producer identity must remain intact. Do not move
a staging link to production and assume that its unpublished run is available
there. `i_linelabel=1` controls rendered labels only and has no API equivalent.

GPU-count (`i_label`), parallelism (`i_advlabel`), and concurrency (`i_conclabel`)
annotations are independent presentation controls, not data filters. Both
Agentic and fixed-sequence charts default to line labels on and point labels off;
Parallelism Labels is outside Advanced. Advanced's default-off Offloading Label
uses `i_offloadlabel=1` to show the dotted-circle “KV offload ON” footer key and
the dotted point halos, including in chart exports. It does not remove official,
historical, or unofficial points or benchmark rows. These controls have no
read-only API parameters; offload fields
and returned values are unchanged.

Advanced's Framework Line Label switch defaults on. `i_frameworklabel=0` hides
the framework suffix in existing chart line labels, including unofficial overlays,
GPU-history comparisons and exports. Hardware names, precision and run/date labels
remain. This presentation-only setting has no read-only API parameter and does not
change framework selection or returned benchmark data.

## View selection

For the AgentX drill-down pages, `agentx-catalog` lists the points and `agentx-point`
returns the charts of one. Read
[AgentX point charts](agentx.md#read-the-charts-of-one-point) for their parameters.

For AgentX inference and historical comparisons, read
[AgentX P90 interactivity](agentic-interactivity.md). Request
`scenario=agentic-traces&percentile=p90&xmode=interactivity` for the inference view.
The historical view fixes P90 by workload and does not accept `percentile`.
Require the historical response's `interactivity.statistic=p90` before labeling
its values as P90. Its CSV exposes `targetInteractivity`,
`interactivityStatistic` and `interactivityField`. Single-turn histories keep the
median; the formal median-only TCO workflow is unchanged.

For a chart of historical performance improvements with associated source PRs and
benchmark runs, use [inferencex-pr-improvements](../../inferencex-pr-improvements/SKILL.md).
Its helper checks whether the deployment supports `chart=waterfall`, then renders
the returned baseline, successive records and best observation. A compatible
saved response also works offline. Source links establish provenance, not an
isolated causal effect of a PR; the outputs are raw-view artifacts, not formal
`inferencex verify` bundles.

For how the Pareto frontier itself moved over time, request
`historical?chart=frontier`; it backs the dashboard's Frontier, Compare and
Software gains views. `target` and `extendToDate` do not apply, and `series` is
empty. The data is in `frontier`:

- **Series.** `groupBy=gpu` (default) pools every configuration of a chip,
  `groupBy=vendor` every chip of a vendor (keys such as `NVIDIA`, `AMD`), and
  `groupBy=config` keeps the legend's hardware and engine series. Each series lists
  its frontier on every date it changed; every vertex names the configuration that
  measured it (`config`, a hardware + engine key) and its serving `image`. On each
  date a configuration contributes its full sweeps from the 7 days up to that date
  (or its latest earlier full sweep); a sweep with under 60% of the points of the
  median of its previous 5 sweeps is a partial nightly and is skipped.
- **Ownership and overtakes.** A series owns an interactivity level when its best
  measured value at that interactivity or faster is the best, with no
  interpolation. `territory` gives per-date shares and `overtakes` every change of
  owner with its multiplier, cause (`new-hardware`, `improvement`,
  `incumbent-regressed`, `tie`), held days and a `brief` flag for reigns under a
  week.
- **Area.** Each series' `areas` is its frontier area on every date: the dominance
  step function integrated from zero to its fastest vertex (the reciprocal for
  lower-is-better metrics, so larger is always better). Ratios of these areas are
  the dashboard's "ground covered" lead.
- **Software gains.** Each series' `softwareGain` is its area on every date divided
  by its area on its first snapshot; with `groupBy=gpu` the chip is fixed, so this
  is the same-hardware improvement from software, serving configuration and
  precision. `softwareGainByInteractivity` gives the latest frontier over the
  first-snapshot frontier at the 12 comparison buckets, and `softwareGainAverage`
  is the geometric mean of its non-null ratios (the table's Average column).
- **Gain rate.** `softwareGainRate` is the slope of `softwareGain`, keyed by a
  trailing window of 30, 60 or 90 days: the compounded growth per month over that
  window on each date (`0.25` is +25%/month), null until a series has half a
  window of history. `frontier.commonSoftwareGainRate` is the median across series
  per date; a series' rate minus it is the chip-specific part. Rates falling
  toward zero mark where software gains saturate.
- **Chapters.** `chapters` lists the dates where the pooled frontier stepped by at
  least 10% of its area: the series that moved it (`driver`), the area `change`,
  the largest single-interactivity move (`peak`) and the `cause` (`new-series`,
  `new-config`, `software-update` with image from/to, `rerun`, or `regression`
  with the configuration whose serving image changed, with from/to, else the one
  that lost ground).
- **Regressions.** The frontier follows the latest full sweeps, so a re-run that
  measured lower replaces a better curve. `regressions` lists series whose latest
  frontier covers at least 10% less area than at its best so far: the best date
  (`bestDate`), area now over best (`change`), the largest single-interactivity
  drop against the best curve (`peak`), and the `config` behind it with its serving
  `image` at the best and now when it changed. The dashboard marks these curves
  (`▼15%` on the line label) and explains them under the chart and in each hover.
- **Comparison.** `compare=KEY,KEY,…` adds `comparison`: chapters for each compared
  series on its own, and for 12 log-spaced interactivity buckets on every date the
  leader among those keys, the runner-up and the leader-over-runner-up ratio, read
  off each series' drawn monotone frontier curve (Steffen slopes).
- **Hidden vendors.** `otherPrecisionVendors` names vendors that have data for the
  metric only at precisions outside the resolved ones (for example an FP4-only
  preview chip when FP8 is selected), with those precisions and chips; Compare
  offers a one-click way to add the precision.

The dashboard views use the same functions. Their vendor picker is the existing
`vendors=` filter (one vendor, with `groupBy=gpu`). For Amazon Trainium use
`vendors=AWS` in inference and historical views. The vendor series key remains
`AWS` when `groupBy=vendor`; display its `label`, Amazon. News uses `vendor=aws`.
Playback, shading, faded earlier points, growth
rings and the optional "Memes" easter egg are presentation-only and have no API
parameter.

The Historical model selector lists, per model, the calendar span from its first to
its last benchmark date ("N days", with the count of distinct benchmark dates on
hover) and the hardware vendors that have benchmarked it. Both come from the raw
`/api/v1/availability` rows (all sequences and configurations, display models merged
across their database keys, vendors from the hardware registry).
`/api/v1/views/options` returns the same summary as `models[].history`:
`snapshotDays`, `spanDays` (inclusive, 0 without benchmarks), `firstDate`, `lastDate`
and `vendors`. `history` is null when it could not be read; the other options are
still returned, and that response is not cached.

All paths below are relative to `/api/v1/views/`. The maintained exhaustive
query-key list is in the app's OpenAPI contract. The following groups explain
which API selectors belong together.

| View                            | Selection and calculation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `options`                       | Registries and defaults, plus `models[].history` read from the database. JSON only. Data-dependent run/config choices come from their own views.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `inference`                     | Model, scenario, precisions, date/exact run, GPU/vendor/framework/deployment/spec/power filters; metric, GPU Role (`role`), xmode, xstat, xmetric, percentile, optimal/best/allPoints; API-only equal-service sources/target; roleShare, powerFit, powerBreakdown, headroom and sizing panels; TCO, custom costs/powers, pricing, unofficial runs, comparison dates/endpoints. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `historical`                    | Model, scenario, target, metric, precisions, GPUs/vendors/frameworks/deployment, start/end, TCO and pricing. `extendToDate` labels synthetic extension, defaults to current UTC date. `chart` is `line`, `waterfall` or `frontier`; frontier adds `groupBy` (`gpu`, `vendor` or `config`) and `compare`. `points[].sources` lists the runs behind each measured value. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `calculator`                    | Model/scenario/run/date, precisions/GPUs, percentile, target/mode, token type, owning/renting cost, TCO, power budget, cost cap, hide-above-limit and public unofficial runs. Results link their measured points. JSON or CSV; `table=costCap` exports the cost-cap rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `first-token`                   | Benchmark selection plus 1–8 positive TTFT caps in seconds, minimum interactivity, cost provider and token type. Shared dashboard winner selection. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `cache-reuse`                   | AgentX selection plus exact `config` from returned configurations and `recipe` from data.recipes. Cache-reuse curves retain official versus unofficial evidence. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `profit-estimator`              | AgentX selection, precisions (`precisions=fp4,fp8`, the dashboard Precision control), comparison dates/runs, target, utilization, lab revenue share, list/OpenRouter/custom token prices, own/rent/custom chip costs, TCO, theoretical cache-hit pricing and provisioned/modeled/compare power. USD/chip-hour. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `profit-estimator-per-gigawatt` | Same selectors; USD/GW-year basis and owning-cost default. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `fleet`                         | Model/scenario/precision/GPUs, target/percentile, TCO/token type/cost provider, MW, input/output prices, ramp, cache discount, MTBI, recovery, horizon and metric. Returns each chip's `steps`, and lists the chips and configurations left out. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `evaluation`                    | Model, task, date, precision and GPU selection; public unofficial runs remain separately labeled and independent of the official date cutoff. JSON or CSV. Rows include score range, layout and samples path; see [Evaluation rows](#evaluation-rows).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `reliability`                   | Rolling range, GPU selection and optional `asOf` date for reproducibility. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `powerx-rating`                 | Cross-model Draw vs Rating: scenario (default `agentic-traces`), optional `models`, `date` and `unofficialrun`. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `gpu-specs`                     | Full hardware properties or selected metric ranking; table/radar/bar are renderings of these values. JSON or CSV. `chips` filters by chip key; `radar` holds the normalized radar values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `overview`                      | Models, model/hardware row limits, hardware tier, engine, comparison mode and reference. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `rankings`                      | Ranking kind (model or chip), selected model/scenario and format. Each entry returns the `tier` (tok/s/user) it is ranked at. The default is 125. One of 50, 75, 100, 150, 175 and 200 replaces it only when that tier measures more chips than 125, taking the tier with the most chips and the lowest on a tie. When no tier measures at least two chips, the entry has no rows. Use the exact values in OpenAPI.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `compare`                       | GPU pairs, model/slug, scenario, tier selection and variant. JSON or CSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `operatorx`                     | Op family (gemm, moe, attention), workload or model, device split (`1` = one device, `tp8`, `dp8·ep8`), GPUs, status and zero-based 100-row page. One row per case and GPU with per-GPU FLOPs/bytes, latency, TFLOPS, TB/s, share of roofline, roofline time by limit, FLOP/byte, ridge and peak fractions, and `slice` (also a filter). JSON or CSV. Beta: `view=compare` (peak references, quantile boxes, median/best roofline bars, `baseline` and `groupBy` advantage bars), `view=model` (per-layer op medians) and `view=timeline&run&index` (one result's kernel timeline and kernel times), JSON only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `collectivex`                   | Ordered run selection and suite; EP workload ([Model and strict filters](collectivex.md#select-the-ep-model), defaults to Kimi K3.1 Pro when present, runs= selects no runs / 默认优先选用 Kimi K3.1 Pro，严格应用筛选条件，runs= 表示不选择运行), size/phase/modes/precision/operation/percentile/axis/SKU/backend/series; swap direction/layout/metric/percentile/series.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `submissions`                   | Search, table sort/direction/offset/limit, weekly/cumulative chart, on-change cutoff and NVIDIA/AMD/total lines. Table search does not filter the independent submission-volume chart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `current-inferencex-image`      | Model, scenario, hardware, precision, speculation, node type, framework families, `asOf` for image age/release status, and `includeHistory` for daily age history.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `gpu-metrics`                   | Required run, file/host artifact, GPU indices, metric or correlation axes, statistics sorting, chart mode and interactive downsampling preference. One telemetry source per run; full-record statistics computed on read. Not a serving-window/role-pool projection. Responses are no-store.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ubenchx`                       | Test selector (`test`: `mem-bw`, `sm-l2-distance`, `tpc-skyline`, `core-memory-profiles`, or `all`) plus GPU selector (`all` or one GPU). `mem-bw` returns static device-memory copy bandwidth rows with derived MBU and latency. The Huawei key is `Huawei 950PR` (measured SKU `Ascend950PR_9579`): FP16 rotating-pool graph timings, 360 observations per size, and explicit 1,638.4 GB/s derived-reference qualification in `peakBandwidthSource`. `metadata.protocol`, CANN/torch_npu versions, and absent sizes distinguish them from the GPU protocol. `timeMs` is amortized graph-copy time for these rows; optional row fields retain p10/p90 bandwidth, process medians, slots and working-set bytes. An explicit device filter leaves unavailable tests empty. `sm-l2-distance` returns SM-to-SM L2 latency difference matrix with GPC/die topology and summary statistics. `tpc-skyline` additionally returns `skuConfigurations`, separately from measured NVIDIA `gpus`: nine contributor-supplied Huawei 950PR configurations, not topology measurements. `gpu=all` (default) or `gpu=Huawei 950PR` includes all configurations; `gpu=Ascend 950PR_9579` selects one. Each row preserves core counts, clocks in MHz, memory in GiB, L2 in MiB, virtualisation options, raw DDR Rate values (`unit=null`) and screenshot provenance (`vendorSourceVerified=false`). The same filtered array appears under `tpcSkyline` for `test=all`; absent measurements stay empty. The table has no additional data filters; the profile link and horizontal scrolling are presentation-only. Source metadata remains in the API; the page omits the source footer. `tpc-skyline` returns measured TPCs per GPC (sorted descending) with GPC, TPC, and SM counts, defaulting to every GPU. `core-memory-profiles` returns B200 SXM and Ascend as one collection, defaulting to `gpu=all`; `gpu=B200 SXM` or `gpu=Ascend 950PR_9579` selects either. Each profile has its own page and read under `hardware=blackwell` and `hardware=huawei`: see the two set sections below. B200 retains the SM matrix, GPC/die metadata and statistics, with `unit=clock64 cycles` and its own `colorLimits`. The Ascend result returns all four Ascend 950PR_9579 scalar-controller matrices (Cube/Vector, isolated/concurrent), actual core IDs, color limits shared only across its four panels, per-die-group means and provenance. Values are mean absolute differences between matched-address profiles in raw `SYS_CNT ticks`, not core-to-core latency or calibrated cycles. No grid-wide barrier is used in concurrent launches. Cell hover, pinning and dismissal by outside click or Escape are presentation-only; all matrix cells remain available in the API. The idle instructions and Clear selection buttons are omitted in both locales; this presentation-only change does not alter the API contract. `all` (default) returns every test. Explicit device filters leave unavailable test sections empty. The Y-axis selector on `/ubx/mem-bw` is presentation-only. `hardware=trainium3` selects the Trainium3 microbenchmark set instead (the `/ubx/trainium3/*` pages): `test` then names one of its tests or `all`, and `gpu` is rejected; see "Trainium3 microbenchmark set" below. `hardware=all` is the default, and `params.hardware` reports the resolved value. |
| `video`                         | VideoGenX results: `view=overview` (default; `r_*` selectors and one named-run overlay, as JSON or CSV), `view=scaling`, `view=engines`, `view=repeatability`, `view=detail`, `view=compare` and `view=powerx` (JSON only; detail needs `r_point`, compare needs `r_point` and `r_against`, powerx needs `r_model`), each with the same selectors. No-store.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

### VideoGenX selection and coverage

`/api/v1/views/video` has six results views (plus `view=powerx`, see
[PowerX video scenario](#powerx-video-scenario)), all read with the same `r_*` selectors:
the results overview (`view=overview`, the default, see
[VideoGenX results overview](#videogenx-results-overview)), the Scaling, Engines,
repeatability and deployment detail views (`view=scaling`, `view=engines`,
`view=repeatability`, `view=detail`, see
[VideoGenX Scaling, Engines, repeatability and detail](#videogenx-scaling-engines-repeatability-and-detail))
and the comparison of two deployments (`view=compare`, see
[VideoGenX comparison](#videogenx-comparison)).
Only the overview offers `format=csv`; another view with it returns 400. Legacy stored
sources remain in stored History but cannot enter default charts without a matching
immutable publication receipt. Authorization to publish is separate from benchmark
qualification. Every public video GET path is read-only. Read resolved `params`.
Unknown/repeated query names return 400.

- Allocated GPUs require retained scheduler allocation evidence; native power device counts
  do not prove the reservation. Missing allocation and allocation-normalized metrics stay null.
- Every view reads the same first **five published history pages** as the UI,
  plus the latest source of every deployment older than them, so each deployment's
  newest cell is present. `coverage.pagesRead`, `coverage.nextPage` and
  `coverage.truncated` describe the paged window; this is not all-history or
  date-range coverage. `/vgx`, the overview and that read of older deployments
  share the admission rule stated under `r_model` and `r_workload` below.
  `view=repeatability` alone reads every later page too; its `coverage` still
  describes the first five.
- A History read whose index or approval receipt could not be read returns 502:
  retry instead of treating fewer cells as complete. A failed live read of an
  unstored `unofficialrun` returns its source status instead of an empty overlay.

Example (check deployed OpenAPI availability first; no authentication or write):

```js
const url = new URL('https://inferencex.semianalysis.com/api/v1/views/video');
url.search = new URLSearchParams({
  view: 'overview',
  r_tier: 'r',
  r_deadline: '120',
  r_hidden: 'mi355x',
}).toString();
const response = await fetch(url);
if (!response.ok) throw new Error(`Video view HTTP ${response.status}`);
const data = await response.json();
console.log(
  JSON.stringify({
    params: data.params,
    coverage: data.coverage,
    cells: data.cells,
    deadlineChoices: data.deadlineChoices,
    clipQuality: data.clipQuality,
  }),
);
```

Measured ratios and uncalibrated media similarity do not qualify visual quality,
energy claims or a causal compute/memory bottleneck. Preserve source IDs, seals,
execution/publication times and coverage alongside exported values.

## Interpretation and maintenance

### Required-power overlay rows

With `unofficialrun=`, rows marked `require_power` without valid power are omitted
from the overlay, as ingest omits them from official data.

### GPU telemetry coverage

`/api/v1/views/gpu-metrics` requires a positive safe-integer `runId`. Choose
`artifact` from `artifacts[]`: a plain artifact name, or `<artifact>/<file>` when
one artifact contains several files. `downsample` only sets the renderer hint
`maxInteractivePoints` to 2000 (default) or `null`; rows and statistics stay unsampled.
Live reads explain a missing answer with `error` and `code`: 404 `RUN_NOT_FOUND` (GitHub
has no such run), 404 `NO_TELEMETRY` (no telemetry artifacts, or every archive is expired,
unreadable or without series), 422 `ARTIFACT_TOO_LARGE` (every archive exceeds the live
download limit) and 503 `GITHUB_UNAVAILABLE` (a network error or non-410 HTTP status while
reading the run, its artifact list or an artifact; retry). Do not retry the 404 or 422 answers.

Stored telemetry includes run-wide `coverage`, even when one host is selected:
`complete` means the recorded artifact/file inventory is present, `partial` means
recorded telemetry is missing, and `unknown` means a complete inventory was not
retained. `missingArtifacts` lists entirely missing artifacts and may be empty
when only a file is incomplete. GitHub coverage is `null`
(unassessed). Available stored telemetry remains readable when partial; do not
interpret it as a complete run or combine it with live GitHub samples.

### Evaluation rows

`GET /api/v1/views/evaluation?model=DeepSeek-V4-Pro&benchmark=gsm8k` returns one row per
configuration and concurrency. `score` is the mean of `n` attempts:

- `min` and `max` are the lowest and highest attempt scores. `errorMin` and `errorMax` are the
  ends of the drawn error bar, clamped to 0 and 1, and null when no attempt reports a standard
  error. `stderr` is then 0, so check `errorMin` before calling an error zero.
- `conc`, `engine`, `specMethod`, `chips` and `layout` describe the deployment.
  `layout.prefill` is null for aggregated serving.
- `samplesPath` is the samples endpoint below for `evalResultId`. Both are null for unofficial
  runs. `runUrl` is the first attempt's workflow run and can differ from the run behind
  `evalResultId`.
- MiniMax M4 withholds its layout: `chips` and `layout` are null and labels omit it. Report it
  as withheld, not as missing data.

`availableDates` lists the run dates for the model and precisions. `changelog` lists the
configurations measured on exactly `params.date`, for every benchmark and regardless of `gpus`.
CSV holds the rows only, with the layout as flat columns after `samplesPath`.

`GET /api/v1/views/evaluation` 按配置和并发数各返回一行，`score` 为 `n` 次运行的平均值：

- `min` 和 `max` 为各次运行的最低分和最高分。`errorMin` 和 `errorMax` 为图中误差线的两端，
  限制在 0 至 1 之间；所有运行都没有标准误差时为 null。此时 `stderr` 为 0，不代表误差为零。
- `conc`、`engine`、`specMethod`、`chips` 和 `layout` 描述部署配置。非 PD 分离部署的
  `layout.prefill` 为 null。
- `samplesPath` 为 `evalResultId` 对应的样本接口（见下文），非官方运行的这两项均为 null。
  `runUrl` 为第一次运行的工作流链接，可能与 `evalResultId` 对应的运行不同。
- MiniMax M4 不公开部署布局：`chips` 和 `layout` 为 null，标签中也不含布局信息。引用时应说明
  该信息未公开，而不是数据缺失。

`availableDates` 列出所选模型和精度的运行日期。`changelog` 列出 `params.date` 当天测得的配置，
包含全部基准，不受 `gpus` 影响。CSV 仅包含数据行，布局展开为 `samplesPath` 之后的各列。

### Telemetry behind an inference point

To find the telemetry behind an official `inference` point, take its `id` and `runId`.
Request `/api/v1/gpu-metrics-point/stats?id=<id>` and read `series[].artifact`, then request
`/api/v1/views/gpu-metrics?runId=<runId>&artifact=<artifact>` with that name URL-encoded.
When an artifact holds several files, the view expects `<artifact>/<file>`; an unknown
name returns 400 listing the available ones.

要查找某个官方 `inference` 数据点对应的遥测，先取该点的 `id` 和 `runId`。请求
`/api/v1/gpu-metrics-point/stats?id=<id>` 并读取 `series[].artifact`，再将该名称进行 URL 编码，请求
`/api/v1/views/gpu-metrics?runId=<runId>&artifact=<artifact>`。如果一个产物包含多个文件，视图要求使用
`<artifact>/<file>`；名称未知时返回 400，并列出可用名称。

### Evaluation sample drill-down

The Evaluation page's sample viewer reads stored samples. The published equivalent is
`GET /api/v1/evaluations/{evalResultId}/samples`, where `evalResultId` is the `id` of an
`/api/v1/evaluations` row. Parameters: `filter=all|passed|failed`, `offset` (default 0),
`limit` (1 to 500, default 100) and `docId`, which returns the unfiltered page that holds that
sample and cannot be combined with `offset` or `filter`. Out-of-range or malformed values and
unknown parameters return 400. 404 means the result has no stored samples or no such `docId`.
`total` counts the filtered samples; `passedTotal` and `failedTotal` cover the whole result, and
samples without a verdict are in neither. Page with `nextOffset` until it is `null`. Unofficial
runs whose samples are read from live workflow artifacts are not published.

评估页面的样本查看器读取已存储样本，对应的公开接口为
`GET /api/v1/evaluations/{evalResultId}/samples`，`evalResultId` 即 `/api/v1/evaluations` 数据行的
`id`。参数：`filter=all|passed|failed`、`offset`（默认 0）、`limit`（1 到 500，默认 100）以及
`docId`（返回包含该样本的未过滤页面，不能与 `offset` 或 `filter` 同时使用）。超出范围或格式错误的值以及未知参数返回 400；
404 表示该结果没有已存储的样本或没有该 `docId`。`total` 为过滤后的样本数；`passedTotal` 与
`failedTotal` 统计整条结果，没有判定的样本不计入两者。按 `nextOffset` 翻页直至其为 `null`。
样本来自实时工作流产物的非官方运行不公开。

### Image submission age

`/api/v1/views/current-inferencex-image?includeHistory=true` adds `ageHistory`:
90 daily UTC points ending on `asOf` (today by default), each containing `date`,
`p90AgeDays` and `configurationCount`. `ageSummary` is always returned for the
current filtered image rows. All existing model, scenario, hardware, precision,
speculation, node-type and framework filters apply to both.
The default scenario is `agentic-traces` (Agentic) and the default `nodeType` is
`all`, including non-disaggregated and disaggregated configurations. A model
without Agentic observations falls back to its first available active scenario.

P90 uses nearest rank, one vote per displayed configuration, measured in whole
days since its latest successful image-bearing submission. Reusing the same
image tag in a new submission resets age. This is not the container's build age.
History tracks the same configurations as `ageSummary`: the current filtered
table rows dated on or before `asOf`. Its last point equals `ageSummary`. Each
configuration replays its successful image-bearing submissions up to its
current row's date, carries older observations into the window, appears only
from its first submission, and never uses future observations. Configurations
missing from the current table, such as Agentic speculation or node-type
variants replaced by a newer run of the same curve, are excluded from every
point. Empty days have `p90AgeDays: null`, not zero. The chart's hover and
keyboard inspection are presentation-only and introduce no extra selectors.

Each row's `actualLatest` is the latest vLLM or SGLang release tag for its base
engine (Dynamo, MoRI, llm-d, and `-disagg` variants map to the base engine), or
null. `outdated` is true when the image tag's `X.Y.Z` version is below that
release. A nightly whose commit GitHub resolves is outdated only when that
commit is an ancestor of the release (`behind` in the release's `commits`
map). Other nightlies compare their build date with the release's publish date:
the date in the tag, else the build's earliest submission in the image catalog.
Custom tags and engines without a release stream (TensorRT-LLM, ATOM) are never
flagged.

OperatorX is available in primary navigation without an unlock. Its read-only view
is `/api/v1/views/operatorx`; OperatorX `flops` and `bytes` are useful work per GPU,
so `tflops` compares across device splits; pick one `parallel` split per comparison.
Page share links keep the selection in plain query params: `workload` or `model`,
`parallel`, `metric`, `hardware` (comma-separated GPU keys, same as the view API's
`hardware`), and `baseline` (the advantage reference; pass it to `view=compare`, it does
not change returned rows). The view response's `url` carries `hardware` when narrowed.
Rows also split `roofline_us` into `roofline_compute_us`, `roofline_memory_us` and
`roofline_link_us`, and give `flop_per_byte` (`flops` over `bytes`),
`effective_flop_per_byte` (where the roofline chart places the case; the page's own CSV
names this one `flop_per_byte`), `ridge_fraction` (at least 1 is past the ridge),
`peak_fraction` and `peak_bandwidth_fraction`. They are null when counts or a peak are
unknown. `slice=<key>` keeps one shape swept over size, as Metric vs size draws it: copy the
key exactly from `options.slices` and URL-encode it. `defaults.slice` is the slice the chart
opens on, `defaults.rooflinePrecision` the roofline chart's precision.
Beta while the /opx UI is redesigned: `view=compare` returns the comparison panels
for the same `op`/`workload`/`model`/`parallel`/`hardware` selection. `hardware[]` has
`peakTflops.{bf16,fp8,fp4}`, `memoryBandwidthTBs`, `scaleUpTBs` and the 950PR
`reference` note; `distribution` (selectors `metric`, `matchedOnly`, `normalized`;
defaults tflops, true, false) has p5/p25/p50/p75/p95 boxes; `rooflineSummary`
(`summaryPrecision`, `summaryNormalized`, `summarySharedOnly`, the page share-link keys;
defaults workload precision, true, true) has median/best bars. Both come from the same
functions the page uses, and `caseIndices`/`bestCaseIndex` index the returned `cases`.
GPUs default to those with at least one ok result. Add `baseline=<gpu>` (one of the
returned GPUs) and optionally `groupBy=none|precision|size` for `advantage.bars[]`: the
geometric-mean advantage over the baseline on cases both measured, with `cases` counting
them. Above 1 is better for every metric, latency included; without `baseline`,
`advantage` is null. `view=model` returns the model page: `blocks[]` in layer order with
`nodes`, `edges` and `ops[]`. Its selectors are `model`, `parallel`, `hardware`, `metric`,
`precision`, `bin`, `sweep` and `unfold`, with allowed values in `options`; `op` is
rejected. Defaults: DeepSeek-R1-0528, one device, the precision with the most cases and the
size nearest 128 tokens. `ops[].atSize.values[]` has each GPU's median and `measured`, the
number of cases behind it; `sweep=true` adds every size in `ops[].sweep`. A GPU that shares
no shape with the others at a size has no value there. `unit` is `fraction` for share
metrics. `unfold=all` or a comma list of case-sensitive `options.folds` keys opens fused
ops. `view=timeline&op=<op>&run=<run_id>&index=<result_index>`
(optional `revision`, default the run's current one) returns the case detail's kernel
timeline: `lanes`, `names`, `categories`, `events` as `[name, lane, startUs, durationUs]`,
`kernels`, `ranks`, and `kernelTimes` (time and share per `kernels` entry, as the detail
table shows them); `timeline` is null when no trace was stored, and an unknown run or
replaced result is 404. All three are JSON only and reject the other views' parameters.
Its other `/api/v1/operatorx/*` routes belong to the page and are not part of this
skill's read-only view API. The page-owned
`/api/v1/operatorx/compare?op=gemm&workload=gemm:DeepSeek-V4-Pro` response includes
optional `hardware[].reference` metadata for Ascend 950PR (28 Cube):
`peakTflops.bf16=378`, `peakTflops.fp8=756`, `memoryBandwidthTBs=1.6384`, `memoryBandwidthAssumed=true`,
plus `source` and `qualification`. These are dense Cube-only peaks; FP4 remains null.
Normalized X is arithmetic intensity divided by 230.712890625 FLOP/byte for BF16 or 461.42578125
for FP8; Y is achieved TFLOPS divided by 378 or 756 respectively. FP8 activation
quantization remains inside the measured latency. Peak bandwidth is 1.6384 TB/s (8 HBM stacks × 256 bits × 6.4 Gbps), which Huawei rounds to 1.6 TB/s. Apply these references to the returned measurements; do not substitute
the older matmul sweep for the ingested F.linear results. Missing measurements stay
missing. The 950PR crimson color is presentation-only; the stored key remains `ascend950pr`.
The response also returns workload-resolved `defaults`: `metricVsSizeSlice` prefers
an existing ranked slice with successful positive finite 950PR latency at two or
more distinct positive sizes, falling back to the existing largest slice.
`rooflinePrecision` prefers BF16 with FLOP/byte counts, otherwise the most common
supported precision (null when none); `rooflineNormalized` is true. Missing/error/
unsupported rows do not qualify the preferred slice. Explicit UI selections override
these initial defaults; hardware visibility and measured values are unchanged.
Case `shape` labels append the `parallel` split (` · tp=8 ep=8`) and non-top-k MoE expert
selection (` · hash routing`). Slices drop only the token count (MoE) or M (GEMM), so a
slice never mixes split layouts or router kinds; treat each slice as one operation swept
over size. Router gate bytes use `router.gate.dtype`.

The Median and best throughput panel spans its own row and replaces Distribution per GPU; Metric vs size is last. Precision, Normalized, and Shared cases only controls map to `rooflinePrecision=bf16|fp8|fp4`, `rooflineHardware=<comma-separated keys>`, `rooflineNormalized=true|false`, and `rooflineSharedOnly=true|false` on `/api/v1/operatorx/compare?op=gemm`. Supplying any adds `rooflineSummary`. Defaults: workload precision, all hardware, normalized=true, sharedOnly=true.

By default (shared-only) every bar uses the same cases measured on every selected accelerator and compute-bound on every one (at or above each ridge point; for staged MoE and attention cases and split cases with collectives, compute at least half the roofline time); an empty intersection remains empty (for example, FP8 fp32-scale and ue8m0-scale cases never overlap). With `rooflineSharedOnly=false` each bar uses that hardware's successful positive finite measurements that are compute-bound on it by the same test; case sets and quantization formats can differ, so these are descriptive medians, not matched-shape speedups. Missing references omit only the affected hardware. `cohort` identifies `per-hardware-compute-bound` or `shared-compute-bound`. `matchedCases` counts shared cases before ridge filtering; top-level `caseIndices` is the union of displayed bar indices, and each bar's `caseIndices` and `n` identify its own cohort. Bars also contain median, best, medianTflops, bestTflops, bestCaseIndex and hardware. Normalized values are fractions. Invalid selectors return 400; no selectors leave the original response unchanged. Hover and click are presentation-only.

Case `flops` and `bytes` are per device. A case with `parallel` runs on `tp × dp` devices; its args keep the full unsplit shape and each dp group's batch (MoE counts `tokens × dp` tokens). FLOPs are the node total divided by `tp × dp`. Bytes follow vLLM's sharding: routed-expert weights and activations spread over `tp × dp`; router and shared-expert weights are replicated per dp group and split over `tp`; a tensor-parallel GEMM reads `1/tp` of A and B and writes a full partial C. TFLOPS, bandwidth, utilization, roofline points and median/best bars derive from these. Malformed `parallel` values return null counts. Do not multiply these counts by the device count to compare against a single GPU's peak. MoE weight bytes follow `routing.distribution`: `balanced` touches `min(E, T × k)` experts, `single_hot` expert 0 plus `k − 1` uniform picks, zipf uses Rosén's approximation (within 2%, errs high), and `natural` keeps the uniform-random estimate; malformed zipf values return null counts.

`/api/v1/operatorx/compare?op=moe` without a valid `workload` (including `workload=moe`) resolves to `moe:DeepSeek-V4.1-Flash` when present, otherwise the first listed workload; read the resolved id from the response's `workload` field. GEMM keeps its first listed workload.

The former Distribution per GPU panel’s backward-compatible projection uses the page-owned comparison API's optional
`distributionMetric` (`latency`, `tflops`, `bandwidth`, `computeUtil`, or
`bandwidthUtil`), `distributionNormalized` (`true`/`false`),
`distributionMatchedOnly` (`true`/`false`), and `distributionHardware` (comma-separated
hardware keys). Any of these returns a `distribution` projection with resolved
parameters, per-hardware p5/p25/p50/p75/p95, counts, and `caseIndices` into the
response's source-preserving `measurements` columns. Defaults are `tflops`,
unnormalized, matched only, and all available hardware. Normalized TFLOPS uses
each case's precision-specific peak TFLOPS; normalized bandwidth uses peak TB/s.
The ratios use 1 for 100% and retain values above 1; the chart displays
percentages. Missing
measurements and cases without documented peaks are excluded, and matched cases
are recalculated after normalization. Latency cannot be normalized and resolves
`distributionNormalized` to false, as do metrics already expressed as peak shares.
This is page-owned data, not a published
OpenAPI operation. `op` and `workload` keep the comparison route's usual semantics.

中文：Distribution per GPU 的页面专属接口可通过 `distributionMetric`、
`distributionNormalized`、`distributionMatchedOnly` 和 `distributionHardware`
读取与图表一致的箱线图统计。归一化时，TFLOPS 按对应精度的计算峰值计算，带宽按
TB/s 峰值计算；接口以 1 表示 100%，保留超过 1 的比值，图表显示百分数。缺失测量值或峰值的用例不参与
统计，匹配用例集合按归一化后的有效测量值重算。延迟不支持峰值归一化，返回的
`distributionNormalized` 为 false；已经表示峰值占比的指标也是如此。原始测量列仍保留状态和 run/result 来源。

The explorer's session-list version filter uses the same parser as its other
pages: absent, `all`, invalid, or out-of-range versions mean no version filter.
The Agentic Workload Explorer is also feature-gated and has no published
`/api/v1/views/agentic-workload-explorer` contract. Its
`/api/v1/agentic-workload-explorer/*` routes serve a frozen, anonymized
snapshot to the page and are not part of this skill's read-only view API.
Its shared select/toggle controls retain the same model, client, time-window, and
trace-version query semantics. Shared-D3 chart expansion, zoom/reset, tooltip,
and PNG export are presentation-only controls; they add no API routes or writable
snapshot access.

Use positive safe run IDs written as plain digits (`1e3`, `0x10`, and `+5` are
rejected); run lists such as `unofficialrun` / `unofficialruns` and `runs` take up to eight unique IDs.
Overlay run indices follow the input order after trimming whitespace and removing
duplicates. Preserve those indices when attributing results to a run.
An `unofficialrun` / `unofficialruns` run that cannot be overlaid fails the view with
`error` and `code`: 404 `RUN_NOT_FOUND` (no such run), 410 `ARTIFACTS_EXPIRED`
(GitHub deleted its artifacts), 404 `NO_RESULTS` (finished without results) or
404 `RUN_IN_PROGRESS` (no results uploaded yet).
`runId` selects an exact logical snapshot, not necessarily
newly measured producer rows. Comparison entries accept `YYYY-MM-DD` or
`YYYY-MM-DD~rRUN_ID`; `start` and `end` add the endpoints, not every intervening
day. Date-only comparisons select that day's exact logical snapshot; the primary
`date` selector remains an as-of cutoff. Historical `start`/`end` instead bound
source observations inclusively.
Public unofficial overlays must not be relabeled as official results.

`i_rulers` and `i_hrulers` belong to browser share links for the primary inference
chart; date-comparison rulers are not shared. The `inference` view reads the same curves
with `readAt` and `readBaseline`, described below. Tooltip scrolling and viewport limits
only affect access to existing actions; neither changes API data or calculations.

`readAt` takes up to eight comma-separated positive x values in `xAxis` units and adds
`readings[]`, one entry per x and drawn curve of at least two points: `at`, `curve`, `source`,
`hwKey`, `precision`, `powerRole`, `label`, `date`, `xMin`, `xMax` and `value`. `value` is
interpolated on the line the chart draws through the frontier (or the power envelope), even
when `optimal=false` returns more points, and assumes the chart's default axis scales. It is
`null` outside `xMin` to `xMax`. Describe it as interpolated, not measured.
`readBaseline` requires `readAt`. Pass a `readings[].curve` key, or `hwKey` or
`hwKey|precision` when that names one official curve; anything else returns 400 with the
accepted keys. `ratioToBaseline` divides `value` by the baseline's value at the same x (the
vertical ruler), and `xMaxRatioToBaseline` divides `xMax` by the baseline's (the horizontal ruler).

The homepage (`/` and `/zh`) starts with B200 versus MI355X when both have official
AgentX estimates at 300 tok/s/user at P90. Both actions preserve the selected
speed in `i_speed`, a positive whole number in tok/s/user.

- **All accelerators** opens the ranking. It requires both FP4 and AgentX pins.
  `/infx/inference/deepseek-v41-flash?i_speed=300&i_prec=fp4&i_seq=agentic-traces`
- **Open comparison** adds two distinct accelerator keys.
  `/infx/inference/deepseek-v41-flash?i_accelerators=b200%2Cmi355x&i_speed=300&i_prec=fp4&i_seq=agentic-traces`

Older pair links with `i_accelerators` and `i_speed` work without those pins.
When both pins are present, returning to the ranking removes only `i_accelerators`.
The selected speed and pricing survive reloads. On a direct visit without a
target, changing the speed alone leaves the URL unchanged. On the default official
FP4 AgentX ranking, choosing a pair or opening **Full controls** saves the speed
and workload in the URL if the selection is reproducible. Custom comparisons stay local.

`i_full=1` opens a shared FP4 AgentX ranking or comparison in **Full controls**
with the selected speed marked on the plot. Shared charts may include display
settings such as `i_frameworklabel=0`. Omit these browser-only flags from API
requests and use `readAt` for the speed.

For the equivalent API readings at 300 tok/s/user, use
`/api/v1/views/inference?model=DeepSeek-V4.1-Flash&scenario=agentic-traces&precisions=fp4&percentile=p90&xmode=interactivity&metric=y_tokensPerDollarH&tokenBasis=total&tcoBasis=external&memoryBasis=provisioned&best=true&optimal=true&readAt=300`.

For linked official rankings and comparisons, the browser omits
the defaults `i_metric=y_tokensPerDollarH` and `i_mem=provisioned`. Only ownership
supports `i_mem=by-use`. Rental uses `i_metric=y_tokensPerDollarR` and throughput
uses `i_metric=y_tpPerGpu`. Map `i_metric` to `metric`, `i_mem` to `memoryBasis`
and `i_speed` to `readAt`. If `i_accelerators` is present, use the ordered pair
to select the subject and baseline from the returned rankings.

In the 2026-12-23 snapshot, this `best=true` request returned 15 curves. At 300,
the ranked readings for `b200_dynamo-sglang` (Dec 23) and `mi355x_vllm` (Dec 21)
were 289.5M and 207.7M tok/$ respectively. The same curves reversed order at
`readAt=400` with estimates of 95.89M and 111.9M tok/$. Recheck unpinned results.

The homepage estimates the **Crossover** speed only for one lead change between
adjacent plotted samples or across one tied sample. The samples must have no gaps,
and each accelerator must keep the same winning curve throughout the comparison.
This estimate and the initial zoom for crowded official pairs in **Full controls**
use the loaded curves without additional API requests.

On desktop and phone, eligible AgentX visits to `/infx/inference` without a target
default to 350 tok/s/user when covered. Links with unrelated chart filters open
the full chart. **Full controls** opens chart settings. Match the chart’s `best` and
pass every visible `hwKey` in `gpus` to reproduce a filtered ranking. The official
dashboard keeps vLLM and SGLang separate on the same SKU. An unrestricted `best=false`
API read can return both. Match the date, run, precision, percentile and target speed.

Set `readAt` to the displayed speed in tok/s/user. Ownership uses `tokensPerDollarH`
with the displayed `tcoBasis` and `memoryBasis`. Rental uses `tokensPerDollarR` and
throughput uses `tpPerGpu`. For these metrics on the interactivity axis, group by
`at` and `source`, then sort rows with `systemRank` ascending. Rank 1 is the highest
finite value. Only one curve per accelerator (`hwKey` before the first underscore)
receives a rank. Equal values sort by ascending `hwKey`, `precision` and `date` in
code-unit order. Check preview flags. Compare official results, dates and unofficial
runs in separate groups.

**Chart** and **Table** in **Full controls** share the P90 target. To reproduce
**Nearest measurements** for official results, use the selected pair’s ranked
readings or `systemRank=1` if no pair was selected. Match each reading to
`series[].points` by `hwKey`, `precision` and snapshot date (`curveDate ?? date`).
Keep only `frontier=true` points. Use the exact `x = at` point if present, otherwise
the closest point on each side. Compute the signed speed difference `x − at` in
tok/s/user before rounding. Use `readings[].value` for the curve estimate.

Compare the two accelerators’ best visible readings within one group. Their serving
software may differ. For B200 versus MI355X, repeat the query with the URL-encoded
`curve` of the ranked MI355X reading as `readBaseline`. B200’s `ratioToBaseline − 1`
equals the dashboard’s CSV `change_fraction`. Multiply by 100 for a percentage. Omit
the change for a missing reading or a nonpositive baseline. The accelerator CSV
exports target estimates. `best_per_sku` records the chart filter applied before
ranking. Use the visible hardware keys and selected precisions in the export
notes. `curve_date` identifies the snapshot curve and `measurement_dates` the test
days at or bracketing the target. A comparison also includes the baseline dates.
API CSV exports measured points and cannot include `readAt`.

`currentConfig` keeps one serving configuration in the current series and overlays;
`baselineConfig` does the same for the comparison dates or runs and requires `dates`, or
`start` and `end`. Pass a configuration's exact `key` from `/api/v1/views/overview`,
URL-encoded. A key with no matching rows returns empty series. Models whose deployment
details are withheld return 400 for both, as they do for `serviceCompare` and `powerFit`.

`i_rulers` 与 `i_hrulers` 属于主推理图表的浏览器分享链接，日期对比图的标尺不会被分享。`inference` 视图可用
`readAt` 和 `readBaseline` 读取同样的曲线。

`readAt` 接受最多 8 个以逗号分隔的正数 x 值，单位与 `xAxis` 相同。响应会增加 `readings[]`，每个 x 与每条
至少含两个点的曲线对应一项，字段包括 `at`、`curve`、`source`、`hwKey`、`precision`、`powerRole`、`label`、
`date`、`xMin`、`xMax` 和 `value`。`value` 在图表沿前沿（或功耗包络线）绘制的曲线上插值得出，按图表默认的坐标轴
刻度计算；即使 `optimal=false` 返回了更多数据点，也仍使用这条曲线。超出 `xMin` 至 `xMax` 时为 `null`。
引用时应注明是插值，而非实测值。`readBaseline` 须与 `readAt` 同时使用，可传入 `readings[].curve` 键；
若 `hwKey` 或 `hwKey|precision` 只对应一条官方曲线，也可直接使用，其他值返回 400 并列出可用的键。
`ratioToBaseline` 为同一 x 处 `value` 与基准值之比（垂直标尺），`xMaxRatioToBaseline` 为 `xMax` 与基准曲线
`xMax` 之比（水平标尺）。

当 B200 和 MI355X 在 P90 速度 300 tok/s/user 下都有官方 AgentX 估算值时，首页（`/` 和 `/zh`）
默认对比这两种加速器。「全部加速器」和「查看对比」都沿用所选速度。`i_speed` 为正整数，
单位为 tok/s/user。排名链接须同时指定 `i_prec=fp4` 和 `i_seq=agentic-traces`。对比链接
另用 `i_accelerators` 依次指定对比对象和基准。旧版对比链接只要指定两个不同的加速器键和速度，
仍可省略精度和场景。使用接口复现上例时，请传入 DeepSeek V4.1 Flash、FP4、P90 等参数和
`readAt=300`。

已固定精度和场景时，从对比页返回排名只会移除 `i_accelerators`。重新加载页面后，
仍保留所选速度和计价方式。直接进入未指定速度的排名页时，仅调整速度不会改写网址。
在默认的官方 FP4 AgentX 排名中，选定两款加速器或打开「全部设置」后，若能完整还原测试条件，
页面会将目标速度和工作负载写入网址。自定义配置的对比仅在本地生效。

带 `i_full=1` 的 FP4 AgentX 排名或对比链接会打开「全部设置」，并在图中标出所选速度。
图表分享链接还可能包含 `i_frameworklabel=0` 等显示设置。这些参数仅用于网页，
调用 API 时仍用 `readAt` 指定目标速度。

官方排名和对比链接保留所选指标和内存口径，省略默认值 `i_metric=y_tokensPerDollarH` 和
`i_mem=provisioned`。仅自有成本支持 `i_mem=by-use`。租赁成本使用 `i_metric=y_tokensPerDollarR`，
单芯片吞吐量使用 `i_metric=y_tpPerGpu`。接口中 `i_metric`、`i_mem` 和 `i_speed` 分别对应
`metric`、`memoryBasis` 和 `readAt`。

「每个 SKU 仅显示最佳配置」（`best=true`）按整条实测帕累托前沿支配的面积计分。
每个 SKU 选取得分最高的曲线，并保留符合条件的 TileRT 曲线。随后仅在覆盖所选 P90 速度的
可见曲线中计算 `systemRank`。如需比较所有符合筛选条件的软件配置，明确使用 `best=false` 并注明范围。

在 2026 年 12 月 23 日的快照中，上述 `best=true` 请求返回 15 条曲线。在 300 tok/s/user 时，
`b200_dynamo-sglang`（12 月 23 日）与 `mi355x_vllm`（12 月 21 日）的估算值分别为
289.5M 和 207.7M tok/$。改为 `readAt=400` 后两者排序反转，分别为 95.89M 和 111.9M tok/$。
请重新核对未指定日期的结果。

只有当图中采样点连续、每款加速器始终由同一条曲线给出最高读数，且两者的排名只反转一次时，
首页才会估算「交叉点」的速度。
反转前后的两个采样点须相邻，或中间仅有一个读数持平的采样点。若两款加速器的官方读数挤在图表底部，
打开「全部设置」时图表可能会自动放大。两项功能都沿用已加载的曲线，无需额外调用 API。

在桌面和移动设备上，从符合条件的 AgentX 入口 `/infx/inference` 直接进入且未指定目标速度时，
若有数据覆盖则默认使用 350 tok/s/user。带无关图表筛选参数的链接会打开完整图表。
可在「全部设置」中调整图表。复现筛选后的排名时，请沿用页面的 `best` 设置，
将所有可见的 `hwKey` 传给 `gpus`。官方仪表板不会同时显示同一 SKU 的 vLLM 和 SGLang 曲线。
无其他限制的 `best=false` 请求可同时返回两者。请保持日期、运行、精度、分位数和目标速度一致。

将 `readAt` 设为页面当前速度，单位为 tok/s/user。自有成本使用 `tokensPerDollarH`，
并沿用页面的 `tcoBasis` 与 `memoryBasis`。租赁成本使用 `tokensPerDollarR`，吞吐量使用 `tpPerGpu`。
在交互性横轴上，上述指标按目标速度 `at` 和来源 `source` 分组。每组取带 `systemRank` 的读数，
按名次升序排列。第 1 名对应最高有效读数。每种加速器（`hwKey` 首个下划线前的部分）仅一条曲线入选。
读数相同时，依次按 `hwKey`、`precision`、`date` 的字符编码升序排列。
请核对预览标记，分开查看官方结果、各对比日期和各非官方运行。

「全部设置」中的「图表」和「表格」共用同一个 P90 目标速度。要复现官方结果中的「相邻实测数据」，
请先取所选两款加速器各自的入选读数。未选定对比对象时，取 `systemRank=1` 的读数。
按 `hwKey`、`precision` 和快照日期（`curveDate ?? date`）在 `series[].points` 中找到对应的测量点，
只保留 `frontier=true` 的点。若有 `x = at` 的点，就只取该点，否则取目标速度两侧各自最近的点。
用未舍入的数值计算速度差 `x − at`（tok/s/user），保留正负号。曲线估算值取自 `readings[].value`。

在同一组内比较两种加速器各自可见的最佳读数，允许使用不同的推理软件。对比 B200 与 MI355X 时，
将 MI355X 入选读数的 `curve` 键做 URL 编码后，作为 `readBaseline` 加入同一请求。
B200 的 `ratioToBaseline − 1` 即仪表板 CSV 中的 `change_fraction`，乘 100 后为变化百分比。
任一读数缺失或基准不大于零时不计算变化。加速器 CSV 导出目标速度处的估算值。
`best_per_sku` 表示排名之前是否按 SKU 筛选最佳配置。导出说明列出可见的硬件键和所选精度。
`curve_date` 表示曲线所属的快照日期，`measurement_dates` 表示目标速度处或两侧测量点的实测日期。
对比结果还包含基准曲线和基准测量点的日期。
接口 CSV 导出实测点，不能与 `readAt` 同用。

`currentConfig` 让当前序列与叠加运行只保留一个服务配置；`baselineConfig` 对用于比较的日期或运行应用同样的筛选，
须指定 `dates`，或同时指定 `start` 和 `end`。两者均传入 `/api/v1/views/overview` 中该配置完整的 `key`，并进行
URL 编码。没有匹配数据行时返回空序列。部署细节未公开的模型对这两个参数返回 400，对 `serviceCompare` 和
`powerFit` 也是如此。

For measured-power gauges, `optimal=true` keeps the chart's higher-power outer
envelope. `frontier.direction` describes that boundary; `metric.direction` retains
the optimization direction used by `best=true`. Interpret the envelope as a load
boundary, not evidence that those points are more energy efficient.

The dashboard names its four boundaries GPU Level Measured, GPU Level Provisioned
(TDP), All in Provisioned, and All in Measured. All in Measured combines measured
GPU power with modeled unmeasured components and PUE; do not describe it as measured
wall power. GPU Level Provisioned (TDP) and All in Provisioned publish only J per
output token. Their watts are per-hardware constants (rated TDP, and the registry's
all-in utility power with PUE already included), not API metrics:
`metric=y_gpuProvisionedWatts` and `metric=y_utilityProvisionedWatts` return 400. The
dashboard draws them only as flat reference lines, on the power timeline and on the Power
Draw chart's Rated Power toggle (`i_pcompare=provisioned` over one boundary, `i_pcompare=all`
over all three).
Other metric IDs and API selector values are unchanged. Profit `powerBasis`
still accepts `provisioned`, `modeled`, or `compare`; `powerLabel` is display text.
Expanding assumptions or unavailable-estimate details does not change returned data.

All in Measured watts and energy accept validated `single_turn` and AgentX rows
through the shared chart/API transform, including historical and unofficial rows.
AgentX uses the power model's agentic workload state without independent workload
calibration. Telemetry and topology gates still apply.

For All in Measured, `tableRows` retains every GPU-valid observation in the selected
scope and best-series selection, including axis-clipped and non-frontier points.
Missing system estimates use `y: null`, `status: "unavailable"`, and
`unavailableReason`; `measuredGpuWatts` remains available. CSV exports these rows
with blank missing values. Numeric `series` and `count` are unchanged. Each date
comparison and unofficial overlay has its own `tableRows`; latest does not pool history.

Under the scatter, the chart names the GPU-valid points its IT or Facility series cannot
draw, grouped by the same `unavailableReason` with a point count per chip, in the table's
precision, quick-filter, overlay and GPU Role scope. Under Boundary: All the note names the
missing IT and Facility lines of those points instead. The note is
presentation only: request the IT or All in Measured metric and read `tableRows` for the same
rows and reasons.

NVL72 rows need valid GPU power and take an equal compute-tray share of the InferenceX
`power_model` rack at PUE 1.1. Validated Grace-socket power (Vera on VR200) with complete socket
coverage replaces the modeled Grace CPU and memory; otherwise (including CPU-rail-only
and module readings) the rack's modeled Grace profile is used. Either way each two-GPU
board adds the model's fixed 39.3 W `Other module power`, the module power its GPU and
socket meters miss (median of 12 measured hosts), reported under `other`. A fully measured x86
chassis with validated RAPL package power for every host socket uses it for the host CPUs
(DRAM stays modeled); partially allocated chassis and rows without that telemetry keep the
modeled CPU. Read `powerSource` for
topology, `cpu` (measured or modeled), PUE and the pinned InferenceX `power_model` commit. Model-only updates recalculate retained
valid measurements after deployment; they do not require telemetry backfill. For
GW-year estimates, `modeled` first selects
points with valid system-power inputs, then builds the curve at the requested target.
It does not extrapolate or substitute historical snapshots. `compare` uses the same
valid-curve throughput for both budgets; if no valid curve covers the target, it keeps
the original provisioned estimate. `provisioned` alone retains the original performance
curve. Official, comparison and unofficial scopes are evaluated independently.
`skipped.reason` distinguishes missing CPU power and incompatible power bases;
modeled estimates never substitute provisioned watts.

Prefer equal-service comparisons for article-facing hardware analysis. Use
`xstat=mean` only for fixed-sequence service axes when that statistic is intended:
streaming speed then means **1 / mean TPOT**, not arithmetic mean request speed.
TTFT/E2E use recorded means. Default is median; absent means are not replaced.
AgentX still uses `percentile`; concurrency uses no statistic. Check resolved
`params.xstat` and `xAxis.statistic`, not the requested parameter alone.

Equal-service and matched-concurrency analysis and the power fit (`powerFit`) are API-only.
The PowerX tab keeps the role and power-breakdown panels, but has no service-comparison control,
source selector, target input, matched-concurrency table or power-fit view. Use `serviceCompare`, `serviceBaseline`, `serviceComparator` and
`serviceTarget` as API query parameters; they have no dashboard share-parameter equivalents.

`serviceCompare=true` returns exact opaque `serviceSources` keys, an
`equalServiceCurve`, and an optional `equalServiceComparison` at `serviceTarget`.
Use returned keys verbatim for `serviceBaseline` and `serviceComparator` via
`URLSearchParams`; never substitute bare GPU names. Each `label` is display text
(hardware and date, plus precision, topology or run only where two sources would
otherwise look alike); select and join by `key`, never by label. Omitted keys select the first
two sources; unknown explicit keys stay unavailable. Omitted target means no
selected-target result. Targets are tok/s/user for streaming speed, seconds for
TTFT/E2E. Concurrency is unsupported for equal-service interpolation.

A source groups one logical curve snapshot and configuration. Stitched points retain
their original producer provenance; differing telemetry producer/exporter hashes do not
split the snapshot. Recipe, image and topology remain distinct. Rows without a snapshot
retain their own run, measured date and telemetry producer/exporter hashes in the source key.

The API uses scoped observed points before frontier/best
pruning, with no power-comparison clones. It interpolates raw quantities
linearly only inside each exact source range, then reports signed
`100 × (comparator / baseline − 1)`. Metrics are measured GPU W/GPU,
whole-deployment output tokens/s, and validated GPU J/output token. Negative energy
change means lower comparator energy. Preserve bracket endpoint identities,
`interpolated`, missing reasons and nulls. Never call interpolated points new
measurements or bridge different sources, recipes, topologies or missing endpoints.

`serviceCompare=true` also returns `matchedConcurrency`: the two selected sources
paired at each concurrency either observed. Sides are `observed`, `missing`, or
`ambiguous` (disagreeing duplicates, none chosen); `changePercent` needs both
observed. It is a same-load diagnostic: speeds usually differ, so never present it
as an equal-service result.

`role=all|prefill|decode|split` (default `all`) is the PowerX GPU Role control (`i_role`).
A role other than `all` pins
the metric the page pins and echoes it in `params.metric` with `params.role`: Energy
metrics become GPU-only J per output token (the denominator both pools share; prefill with
an input-token metric keeps J per input token, role-local and never added to decode), Power
draw metrics become average W per GPU or per-pool % of TDP (P75/P90 are fleet-wide
percentiles, IT/facility and rated boundaries describe the whole deployment). Each
disaggregated row is then one point per pool: `series[]` entries carry `powerRole`
(`prefill` or `decode`) and `y` is that pool's value; prefill J per output token is
reconstructed so prefill + decode = measured J per output token. Rows with no pool
telemetry (aggregated serving: every GPU does both) are listed in `roleAggregated`
(`reason: "aggregated"`, also per comparison and overlay), never drawn and never 0. When no
official or unofficial-run row of the selection has pool telemetry, the view returns what
the page draws: the `role=all` response for the requested metric, with `params.role: "all"`. Other
metrics (non-power, Over Time) return 400 with `param: "role"`; Over Time load swings take
`role` on `/api/v1/gpu-metrics-point/stats`. CSV adds a `powerRole` column. Old role-specific
metric keys (`y_measuredPrefill*`, `y_measuredDecode*`) are rewritten onto the role-free metric
plus `role`; an explicit `role` wins.

`role=all|prefill|decode|split`（默认 `all`）即 PowerX 的 GPU 角色控件（`i_role`）。非 `all` 角色会像页面一样固定指标，并在 `params.metric` 与 `params.role` 中回显：能耗指标改为仅 GPU 的每输出 token 焦耳（两个池共用的分母；预填充且按输入 token 计时保留每输入 token 焦耳，仅属本池，不与解码相加），功耗指标改为每 GPU 平均功耗或按池的 TDP 占比（P75/P90 是全集群百分位，IT/数据中心与额定边界描述整个部署）。随后每个分离式数据行按池各成一点：`series[]` 条目带 `powerRole`（`prefill` 或 `decode`），`y` 为该池的数值；预填充每输出 token 焦耳为重建值，预填充 + 解码 = 实测每输出 token 焦耳。没有分池遥测的行（聚合部署：每块 GPU 同时承担两者）列在 `roleAggregated` 中（`reason: "aggregated"`，比较与叠加数据中同样返回），不绘制，也绝不记为 0。所选范围内的官方数据行和非官方运行数据行都没有分池遥测时，视图与页面一致：按请求的指标返回与 `role=all` 相同的响应，`params.role` 为 `"all"`。其他指标（非功耗指标、随时间变化）返回 400，`param: "role"`；随时间变化的负载波动使用 `/api/v1/gpu-metrics-point/stats` 的 `role`。CSV 增加 `powerRole` 列。旧的按角色区分的指标键（`y_measuredPrefill*`、`y_measuredDecode*`）会改写为不带角色的指标键加 `role`；显式 `role` 优先。

`roleShare=true` returns validated disaggregated prefill/decode J/output and their
shares of reconstructed total energy. It converts prefill J/input using the
same-window aggregate J/output-to-J/input ratio; it does not compare unlike token
denominators. Missing roles are omitted. `rolePoints` adds per-observation role
W/GPU, role-local J/input and J/output (different denominators, never add them)
and the output-token reconstruction, with nulls for missing figures.

`powerFit=true` returns `powerFits`: per source, an OLS line of measured mean W/GPU
against output tok/s per allocated GPU, with `P₀`, slope `m` (J/output token), R²,
n, x-range, registry `tdpWatts` and point identities. Fewer than three distinct
rates return `fit: null`, `reason: "too-few-points"`. Call `P₀` an extrapolated
intercept, not idle power, and do not read the line outside its x-range.

`powerBreakdown=true` returns `powerBreakdowns`: per hardware line (`hwKey|precision`,
the chart legend grouping), each point's All in Measured W/GPU split into `gpu`
(measured board power), `measuredCpu` (Grace sockets on NVL72, or RAPL packages on fully
measured x86 chassis, when socket telemetry is valid), and the modeled `cpu` (host sockets), `memory` (host DRAM), `nic` (NIC cards +
system-side optics), `nvswitch` (NVLink switch ASICs and trays), `storage` (NVMe), `other`
(PCIe switches, retimers, shelf controllers, NVL72 board other module power), `fans`, `psuLoss` (AC/DC + DC/DC conversion
loss), `network` (scale-out share) and `facility` (PUE overhead), in that stack order.
`categories` lists the parts with watts on at least one point: an NVL72 line with measured
sockets has no `cpu` or `memory` (the socket figure covers both), an x86 line with RAPL
packages has no `cpu` but keeps `memory` (RAPL excludes DRAM), an AMD line has no
`nvswitch`, a B300 line has no `other`. Each part is the deployment share ÷ allocated GPUs, so the parts sum to
`totalWattsPerGpu`. Each point's `cpuBasis` is `measured` when `measuredCpu` replaces the
modeled CPUs. Only `gpu` and `measuredCpu` are measured; call the rest modeled at the
point's measured GPU power under `modelRevision`.
`tdpWattsPerGpu` and `allInProvisionedWattsPerGpu` are rated references, not Pareto power
metrics. Points are sorted by `interactivity` on `interactivityField`: the chart's
interactivity x-axis (AgentX P90/P75 included), otherwise `median_intvty`. Points without
validated GPU telemetry, a supported system model or positive interactivity are omitted.

`headroom=true` returns `headroom`: the PowerX measured-vs-TDP table. Per hardware line
(`hwKey|precision`), the measured average and P90 GPU W per chip read at 25 / 50 / 100 /
300 tok/s/user (`interactivities`, on `interactivityField`) with the chart's own
interpolation (throughput Pareto front, monotone Steffen spline, no extrapolation), the
P90 share of the registry TDP (`percentTdpP90`) and `headroomPercent = 100 − percentTdpP90`.
A cell outside a line's measured range (`interactivityMin`..`interactivityMax`) is `null`,
never a guess; lines without P90 power, throughput, a registry TDP or two points are omitted.
Each row's `rating` summarizes all of the line's measured points against TDP, with no
interpolation: `points`, the lowest, median and highest average W as a share of TDP
(`minPercent`, `medianPercent`, `maxPercent`) and the highest P90 share (`maxP90Percent`).
PowerX draws it as the Draw vs Rating chart above the headroom table. The chart's
All current models scope reads `GET /api/v1/views/powerx-rating` instead: every published
point with measured GPU power of every current (non-deprecated) model, or `models`, pooled
per GPU type (`gpus[]`, NVIDIA oldest first, then AMD) with the same `rating` fields,
per-model point counts (`models`, also per GPU) and `excludedGpus` (VR200, whose rating
is not settled). `date` reads a snapshot; each `unofficialrun` adds an `overlays` entry
pooled the same way, drawn under its GPU type in the run's color.
These are GPU board figures; TDP does not bound IT or facility power.

`sizing=true` returns `sizing`: GPUs per GW of GPU power when each GPU is budgeted at its
measured P90 draw plus a margin instead of its rating. Per hardware line, P90 W per GPU is
read at `sizingAt` tok/s/user (default 150, on `interactivityField`, same interpolation as
`headroom`, never extrapolated) and `sizingHeadroom` percent (default 10, 0 to 200) is added:
`gpusPerGwAtRating = 1e9 ÷ tdpWatts`, `gpusPerGw = 1e9 ÷ (p90Watts × (1 + headroom))`,
`gainPercent` the difference and `breakEvenHeadroomPercent = (tdpWatts ÷ p90Watts − 1) × 100`.
Each row also carries token throughput for the same budget: `tpPerGpu` (total tok/s per GPU
at `sizingAt`, same interpolation), `tpPerMwAtRating = tpPerGpu × 1e6 ÷ tdpWatts` and
`tpPerMw = tpPerGpu × 1e6 ÷ (p90Watts × (1 + headroom))`, all per MW of GPU power and null
when the line has no throughput there.
Rows are ordered by gain; lines that do not cover `sizingAt` are omitted. PowerX draws it as
the Sizing to measured power panel under the headroom table, with a Show toggle between GPUs
per GW and Tokens per MW (bars ordered by `tpPerMw`, a tick at `tpPerMwAtRating`)
(`i_szat`, `i_szhr`, `i_szgpu`, `i_szmetric=tput` in the share link; overlays are drawn in
their run color). It is an illustrative budget,
not a recommendation to oversubscribe without power capping.

A fifth power basis, `it-modeled` (All in Measured IT, no PUE), sits between the GPU and
the facility meter: the measured GPU plus the modeled CPU, server parts, fans and PSU loss
and the network share of `powerBreakdowns`, without the `facility` part. Its `metric`
values are `y_itModeledWatts` and `y_itModeledJPerOutputToken`; they share the All in
Measured table rules (rows without a model stay with their reason) and the same
coverage. `utility-modeled` = `it-modeled` × PUE at every point. Storage and out-of-rack
network are not modeled.

The PUE is a power model assumption, not a measurement of any site: 1.3 for air-cooled
chassis and 1.1 for liquid-cooled NVL72 racks. An optional `pue` query parameter (finite,
at least 1; otherwise 400 with `param: "pue"`) replaces it for every modeled facility value:
on `inference` (utility-modeled metrics, the `facility` part of `powerBreakdowns` and modeled
idle power), on `profit-estimator-per-gigawatt` with `powerBasis=modeled` or `compare`
(400 with `provisioned`; `powerSource.pue` reports it) and on `video` with `view=powerx`
(400 for other views). Facility values scale linearly with it; GPU-measured, `it-modeled` and
provisioned values do not change. Without `pue` the response is unchanged; with it,
`params.pue` echoes the value. The dashboard has no PUE control.

The PowerX dashboard tab (`/pwx`, `/zh/pwx`) is a presentation of the
`inference` view; `role` (above), `breakdownAt` and `breakdownPoints` (below) are its own selectors. Its Energy per Token, Power Draw, Breakdown and
Over Time tabs select existing `metric` values; the chip comparison and
per-chip drill-down read `powerBreakdowns` (`powerBreakdown=true`). The drill-down's chart
and the comparison bars fold the twelve parts into six hatched layers (`gpu`; `measuredCpu`;
the server parts `cpu` + `memory` + `nic` + `nvswitch` + `storage` + `other`; `fans` +
`psuLoss`; `network`; `facility`), and a parts list beside the chart shows every part of the
compared point; the API keeps the twelve parts. Chips with measured
GPU power but no supported system model are named as not shown, not dropped silently.
On that tab the Boundary control names three boundaries, GPU (`gpu-measured`),
IT (`it-modeled`, no PUE) and Facility (`utility-modeled`), plus All; All
(`i_pcompare=boundaries`) draws those three per chip on the Power Draw or Energy per Token scatter
(GPU only solid, IT dashed, Facility dash-dot), and the legend, tooltips, table
and CSV call them GPU only, IT (no PUE) and Facility; line labels are the inference chart's
label pills, one per chip; the page has no further control layer.
Every power number on the tab carries a GPU, IT or Facility tag, explained in the tag's own
tooltip. The four
views are tabs above the plot; Boundary, Energy Per and Show As, then Statistic and
Provisioned Bound (Off | All-in provisioned, `i_pcompare=provisioned`: GPU Level Measured
solid and All in Provisioned dashed per chip, nothing else) are plain Chart
Config controls, each shown only on the views where it applies. One GPU Role control
(All GPUs · Prefill · Decode · Prefill vs decode, `i_role=all|prefill|decode|split`, API
`role`, see above) applies to every view, under an Advanced section of Chart Config.
Power Draw shown as % of TDP shades each chip's headroom between its P90 draw and 100 % and
adds the headroom table (`headroom=true`) with a CSV download, then the Sizing to measured
power panel (`sizing=true`). On Breakdown the
chip comparison stacks IT plus the facility (PUE) part by default; an Include facility switch
(presentation only, no API selector) turns the PUE part off for IT only; the compared chip's across-load drill-down (stacked bars or
stacked area, `i_pbview`, stacked area by default) is open inline under its bar and follows the Compare At slider (`i_at`, tok/s/user, default 80
clamped into the range the visible chips cover; each chip's row reads its `powerBreakdowns` point
nearest that value on a log scale, and a chip with no point within 1.5× is named as not benchmarked
near it; API `breakdownAt`), and the view
itself is `i_pcompare=breakdown` (no boundary line chart; the boundaries are compared on Power
Draw under Boundary: All). Chip rows keep a fixed order (registry hardware order, unofficial-run
lines after) whatever the slider reads. Clicking a column of the open drill-down pins that chip's
compared point to that column (`i_pbpoint`, `seriesKey:concurrency` pairs joined by commas,
only for pinned chips); the slider does not move and the other chips keep their slider-derived
point, moving the slider drops every pin, and a `×` marker on the row unpins one chip (API
`breakdownPoints`). Over Time adds a Load Swings table per
trace (peak, min, pre-window P5, mean, P5/P95, max 1 s and 5 s change, ramp up/down, volatility;
pre-window P5, `stats.preWindowP5`, is not an idle measurement),
a ×72 per NVL72 Rack switch, and per-point CSV / JSON downloads served by
`/api/v1/gpu-metrics-point/stats` (`format=csv|json`, `scale=gpu|nvl72`,
`role=all|prefill|decode|split`), which computes the same statistics from the same stored
buckets; under a GPU Role each lane is one pool's GPU rows (`devices[].role`). Add `series=1`
(JSON only) to get each entry's `trace`: the per-GPU one-second buckets the Power Timeline
draws (`t` seconds from `startUnixMs`, `gpus`, `devices[].role`, `power` rows in W per GPU
whatever `scale` is, `meanWatts`) and `servingWindow` in unix ms from the power audit. Apart from
`role`, `breakdownAt` and `breakdownPoints`, none of this adds `inference` view selectors.
A share link with `i_pcompare=all` (not offered by the UI) adds both provisioned bounds to those three. Inference Performance offers no power metrics: an `/infx/inference` link with a
measured `metric`, or with a power-tier filter and no `metric`, opens `/pwx` with the same
filters (the latter on the Power Draw scatter, `i_metric=y_measuredAvgPower`, as it used to chart power). Historical Trends keeps its measured power and energy metrics.
Energy Per: Active tokens is `metric=measuredJPerActiveToken`, AgentX and GPU boundary only
(see powerx.md).

Energy Per: Query adds a Per-Query Statistic control under Advanced (Mean by default | Median |
P90) and keeps the Boundary control; the Provisioned Bound toggle does not apply to queries.

- GPU is `measuredWhPerSuccessfulQuery`, `measuredMedianWhPerSuccessfulQuery` or
  `measuredP90WhPerSuccessfulQuery`; IT (`itModeled…WhPerSuccessfulQuery`) and Facility
  (`utilityModeled…WhPerSuccessfulQuery`) are the GPU value × modeled W ÷ measured GPU W, as for
  tokens.
- Median and P90 read the stored per-request split by active tokens (see powerx.md). Each such
  point carries `queryWeightSource` (`per_request` Measured; `uniform_share` or `total_tokens`
  Assumed) and `metrics.queryRequestCount`; a mean point carries neither.
- Points the mean returns with the same API parameters (after `optimal` and `best`) that have no
  split are left out of the median and P90 and counted in `queryEnergyOmitted`.
- Historical Trends does not offer the median or P90, and the `historical` view returns 400 for
  them.

`breakdownAt=<tok/s/user>` returns the chip comparison as `breakdownComparison`. Each `rows[]`
entry is a measured point, never an interpolation: the one nearest `at` on a log scale, within
`maxRatio` (1.5). It has `key`, `concurrency`, `interactivity`, `wattsPerGpu` by part,
`totalWattsPerGpu`, `itWattsPerGpu` (without the facility part), `pue`, `cpuBasis`,
`chassisBasis` and the source `point`. Compare the rows' `interactivity` values before
quoting a difference, since they can differ from `at` and from each other. Chips with no point
in range are listed in `outOfRange[]` with their measured interactivity range. The API has no
default target: the slider's 80 tok/s/user applies only on the page.
`breakdownPoints=<key>:<concurrency>,...` pins rows to a load and requires `breakdownAt`. Take
`key` from `rows[].key` (`hwKey|precision`, plus `|run<N>` on an overlay). A row uses the
nearest point and reports `pinned: false` when its pin has no point at that concurrency.

PowerX 仪表板标签页（`/pwx`、`/zh/pwx`）是 `inference` 视图的另一种呈现，除 `role`（见上文）、`breakdownAt` 和 `breakdownPoints`（见下文）外不新增选择项；
芯片对比与单芯片下钻读取 `powerBreakdowns`；下钻图与对比横条把十二个部件合并为六层带斜线填充的分层（`gpu`；`measuredCpu`；服务器部件 `cpu` + `memory` + `nic` + `nvswitch` + `storage` + `other`；`fans` + `psuLoss`；`network`；`facility`），图旁的部件列表逐项列出对比点的各部件，API 仍返回十二个部件。没有受支持系统功耗模型的芯片会标注为未显示。
“功耗边界”控件列出三个边界：GPU（`gpu-measured`）、IT（`it-modeled`，不含 PUE）与数据中心（`utility-modeled`），外加“全部”；“全部”（`i_pcompare=boundaries`）在“功耗”或“每 Token 能耗”散点图上按芯片绘制这三条（仅 GPU 实线、IT 虚线、数据中心点划线），图例、提示框、表格与 CSV 也沿用这一叫法；曲线标签沿用推理图表的标签样式，每个芯片一个；页面不再有第二层控件。页面上每个功耗数值都带有 GPU / IT / 数据中心标签，含义见标签自身的提示框。四个视图为图表上方的标签页；“功耗边界”“能耗计量”与“显示为”，以及“统计量”和“预配上限”（关闭 | 整体预配，`i_pcompare=provisioned`：每芯片仅绘制 GPU 实测功耗实线与整体预配功耗虚线两条线）都是图表配置中的普通控件，仅在适用的视图上显示。一个 GPU 角色控件（全部 GPU · 预填充 · 解码 · 预填充 vs 解码，`i_role=all|prefill|decode|split`，API 参数 `role`，见上文）作用于所有视图，位于图表配置的“高级”区域。“功耗”视图按 TDP 占比显示时，会在各芯片 P90 功耗与 100% 之间填充余量，并附带“功耗 vs 额定值”图（每条曲线全部实测点的平均功耗占 TDP 的最低、中位与最高值，以及最高 P90，即 `headroom.rows[].rating`；“所有当前模型”范围改读 `GET /api/v1/views/powerx-rating`：将所有当前（非弃用）模型或 `models` 指定模型的全部实测点按 GPU 类型汇总，先 NVIDIA 后 AMD，字段同为 `rating`，并给出各模型点数与 `excludedGpus`（额定值未定的 VR200）；`date` 读取快照，每个 `unofficialrun` 会按同样方式汇总为一条 `overlays`，以该运行的颜色绘于对应 GPU 类型下方）、余量表（`headroom=true`）与 CSV 下载，以及其下的“按实测功耗规划”面板（`sizing=true`，参数 `sizingAt` 默认 150 tok/s/user、`sizingHeadroom` 默认 10%：按每 GPU 实测 P90 功耗加余量规划时每 GW GPU 功耗可容纳的 GPU 数 `gpusPerGw = 1e9 ÷ (p90Watts × (1 + 余量))`，对比按额定值的 `gpusPerGwAtRating = 1e9 ÷ tdpWatts`，给出 `gainPercent` 与盈亏平衡余量 `breakEvenHeadroomPercent`；每行另含同一预算下的 token 吞吐量：`tpPerGpu`（sizingAt 处每 GPU 总 tok/s，插值方式相同）、`tpPerMwAtRating = tpPerGpu × 1e6 ÷ tdpWatts` 与 `tpPerMw = tpPerGpu × 1e6 ÷ (p90Watts × (1 + 余量))`，均按每兆瓦 GPU 功耗计，无吞吐量数据时为 null；面板的“显示”开关可在“每 GW GPU 数”与“每 MW token 数”之间切换（横条按 `tpPerMw` 排序，刻度线标出 `tpPerMwAtRating`）；未覆盖 sizingAt 的曲线省略；分享链接参数 `i_szat`、`i_szhr`、`i_szgpu`、`i_szmetric=tput`，非官方运行以其颜色绘制；仅为示意，不构成在无功率封顶时超额配置的建议）。“功耗构成”中芯片对比默认堆叠 IT 部分与数据中心开销（PUE）部分；关闭“计入数据中心开销”开关（仅为展示，不新增 API 选择项）后只显示 IT 部分；所对比芯片的“随负载变化”下钻图（堆叠柱状图或堆叠面积图，`i_pbview`）默认即在其横条下方内联展开，并随“对比点”滑块切换芯片（`i_at`，单位 tok/s/user，默认 80，并限制在可见芯片共同覆盖的范围内；每个芯片的行取其 `powerBreakdowns` 中按对数距离最接近该值的数据点，1.5 倍以内没有数据点的芯片会标注为未在该交互性附近测试；对应 API 参数 `breakdownAt`），该视图本身为 `i_pcompare=breakdown`（不再有功耗边界曲线图；边界对比位于“功耗”视图的“功耗边界：全部”）。芯片行的顺序固定（按硬件注册表顺序，非官方运行的曲线排在其后），不随滑块变化。点击已展开下钻图中的某一列，会把该芯片的对比点固定在该列（`i_pbpoint`，以逗号分隔的 `seriesKey:concurrency`，仅包含已固定的芯片）；滑块不会移动，其他芯片仍按滑块取点，移动滑块会清除所有固定点，行上的 `×` 标记可单独取消该芯片的固定（对应 API 参数 `breakdownPoints`）。“随时间变化”新增每条曲线的负载波动表（峰值、最小值、窗口前 P5、均值、P5/P95、最大 1 秒与 5 秒变化、上升/下降速率、波动率；窗口前 P5 即 `stats.preWindowP5`，并非空闲功耗测量）、“×72（每 NVL72 机架）”开关，以及由 `/api/v1/gpu-metrics-point/stats`（`format=csv|json`、`scale=gpu|nvl72`、`role=all|prefill|decode|split`）提供的逐点 CSV / JSON 下载，该接口用同一函数基于同一已存数据桶计算统计；选择 GPU 角色时每条通道只取该池的 GPU 行（`devices[].role`）。加上 `series=1`（仅 JSON）可获得每条记录的 `trace`：功耗时间线绘制的每 GPU 一秒数据桶（`t` 为距 `startUnixMs` 的秒数、`gpus`、`devices[].role`、无论 `scale` 为何均为每 GPU 瓦数的 `power` 行、`meanWatts`），以及来自功耗审计、以 unix 毫秒表示的 `servingWindow`。除 `role`、`breakdownAt` 和 `breakdownPoints` 外，这些都不新增 `inference` 视图的选择项。分享链接带 `i_pcompare=all`（界面不提供）时，会在这三个边界之上加入两个额定边界。
`breakdownAt=<tok/s/user>` 以 `breakdownComparison` 返回芯片对比。`rows[]` 中每一项都是实测数据点，不做插值：取按对数距离最接近 `at` 且在 `maxRatio`（1.5 倍）以内的点，给出 `key`、`concurrency`、`interactivity`、按部件列出的 `wattsPerGpu`、`totalWattsPerGpu`、`itWattsPerGpu`（不含数据中心开销部分）、`pue`、`cpuBasis`、`chassisBasis` 以及来源 `point`。各行的 `interactivity` 可能与 `at` 不同，彼此也可能不同，引用差异前请先核对。范围内没有数据点的芯片列入 `outOfRange[]`，并给出其实测交互性范围。API 不设默认目标值，滑块默认的 80 tok/s/user 仅用于页面。`breakdownPoints=<key>:<并发数>,...` 将某一行固定在指定负载，须与 `breakdownAt` 同时使用；`key` 取自 `rows[].key`（即 `hwKey|precision`，叠加运行另加 `|run<N>`）。若该并发数没有数据点，该行改用最接近的点，并返回 `pinned: false`。
PUE 是功耗模型的假设值，并非任何站点的实测值：风冷机箱 1.3，液冷 NVL72 机架 1.1。可选查询参数 `pue`（须为有限值且不小于 1，否则返回 400，`param: "pue"`）会替换所有建模数据中心功耗值所用的 PUE：`inference` 中的 utility-modeled 指标、`powerBreakdowns` 的 `facility` 部分与建模空闲功耗；`profit-estimator-per-gigawatt` 中 `powerBasis=modeled` 或 `compare` 时的预算（`provisioned` 时返回 400，`powerSource.pue` 报告该值）；以及 `video` 的 `view=powerx`（其他视图返回 400）。数据中心功耗值随之线性缩放；GPU 实测、`it-modeled` 与预配功耗值不变。不带 `pue` 时响应不变；带上时 `params.pue` 回显该值。仪表板不提供 PUE 控件。
Inference Performance 不再提供功耗指标：带实测 `metric`，或带功耗等级筛选但未指定 `metric` 的 `/infx/inference` 链接会以相同筛选条件打开 `/pwx`（后者落在“功耗”散点图上，即 `i_metric=y_measuredAvgPower`，与其原先绘制功耗的行为一致）。Historical Trends 仍保留实测功耗与能耗指标。
“能耗计量：未缓存 Token”即 `metric=measuredJPerActiveToken`，仅 AgentX 与 GPU 边界（见 powerx.md）。

“能耗计量：每次查询”新增“统计量”控件（均值 | 中位数 | P90），并保留“功耗边界”控件；“预配上限”开关不适用于请求口径。

- GPU 为 `measuredWhPerSuccessfulQuery`、`measuredMedianWhPerSuccessfulQuery` 或 `measuredP90WhPerSuccessfulQuery`；IT（`itModeled…WhPerSuccessfulQuery`）与数据中心（`utilityModeled…WhPerSuccessfulQuery`）与 token 口径相同，均为 GPU 值 × 建模功耗 ÷ 实测 GPU 功耗。
- 中位数与 P90 取自已存的按活跃 token 拆分的每请求能耗（见 powerx.md）。这类数据点给出 `queryWeightSource`（`per_request` 为实测；`uniform_share` 或 `total_tokens` 为假设）与 `metrics.queryRequestCount`；均值数据点两者都不给出。
- 在其他 API 参数相同时，均值会返回（已按 `optimal` 与 `best` 筛选）但没有拆分结果的数据点，不出现在中位数与 P90 中，并计入 `queryEnergyOmitted`。
- Historical Trends 不提供中位数与 P90，`historical` 视图对它们返回 400。

These analytical results (`serviceCompare`, `roleShare`, `powerFit`, `powerBreakdown`, `breakdownAt`, `headroom`, `sizing`) and `readAt` require JSON; enabling any with CSV returns 400. CSV exports plotted points except for All in Measured and its IT boundary, which export `tableRows`.

同等服务对比与同并发诊断仅通过 API 提供，查询参数为 `serviceCompare`、`serviceBaseline`、
`serviceComparator` 和 `serviceTarget`；仪表板没有对应的服务对比控件、来源选择、目标值输入、
同并发表格或分享参数。功耗拟合（`powerFit`）同样仅通过 API 提供；PowerX 标签页保留角色分析与系统功耗构成面板，分别对应 `roleShare`
和 `powerBreakdown`。功耗构成中只有 `gpu` 与 `measuredCpu` 为实测值，其余部分（`cpu`、`memory`、
`nic`、`nvswitch`、`storage`、`other`、`fans`、`psuLoss`、`network`、`facility`）为
按该点实测 GPU 功耗建模的结果，各部分之和等于 All in Measured W/GPU。各点按 `interactivityField` 上的
`interactivity` 排序：图表 x 轴为交互性时（含 AgentX P90/P75）沿用该轴，否则使用 `median_intvty`。来源标识、插值规则、缺失原因和仅 JSON 的响应约束以上文说明为准。

Concurrency is not an `xmode`: GPU count varies across configurations, so
concurrency alone is not comparable between them. Each point still reports its
`concurrency`. Filter `topologies` with one or more exact `point.topologyKey`
values from a first response, or from its `availableTopologies` list (encode with
`URLSearchParams`). A key missing from `availableTopologies` returns 400 with
that list as `allowed`. This selects the same GPU count,
parallelism, role-pool split and offload mode across hardware without removing
loads. Unknown metadata stays unknown, not equivalent to an explicit setting.
Keep hardware, precision, recipe, run/date and software provenance separate;
matching topology alone does not establish a controlled hardware comparison.
Missing concurrency points must remain absent, not interpolated or extrapolated.

Fleet lifecycle defaults (ramp, cached-input percent, MTBI, recovery) follow the
dashboard's lifecycle panel; read the current values from `/api/v1/views/options`
rather than hard-coding them.

`costh` means owning and `costr` means renting; there is no `costn` provider.
Custom chip costs are USD/chip-hour, token prices USD/million tokens,
interactivity tok/s/user, and video costs USD/deployment-hour. Preserve the
response's resolved TCO, utilization, license share, topology and power basis.
Modeled and provisioned power are distinct. Missing measured evidence is not zero.
GPU chart projections omit missing metric readings; measured zero remains zero.
The selected file/host series' full-record statistics include startup and warmup
and cover all chips regardless of visibility or chart downsampling. Stats rows carry
no `metric` field; `params.metric` identifies the selected metric. For stored runs they
are computed from the stored samples on each read; a series whose stored samples are
incomplete returns no statistics. Keep these sample-weighted statistics separate from
serving-window power and J/token. The view reads each run from one source: its stored
series once the run is ingested, otherwise its artifacts. It preserves upstream 503
failures. Treat an error as unavailable evidence, not an empty dataset.

Zoom, axis scale, theme, labels, report expansion, media playback and download
buttons are presentation state, not new datasets. Feedback, local uploads and
administrative mutations are not public read projections. AgentX drilldowns use
existing availability, aggregates, histograms, request timelines, logs and server
metrics operations.

Run-specific recognition labels do not rename API framework keys. Runs
`35879254139` and `37181045340` display `UMBP MoRI SGLang` through October 9, 2026 in
America/New_York (`2026-10-10T04:00:00Z` exclusive); subsequent label resolution
returns `MoRI SGLang`. An already-open memoized chart may need a refresh.
Keep using `mori-sglang` for API selectors and raw CSV output throughout.
This display-only exception changes no API data or OpenAPI contract.

`MoRI vLLM` is the display label for `vllm-disagg` in charts and read-only
views. Keep using `vllm-disagg` as the raw framework key and
`mi355x_vllm-disagg` as its MI355X hardware selector; the label does not rename
stored data or API selectors.

`TokenSpeed` uses the canonical framework key and family `tokenspeed`. Select it
with `frameworks=tokenspeed` in inference and historical views; dashboard engine
filters and embeds use the same family. `/api/v1/views/options` lists its label
and family. Official runs and unofficial overlays share this classification.
Trace server metrics support TokenSpeed device KV utilization (a 0–1 fraction),
running/waiting request counts, prompt and generation token throughput, and
prefix-cache hits. Hit rates and prompt-token sources divide device (HBM) and
host (CPU offload) hits by the prompt tokens of admitted requests and skip the
decode endpoints of a disaggregated deployment. `hostKvCacheUsage` is the
occupied fraction (0–1) of the Host cache blocks, evictable cached prefixes
included. Any series whose metrics the run did not export stays empty.

For every new or changed non-sensitive public-facing data view, implement or
update its read-only API in the same PR. Reuse the UI's pure transforms, test
selector effects and source semantics, and update OpenAPI, the route catalog,
coverage inventory and this existing npm package. Hidden navigation and feature
flags do not make public data sensitive.

### Calculator, fleet and history provenance

- **Calculator.** Each `hardware[]` row and each `nearest.below`/`nearest.above` point
  has `date`, `runId`, `runUrl`, `parallelism`, `disagg` and
  `theoreticalCacheHitRate`; nearest points also have `precision`. On the row, the
  source fields describe the first of the nearest measured points, as the dashboard
  tooltip does, so read `nearest` for both sides of an interpolated value.
  `interactivityRange` gives the `min` and `max` of the dashboard target slider before
  the `gpus` filter, or null without measurements.
- **Cost cap.** `costCap[]` rows have `source` and `precision`. `table=costCap` exports
  them as CSV and needs both `format=csv` and `costcap`; any other combination returns 400. The default is `table=hardware`.
- **Fleet.** `series[].steps[]` is each chip's measured best-so-far staircase, oldest
  first, with date, configuration, tok/s/MW, factor over the first step and run URLs.
  `configNow` and `tpPerMw` describe the newest step. `unmeasured[]` lists
  configurations that never reach the target, with the nearest measured
  interactivity. `unplottable[]` lists chips that cannot be sized, and `unpriced[]`
  lists chips whose newest step lacks the cached input share. All follow `gpus` and
  are JSON only.
- **Fleet break-even.** With `price` and `oprice` both above 0, every break-even uses
  `oprice / price` as the output:input ratio. Otherwise it uses 4.
  `assumptions.outputPriceMultiple` returns the ratio used.
- **Historical.** `points[].sources` lists the run behind each measured point, with its
  date, ID and URL. It is empty on synthetic points, which repeat the last measured
  value. The trend CSV ends with a JSON-encoded `runUrls` column.

MiniMax M4's layout is not published: `parallelism` and `disagg` are null in these
views and empty in CSV. Do not infer them from other fields.

中文：

- 计算器：`hardware[]` 的每行以及 `nearest.below`、`nearest.above` 均返回 `date`、`runId`、
  `runUrl`、`parallelism`、`disagg` 和 `theoreticalCacheHitRate`，`nearest` 另有
  `precision`。行内的来源字段对应最近实测点中的第一个，与仪表板提示框一致；插值结果
  两侧的来源请查看 `nearest`。`interactivityRange` 为目标滑块的取值范围，不受 `gpus`
  筛选影响，没有实测数据时为 null。
- 成本上限：`costCap[]` 增加 `source` 和 `precision`。`table=costCap` 以 CSV 导出这些行，
  须同时传入 `format=csv` 和 `costcap`，否则返回 400。默认值为 `table=hardware`。
- Fleet：`series[].steps[]` 按时间顺序列出每种芯片历次刷新最佳成绩的实测结果，包含日期、
  配置、tok/s/MW、相对首个结果的倍数和 run URL。`configNow` 和 `tpPerMw` 对应最新一步。
  `unmeasured[]` 列出从未达到目标的配置及最接近的实测交互性，`unplottable[]` 列出无法
  估算规模的芯片，`unpriced[]` 列出最新结果缺少输入缓存占比的芯片。这些字段均随 `gpus`
  筛选，仅在 JSON 中返回。
- Fleet 盈亏平衡价：`price` 和 `oprice` 均大于 0 时，按 `oprice / price` 计算，否则输出与
  输入价格比取 4。实际比值见 `assumptions.outputPriceMultiple`。
- 历史趋势：`points[].sources` 列出每个实测点的来源 run。补齐点沿用上一个实测值，来源为空。
  趋势 CSV 的最后一列 `runUrls` 为 JSON 编码的数组。
- 模型历史：`options` 视图的 `models[].history` 返回基准测试天数、时间跨度、首末日期和硬件
  厂商；无法读取时为 null，该响应不缓存。
- MiniMax M4 未公布部署方式，`parallelism` 和 `disagg` 在 JSON 中为 null，在 CSV 中留空。

### CSV for the calculator extension views

`format=csv` works on `first-token`, `cache-reuse`, `profit-estimator` and
`profit-estimator-per-gigawatt`. A selection without rows still returns the header.

- `first-token`: one row per cap and series. The winner columns are empty when no
  configuration qualifies.
- `cache-reuse`: one row per bar. `hbm` or `host` is empty when the engine did not
  report that tier, and `host` is also empty when `combined` is true, because one rate
  covers both tiers. JSON returns null in `share.hbm` and `share.host` for the same
  cases. A measured zero stays 0.
- Both profit views: one row per priced configuration. `source` is `official`,
  `overlay` or `comparison`, and `comparison` holds the requested date entry. Skipped
  configurations and their reasons are in JSON only.

中文：上述四个视图支持 `format=csv`，没有数据行时仍返回表头。`first-token` 按每个首 token
上限与序列的组合输出一行，没有配置达标时相关列为空。`cache-reuse` 每个柱形一行；
引擎未上报的缓存层级留空，`combined` 为 true 时
`host` 也留空；JSON 中对应的 `share.hbm`、`share.host` 为 null。实测为 0 时仍返回 0。两个利润
视图每个可估算的配置一行，`source` 区分 `official`、`overlay` 和 `comparison`；被跳过的配置及
原因仅在 JSON 中返回。

### Cache-reuse recipe selection

Pass a returned `data.recipes[].key` as `recipe`; `params.recipe` identifies the resolved selection. Missing or stale keys use the dashboard default. Each run uses the selected recipe if available, otherwise its own best-covered recipe. Inspect each bar's source row for its recipe identity. Without official rows, choices come from matching overlay runs.

MiniMax M4 uses the single recipe label `—`, because its deployment is not published.
Do not read it as offload being off.

中文：MiniMax M4 未公布部署方式，recipe 统一显示为 `—`，不代表未启用 offload。

### Overview defaults

`/overview`, `/zh/overview`, and `GET /api/v1/views/overview` default to
`tier=100` (100 tok/s/user) and `compare=30d` (versus one month ago).
Explicit `compare=hardware` selects the hardware-reference comparison;
explicit tiers such as `tier=50` remain supported. Engine, model, and row
scope controls are unchanged. Share links omit the default tier and comparison.
The API returns the resolved selections in `params` and the actual baseline
window in `historicalWindow`. Each configuration's `key` is accepted by `currentConfig`
and `baselineConfig` on the `inference` view, to open its full curve.

中文：`/overview`、`/zh/overview` 和 `GET /api/v1/views/overview`
默认使用 `tier=100`（100 tok/s/user）和 `compare=30d`（对比一个月前）。
显式传入 `compare=hardware` 可切换为硬件参照对比；`tier=50` 等其他档位仍然可用。
引擎、模型和行范围控件保持不变。分享链接省略默认档位和对比模式；
API 在 `params` 中返回实际采用的参数，并在 `historicalWindow` 中返回基线窗口。
各配置的 `key` 可传给 `inference` 视图的 `currentConfig` 与 `baselineConfig`，用于读取其完整曲线。

### Overview prices, evidence and withheld fields

Each row carries `apiPrice`, the official API price blended with that scenario's
token mix. `status` is `priced` or `unavailable`; `reason` says why a price is
missing. `tokenMixShares` and `priceTiers` hold the inputs of the blend, and
`provider`, `sourceUrl` and `asOf` its origin. Each cell's `apiRatio` is the API
price divided by the hardware cost: above 1, the hardware is cheaper. It is null
when either side is missing.

`evidenceDate` and `evidenceTopologies` describe the runs behind a cell. For a
model whose deployment is withheld, `evidenceTopologies`, `config.key`,
`history.baselineConfigKey`, `config.disagg` and `config.multinode` are null.
Null there means withheld, not false. Config keys are opaque: compare them, do
not parse them.

中文：每行的 `apiPrice` 是官方 API 价格按该场景 token 构成加权后的结果。
`status` 为 `priced` 或 `unavailable`，缺少价格时由 `reason` 说明原因。
`tokenMixShares` 与 `priceTiers` 给出加权所用的数据，`provider`、`sourceUrl` 和
`asOf` 说明价格来源。单元格的 `apiRatio` 等于 API 价格除以硬件成本，
大于 1 表示自行部署硬件更便宜；任一方缺失时为 null。

`evidenceDate` 和 `evidenceTopologies` 描述单元格所依据的运行。部署信息不公开的模型，
其 `evidenceTopologies`、`config.key`、`history.baselineConfigKey`、`config.disagg`
和 `config.multinode` 均为 null，表示不公开，而不是 false。
配置标识符只能用于比对，不要解析其内容。

### Rankings values

Every ranked row returns both `throughputPerGpu` and `costPerMtok`; `value` and
`unit` repeat the one the ranking is ordered by. A chip with no published rate has
a null cost and is left out of `cheapest-gpu`. `unranked` lists the labels of chips
that have data but none at the entry's `tier`, as the page notes below the table. `disagg` is
null for a model whose deployment is withheld.

中文：每行同时返回 `throughputPerGpu` 和 `costPerMtok`，`value` 与 `unit`
重复当前榜单排序所用的那一项。没有公开价格的芯片成本为 null，不参与 `cheapest-gpu` 排名。
`unranked` 列出有数据、但在该条目 `tier` 上没有数据的芯片名称，与页面表格下方的说明一致。
部署信息不公开的模型，其 `disagg` 为 null。

### Compare selection

`GET /api/v1/views/compare` serves `/compare`, `/compare-per-dollar`,
`/compare-precision` and `/compare-spec-decode`. With no selector it returns
`available`, every comparison with data and its slug. Otherwise pass the page's
`slug`, or name the sides:

- Two GPUs: `model=<slug>&gpus=<a>,<b>`. Add `precisions=<list>` to restrict the
  runs. `precision` is null in the response when more than one applies.
- Two precisions on one GPU: `model=<slug>&gpu=<gpu>&precisions=<a>,<b>`.
- Speculative decoding on and off: `model=<slug>&gpu=<gpu>&precision=<p>&specMethod=<method>`.

`date` reads the comparison as of a past day. `variant=per-dollar` compares cost
instead of throughput and matches `/compare-per-dollar`. `comparison` describes the
two sides, and `winner` names one by its id: a GPU key, a precision, or a
speculative decoding method (`none` when off).

A chip with no published rate returns null `costPerMtok`, `costPerMtokInput` and
`costPerMtokOutput`. With `variant=per-dollar`, a tier where both chips have runs
but either lacks a rate has null `winner` and `deltaPct`. An unpriced chip that is
alone at a tier does not win it. Do not read a null cost as free.

中文：`GET /api/v1/views/compare` 对应 `/compare`、`/compare-per-dollar`、
`/compare-precision` 和 `/compare-spec-decode` 四类页面。不带选择参数时返回
`available`，即所有有数据的对比及其 slug。查询单个对比时，可传入页面的 `slug`，
也可以直接指定双方：

- 两款 GPU：`model=<slug>&gpus=<a>,<b>`，可加 `precisions=<list>` 限定精度；
  实际采用多种精度时，响应中的 `precision` 为 null。
- 同一 GPU 的两种精度：`model=<slug>&gpu=<gpu>&precisions=<a>,<b>`。
- 投机解码开启与关闭：`model=<slug>&gpu=<gpu>&precision=<p>&specMethod=<method>`。

`date` 返回截至过去某一天的对比。`variant=per-dollar` 改为比较成本，
对应 `/compare-per-dollar`。`comparison` 描述对比双方，`winner` 以 id 标明胜者：
GPU 键、精度或投机解码方法（关闭时为 `none`）。

没有公开价格的芯片，其 `costPerMtok`、`costPerMtokInput` 和 `costPerMtokOutput`
均为 null。使用 `variant=per-dollar` 时，若双方在某一档位都有结果，但任一方没有价格，
则 `winner` 和 `deltaPct` 为 null；没有价格的芯片即使独占某一档位，也不算胜出。
成本为 null 不代表免费。

### VideoGenX results overview

`GET /api/v1/views/video?view=overview` returns the same nine-group projection as
`/vgx` and `/zh/vgx`. It reads five stored history pages plus each older
deployment's latest source; `coverage.truncated` describes the paged window. It
never triggers media publication.
It is the default without `run`/`artifact`; the run/artifact discovery, results and
tradeoff views remain available.

HTTP responses remain `private, no-store`. The underlying published History and
media metadata reader reuses payloads for at most 30 seconds in each server
process (at most 32 entries per read kind) and serves them only after the
public-repository check passes. Errors, partial or unapproved History and missing
media are not retained; successful publication or History backfill clears that
process cache. Page preloading, independent
clip loading and real first-frame preloading are presentation-only exclusions:
they add no API selectors and change no metrics or official/unofficial membership.

中文：HTTP 响应仍为 `private, no-store`。底层已发布 History 和媒体元数据在服务进程内
最多复用 30 秒，每类最多 32 项，且只在源仓库公开检查通过后返回。错误、不完整或未批准的 History
和缺失媒体不保留，发布或 History 补建成功后清空当前进程缓存。页面预读、独立加载视频及真实首帧预读
只影响展示，不新增 API 选择项，也不改变指标或正式／指定运行的归属。

`roster` always lists MI355X. Other hardware appears with qualified results from
approved runs, the exact named run or official previews. A native `vr200-nv`
cluster maps to Vera Rubin NVL72 (`vr200`). Use `r_hidden=vr200` to hide its
results and clips. Dismissing an unapproved Rubin run removes its slot unless
another qualifying source remains. The same workload and sample requirements
apply to every hardware key. A native `gb300-nv` cluster maps to GB300 NVL72
(`gb300`) and `rtx6000pro-cw` to RTX PRO 6000 (`rtx6000pro`).

RTX 5090 and RTX 4090 have no published ownership or rental rate, so their cost
metrics are null and they plot only on non-cost metrics.

A cell with `point.preview: true` is an InferenceX Official Preview: a result a
vendor ran itself with the InferenceX video client. It joins `cells` only while the
latest run is selected and only for hardware no CI run of the workload measured; an
earlier `r_date`/`r_run` leaves it out. It never appears in `runs`, `history`,
`chipConfigs` or `workloadMix`, and never changes a default or an option. It carries
a `runId` that names no CI run, `artifactId: 0` and no approval, clips or stored
artifact. The CSV marks the row `channel=preview` with an empty
`source_manifest_sha256`, and `view=detail` returns the cell with `detail: null`. Do
not present a preview cell as a CI-verified InferenceX result.

中文：`point.preview: true` 的数据点是 InferenceX 官方预览，即厂商用 InferenceX 视频客户端自测的
结果。只有选中最新运行、且该硬件在此工作负载下没有 CI 运行结果时才加入 `cells`；选择更早的
`r_date`/`r_run` 时不返回。它不会出现在 `runs`、`history`、`chipConfigs` 和 `workloadMix`
中，也不影响任何默认值和选项。数据点的 `runId` 不对应任何 CI 运行，`artifactId` 为 0，没有批准
回执、视频和已存产物。CSV 中该行 `channel=preview`，`source_manifest_sha256` 为空；
`view=detail` 返回该数据点，`detail` 为 null。引用时不要把预览数据点当作经 CI 校验的
InferenceX 结果。

The current preview is Ascend 950PR: four cells (1, 2, 4 and 8 chips) that Huawei
ran on its own cluster. They carry no measured power, `evidence.verified` is false
and `manifestHash` is empty. No ownership or rental rate is registered, so their
cost metrics are null and they plot only on non-cost metrics.

目前的预览为 Ascend 950PR：Huawei 在自有集群上测得的四个数据点（1、2、4、8 颗芯片）。
它们没有实测功耗，`evidence.verified` 为 false，`manifestHash` 为空。由于尚未登记自有成本或
租用价格，其成本指标为 null，只能在非成本指标上绘制。

| UI controls                       | API parameters                                       | Contract                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model and frozen workload         | `r_model`, `r_workload`                              | Model slug (`options.workloads[].slug`, such as `minimax-h3`) selects that model's best-covered workload; a compact key from options.workloads selects any other. Both resolve to full canonical identity; one 20-scheduled-clip C1 spec, at least 10 valid samples on every hardware; shorter historical runs remain History-only.                      |
| Resolution, duration, mode, steps | `r_resolution`, `r_duration`, `r_mode`, `r_steps`    | Exact recorded plan metadata; duration is the requested value (`duration_seconds`, or `frame_count ÷ fps` for frame-count plans), not decoded output duration. No mode inferred from model names.                                                                                                                                                        |
| Engine, execution date            | `r_engine`, `r_date`                                 | Recorded engine and as-of execution date. The engine narrows the selected workload's cells and never changes which workload is selected. All GPU counts are included.                                                                                                                                                                                    |
| Precision                         | `r_prec`                                             | Comma-separated weight precisions (`bf16`, `fp8`), as the AgentX `i_prec` selector. Omitted: `bf16` (the Diffusers reference) plus the named run's precisions. `params.precisions` is the resolved list, `options.precisions` the workload's. Each precision is its own deployment and line; Best ranks an engine on its points in all shown precisions. |
| X metric                          | `r_x`                                                | `p50` per-clip latency (default) or `gpus` (participating GPUs per deployment, log axis). Sets `chart.x` and `chart.series`, never `cells`; the GPU axis keeps the median-latency frontier and Best engine, and Chip config history plots median latency for `gpus`. The retired `p90` falls back to `p50`.                                              |
| Fixed overview settings           | `r_gpus`, `r_basis` (deprecated)                     | Accepted but ignored: `params.costBasis=participating`. New share/export URLs omit these keys.                                                                                                                                                                                                                                                           |
| Representative deployments table  | None                                                 | Removed from the UI; representative cells, deadline metrics and both GPU cost bases remain in the read-only evidence.                                                                                                                                                                                                                                    |
| Hardware legend                   | `r_hidden`                                           | Applies to all groups and media selection.                                                                                                                                                                                                                                                                                                               |
| Deadline                          | `r_deadline`                                         | Seconds, default 120. Attainment = on-time valid / valid; goodput = on-time valid / wall seconds. Missing per-request timing stays null.                                                                                                                                                                                                                 |
| TCO tier                          | `r_tier`                                             | `h` (owning, default), `r` (renting), `u` (your $/GPU/hr from `r_rates`) or `e` (electricity only: measured GPU energy at `r_kwh`, participating GPUs only); return participating and allocated GPU bases together. Missing allocation stays null.                                                                                                       |
| Your GPU rates, electricity price | `r_rates`, `r_kwh`                                   | `r_rates`: comma-separated `hardwareKey:rate` pairs for `r_tier=u` (`b200:3.5,h100:2`); hardware without a positive rate keeps its owning rate. `r_kwh`: $/kWh for `r_tier=e`, a positive number, default 0.1.                                                                                                                                           |
| Profit estimator (removed)        | `r_api`, `r_price_*`, `r_utilization` (retired keys) | Accepted but ignored. `params` omits them and cells carry no revenue or profit.                                                                                                                                                                                                                                                                          |
| Named run overlay                 | `unofficialrun` / `unofficialruns`                   | Exact run only, in the separate `overlayCells`, excluded from official cells and workload mix. A stored run keeps its actual approval. A run absent from History is read live from the JSON documents of its public `h3-results` artifacts: unapproved, `publishedAt` null, no media. Nothing is stored or published.                                    |

中文：概览固定包含全部 GPU 数量，图表使用参与计算的 GPU 口径。`r_x` 可选单条视频 `p50` 延迟（默认）或 `gpus`（每个部署参与计算的 GPU 数，对数坐标），决定 `chart.x` 和 `chart.series`，不改变 `cells`；已停用的 `p90` 按 `p50` 处理；GPU 坐标轴沿用中位延迟的前沿和最优引擎，芯片配置历史对 `gpus` 改为绘制中位延迟。`r_engine` 只筛选所选工作负载的数据点，不会改变所选的工作负载。`r_prec` 按 AgentX `i_prec` 的规则筛选权重精度（如 `bf16`、`fp8`，以逗号分隔）；省略时为 `bf16`（Diffusers 参考视频的精度）加上指定运行的精度，`params.precisions` 返回解析后的列表，`options.precisions` 列出该工作负载已有的精度。每种精度各自成为独立的部署和曲线，「最优」按引擎在所有已显示精度下的数据点评选。旧 `r_gpus`、`r_basis` 参数仍接受但会被忽略；新分享和导出链接不再携带这些参数。代表性部署表和利润估算器已移除；旧的 `r_api`、`r_price_*`、`r_utilization` 参数仍接受但会被忽略。只读证据仍保留代表性数据点、deadline 指标及两种 GPU 成本口径。

`cells` carries the source point, per-clip/frame energy, the fastest and slowest valid
clip (`deliveryMin`, `deliveryMax`; `client_min_s`, `client_max_s` in CSV; null unless
every valid request recorded its time), deadline metrics and both cost bases. 20 clips
do not support a tail percentile, so no P95 is published.
`evidence` includes recorded validity, hashes, completion counts and valid power
samples. Missing quality data remains null. The overview carries no stage timing, peak
memory or startup fields (`evidence.gpuMemoryMiB` stays null); `view=detail` reads them from the point's artifact.
Per-clip PSNR requires separately sealed pairs against the pinned official Diffusers
reference. Playable clips or hardware labels alone do not establish a reference.
Never replace nulls with example numbers.

Overview `deadlineChoices` ranks deployments that delivered all 20 clips within
`r_deadline`. Match `runId:id` keys to `cell.point`. `byTime` sorts by median delivery,
`participating` and `allocated` by cost per video when priced. Report the GPU basis.
See the overview schema for eligibility and empty rankings.

概览中的 `deadlineChoices` 对 20 条视频均在 `r_deadline` 内交付的部署排序。用 `runId:id` 匹配 `cell.point`。`byTime` 按交付耗时中位数排序，`participating` 和 `allocated` 按单条视频成本排序，只计有价格的部署。引用时注明 GPU 计费口径。纳入条件和空列表的含义见概览 schema。

The comparison player's audio selector starts muted and enables one visible,
playable hardware clip at a time. Changing the case or hiding or failing that
source restores mute; the reference stays muted. This is presentation-only:
audio selection is not a URL/API parameter and changes no returned data.

中文：视频对比默认静音，可选择听一个硬件窗口的声音；切换用例、隐藏音源或音源播放失败后恢复静音，参考视频保持静音。音源选择仅影响播放，不是 URL 或 API 参数，也不改变返回数据。

`point.videoSecondsPerHour` is the sum of validated decoded media durations from
technically valid measured requests, divided by measurement wall seconds and
multiplied by 3600; warmup is excluded. Video-second throughput divides this rate
by 3600. Cost per video-second divides hourly GPU cost by this rate, independently
for participating and allocated GPUs. Every valid measured request must have
a positive recorded media duration. Otherwise, or when older stored History
omits this optional field, video-second throughput and per-video-second cost
remain null. Requested `durationSeconds` stays in workload
identity and filters and never fills missing output duration.

中文：`point.videoSecondsPerHour` 按有效测量请求的实际解码视频总时长除以测量窗口时长，再乘以 3600，且排除 warmup。视频秒吞吐量和两种 GPU 口径的每视频秒成本共用这一输出速率。任何有效测量请求缺少正的视频时长，或旧 History 未提供此可选字段时，这些指标均为 null。`durationSeconds` 保留计划请求时长，仅用于工作负载身份与筛选，不补齐缺失的输出时长。

`cells[].metadata.size` is the workload's estimated per-clip DiT work: `latentTokens`
(video plus jointly generated audio latents, without prompt text), `ditForwards` (steps ×
guidance branches) and `ditFlops`. It describes the workload and does not rank results. A
model without a recorded DiT shape gives `null`; CSV repeats the values as `latent_tokens`,
`dit_forwards` and `dit_flops`.

中文：`cells[].metadata.size` 为该工作负载每条视频的估算 DiT 计算量：`latentTokens`（视频及联合生成音频的 latent，不含提示词文本）、`ditForwards`（步数 × guidance 分支数）和 `ditFlops`。
该字段只描述工作负载，不用于给结果排名。
模型没有记录 DiT 结构时为 `null`；CSV 以 `latent_tokens`、`dit_forwards` 和 `dit_flops` 三列给出相同数值。

`view=overview` returns `clipQuality: { status, groups, requests }`. The status describes
artifact-read coverage (`ready`, `partial`, `unavailable`), not quality. Every group
retains prompt, seed and take; each clip retains hardware, point/slot/case/media
identity, nullable `quality` and nullable `unscored`. The UI uses this same matching projection. All
groups are returned, so the case picker is presentation-only.

Each clip also carries:

- `seconds`: submit to downloaded media for that request, null when unrecorded.
- `outcome`: how the attempt ended, as recorded (`completed`, `timed_out`,
  `invalid_media` and others), null when unrecorded.
- `fileChecks`: `{ main, more }`, the file checks the page lists, each
  `{ name, status, expected, observed }` with optional `tolerance` and `greaterThan`.
  Null for an unapproved run or a clip without checks.
- `url`: a direct public MP4 link, the file the page's player loads: the web rendition
  when there is one, else the sealed original. Null when no file is stored, the run is
  not approved or the link is not plain public https. A rendition is re-encoded, so do not check its bytes against the media
  hashes in `quality`.

`groups` holds valid clips only. `requests[]` has one entry per deployment read,
`{ hardware, pointId, requests }`, listing every measured request with `slotId`, `caseId`,
`seed`, `status`, `outcome`, `valid`, `seconds` and `attemptSeconds`, failed ones included.

中文：每条视频还带有 `seconds`（该请求从提交到视频下载完成的秒数）、`outcome`（记录的结束方式，如 `completed`、`timed_out`、`invalid_media`）、`fileChecks`（页面列出的文件检查，分为 `main` 和 `more`）和 `url`（页面播放器所用 MP4 的公开直链：有网页转码版本时为转码版本，否则为封存的原始文件）。未记录的 `seconds` 和 `outcome` 为 null；未批准的运行 `fileChecks` 和 `url` 均为 null，没有检查记录或没有已存文件时，对应字段也为 null；不是公开 https 直链的地址同样返回 null。转码版本经过重新编码，不要用它核对 `quality` 中的媒体哈希。`groups` 只包含有效视频；`requests[]` 按部署列出全部测量请求，包括失败的请求及其 `attemptSeconds`。

`view=overview` JSON also returns `chart: { x, y, series, unplotted }`, the lines `/vgx`
draws for `r_x`, `r_y`, `r_optimal`, `r_lossy`, `r_hidden`, `r_tier` and `r_configs`.

- `x` and `y` name the plotted metrics. `y` is `usdPerClip` (default), `usdPerVideoSecond`,
  `videoSecondsPerDollar`, `videosPerGpuHour` or `kjPerClip`. With `r_configs`, `x` is
  `p50` even when `r_x=gpus`.
- `series[]` has one entry per line: its identity (`key`, `hardwareKey`, `engine`,
  `optimizations`, `precision`, `lossy`, `overlay`), `measured` (deployments before Optimal
  Only), `twin` (drawn only as the lossless pair of a lossy line), `points[]` of
  `{ key, x, y, optimal }` and `frontier[]`, the point keys the line joins in order.
- A point `key` is `runId:pointId`. Look it up in `cells` or `overlayCells`, or in
  `history` with `r_configs`. A deployment missing either value has no point.
- `r_optimal=0` returns every deployment; otherwise `points` holds the frontier only.
  `r_lossy=1` adds lossy lines.
- `unplotted[]` counts shown deployments the y metric cannot place, as
  `{ reason, chips: [{ hardwareKey, overlay, points }] }`. `reason` is `rate` (no price
  under `r_tier`) or `power` (no valid GPU power).

Example: `/api/v1/views/video?r_x=gpus&r_y=videosPerGpuHour&r_optimal=0`.

中文：overview JSON 还返回 `chart: { x, y, series, unplotted }`，即 `/vgx` 按 `r_x`、`r_y`、`r_optimal`、`r_lossy`、`r_hidden`、`r_tier` 和 `r_configs` 绘制的曲线。`x` 和 `y` 是实际绘制的指标；指定 `r_configs` 时，即使 `r_x=gpus`，`x` 也为 `p50`。`series[]` 每条曲线一项，包含系列身份、`measured`（应用「仅最优」之前的部署数）、`twin`（仅作为有损曲线的无损对照绘制）、`points[]`（`{ key, x, y, optimal }`）和 `frontier[]`（曲线依次连接的数据点 key）。数据点的 `key` 为 `runId:pointId`，可在 `cells` 或 `overlayCells` 中查找，指定 `r_configs` 时在 `history` 中查找；缺少任一坐标轴数值的部署没有数据点。`r_optimal=0` 返回全部部署，否则只返回前沿；`r_lossy=1` 加入有损曲线。`unplotted[]` 按原因统计可见但无法按 Y 轴指标绘制的部署：`rate` 表示 `r_tier` 下没有单价，`power` 表示没有有效的 GPU 功率。

An enrolled clip can have a `visual` scan independent of PSNR. Only
`complete` carries `revision`, `checkedAt`, `frameCount` and three observations.

- `darkFrames` counts nearly black frames.
- `stillSpans` counts intervals of little change lasting at least 0.5 seconds.
- `brightnessAlternation` counts bursts of rapid changes in mean brightness.

Each is either null
(no match) or has a `count` and `first` time in seconds. A missing, pending
or failed scan says nothing about the footage. These effects can be intentional.
The API excludes private NeuroSpark results. No read submits a clip.

`visual` 是独立于 PSNR 的逐帧检查。只有 `complete` 提供规则版本、时间、帧数和三项观测。

- `darkFrames` 记录接近全黑的帧数。
- `stillSpans` 记录相邻画面变化很小且持续至少半秒的片段数。
- `brightnessAlternation` 记录亮度快速交替的片段数。

每项给出数量和首次出现的秒数，完成后的 null 表示未检测到。未运行或失败时没有结论。
这些现象可能是有意的。接口不公开 NeuroSpark 的判断，不触发送评，也不影响排名。

Quality retains `attachmentSha256`, exact candidate run/artifact/source/manifest/
cell/slot/case/prompt/seed/media identity and original plan SHA; the reference's
separate receipt/plan/media hashes and pinned Diffusers/model/schedule identity; and
the scorer revision/hash/method. `decoded-rgb24-all-frames` compares every decoded
RGB pixel/frame using full-stream MSE, peak=1 after division by 255. `measured` has
finite `psnrDb` in dB; `identical` means exact decoded equality with null PSNR;
`incompatible` also withholds PSNR and retains safe public checks. A check is
`not_applicable` when neither clip has that stream, as for silent Wan2.2 clips. Missing pairs
are null. A clip the scorer listed without comparing carries `unscored: { reason, fields }`:
`invalid_candidate`, `checksum_mismatch`, `no_reference`, `settings_mismatch` (with the
differing plan or case fields), or `unreadable` when the scorer could not read the artifact.

At publication, each bundle gets its pairs from the trusted Video Quality artifact
matching its `workload_plan.plan_id` and, for Wan2.2, its GPU model.

- H3 uses `h3-quality` for `h3-native-engine-release-v2` and `h3-v2-release-v2-quality` for `h3-shared-release-v2`.
- `wan22-t2v-a14b-release-v1` uses `wan22-hopper-quality` on H100/H200.
- `wan22-t2v-a14b-720p-shared-release-v1` uses `wan22-v2-hopper-quality` on H100/H200,
  `wan22-v2-blackwell-quality` on B200/B300, `wan22-v2-gb-quality` on GB200/GB300
  and `wan22-v2-rubin-quality` on VR200.

Other combinations have no quality artifact. For Wan2.2, `reference.hardware` lists the GPU
models covered by the official Diffusers reference. Its `url` points to the stored copy
of the public release MP4.

A named run absent from History gets its pairs and reasons read live,
without media, so its clip `url` is null and its reference `url` is empty. `qualityStatus=unjudged` and `releaseQualified=false` remain explicit.
No threshold, semantic score or cohort average is implied.

The reference plays separately with shared playback/scrub and its recorded schedule
(H3: 49 updates / 50 sigma points; Wan2.2: 40 / 41). It is not a hardware serving result.
Original plan hashes remain separate even when an unrelated case differs; selected
case, model, generation and fairness must match exactly. Cell-granularity CSV
excludes per-clip quality. Original-artifact development replay can attach locally
sealed pairs under its existing gate, without publishing or approving them. Private
filesystem paths, raw decoder error text and reference arrays are excluded.

中文：overview 的 `clipQuality` 与界面共用逐条视频匹配投影，返回全部用例组；status 仅表示产物读取覆盖情况，不是质量结论。缺失配对为 null；有证据时保留候选与参考各自的完整身份、原始计划哈希及 scorer 版本。

评分器未比较的视频返回 `unscored: { reason, fields }`，原因为 invalid_candidate、checksum_mismatch、no_reference、settings_mismatch（附不一致的计划或用例字段），评分器无法读取产物时为 unreadable。

已发布的配对来自 InferenceX Video Quality 工作流为结果包工作负载上传的可信质量产物，按 `workload_plan.plan_id` 选择。

H3 的 `h3-native-engine-release-v2` 读取 `h3-quality`，`h3-shared-release-v2` 读取 `h3-v2-release-v2-quality`。Wan2.2 还按 GPU 型号选择。

- `wan22-t2v-a14b-release-v1` 在 H100/H200 上读取 `wan22-hopper-quality`。
- `wan22-t2v-a14b-720p-shared-release-v1` 在 H100/H200 上读取 `wan22-v2-hopper-quality`，在 B200/B300 上读取 `wan22-v2-blackwell-quality`，在 GB200/GB300 上读取 `wan22-v2-gb-quality`，在 VR200 上读取 `wan22-v2-rubin-quality`。

其他组合不读取质量产物。`reference.hardware` 列出 Wan2.2 官方 Diffusers 参考视频适用的 GPU 型号。发布时一次性附加配对，参考视频 URL 指向公开 release MP4 的存储副本。

History 中没有的指定运行实时读取配对和未评分原因，不含媒体，因此视频 url 为 null，参考 url 为空字符串。PSNR 使用全部解码 RGB24 像素和帧。

measured 返回有限 dB 值；identical 表示完全一致、PSNR 为 null；incompatible 保留安全的检查字段并隐藏数值。两段视频都没有某条流时（如无声的 Wan2.2 视频），对应检查为 not_applicable。

质量仍为 unjudged、releaseQualified=false，不设合格阈值或样本组均值。参考视频独立同步播放，不冒充硬件 serving 结果。

CSV 不包含逐条质量汇总；开发回放不会发布或批准附件，本机路径、原始解码错误及参考数组不对外返回。

Play/pause, scrub time, clip/difference rendering, theme, and expand controls are
presentation-only exclusions. Media is read through the existing published-only
route; source identities, pairing and unavailable states must remain visible.

The Compare row's two selects (the deployment that plays and the baseline it is read
against, any drawn deployment, also of the same hardware) are page state (`v_clip`,
`v_vs`); the API takes them as `r_point` and `r_against` of
[`view=compare`](#videogenx-comparison), which returns the readout's limiting conditions,
scaling efficiency and speedup by total time. They are derived from fields both cells
already carry: `point.valid`, `scheduled`, `failed`,
`wallSeconds`, `participating`, `p50`, `runId`, `observedAt`, `server` and
`evidence.precision`, `failures`, `powerValid`. Form a ratio only between cells of one
`workloadKey`; scaling efficiency (GPU-seconds per valid clip, wall seconds × participating
GPUs ÷ valid clips, baseline over candidate) applies only when the two cells differ in GPU
count alone. The failed-request list is `requests[]` in `clipQuality` and in
`view=compare`. On `/api/video-runs`, `run` + `artifact` returns each cell's `spec` (launch argv, server record, GPU
IDs) and `run` (configuration and request records with `outcome`). A flag the launch did
not pass is "not set", never a default value; an absent field is "not recorded".

中文：“对比”一行的两个下拉框（播放的部署及其对比基线，可选任一已绘制的部署，包括同一硬件的其他部署）
是页面状态（`v_clip`、`v_vs`），在 API 中对应 [`view=compare`](#videogenx-comparison) 的 `r_point` 和 `r_against`。该视图返回读数区的限制条件、
扩展效率和按总耗时计算的加速比，均由两个测量单元已有的字段得出：`point.valid`、`scheduled`、`failed`、`wallSeconds`、`participating`、`p50`、`runId`、`observedAt`、`server` 以及 `evidence.precision`、`failures`、`powerValid`。只在 `workloadKey` 相同的单元之间计算比值；
扩展效率（每条有效视频的 GPU 秒数 = 墙钟秒数 × 参与 GPU 数 ÷ 有效视频数，基线除以候选）仅适用于两个单元
只有 GPU 数量不同的情况。失败请求列表见 `clipQuality` 和 `view=compare` 的 `requests[]`；在 `/api/video-runs` 中，`run` + `artifact` 返回每个单元的
`spec`（启动参数、server 记录、GPU ID）和 `run`（配置及带 `outcome` 的请求记录）。启动时未传入的参数应表述为
“未设置”，不得替换为默认值；缺失的字段应表述为“未记录”。

Example: `/api/v1/views/video?view=overview&r_tier=r&r_deadline=120`.

`options.workloads` has one entry per workload: one model, resolution, duration, frame rate, step count and mode. Identities that differ in anything else, such as a later prompt set, are versions of that workload, and the run in view (`r_date`, `r_run`, else the latest; a named run's own version) decides which version returns. `workloadMix` carries the other workloads' cells, each at its newest version; the selected workload's are `cells`. It keeps separate eligible resolution/duration/mode cohorts under the model, engine, execution-date and hardware filters and never pools their measurements. Engine deployments remain distinct. Every cell names its workload by compact key (`point.workloadKey`, an `options.workloads[].key`, repeated by the CSV `workload_key` column and at the start of each CI clip group key). Each workload's canonical plan and semantics appear once per response, as `options.workloads[].identity`; its canonical JSON (sorted keys) is the full workload key that `r_workload` resolves to. Client-ready P50 uses its recorded field; legacy P50 is reused only when the canonical identity explicitly names the submit-to-downloaded-media boundary.

The plural shared-link alias accepts exactly one positive run ID in this overview. Multiple IDs or both aliases together return HTTP 400; no extra source is ingested.

Default points require a matching publication approval. The named channel never
admits another run and clearing it cannot promote unapproved evidence. Dismissal
retains a workload selector only if it remains in the approved choices. Approved
cohorts retain default preference; a workload found only in the named run requires
explicit selection or no matching approved cohort. Both channels use the same
qualification and metric rules.
The overview returns JSON by default. `format=csv` exports the current official, preview and named cells with exact source/workload/run/artifact identity, approval, units and participating/allocated GPU costs. `gpu_seconds_per_clip` (`gpuSecondsPerClip` in JSON) is measurement wall seconds × participating GPUs over valid clips, the GPU time the cost per clip charges. `duration_s` retains the requested plan duration; `video_seconds_per_s`, next to `clips_per_s`, reports validated decoded output seconds per wall second. Empty CSV cells mean missing evidence. The response is private and no-store.

中文：默认结果必须有匹配的发布批准记录。指定运行的通道只包含该运行，保留实际批准状态；
清除叠加运行后不会将未批准数据转为正式结果。移除时，工作负载选择仅在已批准选项中仍然有效时保留。默认优先选择有已批准结果的工作负载；
仅由指定运行提供的工作负载须明确选择，或在没有匹配的已批准结果时作为回退。两条通道共用准入和计算规则。
overview 默认返回 JSON；`format=csv` 导出当前筛选的正式、预览及指定运行数据点，保留来源与批准状态、单位及参与/已分配 GPU 成本。`gpu_seconds_per_clip`（JSON 中为 `gpuSecondsPerClip`）为测量墙钟秒数 × 参与计算的 GPU 数 ÷ 有效视频数，即每条视频成本所计的 GPU 时间。`duration_s` 保留计划请求时长；紧邻 `clips_per_s` 的 `video_seconds_per_s` 表示每测量秒生成的有效解码视频秒数。空单元格表示缺失数据，CSV 响应设置 `Cache-Control: private, no-store`。

### VideoGenX Scaling, Engines, repeatability and detail

`view=scaling`, `view=engines`, `view=repeatability` and `view=detail` return the
`/vgx` Scaling table, Engines table, deployment-detail repeatability and deployment
detail through the same helpers the page calls (`scalingView`, `enginesView`,
`repeatability`, `resultsDetailCell` and the detail helpers), on the projection
the page makes: hidden hardware stays in the projection and each view leaves
`r_hidden` chips out of what it returns. Each returns `params` (with `view`) and
`coverage`, is `private, no-store`, names workloads by compact key as the overview
does, and returns 400 with `format=csv`.

- `view=scaling` returns `lines[]`, one per drawn line (official or `unofficialrun`
  overlay) of a shown chip that measured two GPU counts. Optimal Only does not thin
  it; `r_configs` (Chip config history) returns no lines. Each line has its series
  identity (`key`, `hardwareKey`, `engine`, `optimizations`, `precision`, `lossy`,
  `overlay`), a `baseline` cell at its fewest GPUs (the faster layout stands for a
  shared GPU count) and `steps[]` of `{ cell, ideal, speedup, efficiency, relativeCost }`.
  `ideal` is the GPU-count ratio; `speedup` is the baseline median over the step's;
  `efficiency` is baseline GPU-seconds per clip over the step's, so 1 is linear;
  `relativeCost` is the step's cost per clip over the baseline's on the
  participating-GPU basis at the selected `r_tier`, null when either cost is unmodelled. Every cell carries `gpuSecondsPerClip`,
  as overview cells do.
  Example: `/api/v1/views/video?view=scaling&r_workload=minimax-h3&r_tier=r`.
- `view=engines` returns `engines[]` and `rows[]`, one row per chip, precision and GPU
  count with lossless cells, every engine side by side even when `r_engine`
  narrows the chart; an `unofficialrun` overlay's cells form rows of their own with
  `overlay: true`, and `engines[]` lists only engines a shown chip measured. `cells` maps engine → cell, lowest median first; `measured`
  lists engines with a result at any GPU count; `speedup` is the next engine's median
  over the lowest; `faster` is null on a tie or with one engine; `drawn` is the engine
  Best draws for the chip; `behind` is `'slower'`, `'missing'` or null; `relativeCost`
  is the first listed engine's cost per clip over the next one's. Both arrays are empty
  when no shown chip has two engines at one GPU count.
  Example: `/api/v1/views/video?view=engines&r_engine=sglang`.
- `view=repeatability` returns `cells`, `overlayCells` and `history` as the overview
  selects them, without hidden chips, each with `repeatability`: null for a point
  outside published History (such as an unapproved or live-read `unofficialrun` overlay), else
  `{ runs, since, min, max, otherRevisions }`. `runs` counts runs of the same
  workload, hardware, deployment and engine revision, `since` is the earliest one's
  execution day, `min`/`max` bound their median seconds per clip, and
  `otherRevisions` counts runs on another engine revision, kept out of the range. It
  reads every History page after the first five, as `/vgx` does after first paint,
  so it is slower; an incomplete History page returns 502.
  Example: `/api/v1/views/video?view=repeatability&r_workload=minimax-h3`.
- `view=detail` requires `r_point=runId:pointId` (400 without it) and opens the cell
  `/vgx`'s deployment detail opens (`resultsDetailCell`): a shown deployment or Chip
  config run. A hidden chip or unknown key returns `cell: null, detail: null`. It
  reads that point's published artifact, or the live read of an unstored
  `unofficialrun`, and returns `cell` plus `detail`:
  - `settings`: each launch, image, runtime, workload and measurement setting as
    `{ id, value }`, where `value` is `{ state: 'recorded', value }`,
    `{ state: 'unset' }` (the launch passed no such flag, so the engine default
    applies) or `{ state: 'unrecorded' }`;
  - `gpuLayout` `{ cfg, product, gpus }`: whether the TP × CFG × Ulysses × ring factors
    account for the GPUs; `launchArgv`: the recorded server command line;
  - `reproduce`: what the Reproduce sheet shows. `command` is the server environment
    exports and command the GPU job recorded, the spec argv without an environment for
    older artifacts, or null when neither is recorded; `commandFile` names its artifact
    file; `configs[]` holds `{ file, text }` for `spec.json`, `plan.json` and
    `configuration.json`; `environment[]` holds `{ key, value, href }` for the engine
    image, engine, runtime and model revisions, GPUs, cluster, Slurm allocation,
    launcher, client environment and build, InferenceX commit, workflow and workflow
    run, with `value: null` where the artifact records nothing;
  - `timeSplit`: first clip against the steady median, client accepted/engine/download
    medians, engine stage medians, unstaged seconds and `startupSeconds`, null where
    unrecorded and never estimated;
  - `peakMemoryMb` (the peak one engine process reported) beside `cardMemoryGb` (one
    card's memory for that hardware);
  - `powerTrace`: valid GPU power samples in the measurement window as
    `{ seconds, watts, perGpuWatts }` (`perGpuWatts` maps each GPU UUID to its
    board watts), `[]` when power is invalid;
  - `powerChips`: one entry per GPU the power document lists, in its order, then
    any unlisted GPU with per-GPU readings, numbered as the telemetry chart's
    Chip N: `{ index, uuid, role, energyJ, maxSampleGapS, stats }`, where `stats`
    is the per-chip table's `{ count, min, max, mean, median, p95, p99, stddev }`
    power statistics over the measurement window (null for a listed GPU without
    readings), `[]` when power
    is invalid or only totals were recorded. Smoothing, the per-chip/mean line
    choice and chip toggles are presentation-only and change no returned data.

  `detail` is null when the artifact does not publish the cell; a failed artifact
  read returns the source status.
  Example: `/api/v1/views/video?view=detail&r_point=<runId>:<id>`, from the `runId`
  and `id` of an overview `cells[].point`.

中文：`view=scaling`、`view=engines`、`view=repeatability` 和 `view=detail` 分别返回 `/vgx` 的扩展性视图、引擎视图、部署详情中的可重复性和部署详情，调用页面所用的同一组函数（`scalingView`、`enginesView`、`repeatability`、`resultsDetailCell` 及详情函数），输入也是页面生成的同一份投影：隐藏的硬件仍留在投影中，由各视图把 `r_hidden` 中的芯片排除在返回结果之外。每个视图都返回 `params`（含 `view`）和 `coverage`，响应为 `private, no-store`，与 overview 一样用工作负载短 key，传入 `format=csv` 返回 400。`view=scaling` 返回 `lines[]`：可见芯片中测过至少两种 GPU 数的每条已绘制曲线（正式结果或 `unofficialrun` 叠加）各一项；「仅最优」不会删减其中的点，指定 `r_configs`（芯片配置历史）时不返回曲线。每条曲线带有系列身份、GPU 数最少的 `baseline` 数据点（同一 GPU 数取较快的并行配置）和 `steps[]`：`ideal` 是 GPU 数之比，`speedup` 是基线中位耗时除以该步的中位耗时，`efficiency` 是基线每条视频的 GPU 秒数除以该步的值（1 表示线性扩展），`relativeCost` 是按参与计算的 GPU 口径和所选 `r_tier` 计算的该步与基线每条视频的成本之比，无法建模时为 null；与 overview 一样，每个数据点都带 `gpuSecondsPerClip`。`view=engines` 返回 `engines[]` 和 `rows[]`，每个芯片、精度和 GPU 数组合一行，只含无损数据点，`unofficialrun` 叠加的数据点单独成行（`overlay: true`），`engines[]` 只列出可见芯片测过的引擎；即使 `r_engine` 限定了图表，也并排列出所有引擎。`cells` 按中位耗时从低到高把引擎映射到数据点；`measured` 列出在任一 GPU 数下有结果的引擎；`speedup` 是下一个引擎的中位耗时除以最低中位耗时；`faster` 在中位耗时相同或只有一个引擎时为 null；`drawn` 是「最优」为该芯片绘制的引擎；`behind` 为 `'slower'`、`'missing'` 或 null；`relativeCost` 是排在第一的引擎与下一个引擎每条视频的成本之比。没有可见芯片在同一 GPU 数下有两个引擎时，两个数组都为空。`view=repeatability` 返回与 overview 选择相同的 `cells`、`overlayCells` 和 `history`（不含隐藏芯片），每个数据点带 `repeatability`：不在已发布 History 中的数据点（如未批准或实时读取的 `unofficialrun` 叠加）为 null，其余为 `{ runs, since, min, max, otherRevisions }`，分别是同一工作负载、硬件、部署和Runtime 版本的运行次数、最早一次运行的执行日期、这些运行每条视频中位耗时的最小值和最大值，以及不计入该范围的其他Runtime 版本运行次数。它会像 `/vgx` 在首屏之后那样读取前五页之后的全部 History 页，因此响应较慢；History 页不完整时返回 502。`view=detail` 必须带 `r_point=runId:pointId`（缺少时返回 400），打开 `/vgx` 部署详情所打开的同一个数据点（`resultsDetailCell`）：可见的部署或芯片配置历史中的运行；芯片被隐藏或 key 未知时返回 `cell: null, detail: null`。它读取该数据点已发布的产物（未存储的 `unofficialrun` 则实时读取），返回 `cell` 和 `detail`：`settings` 列出启动、镜像、runtime、工作负载和测量的每项设置，`value` 的 `state` 为 `recorded`（附 `value`）、`unset`（启动时未传入该参数，使用引擎默认值）或 `unrecorded`；`gpuLayout` `{ cfg, product, gpus }` 表示 TP × CFG × Ulysses × ring 各并行因子之积能否对上 GPU 数；`launchArgv` 是记录的服务启动命令行；`reproduce` 是复现面板展示的内容：`command` 是 GPU 作业记录的服务端环境变量导出和启动命令，较早的产物只有 spec 中的 argv、没有环境变量，两者都未记录时为 null；`commandFile` 是命令所在的产物文件；`configs[]` 是 `spec.json`、`plan.json` 和 `configuration.json` 的 `{ file, text }`；`environment[]` 是引擎镜像、引擎、Runtime 版本、模型与模型版本、GPU、集群、Slurm 资源分配、启动器、客户端环境与构建、InferenceX commit、工作流和工作流运行的 `{ key, value, href }`，产物未记录时 `value` 为 null；`timeSplit` 包含首条视频与稳态中位耗时的对比、客户端 accepted/engine/download 中位耗时、引擎各阶段中位耗时、未归入阶段的秒数和 `startupSeconds`，未记录的字段为 null，不作估算；`peakMemoryMb` 是单个引擎进程上报的峰值显存，`cardMemoryGb` 是该硬件单张卡的显存容量；`powerTrace` 是测量窗口内有效的 GPU 功率样本 `{ seconds, watts, perGpuWatts }`（`perGpuWatts` 按 GPU UUID 给出各板卡功率），功率无效时为 `[]`；`powerChips` 按功率文档列出的 GPU 顺序各一项，其后是未列出但有单卡读数的 GPU，编号与遥测图的「芯片 N」一致：`{ index, uuid, role, energyJ, maxSampleGapS, stats }`，`stats` 即单芯片统计表在测量窗口内的功率统计 `{ count, min, max, mean, median, p95, p99, stddev }`（列出但没有读数的 GPU 为 null），功率无效或只记录了总功率时为 `[]`。平滑、单芯片/均值曲线选择和芯片开关只影响展示，不改变返回数据。产物中没有该数据点时 `detail` 为 null；产物读取失败时返回上游状态码。

### VideoGenX comparison

`view=compare` reads one deployment against another, as the `/vgx` comparison stage does.
It takes the same `r_*` selectors, plus two required ones:

- `r_point=runId:pointId` is the candidate.
- `r_against` is the baseline: another `runId:pointId`, `twin` (the lossless deployment the
  page pairs with a lossy `r_point`) or `reference` (the Diffusers reference clips).

A missing value, the same deployment on both sides, `format=csv`, or `r_against` on any
other view returns 400. The response has `params` (with `point` and `against`), `coverage` and:

- `candidate` and `baseline`: cells as in the overview. A hidden or unknown deployment, a
  missing twin, and the baseline of `r_against=reference` are null.
- `comparison`: null unless both cells exist. `medianSpeedup` is the baseline median over the
  candidate's, so above 1 the candidate is faster. `totalTimeSpeedup` is the same ratio from
  total wall time per valid clip, null unless it differs from the median's by more than 5%.
  `gpuSecondsPerClip` is `{ baseline, candidate }`. `scalingEfficiency` is null unless the two
  differ in GPU count alone. `relativeCost` `{ participating, allocated }` and
  `relativeEnergy` are the candidate's value over the baseline's, so below 1 the candidate
  uses less. `limits[]` names what limits the reading by `kind`: `runs` (different runs, with `dates`
  and `daysApart`), `precision_unrecorded`, `layout_unrecorded` or `power_invalid`, the last
  three with `side`. A ratio missing either value is null.
- `clips`: `{ status, pairs, requests }`. `pairs[]` has one entry per candidate prompt, seed
  and take, `{ key, prompt, seed, take, candidate, baseline }`, whose clips have the
  `clipQuality` clip fields, `url` included. `baseline` is null when that side has no such
  clip. With `r_against=reference`, the reference is each candidate clip's
  `quality.reference`. `status` and `requests[]` read as in `clipQuality`.

Take both keys from `chart.series[].points[].key`, or build them from a cell's
`point.runId` and `point.id`, and URL-encode them.
Example: `/api/v1/views/video?view=compare&r_point=<runId>:<id>&r_against=<runId>:<id>`.

中文：`view=compare` 与 `/vgx` 的对比区一样，比较两个部署。除相同的 `r_*` 选择项外，还必须带 `r_point=runId:pointId`（被比较的部署，即 candidate）和 `r_against`（基线）。`r_against` 可以是另一个 `runId:pointId`、`twin`（页面为有损 `r_point` 配对的无损部署）或 `reference`（Diffusers 参考视频）。缺少任一参数、两侧为同一部署、传入 `format=csv`，或在其他视图中使用 `r_against`，均返回 400。

响应包含 `params`（含 `point` 和 `against`）、`coverage` 以及以下字段：

- `candidate` 和 `baseline`：与 overview 相同的数据点。部署被隐藏或未知、没有对应的无损部署，以及 `r_against=reference` 时的 `baseline` 均为 null。
- `comparison`：两个数据点都存在时才有值。`medianSpeedup` 是基线中位耗时除以 candidate 中位耗时，大于 1 表示 candidate 更快；`totalTimeSpeedup` 按每条有效视频的总墙钟时间计算，与中位加速比相差不超过 5% 时为 null；`gpuSecondsPerClip` 为 `{ baseline, candidate }`；`scalingEfficiency` 仅在两者只有 GPU 数不同时有值；`relativeCost`（`{ participating, allocated }`）和 `relativeEnergy` 是 candidate 与基线之比，小于 1 表示 candidate 更低；`limits[]` 以 `kind` 标明影响比较的条件：`runs`（来自不同运行，附 `dates` 和 `daysApart`）、`precision_unrecorded`、`layout_unrecorded` 和 `power_invalid`（后三项附 `side`）。任一方缺少数据时，对应比值为 null。
- `clips`：`{ status, pairs, requests }`。`pairs[]` 对应 candidate 的每个 prompt、seed 和 take，两侧视频的字段与 `clipQuality` 相同，包括 `url`；基线没有对应视频时为 null。`r_against=reference` 时，参考视频见各 candidate 视频的 `quality.reference`。`status` 和 `requests[]` 的含义与 `clipQuality` 相同。

两个 key 可取自 `chart.series[].points[].key`，也可由数据点的 `point.runId` 和 `point.id` 拼成，使用时需做 URL 编码。

### PowerX video scenario

`/pwx` offers the VideoGenX models (Wan2.2-T2V-A14B, MiniMax-H3) under a third scenario kind,
Video (`i_seq=video-clip`). The inference views reject `scenario=video-clip` with a pointer
here; `GET /api/v1/views/video?view=powerx` returns what the page draws.

- Selection: `r_model` is required (400 without it) and `unofficialrun` is rejected. The view
  reads the cells `/vgx` charts for `r_workload` and `r_prec` under its default selection, one
  engine per GPU. An `r_workload` of another model opens `r_model`'s default workload.
- `r_x` picks the x axis: `p50` seconds per clip (default), `videosPerGpuHour` or `gpus`;
  unknown values use the default. The page's `i_vwork`, `i_prec` and `i_vx` map to
  `r_workload`, `r_prec` and `r_x`; `i_vpoint` and `i_vat` are presentation only.
- `rows[]` has one entry per deployment: `{ key, runId, pointId, hwKey, engine, gpus,
  concurrency, precision, date, x, validClips, powerValid, powerSamples, kjPerClip,
  itKjPerClip, facilityKjPerClip, wattsPerGpu, itWattsPerGpu, facilityWattsPerGpu,
  systemPower, percentTdp, peakWattsPerGpu, tdpWatts }`. `kjPerClip`, `wattsPerGpu` and
  `percentTdp` are measured GPU values from History. A deployment with invalid power keeps its
  row with every power field null, never zero.
- The IT and facility fields come from the server power model token rows use, fed the measured
  W per GPU; a deployment smaller than one chassis takes its GPUs' share.
- Facility is IT × PUE; the per-clip values scale `kjPerClip` by those watts over the measured
  watts.
- `pue` (optional, finite and at least 1) replaces the model's assumed PUE (1.3 air-cooled,
  1.1 liquid-cooled) in the facility fields, `systemPower.pue` and `powerBreakdowns`, and is
  echoed in `params.pue`; omitted, the response is unchanged. Other views reject it with 400.
- The model has no video state, so video assumes `fixed-seq-len` (CPU modeled, scale-out off).
- `systemPower` names the model revision, state, PUE and chassis basis, or is
  `{ status: 'unsupported', reason }` (A100: `hardware`) with the IT and facility fields null.
- `powerBreakdowns` has the inference view's `powerBreakdowns` shape, one series per GPU and
  precision; each point carries its deployment `key` and `gpus` and the per-GPU measured GPU,
  modeled server and modeled facility parts, summing to `totalWattsPerGpu`. Per-GPU chips and
  traces come from `view=detail` (`powerChips`, `powerTrace`).
- `headroom[]` has one row per measured deployment, in hardware registry order then GPU count:
  `{ key, hwKey, gpus, precision, avgWatts, peakWatts, tdpWatts, peakPercentTdp,
  headroomPercent, sizingGainPercent }`. History records no P90, so the observed peak stands
  in: `headroomPercent = 100 − peakPercentTdp`, and `sizingGainPercent` compares GPUs per GW
  sized at the peak plus the token default 10% margin with sizing at TDP. Peak fields are null
  without a recorded peak.
- `unavailable` gives the reason P75/P90 (`p90`) and token units (`tokenUnits`) do not apply.

Example: `/api/v1/views/video?view=powerx&r_model=Wan-AI/Wan2.2-T2V-A14B-Diffusers&r_x=videosPerGpuHour`.

中文：`/pwx` 在第三种场景类型“视频”（`i_seq=video-clip`）下提供 VideoGenX 模型（Wan2.2-T2V-A14B、MiniMax-H3）。推理类视图拒绝 `scenario=video-clip` 并指向此处；`GET /api/v1/views/video?view=powerx` 返回页面绘制的数据。

- 选择：必须带 `r_model`（缺少时返回 400），不接受 `unofficialrun`。该视图读取 `/vgx` 在默认选择下为 `r_workload` 和 `r_prec` 绘制的数据点，每种 GPU 一个引擎。`r_workload` 指向其他模型的工作负载时，改为打开 `r_model` 的默认工作负载。
- `r_x` 选择 X 轴：`p50` 单条视频耗时（默认）、`videosPerGpuHour` 或 `gpus`，未知取值使用默认值。页面的 `i_vwork`、`i_prec` 和 `i_vx` 对应 `r_workload`、`r_prec` 和 `r_x`；`i_vpoint` 与 `i_vat` 仅影响展示。
- `rows[]` 每个部署一项：`{ key, runId, pointId, hwKey, engine, gpus, concurrency, precision, date, x, validClips, powerValid, powerSamples, kjPerClip, itKjPerClip, facilityKjPerClip, wattsPerGpu, itWattsPerGpu, facilityWattsPerGpu, systemPower, percentTdp, peakWattsPerGpu, tdpWatts }`。`kjPerClip`、`wattsPerGpu` 与 `percentTdp` 为 History 中的 GPU 实测值。功率无效的部署保留该行，所有功耗字段为 null，不填 0。
- IT 与数据中心字段由 token 数据所用的服务器功耗模型根据每 GPU 实测功率估算；不足一台机箱的部署按其 GPU 数分摊。
- 数据中心 = IT × PUE；每条视频的值按这两项功率与实测功率之比缩放 `kjPerClip`。
- `pue`（可选，须为有限值且不小于 1）替换模型假定的 PUE（风冷 1.3，液冷 1.1），作用于数据中心字段、`systemPower.pue` 与 `powerBreakdowns`，并在 `params.pue` 中回显；省略时响应不变。其他视图带上该参数返回 400。
- 功耗模型没有视频状态，因此视频按 `fixed-seq-len` 估算（CPU 为建模值，scale-out 关闭）。
- `systemPower` 给出模型版本、运行状态、PUE 与机箱口径，或为 `{ status: 'unsupported', reason }`（A100 为 `hardware`），此时 IT 与数据中心字段为 null。
- `powerBreakdowns` 与 inference 视图结构相同，每种 GPU 与精度一条序列。各点带部署 `key`、`gpus` 及每 GPU 的实测 GPU、建模服务器与数据中心部分，总和为 `totalWattsPerGpu`。单 GPU 数据与功率曲线由 `view=detail` 提供（`powerChips`、`powerTrace`）。
- `headroom[]` 每个有实测功率的部署一行，按硬件注册表顺序再按 GPU 数排列：`{ key, hwKey, gpus, precision, avgWatts, peakWatts, tdpWatts, peakPercentTdp, headroomPercent, sizingGainPercent }`。History 没有 P90，因此以观测峰值代替：`headroomPercent = 100 − peakPercentTdp`。`sizingGainPercent` 比较按峰值加 token 默认 10% 余量规划与按 TDP 规划时每 GW 的 GPU 数。没有峰值记录时峰值字段为 null。
- `unavailable` 说明 P75/P90（`p90`）与 token 单位（`tokenUnits`）为何不适用。

### Landing-page Huawei link

The English and Chinese landing pages link Huawei Ascend 950PR results to
`/ubx/huawei/core-memory-profile` and `/zh/ubx/huawei/core-memory-profile`, respectively,
with the uBenchX subtitle. The logo and result button are presentation-only
navigation and do not prefetch OperatorX. The uBenchX API covers this
destination: `hardware=huawei&test=core-memory-profile` returns the Ascend profile
the page draws.

中文：英文和中文首页的华为 Ascend 950PR 入口显示 uBenchX 副标题，分别链接至
`/ubx/huawei/core-memory-profile` 和 `/zh/ubx/huawei/core-memory-profile`。
Logo 和结果按钮仅用于导航，不再预取 OperatorX 数据。目标页面沿用现有 uBenchX API：
`hardware=huawei&test=core-memory-profile`。

### Landing-page MiniMax M3.1 Flash link

The English and Chinese landing pages link MiniMax M3.1 Flash to
`/infx/inference/minimax-m31-flash` and `/zh/infx/inference/minimax-m31-flash`. This
featured row is presentation-only navigation to an existing AgentX model view.
It changes no data selectors, defaults, calculations, or API contracts; use the
existing inference view API for its results.

中文：英文和中文首页的 MiniMax M3.1 Flash 入口分别链接至
`/infx/inference/minimax-m31-flash` 和 `/zh/infx/inference/minimax-m31-flash`。这条推荐入口仅用于
导航至现有 AgentX 模型页面，不改变数据筛选条件、默认值、计算逻辑或 API 契约；结果仍由
现有推理视图 API 提供。

### Landing-page Kimi K3.1 Pro link

The English and Chinese landing pages list Kimi K3.1 Pro in place of Muse Spark
Open, linking to `/infx/inference/kimi-k31-pro` and `/zh/infx/inference/kimi-k31-pro`.
`/compare` lists both models. This is presentation-only navigation to an existing
AgentX model view; use `model=Kimi-K3.1-Pro&scenario=agentic-traces` with the
existing inference view API for its results.

中文：英文和中文首页以 Kimi K3.1 Pro 替换 Muse Spark Open，分别链接至
`/infx/inference/kimi-k31-pro` 和 `/zh/infx/inference/kimi-k31-pro`；`/compare` 仍同时列出这两个模型。
这条入口仅用于导航至现有 AgentX 模型页面；如需查询结果，可向现有推理视图 API 传入
`model=Kimi-K3.1-Pro&scenario=agentic-traces`。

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

### OperatorX compact reads

OperatorX's page-owned comparison endpoint reads versioned per-run projections
prepared atomically during ingestion, fetched in one revision-aware SQL query.
It returns the same cases, defaults,
measurements, statuses, backend attribution, and revision-safe timeline references
as the raw reader. Old or unbackfilled runs retain raw-reader fallback; partial
storage reads are never cached. Profiling artifacts are fetched only for details.
This changes storage and latency, not public selectors or numerical semantics;
there is no additional public OpenAPI operation. See `docs/operatorx.md` for migration,
read-role privileges, backfill, warming, and reproducible benchmark instructions.

中文：OperatorX 的页面专属对比接口优先读取写入时生成的精简记录，保留原有用例、默认值、
测量值、状态、backend 和时间线来源。旧运行可回退至原始读取路径；部分读取失败的响应
不会缓存。此改动优化存储读取和延迟，不改变公开筛选条件或计算，也不新增公开 OpenAPI 接口。

### Parallel timeline reads

Timeline reads share one raw fetch per run, with at most four runs concurrent.
Request order, revision checks, missing/null results, and error handling are preserved.

中文：时间线按运行复用读取，最多四个运行并发；保留请求顺序、revision 校验、缺失结果和错误处理。

### Shared merged-comparison cache

Optional revision-keyed Blob caching reuses merged comparisons without changing
selectors or results. Partial/replaced revisions stay uncached. Configuration,
isolation, invalidation, and remaining run-list cost: `docs/operatorx.md`.

中文：可选的 Blob 缓存按 revision 复用合并结果，不改变筛选条件或数值；部分失败及已替换
revision 不会缓存。配置、隔离和清除规则见 `docs/operatorx.md`。

OperatorX presentation-only exclusions: deferred mounting and landing-link intent
prefetch use existing APIs and preserve both locales' selectors and measurements.

## Model architecture coverage

Arrow diagrams expose the same attention-layer categories and exact layer counts
as this catalog. `alternatingLayers` groups repeated layer types; use
`alternatingNote` / `alternatingNoteZh` for their interleaving, rather than
interpreting the categories as contiguous blocks. Expanding a Transformer or FFN
block is presentation only and does not change the returned data.

DeepSeek V4.1 Flash returns `encoderDecoder` with `encoderLayers: 20`,
`decoderLayers: 20`, `encoderSlidingOnlyLayers: 2`,
`globalKVSource: "final-encoder-hidden-states"`, and
`decoderAttention: "joint-local-swa-and-shared-global-kv"`.
`attentionLabel: "CSA2"` names the mechanism, and
`conditionalMemoryName: "Engram"` identifies the separate memory table.
The encoder is causal. Decoder attention combines shared encoder-derived global
KV with each layer's local sliding-window KV in one sparse-attention operation;
there is no separate T5-style cross-attention block. Prefill/decode active counts
remain separate, and conditional-memory parameters remain outside the backbone
count. Component-summary `diagramStages` cards are replaced by these structured
fields and expandable arrow diagrams.

`GET /api/v1/views/model-architectures` returns the same `MODEL_ARCHITECTURES`
registry used by `/model/<slug>`, `/zh/model/<slug>`, and dashboard diagrams.
Omit `model` for all entries, or pass an exact display name such as `Kimi-K3` or
a canonical compare slug such as `kimi-k3`. Empty values, aliases, unknown
parameters, and repeated parameters return 400. No `format` parameter is accepted.
The response is JSON with `view`, `apiVersion`, resolved `params.model`, and
`models: [{ slug, architecture }]`; `slug` is null for a registry model without
a canonical compare slug. No authentication is required. Successful responses
use `Cache-Control: public, max-age=0, s-maxage=300`.

| Surface or control                                                                                     | Read-only coverage                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model architecture selection                                                                           | `model` selects one entry; omission returns all registry entries, including hidden models.                                                                    |
| Parameter counts, dimensions, context, attention, FFN, expert routing, optional architectural features | `architecture` preserves registry values exactly; parameter counts are in billions, dimensions/context in exact counts. Missing optional fields stay omitted. |
| Vendor provenance and model identity                                                                   | Preserve `architecture.sourceUrl`, `architecture.model`, and `slug`; related checkpoints can share a model identity.                                          |
| English and Chinese model architecture pages                                                           | Both render the same facts; bilingual pattern notes are included when supplied.                                                                               |
| Diagram expansion, collapse, layout, tooltip visibility and navigation                                 | Presentation only; these controls do not change architecture facts.                                                                                           |
| Model-page benchmark controls and unofficial overlays                                                  | Existing `inference` view; this architecture catalog does not read benchmark data or unofficial runs.                                                         |
| Static model editorial prose                                                                           | Discover through the existing model pages and text feeds; no separate measurement calculation.                                                                |
| Credentials, private artifacts, feedback and administration                                            | Excluded: sensitive data or mutation operations, unrelated to public architecture specifications.                                                             |

Do not treat rounded vendor parameter totals as exact checkpoint tensor counts,
and retain any advertised-context qualification alongside the configured length.
For causal encoder-decoder models preserve separate prefill and decode active
counts when supplied. Conditional-memory and auxiliary-module accounting is
model-specific; retain the registry's accompanying features and source link.

### Model-specific architecture coverage

- `deepseek-r1`: read the model-specific architecture facts and source link with `model=deepseek-r1`.
- `deepseek-v4`: read the model-specific architecture facts and source link with `model=deepseek-v4`.
- `llama-3-3-70b`: read the model-specific architecture facts and source link with `model=llama-3-3-70b`.
- Hidden Llama 3.1 70B: use exact display name `Llama-3.1-70B-Instruct-FP8-KV`; its catalog slug is null.
- `gptoss-120b`: read the model-specific architecture facts and source link with `model=gptoss-120b`.
- `kimi-k3`: read the model-specific architecture facts and source link with `model=kimi-k3`.
- `minimax-m27`: read the model-specific architecture facts and source link with `model=minimax-m27`.
- `minimax-m3`: read the model-specific architecture facts and source link with `model=minimax-m3`.
- `minimax-m31-flash`: read the model-specific architecture facts and source link with `model=minimax-m31-flash`.
- `muse-spark-open`: read the model-specific architecture facts and source link with `model=muse-spark-open`.
- `deepseek-v41-flash`: read the model-specific architecture facts and source link with `model=deepseek-v41-flash`.
- `glm-5-1`: read the model-specific architecture facts and source link with `model=glm-5-1`.
- `glm-5-3`: read the model-specific architecture facts and source link with `model=glm-5-3`.
- `qwen-3-5`: read the model-specific architecture facts and source link with `model=qwen-3-5`.
- `qwen-3-8-flash-next`: read the model-specific architecture facts and source link with `model=qwen-3-8-flash-next`.
- `qwen-3-8-27b`: read the model-specific architecture facts and source link with `model=qwen-3-8-27b`.
- `qwen-3-8-27b-eager`: read the model-specific architecture facts and source link with `model=qwen-3-8-27b-eager`.

### GPU specification networking

For rated per-chip TDP, read `hardware[].tdpW` from
`GET /api/v1/views/options`. B300 (`key=b300`) uses 1100 W, matching the
English/Chinese chip tables and SEO descriptions. This is separate from its
unchanged 1.9 kW all-in provisioned power reference. `tdpW` is `null` for a chip
without a verified TDP (Trainium3, `key=trn3`): its points are omitted from GPU
Level Provisioned (TDP) energy and from every % of TDP, headroom and sizing
result, while All in Provisioned still uses its published all-in power.

`GET /api/v1/views/gpu-specs` shares its hardware source with `/infx/gpu-specs` and the
English/Chinese chip pages. GB200 NVL72 includes ConnectX-7 400G InfiniBand NDR per
GPU; GB300 NVL72 includes ConnectX-8 800G InfiniBand XDR per GPU. Their inter-rack
switch/topology fields remain null (unspecified), not their NICs. The
`metric=scaleOutBandwidth` ranking includes 400 and 800 Gbit/s respectively, in JSON
and CSV. MI355X's scale-up technology is fourth-generation Infinity Fabric.
`chips=h100-sxm,mi355x` keeps only those chips in `chips`, `ranking`, `radar.series` and
CSV; omitted or empty means all. `rank` still counts every chip, so a filtered ranking can
start above 1. `radar.series[].values` follow `radar.metrics` in order, each divided by
that metric's `max` over all chips, selected or not. Null means the chip has no value
(FP4 on H100, for example), not zero.
Chinese ownership-tier wording denotes owning hardware at hyperscaler purchase
volume, not a rental quote; the wording does not change the underlying TCO rates.

Vendor-series colors are presentation-only. Huawei/Ascend series use a shared, theme-aware amber identity across the chart generators; historical dates and high-contrast configurations may use related shades. Colors do not change API measurements, hardware identities, filters or normalization references. Sequential heatmap scales encode values rather than vendor identity.

### Huawei small-message bandwidth extension

`test=mem-bw&gpu=Huawei%20950PR` covers 51 sizes, 8 B through 16 GiB. The nine 8 B–2 KiB points have 360 observations each from a separate CANN 9.2.1 run. `metadata.smallMessageExtension` preserves its date, versions, board, size range, 4096-byte slot stride, archive digest and cache qualification. The original metadata and all 42 measurements from 4 KiB upward are unchanged. These graph-amortized rates include possible cache residency and are not isolated-copy latency or cold-HBM bandwidth.

### Trainium3 copy bandwidth

`test=mem-bw&gpu=Trainium3%20(1%20chip)` returns 390 full-chip sizes, 32 B through 16 GiB: four LNC=2 logical cores (all eight NeuronCores) copy a quarter of the bytes each at the same time, and the time is the slowest core's. `gpu=Trainium3%20(1%20NeuronCore)` returns 431 sizes, 8 B through 8 GiB, for one physical NeuronCore at LNC=1 copying within its HBM stack. `metadata.unit` is `chip` or `core`. The bare `gpu=Trainium3` is not a key and returns 400. `timeMs` is the median on-device execution time of an NKI HBM-to-HBM `dma_copy` from the neuron-explorer profiler, not host time, so do not compare latency-bound sizes (below about 1 MiB) with the host-timed GPU rows. MBU divides by 4,900 GB/s for the chip and by 1,225 GB/s for one NeuronCore, the quarter of the chip figure that belongs to the HBM stack the core copies within; `peakBandwidthSource` says which. `bytesCapturedFraction` is the share of the copied bytes that the profile recorded; copied values are not compared with a reference.

Chips fall into two speed bins about 8% apart, and both series come from a faster-bin chip. `metadata.chipVariation.survey` gives the counts (17 of 48 surveyed chips are in the faster bin), `metadata.plateauGbps` the plotted chip's plateau (4,284.408 GB/s for the full chip, 1,063.712 GB/s for one NeuronCore) and `metadata.chipVariation.slowBinPlateauGbps` a slower-bin chip's (3,947.462 and 972.622 GB/s). Name the bin when you quote a Trainium3 plateau. `metadata.sourceUrl` and `sourceSha256` pin the upstream InferenceX result file, and `metadata.sourceSeries` its series name.

Trainium3 has no `tpc-skyline`, `sm-l2-distance` or `core-memory-profiles` data: those tests return 400 for a Trainium3 key, and `test=all` leaves their sections empty. Smaller markers for densely sampled series and three-significant-digit size labels (`4.56 MiB`) are presentation-only.

### Trainium3 microbenchmark set

`GET /api/v1/views/ubenchx?hardware=trainium3&test=<slug>` returns one Trainium3 microbenchmark, the data of the `/ubx/trainium3/<slug>` page. `test=all` (the default with `hardware=trainium3`) returns `tests` and `results` keyed by slug. `gpu` is not accepted with `hardware=trainium3`; an unknown test returns 400 with the allowed slugs. The benchmark-set switcher at the top of the uBenchX pages maps to this parameter: "Cross-hardware" is `hardware=all`, "Trainium3" is `hardware=trainium3`.

Every result has the same shape: `metadata.sources` (the upstream InferenceX result files with `commit`, `sha256` and `url`), `metadata.run`, `metadata.method`, `metadata.limitations`, and `charts`; some tests add `tables` and `extras`. A chart has `id`, `x` (`key`, `unit`, `scale`), `metrics` (`key`, `unit`; `derived: true` when the shared transform computes it from measured columns), `dimensions`, `references` (specification or model values, never measurements) and `series`, whose `rows` are objects keyed by column. A missing measurement is `null`. Page selectors (direction, scope, metric, comparison) and the legend toggles are presentation-only: one response holds every chart, column and series. Quote `metadata.limitations` with any number you report, and say that a reference is a specification, not a measurement.

#### `hbm-bandwidth`

DMA bandwidth between HBM and the on-chip SBUF on one `trn3.48xlarge` (silicon revision v2, LNC=1, fp16). Charts `one-neuroncore` (NeuronCore 0 alone, median of 3 profiled executions) and `full-chip` (eight NeuronCores at once: each core's median of 4 executions, added). Series keys are `<direction>_<descriptor_mode>` with `direction` `load` (HBM to SBUF) or `store` (SBUF to HBM) and `descriptor_mode` `static`, `hwdge` or `swdge`. x is `transfer_bytes`, the bytes of one `dma_copy` (65,536 to 4,194,304). `bandwidth_gbps` is burst payload over the burst window of the on-device trace, each byte counted once; `mbu_pct` is memory bandwidth utilization (MBU), that bandwidth as a percentage of the chart reference (4,900 GB/s for the chip, 612.5 GB/s for one NeuronCore). `one-neuroncore` rows also carry `bandwidth_min_gbps`, `bandwidth_max_gbps`, `executions`, `copies`, `total_bytes`, `packet_bytes`, `dma_engines`, `burst_us` and `whole_kernel_gbps`; `full-chip` rows carry `core_0_gbps` to `core_7_gbps`, `alone_gbps` (one NeuronCore alone in the same session), `per_neuroncore_gbps`, `slowest_neuroncore_gbps`, `fastest_neuroncore_gbps` and `change_from_alone_pct`. `captured_fraction` below 1 marks a partial capture: `store_static` at 131,072 bytes holds half of its burst. Do not compare these values point for point with `test=mem-bw` Trainium3 rows: that benchmark copies HBM to HBM, counts each byte twice and times the whole kernel.

The page draws one graph with three controls. Memory access shows the `load_*` or the `store_*` series. Scope is a multi-select: NeuronCore is chart `one-neuroncore` and Chip (8× NeuronCores) is chart `full-chip`, so the legend entry `<mode>` under the heading `1 NeuronCore` is the `one-neuroncore` series of that mode and the one under `1 chip` the `full-chip` series. Y-axis plots `bandwidth_gbps` or `mbu_pct`; with both scopes selected the page offers only `mbu_pct`, because the two scopes differ about eightfold in GB/s. All three are presentation-only: one response holds both directions, both charts and both metrics for every row.

#### `psum-sbuf-bandwidth`

- What it is: how fast VectorE and ScalarE read fp32 tiles from PSUM into SBUF with `tensor_copy` on one NeuronCore (trn3.48xlarge, Trainium3 silicon revision v2, LNC=1, Neuron SDK 2.33, NKI 0.7). Each point is one burst of 1,024 back-to-back copies per engine, timed by the on-device profiler. This is not HBM bandwidth; that is `test=hbm-bandwidth` and stays in GB/s.
- Charts: `each-engine-alone` (series `scalar`, `vector`; 7 points each, 32 KiB to 2 MiB; 2026-11-05; median of 6 profiled executions), `both-engines` (series `scalar`, `vector`; 6 points each, 32 KiB to 1 MiB per engine; 2026-11-06; median of 3), `both-engines-combined` (series `combined`; 6 points).
- Dimension: `engine` with values `scalar`, `vector` (per-engine charts) and `vector+scalar` (combined chart).
- X axis: `copy_bytes` (B, log scale), the bytes of one copy = 128 partitions x 4 bytes x `fdim`. Rows also carry `fdim`, `partition_bytes`, `copies` (1,024 per engine; 2,048 in the combined chart) and `traces`.
- Measured metrics, per-engine charts: `bandwidth_gbps` (GB/s) and `copy_time_ns` (ns), each with `_min_` and `_max_` columns across the profiled executions. `both-engines` rows also carry `alone_bandwidth_gbps`, the same engine's median from the single-engine sweep.
- Measured metrics, combined chart: `scalar_bandwidth_gbps`, `vector_bandwidth_gbps`, `window_bandwidth_gbps` (all bytes over the merged busy window, with min and max) and `window_overlap_fraction`.
- Derived columns (computed once in `result.ts` with the 1.2 GHz clock, marked `derived`): `bytes_per_cycle` = `bandwidth_gbps` / 1.2 (B/cycle); `copy_time_cycles` = `copy_time_ns` x 1.2 (cycles); `mbu_pct` (memory bandwidth utilization, MBU: `bytes_per_cycle` as a percentage of 512, or of 1,024 in the combined chart); `overhead_cycles` = `copy_time_cycles` - `copy_bytes` / 512; `trace_spread_pct` = (max - min) / median x 100; in `both-engines` also `alone_bytes_per_cycle` and `change_from_alone_pct`; in `both-engines-combined`: `scalar_bytes_per_cycle`, `vector_bytes_per_cycle`, `bytes_per_cycle` (their sum), `bandwidth_gbps` (the sum in GB/s), `window_bytes_per_cycle`, `window_overlap_pct`.
- References: `engine_ceiling` = 512 B/cycle and `engine_ceiling_gbps` = 614.4 GB/s on the per-engine charts; `both_engines_ceiling` = 1,024 B/cycle and `both_engines_ceiling_gbps` = 1,228.8 GB/s on the combined chart. They are a model ceiling (one fp32 per partition per cycle on 128 partitions), not measurements.
- Table `per-copy-fit` (one row per engine, least-squares line of time per copy against copy size over the 7 single-engine points): `fixed_ns`, `streaming_gbps`, `max_abs_error_ns`, `points`, `fixed_cycles`, `streaming_bytes_per_cycle`. ScalarE: 6.827 ns = 8.19 cycles; VectorE: 12.603 ns = 15.12 cycles; both stream at 512.0 B/cycle.
- Extras: `engine_clock_ghz` 1.2, `partitions` 128, `bytes_per_partition_per_cycle` 4, `engine_ceiling_bytes_per_cycle` 512.
- Flags: none. No point is flagged or missing inside the measured sweeps; executions of one point agree within 0.003%.
- Headline values: alone, ScalarE reads 453.9 B/cycle at 32 KiB and 511.0 at 2 MiB; VectorE 413.9 and 510.1. With both engines, the sum is 867.8 B/cycle at 32 KiB and 1,018.2 at 1 MiB per engine. The largest change from running both engines is ScalarE at 256 KiB: -0.21%.
- Caveats an agent must state:
  - Cycle units use a configured 1.2 GHz engine clock from the profiler metadata, not a measured live clock. GB/s values are the profiler's own; B/cycle values are GB/s divided by 1.2.
  - 512 and 1,024 B/cycle (614.4 and 1,228.8 GB/s) are model ceilings. No measured point reaches them: the highest are 511.0 B/cycle for one engine and 1,018.2 for both.
  - The combined series is a sum of two per-engine rates, each over its own busy window, computed by the dashboard; upstream publishes no script for it. The measured merged-window aggregate (`window_bytes_per_cycle`, 827.8 to 1,016.0) is lower because the windows overlap 91.2% to 99.6%.
  - The both-engines sweep stops at 1 MiB per engine; there is no 2 MiB point with both engines and none may be inferred.
  - The fixed cost per copy is the intercept of a fit, not a directly timed quantity.
  - One NeuronCore, LNC=1, fp32 only, 128 partitions; other data types, LNC settings and NeuronCores were not measured. The copied data is not checked against a reference. PSUM holds memset constants and the kernels run no matmul.
  - GpSimd cannot access PSUM, so it has no series.
- The page draws the three charts in one graph. The legend entry `<engine>` under the heading `Each engine alone` is the `each-engine-alone` series of that engine, the one under `Both engines at once` its `both-engines` series, and `ScalarE + VectorE` under that heading the `both-engines-combined` series. Its Y-axis selector plots `bytes_per_cycle`, `mbu_pct` or `copy_time_cycles` (which the combined chart does not have). The selector and the legend toggles are presentation-only: one response holds all three charts and every metric.

#### `systolic-array`

- An explanatory model, not a measurement. `charts` is `[]`, `metadata.sources` is `[]` and `metadata.run` is `{}`. State that nothing in it was observed on hardware, and do not present its cycle counts as Trainium3 timings.
- `extras.model` is the page's default: `k` = 4 array rows, `m` = 4 array columns, `n` = 5 moving columns, `steps` = `n + k + m - 2` = 11 MultiplyMoving cycles, `stationary` and `schedule`.
- `stationary` has K x M entries `{ row, column, i, k }`: the processing element (PE) at array row `row` (= k), column `column` (= i) holds xT[i][k], the stored element x[k][i].
- `schedule` has `steps + 2` frames (13 at N = 5): the empty array, LoadStationary, then one frame per MultiplyMoving cycle. A frame has `step` (its index), `phase` (`empty`, `LoadStationary` or `MultiplyMoving`), `cycle` (null in the first two frames, then 0 to `steps - 1`), `loaded`, `waiting` (`{ k, j, slot }`: y[k][j] is still queued and enters in `slot` cycles), `entering` (`{ k, j }`), `products` (`{ i, k, j, terms }`: the PE at row k, column i adds xT[i][k] * y[k][j] to z[i][j], which then holds `terms` of its K products), `written` (`{ i, j }`: written to PSUM row i, column j at the end of this cycle) and `accumulated` (M x N matrix of products added to each output so far).
- Timing rules of the model: y[k][j] enters row k at cycle `j + k`; the row-k product of z[i][j] is added at cycle `i + j + k`; z[i][j] is written at the end of cycle `i + j + K - 1`; the last output is written in cycle `N + K + M - 3`.
- `extras.variants` holds the same model at `n` = 3 (9 cycles, 11 frames) and `n` = 8 (14 cycles, 16 frames). These are the page's "Moving columns (N)" options; there is no request parameter for N.
- Instruction names are `LoadStationary` and `MultiplyMoving`, as in AWS's NKI documentation; the Neuron profiler lists them as LDWEIGHTS and MATMUL. The article spells the second one "MovingMultiply".
- For the engine's 128 x 128 array the same model gives N + 254 cycles. That is a model count; measured latency and initiation interval are in `test=matmul-performance`. The 4 x 4 drawing's N + 6 is the model's total for a 4 x 4 array and is not the measured initiation interval.
- Not modelled, and to be said when the model is quoted: pipeline stages inside a PE, fixed per-instruction overhead, the time LoadStationary takes, overlapping instructions and several matmuls in flight, row tiling, the FP8 double-row and MX modes, data types and precision, PSUM accumulation across matmuls, throttling.

#### `matmul-performance`

Tensor Engine matmul speed per mode on one Trainium3 NeuronCore (LNC=1), from ten public CSVs pinned by commit and SHA-256.

- Charts: `n-sweep-alternating` (7 modes, 87 points), `n-sweep-back-to-back` (3 modes, 36 points), `m-sweep-back-to-back` (BF16 at N = 128, 512, 4,096; 15 points), `m-sweep-alternating` (BF16 at N = 512; 5 points). The page draws the two N sweeps, chosen by its Workload selector, without the two untiled series: 5 modes and 61 points for `n-sweep-alternating`. The two M sweeps and the untiled series are returned by the API only. The page's Y-axis and Workload selectors and its legend toggles are presentation-only.
- Modes (`series.key`): `bf16`, `fp8_double_row`, `mxfp8_full_array`, `mxfp8_kp64_tiled`, `mxfp8_kp64_untiled`, `mxfp8_kp32_tiled`, `mxfp8_kp32_untiled`. The page draws the first three and the two row-tiled ones; `mxfp8_kp64_untiled` and `mxfp8_kp32_untiled` are API-only. MXFP4 has no sweep here; it is only in the power-throttling test.
- Measured metrics: `throughput_tflops` (TFLOP/s), `ii_cycles` and `latency_cycles` (cycles of the 2.4 GHz Tensor Engine clock), `ii_ns`, `latency_ns`. Derived: `flop_utilization_pct` (throughput over the row's `peak_tflops`; the page's FLOP Utilization), `speedup_over_bf16` (N sweeps; null where BF16 has no point at that N; on the page a tooltip value, not a graph), `sustained_tflops`.
- Every value is the median over the kept executions of one 1,024-matmul burst and covers the full-rate window only. `executions_profiled`, `executions_kept`, `executions_dropped` and `executions_superseded` say how many executions stand behind a point; `throughput_min_tflops` and `throughput_max_tflops` give their range.
- `executions_rethrottled > 0` means the engine throttled again inside the burst: quote `sustained_tflops` and `sustained_ii_cycles` next to the full-rate value, and `full_rate_matmuls_min`/`max` for how short the full-rate window was (5 to 6 of 1,024 matmuls for untiled Kp = 32 at N = 1,024). BF16 alternating at N = 8 is 13.74 TFLOP/s at full rate and 7.86 TFLOP/s sustained.
- `peak_tflops` (78.6432, 157.2864 or 314.5728) and the model columns `ii_model_cycles` (N), `ii_fit_cycles` (N + 6), `latency_model_cycles` (N + 254) and `latency_fit_cycles` (N + 393) are arithmetic, not measurements. For the untiled Kp = 64 and Kp = 32 kernels the peak is the busy share of the array (157.2864 and 78.6432).
- For `mxfp8_kp64_tiled` and `mxfp8_kp32_tiled`, `ii_cycles` is the interval between consecutive instructions across the 2 or 4 row tiles, about a half or a quarter of the untiled interval; do not compare it with `ii_model_cycles` or `ii_fit_cycles`, which describe one instruction at a time. `latency_cycles` is still one instruction.
- MXFP8 back-to-back at N = 1,024, 2,048 and 4,096 runs at 272 TFLOP/s, 10% to 11% below the alternating kernel at the same N (303 to 306 TFLOP/s), with an interval 15% above N + 6; upstream does not explain it.
- The `omitted-points` table lists five shapes that were measured but are not in a chart: three PSUM-limited row-tiling shapes and two untiled Kp = 32 shapes with no full-rate window. Do not interpolate across a missing N.
- These are full-rate, single-NeuronCore numbers. Do not present them as sustained or whole-device rates.

#### `power-throttling`

- Source: six files of `ubenchX/full_chip_matmul/results/` (prefix `trn3n_48xlarge_rev2_2026-11-24_full_chip`) at InferenceX commit `4998be6aaa5d45258471178082ee7935ceb4fa60`; one Trainium3 of one trn3n.48xlarge, silicon revision v2, LNC=1, Neuron SDK 2.33, NKI 0.7, 2026-11-24.
- Chart `overview`: 4 series `<scope>_<clock>` (dimensions `scope` = `one-neuroncore` | `eight-neuroncores`, `clock` = `2400mhz` | `2000mhz`), 4 rows each (`precision` = `bf16` | `fp8-double-row` | `mxfp8` | `mxfp4`; x `precision_index` 0 to 3), 16 runs keyed `run` = `<precision>_<scope>_<clock>`. Measured: `duty` (fraction of TensorE clock cycles that stream a matmul column, mean over the window), `level_255` (driver throttle level, of 255), `te_clock_ghz` (GHz), `host_tflops` (TFLOP/s, host-timed), `samples`, `window_from_s`, `window_to_s`, `run_s`, `k`, `m`, `n`, `neuroncores`, `kernel`, `profile`, `one_neuroncore_host_tflops`. Derived: `utilization_pct` and `allowed_pct` (% of the TensorE peak at the run's own clock), `utilization_ref_pct` and `allowed_ref_pct` (% of the peak at 2.4 GHz), `clock_ghz`, `peak_tflops`, `host_utilization_pct`, `scaling_vs_one_neuroncore_pct`.
- Chart `timeline`: 16 series keyed by run (dimensions `precision`, `scope`, `clock`), x `time_s` (s), 3,830 samples at 0.5 s (119 to 120 per one-NeuronCore run, 358 to 359 per eight-NeuronCore run). Measured: `duty`, `level_255`, `core_<0..7>_duty`, `core_<0..7>_level_255`, `core_<0..7>_tflops` (runtime core order). Derived: the four percentages, `utilization_min_pct`, `utilization_max_pct`, `level_min_255`, `level_max_255`, `tflops` (TFLOP/s, sum over the running NeuronCores), `allowed_tflops` (TFLOP/s, `allowed_pct` / 100 x the run's `peak_tflops`: the throughput the throttle level allows), `tflops_per_neuroncore` (the sum over the number of running NeuronCores) and the flags `in_average`, `probe_active`, `partial_interval`, `level_settling`.
- Tables: `probes` (one profiler probe per run: `start_s`, `duration_ms`, `level_mean`, `level_first_200ms`, `level_last_1s`, `sources`) and `probe_sources` (`run`, `source`, `k_min`, `k_max`, `n`, `share_pct`, `events`).
- References (chart `overview`): `tensor_engine_peak` (duty 1 = 2 K M FLOPs per clock cycle per NeuronCore; a model, not a measurement), `full_rate` (level 255), `reference_clock` (2.4 GHz). A 2.0 GHz run cannot exceed 83.3% on the 2.4 GHz scale.
- An `overview` value is the mean over 90 s <= t < 168 s for eight NeuronCores (156 samples) and 3 s <= t <= 48 s for one (90 samples): exactly the `timeline` rows with `in_average`.
- The page draws one graph with three selectors, all presentation-only: Profile (`clock` = `2400mhz`, Default and the default, or `2000mhz`, Clock-limited), Y-axis and Scope (`eight-neuroncores`, the default, or `one-neuroncore`). Changing Profile keeps the axes and moves each precision's line and band to the other profile's rows in half a second (at once for a reader who asks for reduced motion); the motion draws no values of its own. It shows the four `timeline` series of that scope and clock, each precision as a line of what it achieved with a shaded band above it up to what the chip allowed. The Y-axis picks the pair of columns (line, upper edge of the band): Throughput, the default (`tflops`, `allowed_tflops`, TFLOP/s), FLOP Utilization (`utilization_ref_pct`, `allowed_ref_pct`, % of the peak at 2.4 GHz under both profiles) or Normalized FLOP Utilization (`utilization_pct`, `allowed_pct`, % of the peak at the profile's own clock). A point is drawn at `time_s`, and a line leaves out the rows with `probe_active` or `partial_interval`. The y range of a scope and y axis is the same under both profiles. The legend has one entry per precision with its K under the heading `1 chip` or `1 NeuronCore` and carries no value; the allowed rate is the shaded region, not a legend entry. A tooltip gives the sample's achieved and allowed values on all three y axes and the achieved and allowed means over the rows with `in_average`: for MXFP8 on 1 chip 1,727.2 of an allowed 1,860.7 TFLOP/s at 2.4 GHz and 1,773.0 of 1,914.4 at 2.0 GHz. One response holds all sixteen series and every column.
- Headline values, eight NeuronCores, utilization / allowed rate in % of the own-clock peak: at 2.4 GHz BF16 97.7 / 99.2, FP8 double-row 90.0 / 91.4, MXFP8 68.6 / 73.9, MXFP4 86.1 / 87.5; at 2.0 GHz BF16 97.7 / 99.2, FP8 double-row 97.8 / 99.2, MXFP8 84.5 / 91.3, MXFP4 97.7 / 99.2, which is 81.5, 81.5, 70.5 and 81.4 of the 2.4 GHz peak.
- Caveats an agent must state: sysfs does not attribute the throttle ("Source attribution unavailable" in every sample); the cause is known only from a profiler probe of about 2 s on core 0 near the end of each run, so do not present a per-source breakdown over time. Rows with `probe_active` are disturbed by the probe and are outside every mean. The first sample of a one-NeuronCore run is a partial interval. 100% is a model and the counter units are inferred, not documented by AWS. An unthrottled running NeuronCore reads level 253 of 255 (99.2%). One Trainium3 of one node on one day; upstream's second node was throttled more. Power and temperature were not measured. MXFP4 with eight NeuronCores is 86.1%, not the article's "around 90%". Host-timed values differ slightly (MXFP8 68.7% and 84.3%).

#### `transcendental-functions`

- Source: `ubenchX/trn3_exp_bw/results/` of InferenceX `4998be6aaa5d45258471178082ee7935ceb4fa60`: `trn3_48xlarge_rev2_2026-11-06_act.csv` (trn3.48xlarge) and `trn3n_48xlarge_rev2_2026-11-24_exp.csv` (trn3n.48xlarge). One NeuronCore, LNC=1, 128 partitions, silicon revision v2. Each kernel is a burst of 1,024 instructions that each read one `[128, fdim]` tile from SBUF and write one back; every value is the median of 3 profiled executions.
- Charts: `softmax-fp32` (2 series, 20 points: `exp_vector_softmax`, `exp_scalar_softmax`; 2026-11-06), `softmax-bf16` (3 series, 30 points: `exp_vector_softmax`, `exp_vector_softmax_bf16`, `exp_scalar_softmax`; 2026-11-24), `activations` (6 series, 60 points: `act_silu`, `act_sigmoid`, `act_rsqrt`, `act_softplus`, `act_sqrt`, `act_tanh`; 2026-11-06) and the derived `activations-mean` (1 series, 10 points: `act_mean`, the mean of the six activation functions at each `fdim`, with `functions`, `interval_lowest_cycles`, `interval_highest_cycles`, `throughput_lowest_elements_per_cycle` and `throughput_highest_elements_per_cycle`).
- x axis: `fdim`, elements per partition per instruction, log scale, 8 to 4,096 in powers of two (10 sizes).
- Metrics: `throughput_elements_per_cycle` (elements/cycle; input elements of all 128 partitions per clock cycle), `interval_cycles` (cycles; start-to-start interval between consecutive instructions, an initiation interval and not the duration of one instruction) and the derived `datapath_utilization_pct` (%; throughput over `datapath_width_elements_per_cycle`).
- Dimensions: `function` (`softmax_exp`, `silu`, `sigmoid`, `rsqrt`, `softplus`, `sqrt`, `tanh`), `engine` (`vector`, `scalar`), `nki_call` (`nisa.exponential`, `nisa.activation(nl.exp)`, `nisa.activation(nl.<function>)`), `input_dtype` (`fp32`, `bf16`), `output_dtype` (`bf16`, `fp32`), `instance` (`trn3.48xlarge`, `trn3n.48xlarge`), `run_date` (`2026-11-06`, `2026-11-24`).
- Other row columns: `partitions`, `tile_elements`, `input_bytes`, `output_bytes`, `interval_ns`, `interval_min_cycles`, `interval_max_cycles`, `datapath_width_elements_per_cycle`, `input_gbps`, `duration_ns`, `clock_ghz` (1.2), `executions` (3), `extra_instructions`. Derived columns: `lane_elements_per_cycle` (throughput over 128), `fit_interval_cycles`, `fit_residual_cycles` (measurement minus the linear model) and `fit_extrapolated` (true below the fitted range).
- References (a model, not measurements): `vector_fp32_width` 256 and `scalar_fp32_width` 128 elements per cycle from the Trainium3 architecture guide, and in `softmax-bf16` also `vector_bf16_width` 512 (the same 1,024 bytes per cycle).
- Tables: `linear-fits` (11 rows, one per chart and series: `interval_cycles = overhead_cycles + fdim x slope_cycles_per_element` by least squares over `fdim >= fit_min_fdim`, 256 for the 2026-11-06 charts and 512 for `softmax-bf16`, with `lane_elements_per_cycle`, `streaming_input_gbps` and `max_abs_error_cycles`) and `activation-agreement` (10 rows, one per `fdim`: mean, lowest and highest throughput of the six activation functions, their relative spread and `interval_spread_cycles`).
- Flags: none. Every point has three complete profiled executions that differ by at most 0.023 cycles.
- Caveats an agent must state: these are engine issue rates with operands already in SBUF, not memory-bound throughput; the widths and the linear fits are models; cycles come from on-device time at the 1.2 GHz engine clock recorded in each trace; ScalarE shows no latency floor (softmax exp costs about `fdim + 23.1` cycles, the activation functions `fdim + 22.1`), while VectorE holds about 56 cycles per instruction up to `fdim` 64 with FP32 input and up to 128 with BF16 input; the six activation functions agree within 0.002 cycles; gelu, any function on the GpSimd engine, ScalarE with BF16 input and activation functions on VectorE were not measured; `softmax-bf16` is a later run on another instance type, so compare its series with each other and not with `softmax-fp32`; software versions beyond the Neuron SDK 2.33 container image and NKI 0.7 were not recorded.
- The page draws one graph of four curves with a Y-axis selector (`throughput_elements_per_cycle`, `datapath_utilization_pct` or `interval_cycles`; presentation-only): `softmax-bf16/exp_vector_softmax`, `softmax-bf16/exp_vector_softmax_bf16`, `softmax-bf16/exp_scalar_softmax` and `activations-mean/act_mean`. The three softmax curves are one run, so BF16 and FP32 input are compared like for like; `softmax-fp32` and the six `activations` series are served but not drawn.

#### `intra-lnc-communication`

- Page: `/ubx/trainium3/intra-lnc-communication` is not in the Trainium3 menu. The Collectives page draws the `sendrecv` DMA series as its intra-LNC world size, and no page links here; the API serves this test like any other.
- What it is: on-device timing of six NKI kernels that move a message between the two physical NeuronCores of one LNC=2 logical NeuronCore (the two cores that share an HBM stack) on a trn3.48xlarge, Trainium3 silicon revision v2, Neuron SDK 2.33 container (torch-neuronx 2.14.0), NKI 0.7, 2026-11-11 and 2026-11-12. Source: `ubenchX/trn3_lnc_comm/results/*.csv` in SemiAnalysisAI/InferenceX at `4998be6aaa5d45258471178082ee7935ceb4fa60` (five CSVs, sha256 in `metadata.sources`).
- Charts (ids): `sendrecv` (x `message_bytes`, log; series `sr_dma_bf16` 11 points, `sr_gpsimd_bf16` 5), `all-reduce` (x `message_bytes`; `sr_add_bf16` 9, `src_add_bf16` 11, `sr_add_fp32` 8, `src_add_fp32` 8), `shared-hbm` (x `message_bytes`; `shm_barrier_bf16` 11, `local_copy_bf16` 11), `tile-shape` (x `partition_bytes`, log; `local_copy_bf16_512` 8, `local_copy_bf16_2048` 8, `shm_barrier_bf16_512` 4, `shm_barrier_bf16_2048` 3), `partition-bytes` (x `partition_bytes`, linear; `local_copy_bf16_p128_multiple_of_32_bytes` 5, `local_copy_bf16_p128_other` 8). 110 points in all.
- Metrics: `latency_cycles` (cycles of the 1.2 GHz NeuronCore clock; median interval between consecutive operation ends in a burst of 64 back-to-back operations, first 8 discarded) and `bandwidth_gbps` (GB/s, 1 GB = 1e9 bytes; message bytes one NeuronCore receives per operation over that time, one direction; the median of per-row bandwidths, not bytes over the median latency).
- Other row columns: `message_bytes`, `partitions`, `elements_per_partition`, `partition_bytes`, `latency_min_cycles`, `latency_max_cycles`, `latency_ns`, `bandwidth_min_gbps`, `bandwidth_max_gbps`, `transfer_cycles` (first DMA packet start to last packet end), `observations` (6, or 12 where two runs are pooled), `runs`, `chips`, `dma_queue_family`, `source_files`.
- Dimensions: `method` (`sr_dma`, `sr_gpsimd`, `sr_add`, `src_add`, `shm_barrier`, `local_copy`), `dtype` (`bf16`; `fp32` only in `all-reduce`), `message_size_bytes` (`512`, `2048`; `tile-shape` only), `alignment` (`multiple_of_32_bytes`, `other`; `partition-bytes` only).
- Derived columns (null where the counterpart was not measured): `main_dma_over_gpsimd_latency_ratio` (`sendrecv`), `fused_vs_unfused_latency_pct`, `fp32_vs_bf16_latency_pct` and `other_dtype_latency_cycles` (`all-reduce`), `shared_hbm_vs_local_copy_latency_pct` (`shared-hbm`, `tile-shape`), `latency_over_32_byte_partition_ratio` and `other_method_latency_cycles` (`tile-shape`); every chart also has `peak_bandwidth` (true on the series' highest-bandwidth row) and `queue_family_differs`.
- `extras`: `clock_ghz` 1.2, `operations_per_execution` 64, `operations_discarded` 8, `annotations` (the 16 to 32 B band of the tile-shape figure and the 32 B grid of the 128-partition figure; annotations, not measurements) and `summary` (named spans with chart, series, column, x range, min and max: for example `barrier_8_kib_to_128_kib` 15.61 to 19.42 %, `gpsimd_speedup_at_512_bytes` 2.60).
- No reference lines. Flags: `queue_family_differs` is true on five `tile-shape` rows (2 and 4 partitions), timed from `qSyncSpillReload0-Q0` instead of `Q1`; they read 13% to 19% above their neighbours.
- The page's Comparison and Y-axis selectors and its legend toggles are presentation-only: the API always returns all five charts and both metrics.
- Caveats an agent must state: op latency is the steady-state time per operation in a burst, not one isolated call, and for sendrecv it includes cross-core synchronization; each point is one run on one chip (three `partition-bytes` points pool two runs on two chips) and the runs are spread over chips 0 to 9, so chip-to-chip differences are part of most comparisons (only the two `sendrecv` series share a chip at each common size); the article's 10 to 20% core-barrier cost holds only from 8 KiB to 128 KiB (+15.6% to +19.4%), with +7.2% at 512 B, +60.4% at 2 KiB, +4.0% at 512 KiB and -4.4% to -14.7% (shared HBM faster) from 2 MiB to 14 MiB; series end where the method's limit is (gpsimd_dma at 64 KiB, sendrecv + add at 8 MiB), not because a point failed; output data are not checked on hardware; exact driver, runtime and compiler builds and the node are not recorded; one configuration can read slightly differently in different charts because each chart pools the files its article figure used.

#### `collectives`

nccom-test collectives at LNC=2 on bf16 data, from one chip to a four-node UltraServer, on Trainium3 (`trn3.48xlarge`, silicon revision v2) and Trainium3n (`trn3n.48xlarge`), plus one intra-LNC series from an NKI kernel. Eight result files of `ubenchX/trn3_intrachip_cc`, `ubenchX/trn3_internode_cc` and `ubenchX/trn3_lnc_comm` at InferenceX `4998be6a`.

- Four charts, one per collective: `all-gather`, `all-reduce`, `reduce-scatter`, `all-to-all`. 45 series, 1,083 points. A series is one sweep, keyed `<generation>_<configuration>` plus `_sbuf` (SBUF buffers) and `_g2` (one rank per node), for example `trainium3_chip`, `trainium3n_1n_sbuf`, `trainium3_2n_efa_g2`.
- x axis: `message_bytes` (B, log scale), up to 4 GiB. It follows nccom-test: output bytes for all-gather, input bytes for reduce-scatter, buffer bytes per rank for all-reduce and all-to-all. All-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group (8 B at 4 ranks, 128 B at 64, 256 B at 128, 512 B at 256).
- Metrics: `bus_bandwidth_gbps` (GB/s, the nccl-tests bus bandwidth nccom-test reports: algorithm bandwidth x (n-1)/n, doubled for all-reduce, n = ranks of one replica group), `algorithm_bandwidth_gbps` (GB/s, size divided by time), `time_us` (µs, average time of one collective over 50 timed iterations after 10 warm-up iterations). GB is 10^9 bytes. Derived: `trainium3n_vs_trainium3_bus_bandwidth_ratio` and `trainium3n_vs_trainium3_time_ratio` (Trainium3n divided by Trainium3 at the same configuration, buffer, replica grouping and size; `null` without a counterpart).
- Dimensions: `generation` = `trainium3` | `trainium3n`; `scale` = `lnc` (2 ranks, all-gather only) | `chip` (4 ranks) | `node` (64) | `rack` (128, two nodes) | `server` (256, four nodes); `configuration` = `lnc` | `chip` | `1n` | `2n_rack` | `2n_cable` | `2n_efa` | `4n`, where `2n_cable` and `2n_efa` are two nodes in different racks (over the NeuronLink cable between peer nodes, or over EFA between non-peers) and have scale `rack`; `buffer` = `hbm` | `sbuf`; `replica_groups` = `one_group` | `one_rank_per_node` (64 groups of 2 ranks on two nodes); `benchmark` = `nccom-test` | `nki-sendrecv`.
- Intra-LNC series: `trainium3_lnc_sbuf` of the `all-gather` chart (`scale` `lnc`, `buffer` `sbuf`, `benchmark` `nki-sendrecv`) is not an nccom-test run. It is the NKI kernel `nisa.sendrecv` over the standard DMA between the 2 physical NeuronCores of one logical NeuronCore, read as a 2-rank all-gather; here a rank is one physical NeuronCore. `message_bytes` is twice the bytes one NeuronCore sends (1 KiB to 28 MiB for tiles of 512 B to 14 MiB), `bus_bandwidth_gbps` is the median of tile bytes ÷ time per operation over 6 observations (which is output ÷ time x (n-1)/n with n = 2), `algorithm_bandwidth_gbps` is twice that, `time_us` is the median time per operation from the device profile, and `algorithm` is `sendrecv`. It peaks at 572 GB/s at 28 MiB (14 MiB per NeuronCore), the largest size measured. It ran on the Neuron SDK 2.33 container with the data in SBUF, so it is not on the same footing as the nccom-test series; the same medians are the `sendrecv` chart of `intra-lnc-communication`.
- Other row columns: `algorithm` (`Mesh`, `RDH`, `Kangaring`, `Hier` or `Ring`, chosen by the collectives library at that size; `sendrecv` for the intra-LNC series), `source_index` (position in `metadata.sources`), the derived `source_file` and `run_date`, and the flags `peak_bus_bandwidth` and `lowest_time` (first maximum and first minimum of the series).
- Tables: `runs` (74 sweeps: every configuration, buffer and grouping on both generations, with `status` `ok`, `partial`, `failed` or `not_run`, `sizes_passed`, `sizes_without_result`, ranks, `efa_tx_gb`, iterations, `run_date`, `benchmark`, and the flags `world_size_comparison` and `two_node_comparison`); `sizes-without-result` (138 requested sizes with no measurement, `record` = `failed_row` or `no_row`); `replaced-points` (22 one-chip values a later file replaced; the two measurements agree within 0.30%); `source-files`. `extras.scales` gives ranks and nodes per scale, `extras.software` the package versions per generation, `extras.intra_lnc` the kernel, software and sample counts of the intra-LNC series.
- Peak bus bandwidth, all-reduce (GB/s): Trainium3 chip 505 at 64 MiB, node 446 at 4 GiB, rack 445 at 1 GiB, server 424 at 1 GiB, cross-rack NeuronLink 402 at 512 MiB, cross-rack EFA 267 at 2 GiB; Trainium3n node 556 at 512 MiB, rack 561 at 512 MiB, server 525 at 1 GiB.
- Peak bus bandwidth, all-gather: Trainium3 chip 423 at 512 MiB, node 448, rack 446, server 433, cross-rack NeuronLink 423 and EFA 272, all at 4 GiB; Trainium3n node 620 at 2 GiB, rack 631 at 1 GiB, server 606 at 1 GiB. Reduce-scatter: Trainium3 chip 530 at 256 MiB, node 434 at 2 GiB, rack 437 at 2 GiB, server 419 at 1 GiB, cross-rack NeuronLink 396 at 512 MiB, EFA 265 at 2 GiB; Trainium3n node 476 at 4 GiB, rack 487 at 512 MiB, server 461 at 1 GiB.
- All-to-all: Trainium3 chip 294 at 2 GiB, node 32.6 at 2 GiB, rack 30.8 at 64 MiB; Trainium3n node 93.8 and rack 88.4, both at 8 MiB. With one replica group it failed at every size on Trainium3 across racks (NeuronLink and EFA, 25 sizes each) and on four nodes (24 sizes), and was not run there on Trainium3n. With one rank per node (Trainium3 only) it peaks at 78.7 at 4 MiB inside a rack and 7.23 at 4 MiB over EFA (29 of 30 sizes; 4 GiB failed), and failed at all 30 sizes over cross-rack NeuronLink and on four nodes.
- SBUF buffers (`--sb2sb`) exist on one chip (Trainium3 only: all-reduce 222 at 6 MiB, all-gather 261 at 24 MiB, reduce-scatter 181 at 2 MiB, all-to-all 277 at 16 MiB; 24 MiB was also requested for all-reduce, reduce-scatter and all-to-all and left no result) and on one node on both generations up to 4 MiB (all-reduce 85.6 on Trainium3 and 161 on Trainium3n; no all-to-all). The runtime rejects SBUF-to-SBUF collectives across nodes.
- Caveats an agent must state: both generations ran pre-release Neuron builds (Trainium3: driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0; Trainium3n: driver 2.x.13454.0 with development builds of the runtime and collectives libraries), on different UltraServers, so a Trainium3n to Trainium3 difference combines hardware and software; every configuration was run once, without repeats or spread; bus bandwidth is a normalized rate, not bytes on a wire, and with one rank per node (n = 2) it is not comparable with a single 128-rank group; message size means a different quantity per collective; times are tool averages, not profiler times; sizes up to about 64 KiB are latency-bound; Trainium3n has no intra-LNC, one-chip, cross-rack two-node or one-rank-per-node run; the intra-LNC series is another benchmark on another build and must not be read as a fifth nccom-test world size; a missing size or sweep is missing and must not be interpolated.
- The page draws one collective at a time and has four controls. Collective operation picks the chart. Comparison type picks the series: World size draws the sweeps whose `runs` row has `world_size_comparison` (one replica group, HBM buffers, chip, node, rack and server, and for all-gather the intra-LNC series first); 2-node connection draws those with `two_node_comparison` (`2n_rack`, `2n_cable`, `2n_efa` with HBM buffers, and for all-to-all both replica groupings). Switch tray is the `generation` dimension, a multi-select: Trainium3 has two switch planes in each rack, and the Trainium3n driver reports one. With both switch trays selected the page keeps to what both ran: it draws only the sweeps whose job (`configuration`, `buffer`, `replica_groups`) has `sizes_passed > 0` on both generations, which are node, rack and server (node and rack for all-to-all), and it offers World size alone, because between two nodes only the same-rack job is shared. Y-axis picks `bus_bandwidth_gbps` or `time_us`. All four, the legend toggles and zoom are presentation-only: the API always returns everything, including `algorithm_bandwidth_gbps` and the SBUF series, which the page does not draw.

#### `topology`

- What it is: latency and bandwidth between any two NeuronCores of one four-node `trn3.48xlarge` UltraServer (NL32x2 Switched, Gen1 switch trays, two switch planes per rack; 2 racks x 2 nodes x 8 trays x 2 chips x 8 NeuronCores = 512 NeuronCores), Neuron SDK 2.33, NKI 0.7, runtime 2.35.30, 2026-11-11 to 2026-11-13. Source: `ubenchX/trn3_core_membw/results/` (`core-sendrecv-xseng.json`, `core-nccom.json`, `chain-steady.json`, `core-xchip.json`) in SemiAnalysisAI/InferenceX at `4998be6aaa5d45258471178082ee7935ceb4fa60` (sha256 in `metadata.sources`).
- Class measurement: a NeuronCore id is `128 * node + 8 * chip + core`, and every value is keyed by the XOR mask of the two ids. Upstream measured one or two placements per mask; the value applies to every pair with that mask. Per-link spread was not measured.
- Chart `core-pairs` (inside a chip, x `core_mask` 1 to 7): series `dma` (7 rows, `nisa.sendrecv` over the default DMA engine through a core-map shim) and `gpsimd` (1 row, same SEngine only, stops at 128 KiB). Metrics: `latency_cycles` (512 B exchange, slope of profiled device time over a chain; cycles at the 1.2 GHz NeuronCore clock), `latency_ns`, `bandwidth_gbps` (GB/s per NeuronCore pair, per direction, at 2 MiB; latency-bound, not a link rate). Other columns: `class`, `sengine_hops`, `physical_cores`, `latency_128kib_cycles`, `bandwidth_128kib_gbps`, `latency_2mib_cycles`, the chain lengths, runs and chips measured.
- Chart `chip-pairs` (between chips, x `chip_mask`; series `node-mask-0` to `node-mask-3`, 63 rows): HBM `all_gather` between the same NeuronCore index of two chips. Metrics: `latency_cycles` (median time of one 512 B operation reported by nccom-test, 50 operations after 10 warm-up; host and runtime time), `latency_ns`, `bandwidth_gbps` (GB/s per chip, one direction, all 8 NeuronCore pairs sending 64 MiB each), `budget_share_pct`. Other columns: `class`, `latency_min_cycles`, `latency_max_cycles`, `latency_runs`, `latency_launches`, `latency_algorithm`, `bandwidth_op_cycles`, `bandwidth_source`, `bandwidth_algorithm`, `efa` (true where the stock runtime carries the 64 MiB pair over EFA), `budget_gbps`, and the second 512 B clock `chain_latency_cycles` with its range, `chain_clock` and `chain_ranks` (a profiled dependent chain, node 0 only).
- Table `classes` (12 rows): `class`, `scope` (`core` or `chip`), `route` (`local`, `link`, `switch`, `two_hops`, `efa`), `masks`, `links_drawn`, `chip_pairs`, `core_pairs`, the median, minimum and maximum of latency and bandwidth over the class's masks, `chain_latency_*`, `budget_gbps`, `latency_ns` and two example NeuronCore ids.
- Class values, 512 B latency in cycles / bandwidth in GB/s. Inside a chip (per NeuronCore pair): `seng` 2,254 / 405; `r` 2,682 / 378; `d2d` 2,706 / 289; `diagonal` (no direct link, two hops) 3,142 / 281; GPSIMD inside an SEngine 858 cycles. Between chips (per chip): `tray` 5,167 / 385; `plane-node` 4,058 / 245; `twohop-node` 6,108 / 112; `plane-rack` 4,058 / 149; `twohop-rack` 6,113 / 34.4 (EFA); `cable` 5,497 / 100; `efa-same-slot` 37,817 / 34.6; `efa-other-slot` 36,193 / 27.4.
- Table `cross-chip-core-pairs` (9 rows): for chip masks 1, 2 and 3 of node 0, whether pairs with the same or different core indices run, by which method, and their cycle range on the profiler clock.
- `extras`: `structure` (counts, the id rule, rack and slot of each node, logical-to-physical core numbering), `clock_ghz` 1.2, `sizes`, `link_budget` (512 GB/s tray link, 512 GB/s to the switch plane, 128 GB/s rack to rack, per chip; design values, not measured), `tray_and_plane_at_once_gbps` 499, `heatmap_scales`.
- The page's controls (colour mode, shown link classes, 3D model or 2D schematic, zoom to selection, auto-rotate, return to last view, reset view, selection) are presentation-only: the API always returns everything. They sit in a menu over the left of the scene, which opens when something is selected. The selection is also in the page's address (`/ubx/trainium3/topology?select=pair:0-6`; `core:<id>`, `chip:<id>`, `pair:<a>-<b>`, `chips:<a>-<b>` or `link:<id>`, with NeuronCore ids 0 to 511 and chip ids 0 to 63), so a link opens the view on it. The drawing positions are schematic and are not in the API; switch trays are not drawn. The same measurements as matrices are the `heatmap` test.
- For one pair, add `a` and `b`: `?hardware=trainium3&test=topology&a=0&b=6` for NeuronCores (`unit=core`, the default, ids 0 to 511) or `&unit=chip&a=0&b=1` for chips (ids 0 to 63). The response adds `selection`: `ends`, `measurement` (the values the page shows, shared by every pair with the same XOR mask, so not a measurement of that exact pair; a link with `basis` `class` shows its class value and range), `links` (the direct links between the ends, each with its own `measurement`; empty when there are none), `gpsimd` (inside one SEngine) and `crossIndex` (different core indices on two chips), the last two null otherwise. One end alone, equal ends, an id out of range, or `a`, `b` or `unit` with any other test returns 400.
- Caveats an agent must state: the two experiments are not comparable (a profiled chain inside a chip against one nccom-test operation between chips; GB/s per NeuronCore pair at 2 MiB against GB/s per chip at 64 MiB per NeuronCore), so never subtract or rank across them and never divide a chip rate by 8; the steady-state rates 385, 245, 112, 149 and 100 GB/s were entered by hand upstream and their raw captures are not public (112 was measured on one two-hop offset and entered for all seven; 149 on two same-plane offsets and entered for all eight; 149 and 100 come from runs whose outputs were not checked); the public core-to-core file differs from the article's figure by up to 0.47% because the article was drawn from a newer unpublished run; the article's Trainium3n node heatmap has no public data and is not included; the diagonal pairs inside a chip fail for every stock collective and were reached only through the core-map shim; the EFA classes describe what the stock runtime does for 2-rank groups, not the wiring; between chips every value is for equal core indices; cycles use the configured 1.2 GHz clock (nanoseconds x 1.2).

#### `heatmap`

- What it is: the latency and bandwidth between every two NeuronCores of one chip, and between every two chips of one node and of the whole four-node `trn3.48xlarge` UltraServer, as three matrices. It is the `topology` result read cell by cell (same run, same class measurements keyed by XOR mask); nothing is measured anew. Source: `ubenchX/trn3_core_membw/results/` (`core-sendrecv-xseng.json`, `core-nccom.json`, `chain-steady.json`) in SemiAnalysisAI/InferenceX at `4998be6aaa5d45258471178082ee7935ceb4fa60` (sha256 in `metadata.sources`).
- `charts` is empty. Tables `chip` (56 rows: 8 x 8 NeuronCores of one chip without the diagonal), `node` (240 rows: 16 x 16 chips of one node) and `ultraserver` (4,032 rows: 64 x 64 chips, chip id = 16 x node + chip; nodes 0 and 1 are rack 0, nodes 2 and 3 rack 1). Every chip has the same `chip` matrix and every node the same `node` matrix.
- A row is one cell: `row`, `column`, `triangle` (`upper` when row < column, else `lower`), `class` (the pair's class, as in `topology`), `cycles`, `gbps`, `scale` (the colour scale the cell is drawn on), `color_value` (the value that sets its colour), `gpsimd`, `framed`, `efa`.
- Table `chip`: `upper` cells hold `cycles` of one 512 B `nisa.sendrecv` exchange (the GPSIMD engine on the four cells inside an SEngine, `gpsimd` true: 858 cycles; the default DMA engine elsewhere, 2,254 to 3,142); `lower` cells hold `cycles` of one 2 MiB exchange and `gbps`, GB/s per NeuronCore pair, per direction (281 to 405). Both triangles share the scale `core_latency_cycles`. `framed` marks the diagonal pairs, which have no route on the stock runtime.
- Tables `node` and `ultraserver`: `upper` cells hold `cycles`, the median time of one 512 B HBM `all_gather` reported by nccom-test (scale `chip_latency_cycles`; `gbps` null); `lower` cells hold `gbps`, GB/s per chip, one direction, with all 8 NeuronCore pairs sending 64 MiB each (scale `chip_bandwidth_gbps`; `cycles` null). `framed` marks two-hop pairs; `efa` marks the 64 MiB cells the stock runtime carried over EFA (only in `ultraserver`).
- `extras`: `sizes` (8, 16, 64), `heatmap_scales` (`core_latency_cycles` 500 to 9,500; `chip_latency_cycles` 3,500 to 7,000; `chip_bandwidth_gbps` 0 to 512), `clock_ghz` 1.2, `message_bytes`. The EFA latencies (35,990 to 38,321 cycles) lie beyond their scale and take its darkest colour.
- The page's one control, Scope (Chip, Node or UltraServer), picks the table that is drawn; the API always returns all three. Pinning a cell is presentation-only.
- Caveats an agent must state: the two halves of a chip-to-chip matrix are different experiments from the chip matrix (a profiled chain inside a chip against one nccom-test operation between chips; GB/s per NeuronCore pair at 2 MiB against GB/s per chip at 64 MiB per NeuronCore), so never subtract or rank across them; a value is one measurement per XOR mask, shown on every pair with that mask; the steady-state rates 385, 245, 112, 149 and 100 GB/s were entered by hand upstream; the public core-to-core file differs from the article's figure by up to 0.47%; the article's Trainium3n node heatmap has no public data and is not included; between chips every value is for equal core indices; cycles use the configured 1.2 GHz clock (nanoseconds x 1.2).

OperatorX share links also keep `modelPrecision=fp4|fp8|bf16`, `modelBin`
(half-octave bin, `round(log2(x) * 2)`), `modelSweep=true|false`, `scatterPrecision`,
`scatterNormalized`, `scatterLog`, `summaryPrecision`, `summaryNormalized`, and
`summarySharedOnly`. To fetch the model page's medians, pass `modelPrecision`,
`modelBin` and `modelSweep` to `/api/v1/views/operatorx?view=model` as `precision`, `bin`
and `sweep`. For the underlying rows, use the default view with the same `precision` and
`bin` (omit `bin` for every size). The view response's `url` carries them back for a model selection.
Summary bars are the page-owned compare API's `rooflinePrecision`,
`rooflineNormalized`, `rooflineSharedOnly` and `rooflineHardware` (the GPU picks).
`baseline` maps to `view=compare&baseline=`. `groupBy` and `unfold` have no page URL key.
`scatterLog` is presentation only.

### Blackwell microbenchmark set

`GET /api/v1/views/ubenchx?hardware=blackwell&test=<slug>` returns one Blackwell microbenchmark, the data of the `/ubx/blackwell/<slug>` page. `test=all` (the default with `hardware=blackwell`) returns `tests` and `results` keyed by slug; `gpu` is rejected with 400, and so is a test of another set. A result has the shape of a Trainium3 one (`metadata.sources`, `metadata.run`, `metadata.method`, `metadata.limitations`, `charts`). Everything was measured on one NVIDIA B200 (148 SMs), and `metadata.sources` names result files of the public `SemiAnalysisAI/microbench-blackwell` repository at commit `9a068d853d5c3676939eb46fe21ff6d6a2a4133b` with their `sha256` and `url`. The result files record no driver, CUDA or Nsight Compute version and no run date: say so when asked for the software stack. The page selectors and legend toggles are presentation-only: one response holds every chart, column and row.

Tests, in menu order: `async-copy-vs-tma`, `async-copy`, `tma`, `tma-multicast` (section Memory Subsystem), `mma`, `mma-in-flight` (section Compute), `tpc-skyline` (an entry of its own, and the one test without that shape: see its section).

#### `async-copy`

`cp.async` (SASS `LDGSTS`) loads from HBM into shared memory, by `bytes_in_flight` per SM (B). The page ("Asynchronous Copy") has two chart options named for the FlashInfer kernels whose configurations the sweeps cover, each with a throughput and a latency chart.

- Charts: `mha-throughput` (series `load_4b`, `load_8b`, `load_16b` for `float`, `float2` and `float4` loads; 36 rows each; the configuration range of the FlashInfer MHA kernels: 1 to 4 CTAs per SM, 1, 2 or 4 stages, 64, 128 or 256 threads), `mla-throughput` (one series `ldgsts`; 11 rows; 1 CTA per SM, `float4` loads, 4, 8, 12 or 16 stages, 64, 128 or 256 threads, around the FlashInfer MLA kernel), `mha-latency` (one series `ldgsts`; the whole latency sweep of 48 rows: 1 to 4 CTAs per SM, 32 to 256 threads, the three load types; one load per thread, no pipeline) and `mla-latency` (one series `ldgsts`; the 4 rows of that sweep with 1 CTA per SM and `float4` loads, the two values the MLA sweep holds fixed). The throughput charts have a linear `x.scale`, the latency charts a log one.
- Throughput columns: `throughput_tbps` (TB/s: the DRAM read rate of the whole GPU that Nsight Compute reports, divided by 1e12; the chart reference `hbm_peak` = 8 TB/s is a specification value and not a measured limit), `ctas_per_sm`, `stages`, `threads_per_cta`, `load_warps` (threads / 32), `load_type`, `load_bytes`, `sm_cycles`, `ldgsts_instructions`, `ldgsts_warp_instructions_per_cycle`. `bytes_in_flight` = CTAs per SM x stages x threads x load bytes.
- Latency columns: `latency_cycles` (median over 10 launches of each launch's median thread, in SM clock cycles), `latency_min_cycles`, `latency_max_cycles` (fastest and slowest thread), and derived `latency_ns`, `latency_min_ns`, `latency_max_ns` at a fixed 1,965 MHz clock that was not measured per run. Here `bytes_in_flight` = CTAs per SM x threads x load bytes, and a row has no `stages`.
- `best` is `true` on the envelope of a series: the highest `throughput_tbps`, or the lowest `latency_cycles`, among that series' rows at a `bytes_in_flight`. The page draws a line through the `best` rows and the other rows as faint dots. `mla-throughput` is one series, so its `best` rows (7 of 11) are the envelope of the whole sweep.
- `extras.configuration[<chart id>]` lists the values `ctas_per_sm`, `threads_per_cta`, `stages` and `load_bytes` take among a chart's rows; the page prints them under the title. `extras.mla_kernel` (`stages` 12, `threads_per_cta` 64) is the row of `mla-throughput` that the MLA kernel itself runs; the page rings it.
- `mla-latency` is not a run of its own: its rows are also in `mha-latency`. `mha-latency` includes 12 rows with 32 threads (1 load warp), below the 64 to 256 threads of the MHA throughput sweep. Do not present either as a latency of the FlashInfer kernels themselves.
- Numbers to quote: `float4` (16 B) loads reach 6.553 TB/s at 32 KiB in flight with 4 CTAs per SM, 2 stages and 8 warps, and 6.692 TB/s at 48 KiB; `float2` loads end at 6.228 TB/s at 32 KiB and `float` loads at 4.248 TB/s at 16 KiB. The MLA kernel's configuration (12 stages, 2 warps, 12 KiB in flight) reads 2.258 TB/s; the MLA sweep peaks at 5.699 TB/s (8 stages, 8 warps, 32 KiB). The lowest median latency is 1,001 to 1,229 cycles (509 to 625 ns) at each of the 12 `bytes_in_flight` values up to 8 KiB, and 2,144 and 2,177 cycles (1,091 and 1,108 ns) at 12 and 16 KiB, which only 16 B loads reach. Eleven rows that are not `best`, between 256 B and 6 KiB in flight, take 1,726 to 2,063 cycles: read all rows, not only the `best` ones, before calling a latency typical. The four `mla-latency` rows read 1,085, 1,190, 2,063 and 1,209 cycles for 1, 2, 4 and 8 load warps.
- Page controls: Chart ("FlashInfer MHA Kernels" or "FlashInfer MLA Kernels": the `mha-` or `mla-` charts), Y-axis (Throughput: `throughput_tbps`; Latency: `latency_ns`) and, for `mla-throughput` only, Connect points by: Pipeline stages (a line per `stages` value), Load warps (a line per `load_warps` value) or Max envelope (one line through the `best` rows). All three draw the same 11 rows.

#### `tma`

`cp.async.bulk.tensor` (TMA, SASS `UTMALDG`) 2D loads from HBM into shared memory, by `bytes_in_flight` per SM (B, log axis).

- Charts: `throughput` (series `stages_1`, `stages_2`, `stages_4` with 9, 8 and 7 rows: pipeline stages) and `latency` (one series `tma`, 9 rows; one load per CTA, no pipeline).
- Benchmark configuration: `extras.configuration.throughput` and `extras.configuration.latency` hold what every point of a chart shares, the text under the page title: `ctas_per_sm` 1, `threads_per_cta` 32 (one warp; read from the kernel source named in `kernel`, because the result files do not record it), `tile_width_float32` 128, plus the swept `tile_heights` (1 to 256 rows) and, for throughput, `pipeline_stages` (1, 2, 4); latency has `loads_per_cta` 1.
- Throughput columns: `throughput_tbps` (TB/s; the chart reference `hbm_peak` = 8 TB/s is the theoretical maximum, not a measured limit), `best`, `stages`, `box_width`, `box_height`, `tile_bytes` (width x height x 4), `ctas_per_sm`, `sm_cycles`, `tma_instructions_per_sm`, `cycles_per_tma`. `bytes_in_flight` = CTAs per SM x stages x tile bytes.
- `best` is `true` on the highest `throughput_tbps` among the configurations (tile height x stages) that share a `bytes_in_flight`: 9 of the 24 rows. They are the "Max envelope" line the page draws by default; the other 15 rows are its faint dots.
- Latency columns: `latency_cycles` (median over 10 launches of each launch's median CTA), `latency_min_cycles` and `latency_max_cycles` (fastest and slowest CTA of one further launch, so a minimum can exceed the median: 1,521 against 1,413 cycles for the 128 x 2 tile), and derived `latency_ns`, `latency_min_ns`, `latency_max_ns` at a fixed 1,965 MHz clock. Here `bytes_in_flight` = CTAs per SM x tile bytes. The page draws the median as a line and the minimum to the maximum as a whisker that never ends inside the median.
- Numbers to quote: the highest row is 7.26 TB/s with one stage of a 128 x 256 tile (128 KiB in flight); 2 and 4 stages reach 7.17 and 7.22 TB/s at 64 KiB. At 8 KiB in flight the three stage counts read 1.89, 2.18 and 2.11 TB/s: bytes in flight, not the stage count, set the rate. The envelope takes 1 stage at 512 B, 1 KiB and 128 KiB, 2 stages from 2 to 8 KiB and 4 stages from 16 to 64 KiB. Latency rises with the tile: 1,413 cycles (719 ns) for 1 KiB, 2,088 (1,063 ns) for 8 KiB, 9,559 (4,865 ns) for 128 KiB.
- Page controls: Y-axis (`throughput_tbps` or `latency_ns`) and, for throughput, Connect points by: Max envelope (one line through the `best` rows, the rest as dots) or Pipeline stages (one line per series, every row on a line). Both are presentation-only.

#### `async-copy-vs-tma`

The two load instructions on one `bytes_in_flight` axis (B, log): every measured configuration of each, with the envelope the page joins with a line.

- Charts: `throughput` (series `ldgsts` with 116 rows and `tma` with 24) and `latency` (`ldgsts` with 48 rows, `tma` with 9). The page labels the series LDGSTS and TMA2D.
- Throughput columns: `throughput_tbps` (TB/s; the chart reference `hbm_peak` = 8 TB/s is the theoretical maximum, not a measured limit). Latency columns: `latency_cycles` (median), `latency_min_cycles`, `latency_max_cycles`, and derived `latency_ns`, `latency_min_ns`, `latency_max_ns` at a fixed 1,965 MHz clock.
- Configuration columns: `ctas_per_sm`, `threads_per_cta`, `stages` (pipeline stages; `throughput` only), `load_bytes` (async copy only; `null` for TMA), `box_width` and `box_height` in float32 elements (TMA only; `null` for async copy). `threads_per_cta` of a TMA row is 32, one warp: a constant of the kernel source, which the result files do not record.
- `best` is `true` on the envelope: the highest `throughput_tbps`, or the lowest median `latency_cycles`, among the rows of a series at a `bytes_in_flight` (16 and 9 rows for throughput, 14 and 9 for latency). The page joins those rows with a line and draws the others as faint dots. TMA latency has one configuration per `bytes_in_flight`, so every row of it is `best`.
- Benchmark configuration: `extras.configuration.<chart>.<series>` lists the values each parameter takes in that sweep, the text under the page title. Throughput: async copy 1 to 4 CTAs per SM, 64 to 256 threads per CTA, 1 to 16 stages, 4 to 16 B loads; TMA 1 CTA per SM, 32 threads per CTA, 1 to 4 stages, boxes of 128 x 1 to 256 float32. Latency (one load at a time, no pipeline): async copy 1 to 4 CTAs per SM, 32 to 256 threads per CTA, 4 to 16 B loads; TMA 1 CTA per SM, 32 threads per CTA, the same boxes.
- The rows are those of `test=async-copy` and `test=tma` from the comparison folders' copies of the result files; the async copy throughput rows cover both of its sweeps (116 configurations).
- Numbers to quote: at 32 KiB in flight the async copy envelope reads 6.553 TB/s and TMA 5.868; at 64 KiB async copy reads 6.690 and TMA 7.223; TMA alone reaches 128 KiB (7.260 TB/s). The lowest median latency of async copy is 1,001 to 1,229 cycles (509 to 625 ns) up to 8 KiB in flight, where a TMA load of 8 KiB takes 2,088 (1,063 ns).
- The repository's latency comparison figure joins the median over the configurations at a `bytes_in_flight`, not the lowest: for async copy it reads 1,895 cycles at 3 KiB and 1,623 at 6 KiB, where the `best` rows read 1,154 and 1,190. Say which reduction a quoted latency uses.
- Page control: Y-axis (`throughput_tbps` or `latency_ns`).

#### `tma-multicast`

One TMA load delivered to both CTAs of a cluster, against every CTA loading its own copy, by `bytes_in_flight` per SM (B, linear axis; 4 load warps x tile bytes).

- Chart `multicast` with series `baseline` (clusters of 1 CTA), `explicit` (clusters of 2, one load with `.multicast::cluster`) and `implicit` (clusters of 2, both CTAs issue the same load and the hardware merges the requests); 45 rows each, over 20 `bytes_in_flight` values from 4 to 224 KiB. The chart has no reference line, as the source figure has none.
- `extras.configuration.multicast` gives what every point shares, the text under the page title: `ctas_per_sm` (1), `threads_per_cta` (128), `load_warps_per_cta` (4) and `tiles_in_flight_per_warp` (1), read from the kernel source named in `kernel`. `tile_widths_float32` (32, 64, 128) and `cluster_sizes` (1, 2) list what the points differ in.
- Columns: `smem_fill_tbps` (bytes delivered to shared memory / kernel GPU time, TB/s), `l2_bytes_per_smem_byte` (L2 read sectors x 32 / bytes delivered: 1 without sharing, 0.5 when a cluster of 2 shares every read), `cluster_size`, `box_width`, `box_height`, `tile_bytes`, `gpu_time_ns`, `smem_bytes`, `l2_read_sectors`, `dram_bytes_read`.
- `best` is `true` on the box shape with the highest `smem_fill_tbps` at a `bytes_in_flight` of a series (up to three shapes were measured); the page draws those rows.
- Numbers to quote: without sharing the fill rate is the HBM read rate and peaks at 7.23 TB/s (128 KiB in flight). A cluster of 2 fills shared memory at 13.12 TB/s (explicit) and 13.30 TB/s (implicit) at 224 KiB, faster than HBM is read, because one read is delivered to two CTAs. `l2_bytes_per_smem_byte` is 0.5 for explicit multicast at every point; for implicit it is 0.5 up to 56 KiB and rises to 0.63 at 224 KiB, with a dip at 120 KiB (0.548, after 0.569 at 112 KiB and before 0.577 at 128 KiB).
- The result file also holds clusters of 4; they are not in this result, as in the source figure.
- Page control: Y-axis, "SMEM fill throughput" (`smem_fill_tbps`) or "L2 bytes per SMEM byte" (`l2_bytes_per_smem_byte`). The page draws the baseline in its own colour and the two series of the cluster of 2 in one colour, implicit dashed; the L2 axis runs from 0.45 to 1.05, not from zero.

#### `mma`

`tcgen05.mma` (SASS `UTCMMA`), the matrix multiply-accumulate of Blackwell's 5th-generation tensor core (`D[M x N] += A[M x K] x B[K x N]`), by `n`. The page is "Tensor Core 5th Generation MMA" in the Compute section.

- Chart `n-sweep`: `x` is `n` (64, 80, 96, 112, 128, 256; the page spaces the six values evenly, as the source figures do). One series per `format` (the precision: `BF16`, `E4M3`, `S8`, `F4`, `MXF8`, `MXF4`), `mma_mode` (`1SM`: the tensor core of one SM; `2SM`: one MMA over the two SMs of a cluster), `ab_layout` (`SS`: A and B from shared memory; `TS`: A from tensor memory, B from shared memory) and `m` (`128`; `64` for 1SM only, measured for BF16, E4M3, S8 and F4; `256` for 2SM only): 44 series of 6 rows, keyed like `e4m3_1sm_ss_m128`. `m` is the total over the SMs of the MMA, so 2SM with `m` 256 has 128 rows per SM, and 1SM with `m` 64 uses half of the tensor core of its SM.
- Columns: `throughput_flops_per_cycle` (throughput of a long burst of pipelined MMAs: 2 x M x N x K / `cycles_per_mma`), `latency_cycles` (median round trip of one MMA issued alone, in SM clock cycles), `peak_flops_per_cycle` (the hardware peak of the row: 512 x K for 1SM and 1,024 x K for 2SM, whatever `m` is), `k` (16 for BF16; 32 for E4M3, S8 and MXF8; 64 for F4 and MXF4), `pipeline_depth` (MMAs per burst of the throughput run: 256, 512 or 1,024 by format), `cycles`, `cycles_per_mma`, and derived `flop_utilization_pct` = `throughput_flops_per_cycle` / `peak_flops_per_cycle` x 100, the page's "FLOP Utilization (%)".
- Benchmark configuration: `extras.configuration` holds what every point shares, the text under the page title: one cluster alone on the GPU (`clusters` 1; `cluster_ctas` 1 for 1SM and 2 for 2SM, so 1 CTA per SM), `threads_per_cta` 128, `bursts_per_run` 1,000 timed bursts of `pipeline_depths[format]` MMAs, `latency_samples` 100. They are constants of the kernel sources named in `kernels`, which the result files do not record. `extras.combinations` lists the eight measured (`mma_mode`, `ab_layout`, `m`) combinations and `extras.formats` each format with its `k` and its `precision` (`16-bit`, `8-bit` or `4-bit`, the Input Precision of `mma-in-flight`).
- The figures are of one tensor core (1SM) or one pair (2SM) running alone, not of all 148 SMs at once, and the operands are never reloaded: do not present `throughput_flops_per_cycle` as a whole-GPU rate. The peak is the repository's model (one MMA every N / 2 cycles at 128 rows per SM), not a figure NVIDIA publishes.
- Numbers to quote (ranges are over the six precisions): formats of one bit width run at the same rate, and FLOP utilization differs by less than 2.3 points across the precisions at any configuration. 1SM, M = 128: SS reads 65.9 to 66.4% of the peak at N = 64, about 85% at N = 96 and 99.0 to 99.7% at N = 128 (E4M3: 10,860, 13,970 and 16,305 of 16,384 FLOP/cycle); TS is at 98.5 to 99.5% already at N = 64 (E4M3: 16,259). 2SM: TS with M = 256 is at 98.1% or more at every N (65,444 FLOP/cycle for F4 at N = 256, the highest of the sweep, 99.9% of 65,536); TS with M = 128 reads 85.8 to 88.0% at N = 64 and 96.8% or more from N = 80; SS reads 62.3 to 63.5% (M = 128) and 73.2 to 74.1% (M = 256) at N = 64, and both are at 97.8% or more from N = 128. Latency (E4M3): 1SM SS takes 168, 200 and 264 cycles at N = 64, 128 and 256 and 1SM TS 136, 168 and 232, 8 cycles more per 16 columns of N; 2SM with M = 256 rises at the same rate (SS 202 to 298, TS 170 to 266), and 2SM with M = 128 more slowly (SS 173 to 229, TS 162 to 210). The whole sweep spans 135 to 301 cycles, and the six precisions lie within 8 cycles of one another at any configuration. 1SM with M = 64 (BF16, E4M3, S8, F4) reads 49.1 to 49.9% of the 1SM peak at every N and in both layouts (E4M3 TS: 8,129 FLOP/cycle at N = 64), since the peak is that of the whole tensor core; its latency equals that of M = 128 in TS (136 to 232 cycles for E4M3) and is 16 cycles lower in SS (152 to 248).
- Matching the article's figures: "MMA Efficiency vs N" and "MMA Latency vs N" take the better AB layout of each configuration, which is TS at every row of both files (`flop_utilization_pct` and `latency_cycles` of the TS series, `m` 64 and 128 for 1SM, 128 and 256 for 2SM); "SS vs TS Throughput (M=128)" is `throughput_flops_per_cycle` of both layouts at `m` 128 with the peaks as dotted lines; the 1SM vs 2SM scaling bars compare 1SM `m` 128 with 2SM `m` 256 (weak scaling) and 2SM `m` 128 (strong scaling) in one layout. The theoretical latency lines of the article's latency figure are not in the result files and are not served.
- Page controls (all presentation-only): Y-axis ("Throughput (FLOP/cycle)": `throughput_flops_per_cycle`; "FLOP Utilization (%)": `flop_utilization_pct`, with a dotted line at 100; "Latency (cycles)": `latency_cycles`) and three multi-selects, MMA Mode (1SM, 2SM), AB Layout (SS, TS) and M Size (64, 128, 256). The page draws one line per precision for every selected combination that was measured; M Size offers 64 only while 1SM is selected and 256 only while 2SM is. It opens on 1SM, SS and TS, M = 128, the 1SM panel of the article's "SS vs TS Throughput (M=128)". On the throughput axis a dotted line marks each hardware peak of the drawn series ("Peak 16,384"). The legend lists the precisions under one heading per combination ("1SM · SS · M=128"); a precision keeps its colour and MXF8 and MXF4 are drawn as rings. Line styles follow the article: among the drawn combinations TS is solid and SS dashed, and the larger M solid and the smaller dashed.

#### `mma-in-flight`

Tensor core (`tcgen05.mma`) performance by `in_flight_mmas`: the 1 to 10 MMA instructions one thread issues as a burst before it commits and waits for them (linear axis). TS layout only (A from tensor memory, B from shared memory).

- Six charts, one per input precision and MMA mode: `4-bit-1sm`, `4-bit-2sm`, `8-bit-1sm`, `8-bit-2sm`, `16-bit-1sm`, `16-bit-2sm`. Each has one series per N (`n64`, `n80`, `n96`, `n112`, `n128`, `n256`) with the dimensions `precision`, `mma_mode` and `n`, and one reference, `peak`: 512 x K FLOP/cycle for 1SM and 1,024 x K for 2SM (8,192 and 16,384 for 16-bit, 16,384 and 32,768 for 8-bit, 32,768 and 65,536 for 4-bit).
- Rows: every format of the precision (16-bit: BF16; 8-bit: E4M3, S8, MXF8; 4-bit: F4, MXF4) at both M values measured for the mode (64 and 128 for 1SM, 128 and 256 for 2SM; the MX formats have no M = 64), 1,320 rows in all. `best` is `true` on the highest `throughput_flops_per_cycle` at an `in_flight_mmas` of a series; the page draws those rows. They are one configuration per chart: F4, S8 or BF16 at M = 128 (1SM) or 256 (2SM).
- Columns: `throughput_flops_per_cycle` (the file's FLOPsPerCycle: 2 x M x N x K over the cycles per MMA), `cycles` (SM clock cycles of a run of 1,000 bursts), `format`, `m`, and derived `latency_cycles` (`cycles` / 1,000: the mean cycles from issuing a burst until its last MMA has completed, commit and barrier wait included), `cycles_per_mma` (`latency_cycles` / `in_flight_mmas`) and `flop_utilization_pct` (throughput as a percentage of `peak`).
- `extras.configuration.<chart id>` gives what every drawn point of a chart shares, the text under the page title: `ab_layout` (TS), `cluster_ctas` (1 or 2), `threads_per_cta` (128), `bursts_per_run` (1,000), `formats`, and the `format`, `m` and `k` of the drawn rows, read from the kernel source named in `kernel`.
- Numbers to quote (8-bit; 16-bit and 4-bit are within 0.6 points of it everywhere): with 4 MMAs in flight, 1SM reaches 52.7% of peak at N = 64, 69.0% at N = 128 and 81.7% at N = 256, and 2SM 46.6%, 63.6% and 77.7%. With 10 in flight, 1SM reaches 73.3%, 84.6% and 91.7%, and 2SM 68.3%, 81.2% and 89.6%. With one MMA in flight 1SM is at 21.2% (N = 64) to 52.8% (N = 256). 2SM is 2.1 to 6.2 points below 1SM at the same N and burst, and only N = 256 passes 85%. A burst of S8 MMAs at 1SM and N = 64 takes 150.7 cycles with 1 MMA, 242.8 with 4 and 436.3 with 10.
- `latency_cycles` is a mean over 1,000 bursts and includes the loop around a burst: with one MMA in flight it is 10 to 16 cycles above the median single-MMA latency of the repository's separate latency benchmark. Say "burst latency" and name the number of MMAs in the burst.
- Page controls: Input Precision (4-bit, 8-bit, 16-bit) and MMA Mode (1SM, 2SM) pick the chart; Y-axis picks "Throughput" (`throughput_flops_per_cycle`), "Latency" (`latency_cycles`) or "FLOP Utilization (%)" (`flop_utilization_pct`). The page opens on 4-bit, 1SM, Throughput.

#### `tpc-skyline`

The TPC Skyline page (`/ubx/blackwell/tpc-skyline`), an entry of its own in the Microbenchmark menu, after the Memory Subsystem and Compute sections. The cross-hardware TPC Skyline page (`/ubx/tpc-skyline`, `test=tpc-skyline` without `hardware`) is a separate page that stays: it has the same groupings table and the Huawei 950PR SKU configurations, and no heatmap. Unlike the other tests of the set it has no `charts` and no `metadata` block, and InferenceX measured it instead of `microbench-blackwell`: every entry carries its own `metadata` (`gpu`, `driver`, `cuda`, `container`, `date`, `sourceUrl`).

- `tpcSkyline.gpus`: the "TPC grouping" table at the top of the page, one entry per NVIDIA product (`H100 SXM`, `H200 SXM`, `B200 SXM`, `B300 SXM`, `GB200 NVL72`, `VR NVL72`). `tpcsPerGpc` lists the TPCs of each GPC, sorted descending; `gpcCount`, `tpcCount` and `smCount` are the totals (two SMs per TPC). B200 SXM: 11 GPCs, 74 TPCs, 148 SMs, `tpcsPerGpc` 10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1. `VR NVL72` is one Rubin GPU of two dies (22 GPCs, 106 TPCs, 212 SMs), measured by the Rubin set rather than `gpc_query`: it adds `tpcsPerGpcByDie`, the GPCs of each die (die 0: 14, 12, 12, 8, 1, 1, 1, 1, 1; die 1: 14, 12, 12, 8 and nine of 1), because no GPC spans the two dies, and its `metadata` has no `sourceUrl`.
- `smL2Distance.gpus`: one entry, `B200 SXM`, the heatmap under the table. `matrix[i][j]` is the mean absolute difference, in `clock64` cycles, between the L2 pointer-chase latency profiles of the SMs in row `i` and column `j`. It is a difference between two latency profiles, not a time to send data from one SM to another, and not a physical distance. Rows and columns follow `orderedSms` (die A first, then die B, SMs grouped by GPC); `smInfo` gives the `sm`, `gpc` and `die` of each position, `gpcBounds` the outlined GPC blocks, `dieACount` the number of SMs on die A (74 of 148), and `stats` the `min`, `max`, `intraGpcMean`, `interGpcSameDieMean` and `crossDieMean`.
- Numbers to quote for B200 SXM: pairs within one GPC differ by 75.6 cycles on average, pairs in different GPCs of the same die by 82.6, and pairs on different dies by 269.9; the largest cell is 290.0 and the smallest 37.2.
- The cross-hardware set (`hardware=all`) returns the same entries as `test=tpc-skyline` (`gpus`, plus the Huawei `skuConfigurations`) and `test=sm-l2-distance` (`gpus`). The Blackwell response has no `skuConfigurations`: the Huawei table is on the cross-hardware TPC Skyline page only.
- The page has no data controls. Hovering a cell shows the two SMs, their GPCs and dies and the value, clicking pins it, and the methodology fold opens the method: all presentation-only.

### Rubin microbenchmark set

`GET /api/v1/views/ubenchx?hardware=rubin&test=<slug>` returns one Rubin microbenchmark, the data of the `/ubx/rubin/<slug>` page. Tests: `sm-l2-latency`, `latency-sweep`, `mma-shapes`, `mma-best-k`, `power-throttling`. `test=all` is the default and returns all five; `gpu` is rejected with 400. All are one Vera Rubin NVL72 GPU except `power-throttling`, which loads the four GPUs of one tray. None has a `charts` or a `metadata` block, and none names a source repository: the program is not published.

#### `sm-l2-latency`

- `smL2Distance.gpus` has one entry, `VR NVL72`: one GPU with 212 SMs, 102 on die A and 110 on die B. `matrix[i][j]` is the mean absolute difference, in SM clock cycles, between the latencies two SMs see on the same L2 lines. It is not a direct SM-to-SM latency.
- One SM runs at a time and each line is cached only in its home die's L2. The B200 heatmap uses another method: do not compare the two.
- `stats.sameDieMeans` and `stats.crossDieMean` are the block means printed on the page. `smClockMhz` converts cycles to time.
- The GPC grouping of the same run is the page's subtitle, and the cross-hardware `test=tpc-skyline` lists it as `VR NVL72`: 22 GPCs, 106 TPCs, 212 SMs, with `tpcsPerGpcByDie` per die. The Rubin response itself has no `tpcSkyline` section.

#### `latency-sweep`

Pointer chase latency against list size, one SM at a time, the data of `/ubx/rubin/latency-sweep`. The data is **preliminary**: the run had no second verifier. Say so when quoting it.

- `latencySweep.series` has one entry per `placement` of the chased list: `own` (the SM's own locality domain), `other` (the other one) and `default` (a plain `cudaMalloc`, whose lines land half in each domain). Each `points` entry has `bytes` (4 KiB to 64 GiB), `mean`, `p25`, `p75` and `median`, all in SM clock cycles.
- `mean` is the mean over the runs of each run's mean hop and `median` the mean of each run's median hop, while `p25` and `p75` are the **median** over the runs of each run's quartiles. They are different aggregations, so `median` can fall outside `p25`..`p75` where the runs disagree; do not treat the two as an interval around the median. The page draws the mean alone, with no band.
- Plateaus to quote: L1 hit 37, L2 hit on the SM's own die 313, and on the largest list 720 mean (683 median) for `own`, 1123 mean (1088 median) for `other` and 921 for `default` — a cross-die penalty of about +402 cycles, the same figure as the heatmap's `stats.crossDieMean`.
- `latencySweep.remoteL2` is **not** part of the sweep: one value (`cycles` 715) from a test of its own over lists of `fromBytes` to `toBytes` (1 to 8 MiB, `samples` hops), the first read of a line that an SM of its home die had just read.
- The caches of the part, not values the run measured: `l1Bytes` 256 KiB (one SM), `l2DieBytes` 64 MiB (one die), `l2Bytes` 128 MiB (both dies). `l2AttrBytes` is the 126 MiB `cudaDevAttrL2CacheSize` reports, less than the array the part carries. The page marks all three cache sizes on the x axis.
- The page also draws two cross-die marks, each a vertical at one list size: +402.3 cycles between the HBM plateaus and +402.1 between an L2 hit on the SM's own die and `remoteL2`. Both are differences between values already in the payload, not measurements of their own.
- `timerOverheadCycles` is already subtracted from every value; it is returned so a reader can put it back. `smClockMhz` converts cycles to time. `gpus`, `repeats` and `accessorSms` give what was averaged.

#### `mma-shapes`

FLOPs per cycle per SM for every `tcgen05.mma` shape, the data of `/ubx/rubin/mma-shapes`. The dense formats are verified; the `nvfp4-sparse` rows come from a **preliminary** run (one tray, one night, no second run). Say so when quoting a sparse value.

- `mmaShapes.series`: one entry per measured shape — `format` (`bf16`, `fp8`, `mxfp8`, `nvfp4`, `nvfp4-sparse`), `k`, `ctaGroup` (1 or 2), `m`, `source` (`tmem` or `smem`), and `points` of `n`, `flopPerCycleSm` and `cycPerMma`. 52 series, every shape at `depth` 1,024 MMAs per commit.
- `flopPerCycleSm` is `2 x M x N x K` over the cycles of one MMA, **divided by the SMs of its cluster**, so a `cta_group` 2 shape is comparable with a `cta_group` 1 one. For a sparse shape `k` is the logical K (192 stores 96) and the FLOPs are dense-equivalent, as NVIDIA counts them.
- `marketedFlopPerCycleSm` is the marketed tensor-core rate per SM and cycle, `512 x` the format's largest K: 8,192 `bf16`, 32,768 `fp8` and `mxfp8`, 65,536 `nvfp4`, 98,304 `nvfp4-sparse`. It is not a measurement.
- Numbers to quote: the best shape of each format is within half a percent of the ISA peak `512 x K` of its own K — BF16 8,182.7 of 8,192; FP8 32,730.1 and MXFP8 32,727.9 of 32,768; dense NVFP4 65,452.7 of 65,536; sparse NVFP4 98,109.9 of 98,304, each at N 256 with A in tensor memory.
- Every format's best shape is within 0.2% of its marketed rate.
- The page also draws a **SOL bound** (dotted) for shapes shared memory binds: FLOPs over the longer of the math time (`512 x K` per SM and cycle) and the shared-memory time, (A bytes when `source` is `smem`, `M / ctaGroup` rows, a sparse A storing half its K; plus B bytes, `N / ctaGroup` rows) over 128 B per cycle. Each point returns it as `sol`: `flopPerCycleSm`, `limit` (`math` or `smem`, whichever takes longer), `mathCycles` and `smemCycles`. It is a model value, not a measurement. No measured point exceeds it.
- Each series also returns `isaPeakFlopPerCycleSm`, `512 x K`. Divide a point's `flopPerCycleSm` by it for the page's % of ISA peak, or by `sol.flopPerCycleSm` for % of SOL.

#### `mma-best-k`

The best rate of each format at each K, the data of `/ubx/rubin/mma-best-k`, derived from `mma-shapes`.

- `marketedFlopPerCycleSm`: per format, `512 x` its largest K — 8,192 `bf16`, 32,768 `fp8` and `mxfp8`, 65,536 `nvfp4`, 98,304 `nvfp4-sparse`. The page draws it as a dashed line over each format's group of bars.
- `mmaBestPerK`: one entry per (`format`, `k`) measured, 10 in all — `flopPerCycleSm` (the best over every shape, N and A source), `isaPeakFlopPerCycleSm` (`512 x k`), and `ctaGroup`, `m`, `n`, `source`, `cycPerMma` of the shape that reached it.
- Numbers to quote: every entry is within 0.2% of `512 x k`, at N 256 with A in tensor memory, `cta_group` 1 M 128 except sparse K 192 (`cta_group` 2 M 256). The sparse entries carry the preliminary caveat.

#### `power-throttling`

Tensor core TFLOP/s per GPU over 180 s of sustained `tcgen05.mma`, per element format, the data of `/ubx/rubin/power-throttling`. The result is **preliminary**: one tray, one night, no repeat on another tray, and no external power meter. Say so when quoting it.

- The load is the `tcgen05.mma` loop on all 212 SMs with random operands and no memory traffic, on the four GPUs of one tray at once. A software power cap holds each GPU's board power to `boardPowerLimitW` (2,300 W, the GPU's limit, not a measurement) by lowering the SM clock.
- `powerThrottling.series`: one entry per element format at one K, 10 in all — `format` (`tf32`, `bf16`, `fp16`, `fp8-k32`, `fp6-k32`, `fp8-k64`, `mxfp8-k64`, `nvfp4-k64`, `nvfp4-k128`, `mxfp4-k128`), `k`, `rooflineTflops`, `sustained` and `points`.
- A point has `t`, `windowSeconds`, `tflops`, `min` and `max`. `tflops` is TFLOP/s **per GPU**, the mean of the four GPUs in one window; `min` and `max` are the lowest and the highest GPU. `t` is seconds since the load started at the **end** of the window, so the first is 0.01 and none is zero. The page draws `tflops` against `t` for the first 10 s only, on a time axis that is log base 10 in two pieces joined at 0.1 s, which sits at the middle of the plot; the points after 10 s are in the API alone.
- `powerThrottling.windows` gives the window width up to each time: 10 ms up to 1 s, 100 ms up to 10 s, 1 s up to 180 s. A window is left out unless the loop covers at least 98% of it on all four GPUs (a window that holds a kernel relaunch of the harness reads low), so each series has 346 to 357 points, not one per window.
- `sustained` is the run's own number, not computed from `points`: each GPU's mean over the last `sustainedSeconds` (60) of `loadSeconds` (180), then `tflops`, `min` and `max` over the four GPUs, with `smClockMhz` (the mean SM clock the loop measured) and `boardPowerW` (the mean board power the driver reports).
- `rooflineTflops` is the dense roofline of one GPU, `sms x 512 x k x smClockMhz` at the nominal 2,424 MHz: 2,104.9 at K 8, 4,209.8 at K 16, 8,419.5 at K 32, 16,839.1 at K 64, 33,678.2 at K 128. It is not a measurement.
- Sustained TFLOP/s per GPU to quote, with the share of the dense roofline: TF32 1,866 (88.7%), BF16 3,556 (84.5%), FP16 3,334 (79.2%), FP8 E4M3 K 32 7,009 (83.2%), FP6 E2M3 K 32 7,246 (86.1%), FP8 E4M3 K 64 9,593 (57.0%), MXFP8 K 64 9,428 (56.0%), NVFP4 K 64 14,681 (87.2%), NVFP4 K 128 20,679 (61.4%), MXFP4 K 128 22,663 (67.3%). Sustained board power is 2,285 to 2,296 W for every format.
- This is a keep-busy loop, not a GEMM, and not an upper bound for one. No B200 run of this harness exists, so do not quote a Rubin-to-Blackwell ratio from it. The Trainium3 power throttling test (`hardware=trainium3&test=power-throttling`) uses another method and other operand data: it is not a throughput comparison either.

### Ascend 950PR microbenchmark set

`GET /api/v1/views/ubenchx?hardware=huawei&test=<slug>` returns one Huawei Ascend 950PR microbenchmark, the data of the `/ubx/huawei/<slug>` page. `test=all` (the default with `hardware=huawei`) returns `tests` and `results` keyed by slug; `gpu` is rejected with 400, and so is a test of another set. A result has the shape of a Trainium3 one (`metadata.sources`, `metadata.run`, `metadata.method`, `metadata.limitations`, `charts`, and `tables` or `extras` where a test has them). The benchmark-set switcher names the set "Ascend 950PR"; its key in the API and in the page path is `huawei`. The Ascend 950PR results that are compared with other accelerators stay under `hardware=all`: `test=mem-bw` (key `Huawei 950PR`) and the SKU configurations of `test=tpc-skyline`.

Tests: `concurrent-pointer-chases`, `core-memory-profile`, `die-sharing-groups`, `gemm`, `aicpu-offload`.

Four of them (`concurrent-pointer-chases`, `die-sharing-groups`, `gemm`, `aicpu-offload`) are read from the figures of the SemiAnalysis article "The Huawei-DeepSeek Symbiosis" (2026-10-21), because the raw result files are not in a repository. `metadata.sources` names the figure PNG in `SemiAnalysisAI/InferenceX-app` at commit `6297b9689692ec18052d6fb9bb24ac1a527b7d31` with its `sha256` and `url`, and `extras.provenance.kind` says how the values were obtained: `transcribed` (printed in the figure as a label or number and copied exactly) or `digitized` (read back from the plotted marks; `extras.provenance.columns` lists the digitized columns and `extras.provenance.precision` gives one pixel of the figure in each column's unit). Never present a `digitized` or `transcribed` value as a raw measurement: say which it is, give the precision of a digitized value, and quote `metadata.limitations`. These figures give no sample counts, run dates or software versions. The digitized results are provisional and will be replaced by the raw runs under the same chart ids and columns, with `kind` `measured`.

#### `concurrent-pointer-chases`

Pointer chases launched as 1 to 64 concurrent blocks on the Vector cores of one Ascend 950PR (16 KiB of integer payload read per launch), the data of `/ubx/huawei/concurrent-pointer-chases`, the first page of the set. `extras.provenance.kind` is `digitized`.

- Chart `whole-launch`: x `launched_blocks` (an integer; 24 launches: 1, 2, 3, 4, every 2 to 28, every 4 to 56, and 64), one series `ascend950pr`. Columns: `whole_launch_ns_per_step` (the time for the whole launch to complete, per chase step; digitized from the left panel of the figure, one pixel = 0.56 ns per step, stored to 0.1) and derived `aggregate_mloads_per_s` (1000 x `launched_blocks` / `whole_launch_ns_per_step`, million loads per second; computed, not read from the figure's right panel).
- `extras.vector_cores.value` is 56, the Vector cores of the SKU (Ascend 950PR_9579), which the page draws as a dotted vertical line.
- Numbers to quote, each "about", read from the figure: 133.4 to 134.1 ns per step through 18 blocks, 181.6 ns at 56 blocks and 390.5 ns at 64; throughput peaks near 308 M loads/s at 56 blocks and falls to about 164 at 64. The article reads the jump at 64 as a second wave beyond the 56 Vector cores; the figure does not show how blocks were assigned to cores.
- Page control: Y-axis (`whole_launch_ns_per_step` or `aggregate_mloads_per_s`), presentation-only.

#### `core-memory-profile` (Ascend 950PR)

The core memory-access profile of Ascend 950PR_9579, the data of `/ubx/huawei/core-memory-profile`. It has no chart: `charts` is `[]` and the four matrices are in `extras.profile`.

- `extras.profile`: `gpu` (`Ascend 950PR_9579`), `metadata` (`device`, `footprintBytes`, `timer`, `passes`, `coreCounts`, `captureDates`, `cann`, `driver`), `panels`, `colorLimits` (one range for all four panels, 0 to 113.637), `metric`, `limitations`, `sourceUrl` and `sourceSha256`.
- `panels`: `scalar_128MiB_cube_isolated`, `scalar_128MiB_cube_concurrent`, `scalar_128MiB_vector_isolated` and `scalar_128MiB_vector_concurrent`, in that order: 28 Cube and 56 Vector scalar controllers on a 128 MiB allocation, each with one active core and with concurrent launches. A panel has `condition`, `coreType`, `launchMode`, `coreIds` (the physical core ids, which have gaps), `dieGroups` (the runtime-ID group of each core), the full `matrix`, `unit` (`SYS_CNT ticks`) and `stats` (`withinDieGroupMean`, `betweenDieGroupMean`: means over unique off-diagonal pairs, `null` when a class has no pair).
- A cell is the mean absolute difference between two cores' matched-address latency profiles after averaging six passes per address. It is not core-to-core latency, a distance or a floorplan, and raw `SYS_CNT ticks` are not `clock64` cycles or nanoseconds: do not compare them with the B200 matrix. Concurrent launches have no grid-wide start barrier. Quote `metadata.limitations` with any value.
- `extras.profile` is the same object as the `Ascend 950PR_9579` entry of `hardware=all&test=core-memory-profiles`, which stays available. `metadata.sources` names the published data file with its `sha256`.
- The page has no data selector. Cell hover, keyboard arrows, pinning and dismissal by outside click or Escape are presentation-only: every matrix cell is in the response.

#### `die-sharing-groups`

The subsystems of the two AI dies of one Ascend 950PR by sharing group, the data of `/ubx/huawei/die-sharing-groups`. `extras.provenance.kind` is `transcribed`: every value is a label printed in the article's figure. It has no chart: `charts` is `[]`.

- Table `subsystems` (36 rows, 18 per die): `die` (0 or 1), `subsystem` (0 to 17, within the die), `group` (sharing group `A` to `F`), `row` and `column` (the cell the figure draws it in, from the top left of its die; die 1 is drawn mirrored), `observed`, and `cube`, `vector_a`, `vector_b` (the ids of its one Cube core and two Vector cores; `null` when not observed). Groups: A = subsystems 0, 2, 4; B = 1, 3, 5; C = 6, 8, 10; D = 7, 9, 11; E = 12, 14, 16; F = 13, 15, 17, on both dies.
- Table `groups` (12 rows): `die`, `group`, `subsystems`, `observed_subsystems`, `dashed` (true when one subsystem of the group was observed: E on die 0, F on die 1). Table `ai_cpu_clusters`: the cells the figure labels "AI CPU cluster". `extras.layout` is the 5 x 4 grid of a die and `extras.observed_per_die` the 14 Cube and 28 Vector cores observed per die.
- Caveats an agent must state: positions are schematic (`row` and `column` are where the figure draws a subsystem, not where it lies on the die; this is not a floorplan); the contention measurements behind the groups were not published; the figure does not say which resource a group shares; 4 of 18 subsystems per die were not observed and have no core ids.
- The page has no data selector. Highlighting a group and the card of a cell are presentation-only.

#### `gemm`

Median and best BF16 GEMM of Ascend 950PR and seven GPUs, the data of `/ubx/huawei/gemm`. `extras.provenance.kind` is `transcribed`: the values are the numbers printed on the bars of the article's two figures. It has no chart: `charts` is `[]`.

- Table `accelerators` (8 rows): `accelerator` (hardware key: `ascend950pr`, `h100`, `h200`, `b300`, `b200`, `mi355x`, `mi325x`, `mi300x`), `label`, `vendor`, `median_flop_utilization_pct` and `best_flop_utilization_pct` (achieved throughput as a percentage of the accelerator's dense BF16 peak, the article's "GEMM MFU"), `median_tflops`, `best_tflops`, `utilization_rank` and `throughput_rank` (the order of the bars in the two figures).
- Printed values, median / best: Ascend 950PR 86.0% / 99.7% and 325 / 377 TFLOPS; H100 75.5% / 84.8% and 747 / 839; H200 74.3% / 82.7% and 735 / 818; B300 68.3% / 83.4% and 1,539 / 1,876; B200 65.4% / 74.4% and 1,472 / 1,674; MI355X 51.9% / 61.7% and 1,307 / 1,552; MI325X 45.3% / 58.9% and 592 / 770; MI300X 39.7% / 48.8% and 519 / 638.
- Method as the article states it: stock `torch.matmul` over 1,055 BF16 GEMM shapes from several open-sourced models. The article does not state over which shapes a median is taken. `extras.peak_bf16_tflops` is the dense BF16 peak used only to check the transcription (378 TFLOPS for Ascend 950PR counts its 28 Cube cores).
- Caveats an agent must state: the values are as printed, not recomputed; a reconstruction from stored OperatorX runs reproduces the seven GPU bars and the Ascend best but not the Ascend 950PR median (86.0% / 325 TFLOPS), whose run of the article's date is not stored, so that bar rests on the figure alone (`metadata.limitations`); some NVIDIA results were power-limited below the maximum SM clock; the per-shape measurements are OperatorX data (`GET /api/v1/operatorx/compare?op=gemm`), which holds newer runs and differs from these figures.
- Page control: Metric (`flop_utilization_pct` or `tflops`), presentation-only; the legend toggles are too.

#### `aicpu-offload`

Sparse index selection and gather on one Ascend 950PR with the metadata steps on the AICPUs of the NPU or on the host CPU, the data of `/ubx/huawei/aicpu-offload`. `extras.provenance.kind` is `digitized`.

- Chart `pipeline-time-difference`: x `configuration_index` (0 to 5, the rows of the figure), series `npu` and `host` by the dimension `lengths_origin` (where the sequence lengths originate). Columns: `configuration` (the label as drawn, "B1 | 4K capacity" to "B4 | 128K capacity"), `batch` (1 or 4), `capacity` (`4K`, `32K`, `128K`; text, because the article does not say whether K is 1,000 or 1,024), `host_minus_aicpu_us` (pipeline time with the metadata steps on the host minus pipeline time with them on the AICPUs, in µs), `whisker_low_us`, `whisker_high_us`. One pixel of the figure is 0.026 µs; values are stored to 0.01.
- Sign: positive means the host pipeline takes longer, so the AICPU pipeline is faster; negative means the host pipeline is faster. The reference `no_difference` is 0.
- Numbers to quote, each "about", read from the figure: with lengths that originate on the NPU, +7.94, +7.62, +5.64, +2.68, +3.06 and -2.90 µs down the six configurations (the AICPU is faster except at B4 | 128K); with lengths that originate on the host, -19.67 to -24.61 µs (the host is faster).
- Caveats an agent must state: the article does not say what the whiskers are (do not call them a standard deviation or a confidence interval); one whisker end hidden under its marker is `null` (host, B4 | 32K capacity, upper end); the absolute pipeline times, sample counts and software versions were not published; B and the capacity are not defined further.
- The page has no data selector; the legend toggles are presentation-only.

### Disaggregated TRT-LLM cache metrics

For disaggregated TRT-LLM, aggregate prompt throughput, cached-prompt throughput,
prompt-token sources and prefix-cache hit rate exclude identified decode endpoints.
Decode workers receive prompt KV from prefill and re-report prompt tokens; including
those counters would count prompts twice. Per-source drilldowns retain decode workers'
own measurements. The row's `server_gpu_cache_hit_rate` uses the same prefill token
totals as chart derivation. Historical rows require the chart-series backfill before
stored row rates reflect this calculation. Missing prefill measurements remain missing
when only decode measurements are available.
