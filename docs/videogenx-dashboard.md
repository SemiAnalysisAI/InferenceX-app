# VideoGenX results (/vgx)

`VideoDashboard` renders the same shared results view at `/vgx` and `/zh/vgx`.
It preserves the existing feature gate, route registry, published History reader,
and sealed media loader. All visible copy lives in component-local `STRINGS`.

## Selection and evidence

Stored Blob indexes and matching publication approvals →
`GET /api/video-runs?format=history` → `videoPoints` →
`resultProjection`. Reads fetch at most five pages in one request
(`page=1&pages=5`) plus the latest source of every deployment older than those pages; the view API reports pagination coverage. History retains unapproved stored sources; `videoPoints` admits only
entries with an approval receipt matching their original source and checkout.
Approval is separate from full-sweep or release qualification. The browser never
publishes a run or generates a clip. The read-only
`GET /api/v1/views/video?view=overview` returns the same selectors and calculations.
It is the API's default view; the legacy results, tradeoff and discovery modes remain.

Comparisons require one complete canonical workload identity, C1, exactly 20
scheduled clips and at least ten valid samples on every hardware. Model revision,
all generation settings, prompts, seeds and measurement semantics remain in the
identity. The default selects the cohort covering the most target hardware.
Smoke, incomplete and unmatched evidence stays out of the comparison. MI355X is
listed before its first matched run, without invented results. GB200, H200, H100,
B300, A100, RTX 5090 and RTX 4090 join the roster when qualified approved evidence
or the exact named diagnostic run is available, with the same workload and sample requirements. Its label and costs use the hardware registry. These are
comparison targets, not claims that all models run on all hardware.

Latest observations are selected separately by workload, hardware, deployment
and runtime: the engine plus the optimizations its run configuration declares
(`configuration.optimizations`). Both come from recorded configuration. Missing metadata
is not filled from a runtime SHA or hardware name. A cell published before server
layouts were recorded cannot be told apart from a recorded layout at the same GPU
count, so a newer cell with the same hardware, runtime, GPU count and concurrency supersedes
it; older runs selected through Run context still show it. The overview includes all
GPU counts for the same workload, with no GPU-count selector. Workload-mix rows preserve each
cohort separately rather than averaging across resolutions, durations or modes.

`r_*` URL parameters record filters, the board metric (`r_y`), GPUs per deployment
(`r_race_gpus`), the X metric (`r_x`), the open deployment
(`r_point`), deadline and cost tier. The clip stage's
`r_view`, `r_prompt`, `r_clip`, `r_vs`, `r_swap` and `r_sheet`, the selected race board row
(`r_race_row`), and the chart's Log Scale and High
Contrast switches (`r_log`, `r_hc`, as the inference page's `i_log` and `i_hc`), stay in the page URL and are not API
parameters; the overview API rejects them as unknown.
The retired `r_gpus` and `r_basis` parameters are accepted but ignored by the
UI and overview API: all GPU counts and participating GPUs
are fixed. The retired `r_hidden` (the legend's hardware toggles) and `r_optimal` (Optimal
only) are accepted and ignored too, so a shared link cannot drop hardware from the board
unseen. The removed profit estimator's `r_api`, `r_price_t2v`, `r_price_i2v`, `r_price_r2v`
and `r_utilization` are accepted and ignored the same way. New share/export URLs omit these keys and every parameter at its default. Both GPU cost bases
remain available as evidence, not selectable chart settings.
`r_workload` is a model slug such as `minimax-h3`, which selects that model's best-covered
workload under any filter. Any other workload uses a compact source point identifier, and
old links with one still resolve. Canonical workload JSON stays inside the projection. Share includes the `r_`
registry scope. `?unofficialrun=<id>` (the key matches in any case, so the PR visualizer's
`?unofficialRun=` link works) reads only that run through
`namedRunPoints`. A stored run keeps its actual approval status. A run absent from
the History pages is read live from its GitHub artifacts through
`/api/video-runs?run=<id>&format=live`: the newest attempt of each native
`h3-results` configuration, JSON documents only, fetched by explicit byte ranges and
verified against `SHA256SUMS` and the manifest identity. Its entries are unapproved,
have no `publishedAt` and no media, so the clip panel shows nothing for them and the
banner says the run is unpublished. While selected, that run
appears only in `overlayCells`, even if approved; it
leaves official cells and workload mix. `overlayCells` retains all
matching GPU counts for the chart and deployment detail. Clearing the selection cannot promote an
unapproved source. Dismissal clears a workload selection absent from the approved
choices and preserves valid approved selections. A link that names a run but no `r_workload` opens the page on
the workload that run measured when the run has no cell in the default one, once per run and written to
`r_workload` like a manual pick (`VideoDashboard.tsx`); the overview API keeps the default workload. All comparison filters and sample requirements still apply.
Unknown runs and runs without readable native artifacts remain unavailable: a failed live
read shows the failed-read notice with its retry, and the overview API answers with the source
status. The URL cannot trigger publication, storage writes or GPU work.

Approved evidence determines the preferred cohort. A workload available only in
the named run requires explicit selection, or becomes the fallback when no approved
cohort matches. The browser retains one bounded History read and rederives both
lists when the URL changes.
The overview API returns JSON by default. `format=csv` downloads the same selected official and named cells with exact source/workload/run/artifact identities, approval state, units and both GPU cost bases. `duration_s` retains the requested plan duration; `video_seconds_per_s` reports validated decoded output seconds per wall second. The last four columns (`interactivity_x_real_time`, `video_seconds_per_gpu_hour`, `cost_cents_per_video_s`, `gpu_board_energy_kj_per_video_s`) are the board metrics the chart plots and the race board ranks, from the same `RESULTS_Y_METRICS` functions at the selected GPU basis and cost tier. Missing values remain empty cells; CSV is private and no-store.

The Workload menu shows compact summaries derived from recorded model and generation
metadata. Its existing help control shows the full source label, exact source
point ID. Matching summaries get distinct source-ID suffixes. This is presentation
only; query IDs and API projection values remain unchanged.

## X-axis metric

Chart config's X-axis metric (`r_x`) is GPUs per deployment (`gpus`, default) or median
latency per clip (`p50`). A deployment records 20 clips at concurrency 1, too few for a
tail percentile, so the dashboard shows the median and the per-clip range instead of P90 or
P95. An old `r_x=p90` link opens on the default. The GPU axis plots participating
GPUs on a log scale, ticked at the measured counts. A GPU count describes a deployment
rather than measuring it, so its registry entry sets `rankOn: 'p50'`: the Best engine
matches the median-latency view, and on either axis each series joins the deployment the
race board ranks at each GPU count. A deployment without a recorded GPU count cannot be placed on that axis, so it does
not rank there either. Point labels name GPU counts, so that axis hides them. On either
axis the hover card shows the board value and the median time per clip,
and the details panel lists the median latency. Chip config history fixes every deployment's
GPU count, so it offers only the latency axis and plots median latency while
`r_x=gpus` stays in the URL. Quality loss against lossless output (LPIPS) and peak GPU
memory appear under "Not measured yet" and cannot be selected until that data exists.
Named-run overlays use the same series and axes.

中文：图表配置中的 X 轴指标（`r_x`）可选每个部署的 GPU 数（`gpus`，默认）或单条视频中位延迟（`p50`）。每个部署只在并发 1 下记录 20 条视频，样本太少，无法估计尾部分位数，因此仪表板显示中位延迟和单条视频的延迟范围，不显示 P90 或 P95。旧的 `r_x=p90` 链接会打开默认视图。GPU 坐标轴按对数刻度绘制参与计算的 GPU 数，刻度只标在实测的数量上。GPU 数是部署的属性而不是测量值，因此注册表为它设置 `rankOn: 'p50'`：「最优」引擎与中位延迟视图一致；两种坐标轴下，每组曲线都连接排行榜在各 GPU 数下排名所用的部署。未记录 GPU 数的部署无法放到该坐标轴上，因此也不参与该坐标轴上的排名。数据点标签本来就写着 GPU 数，所以该坐标轴不显示标签；两种坐标轴下，悬停卡片都显示排行榜指标的数值和单条视频中位用时，详情面板列出中位延迟。芯片配置历史中每个部署的 GPU 数固定不变，因此只提供延迟坐标轴并绘制中位延迟，URL 中仍保留 `r_x=gpus`。相对无损输出的质量损失（LPIPS）和 GPU 峰值显存列在“尚未测量”下，有数据之前不能选择。叠加运行使用同一套曲线和坐标轴。

## Precision

Precision follows AgentX's precision control. Each cell's weight precision comes from the
`precision` field of its InferenceX `aggregate.json`, sealed in the bundle; runs recorded before
the field served BF16 and read as BF16 (`precision.ts`). Benchmark config's Precision control is
the shared `PrecisionSelector`, and `r_prec` holds an explicit pick as AgentX's `i_prec` does. With
no pick, `resolveEffectivePrecisions` shows BF16, the Diffusers reference's precision, plus the
precisions of a `?unofficialrun=` run's cells, so an FP8 named run still overlays. Precision
narrows the selected workload's cells, runs, chip configs and workload mix, never which workload
is selected. A precision other than BF16 joins the runtime key (`vllm-omni@fp8`), so FP8 and BF16
cells of one deployment never replace each other and an FP8 cell with a lossy optimization pairs
only with an FP8 twin that has none; BF16 keys stay as they were, so shared Chip config links
resolve. Best ranks the engines within each shown precision, never across precisions, so FP8
points never decide the BF16 winner. A GPU never shows two engines: the BF16 winner (else the first
shown precision's) sets that GPU's engine, and every other precision draws that engine's own best
line, or none. A hardware with
BF16 cells takes its lead for cards and clips from them (`leadCell`), however fast its FP8 cells
are. Once two precisions are shown, each takes the next point shape (`getShapeKeyForPrecision`),
a Precisions key appears under the legend, and pills, race board tier headings and hover cards
name the precision ("B200 FP8 (vLLM-Omni)"); a non-BF16 precision is also named alone. The clip
stage, readout, Chip config options and deployment detail name a non-BF16 precision ("FP8") beside
its layout. FP8 is a precision tier, not a lossy optimization: FP8 lines are solid and have their
own Best, and the two tiers never merge into one curve. The quality method's reference PSNR range
and Show me use only lossless BF16 leads, because an FP8 clip's gap to the BF16 reference also holds
its quantization. The overview API returns the resolved list in `params.precisions`, the workload's
precisions in `options.precisions`, and each cell's `metadata.precision`; the CSV has a `precision`
column.

中文：精度沿用 AgentX 的精度控件。每个数据点的权重精度取自 InferenceX `aggregate.json`（已封存在结果包中）的 `precision` 字段；该字段出现之前记录的运行都使用 BF16，按 BF16 处理（`precision.ts`）。基准测试配置中的“精度”控件是共享的 `PrecisionSelector`，`r_prec` 与 AgentX 的 `i_prec` 一样只记录明确的选择。未选择时，`resolveEffectivePrecisions` 显示 BF16（Diffusers 参考视频的精度），再加上 `?unofficialrun=` 运行数据点的精度，因此 FP8 的指定运行仍会叠加显示。精度只筛选所选工作负载的数据点、运行、芯片配置和工作负载构成，不改变所选的工作负载。BF16 以外的精度会写入 runtime 键（`vllm-omni@fp8`），因此同一部署的 FP8 与 BF16 数据点互不覆盖，带有损优化的 FP8 数据点也只与不带有损优化的 FP8 对照配对；BF16 的键保持不变，已分享的芯片配置链接仍可解析。「最优」在每种已显示精度内分别评选引擎，不跨精度比较，FP8 数据点不会决定 BF16 的胜者。同一 GPU 不会出现两个引擎：BF16 的胜者（没有 BF16 时为第一种已显示精度的胜者）决定该 GPU 的引擎，其他精度只画该引擎自己的最优曲线，没有则不画。有 BF16 数据点的硬件，卡片和视频的代表部署取自 BF16 数据点（`leadCell`），无论 FP8 数据点多快。显示两种及以上精度时，每种精度依次使用下一个点形（`getShapeKeyForPrecision`），图例下方出现精度说明，系列标签、排行榜各精度档的标题和悬停卡片写明精度（如 “B200 FP8 (vLLM-Omni)”）；只显示一种非 BF16 精度时同样写明。对比区、读数区、芯片配置选项和部署详情会在布局旁写明非 BF16 精度（“FP8”）。FP8 是一个精度档，不是有损优化：FP8 曲线为实线，单独评选「最优」，两个精度档不会并入同一条曲线。质量评分方法中的参考 PSNR 范围和“播放示例”只使用无损的 BF16 代表部署，因为 FP8 视频与 BF16 参考视频的差距还包含量化误差。overview API 在 `params.precisions` 返回解析后的精度列表，在 `options.precisions` 返回该工作负载已有的精度，每个数据点带有 `metadata.precision`；CSV 增加 `precision` 列。

## Layout

The page follows the inference and AgentX two-level layout. The overview has five parts:

1. The header card (`DashboardSectionHeader` with the page title, cohort help and Share)
   holds one line naming the fixed model, workload and engine, and `ControlPanel`s for
   Chart config (X metric), Compare history and Run
   context, in the inference card's rows. The Model picker and the chart heading
   take a model's name and logo from its `models.ts` entry; an unlisted model shows its
   Hugging Face ID. Compare history's Chip Config
   picks up to four deployments and an optional date range; the chart then plots each one's
   runs in time order, labelled by run date, plus a named overlay run's matching
   deployment as its own series, while the clips and cost caption keep
   the selected run. Run context reuses the inference run date
   picker and Run select: each official deployment shows its latest run on or before the
   selected run, and the run link opens its GitHub Actions run. Model and workload
   have no selectors while one cohort is published; a shared `r_workload` link still
   selects its workload. The replay label appears only when fixture
   replay is active.
2. The chart card is a `ChartSection` with the shared chart buttons (PNG export, CSV of
   the overview API's `format=csv`, legend toggle and zoom reset). Beside them, the inference
   card's Chart/Table toggle swaps the plot for `VideoResultsTable`: the shared `DataTable` with
   one row per plotted deployment, a named run's included, in the chart's values and wording,
   each opening its telemetry. PNG export and zoom reset are off in the Table view. The chart title sits in
   the chart caption so PNG exports carry it; the race board's control row under it is left out
   of the image. Each line plots the deployment the race board ranks at each GPU count, not
   every measured deployment of the selected workload. X is GPUs per deployment or a latency per clip, described
   in X-axis metric; when every plotted deployment generates clips of one length and
   frame rate, a latency axis title names both. Y is the board metric the Rank by tabs
   pick (see Race board): interactivity in × real time on a log axis with a dashed
   real-time line at 1× (default), video-seconds per GPU-hour, cents per video-second or
   GPU kJ per video-second. The chart title names the model and the metric; the line under
   it gives the unit, the cost tier on Cost, and that each deployment serves one request
   at a time. `results-chart.ts` registers each metric with its label, unit and better
   direction. Each hardware, runtime and run channel is one series that joins, at each GPU
   count, the deployment the race board ranks there: the better value, then fewer GPUs,
   then the earlier run. By default each hardware plots one
   lossless series per shown precision, the one with the largest frontier area (`frontierArea`, the
   hypervolume rule of the inference best series per SKU); a named run ranks on its own.
   Chart config's Engine control, shown when the cohort has two engines, picks Best
   (default) or one engine. `r_compare`, which once drew every engine, is accepted and ignored. `optimizations.ts` classifies declared optimizations;
   an unknown key counts as lossy, and a lossy series never ranks. The legend's Lossy
   optimizations switch, shown when such series exist, adds them as dashed lines listed
   under the switches, such as "H100 (NVIDIA Sol Engine · Sol-Attn + FirstBlockCache)".
   Lossy lines show only for the engine the GPU draws, so they never add a second engine;
   each brings its lossless twin's line:
   `losslessTwin` (`deployment.ts`) pairs a lossy cell only with a lossless cell of the
   same run, hardware, engine, GPU count and server layout, preferring the same
   concurrency. A twin line is drawn as the comparison, so it never leads cards or clips.
   Under the lossy lines, a note says lossy configs trade some quality for speed and that
   scoring each one against its own lossless run is planned. Its See what
   changes action (`seeChangesPair`, `quality-method.ts`) plays a drawn lossy cell against
   its lossless twin in Wipe and reveals the stage as Compare below does. The named run's lossy cells
   come first and pair only within that run; then B200 and the roster, and each hardware's
   lossy lead. The action is absent unless both cells may have clips. Production has no
   lossy cells today, so the note and action are verified on fixtures.
   No control puts two serving engines on one GPU: Best, the Engine control, lossy lines
   and the Compare row all keep one engine per GPU, and Chip config disables another
   engine's configs on a GPU that already has one picked (`oneEnginePerGpu`). Race
   board rows name each row's engine beside its hardware, such as "H100 SGLang · 8 GPU". Lossy deployments
   never lead a hardware in cards, clips or evidence comparisons. The race board takes the
   place of the legend's hardware rows: it sits in the legend slot, beside the plot from
   1024 px and above it on narrower screens, and lists roster hardware without a matched run
   under its rows as not ranked. The sidebar legend stays under the board, and under the plot
   on narrower screens, with no hardware rows: it holds the Log Scale switch (a log Y axis;
   absent on Interactivity, whose axis is always log), the deployment-label switch, the
   Lossy optimizations switch and the precision, engine, lossy-line and named-run keys. High
   Contrast, under the legend's Advanced controls, recolours the hardware as it does on the
   inference chart. The hardware toggles, Reset filter, the legend-row spotlight and each
   row's points dialog went with the rows. Under the chart, a `ResultContext` footer like the
   inference one names the update date and source. On the Cost tab it also selects the cost
   tier, states the fixed participating-GPU basis, lists each plotted hardware's TCO
   $/chip/hr rate in a `TcoPriceTable` and links the price source. Hovering a point shows the shared
   compact hover card (`chartHoverCard`): hardware and engine, the board value, the median
   time per clip, GPUs, deployment and concurrency, plus the value's share of its compute
   limit on Interactivity or the $/GPU-hr rate behind it on Cost. A stored point's card leads with its poster for the stage's
   prompt. When the stage has not read that point's clips yet, the card keeps the frame's box,
   pulsing like `Skeleton`, and resting on the point for 250 ms starts the same read a click would make; the poster
   fills the box when the read lands, and the box closes when the point has no poster or the read fails; a click reads it again. Resting
   on another point aborts the read, which never counts as the stage loading. Points of a
   live named run carry no media, so their card shows text only. Clicking a point opens the shared point details panel
   (`ChartPointDetails`): date, both axis values, energy, power and power limit first, then
   concurrency, participating and allocated GPUs, valid clips, deployment, each latency not
   on the X axis, cost and runtime. Unofficial points carry the run marker in
   both. The run link and View telemetry share the panel's fixed action row, so both stay
   visible without scrolling; View telemetry opens the deployment detail. The same click plays that
   deployment's clips on the stage below (`r_clip`), and the panel's Compare below action
   reveals the stage: once every read the stage needs has landed, so a prompt row arriving
   with a read cannot push it away, it scrolls the stage and its transport into view with
   `scrollIntoView({ block: 'nearest' })` and focuses the stage; the click alone
   never scrolls the page. Only stored cells (`publishedAt` set) may have clips. Points of a
   live named run draw hollow, and a click on one only pins its details; a stored cell
   without clips still shows the stage's empty state. The points the stage's two sides play
   carry Playing and Baseline badges. Until the reader first picks a clip (a point, the
   Compare row, Compare below or See what changes), every other stored point pulses with a
   ring spreading in its series colour; under `prefers-reduced-motion` the ring stays still.
   The ring lives inside its point, so redraws on hover and zoom do not restart it, and the
   PNG export leaves it out. Points and lines glide to new data over 300 ms, as on the
   inference scatter chart, and jump under `prefers-reduced-motion`; the badges, series pills
   and labels are redrawn on every frame of the glide, so they stay on their points. While
   the cohort loads, the chart card shows the inference page's `ChartCardSkeleton` at the plot's height instead of an empty chart,
   and the loading status is announced to screen readers only; a reload with points on the
   plot dims the chart card with `motion-stale`. The badges and hollow points are a custom layer
   that reads the selection from a ref and redraws through the `D3ChartHandle`; the
   selection never reaches the plot's data, layers, tooltip or scale configs, because a new
   one rebuilds the plot and closes the panel the click just pinned. The same layer names
   the line of each precision's race board #1, each lossy line and its twin with the inference chart's line label
   (`renderLineLabels`): the vendor logo and the series name ("B200 (SGLang)") on the series
   colour, a lossy series with a dashed outline, the named overlay run in `overlayRunColor`.
   A line whose race board row is hovered or selected gets one too, and Chip config history
   names every line. The shared layout keeps the
   labels off each other, the badges, the shown point labels and the ring on a ranked
   deployment; they stay inside the plot,
   follow zoom and pan, and appear in the PNG export. A plot narrower than 480 px names only the focus
   overlay lines, so a phone is not covered in unofficial pills. With deployment
   labels on, GPU-count labels show only on the focus series: the playing, baseline and
   hovered ones, and those a race board row asks about; a label is shifted inside the plot edge and skipped when it would overprint
   another. Chart lines, points, race board dots, pills and the stage, compare row and readout dots use
   the site hardware palette (`useThemeColors`), as the inference chart does. The representative
   deployments table and its deadline input have been removed; the overview API
   retains representative cells and deadline calculations for data consumers.
3. The clip comparison card described in Synchronized clips.
4. A How to read these results card, always open from 768 px and one closed disclosure row
   on a phone. How to read lists the measurements not yet collected. No placeholder chart,
   illustrative value or uncalibrated rating schema is shipped.

`r_point` opens one deployment detail. Opening pushes a history entry marked in
`history.state` through the `client-navigation` helpers, so the in-page Back button
pops that entry even after reload or Forward. Browser Back also returns to the
overview at its previous scroll position. The overview stays mounted but hidden
under React `Activity`, so clip media, the selected clip group
and chart state survive the visit. An unknown or filtered `r_point` falls
back to the overview. Once results load, the URL drops that key, so the deployment
returning or Share cannot reopen it. Overlay deployments open the same way.

The detail header (`DashboardSectionHeader` with Share) names hardware, model, engine,
run date and any overlay run ID. Buttons switch between the measured deployments of that
hardware; dashed boxes mark GPU counts without a measurement. A spec grid lists GPUs, concurrency, engine,
runtime, workload, valid clips, power evidence and the hourly GPU rate. Three tabs
hold the evidence:

| Tab       | Contents                                                                                                                                                                                                          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telemetry | Per-clip latency histogram with its range and median, deadline attainment, GPU board power trace, energy per clip and frame, throughput, both cost bases, warmup and failure categories, GPU memory when recorded |
| Validity  | Workload and manifest hashes, sealed validation, completion counts, power validity and the link to per-clip PSNR                                                                                                  |
| Sources   | Model, workload, runtime, run, artifact, observation and approval identities                                                                                                                                      |

A technical validity check does not imply quality acceptance or release qualification.
A median from a native harness is not relabeled client latency. Power invalidation is
propagated; power and energy stay null when it fails. GPU-board energy excludes host,
chassis and facility energy.

The power trace is not part of History (see [Video History](./video-history.md)): the detail
view reads it from the deployment's artifact when it opens (`use-power-trace.ts`; `format=published`,
or `format=live` for an unstored named run), holds the chart's space with a `Skeleton` meanwhile,
and skips the read when History records zero valid samples.

## Synchronized clips

`VideoResultsClips` reads `format=published` once per selected artifact. It validates
source identity and matches prompt, seed, repetition and recorded generation
configuration before showing clips together. Missing media does not erase numeric
evidence. The clips continue the chart's card below a rule and play on a two-sided stage
(`VideoClipStage`) as wide as the card: the pair, the baseline, on the left and the subject
on the right. A picture is never taller than the window less 18rem, so on a short window the
stage and its transport narrow and center, and the Compare row, picture, transport and readout
stay in view together under the header; Side by side sizes the cap for two frames. The chart point named by `r_clip` is the
subject when the chart draws it. Otherwise a visible point of the run named by
`?unofficialrun=` is the subject, with or without media. Otherwise the subject is B200's
opening deployment (`stageOpenings`): the lower-median latency point of the B200 lead's
chart line, so the stage opens mid-curve (4 GPUs among 1, 2, 4 and 8) instead of on the
efficient end that leads cards and comparisons or on the costliest fastest end. When B200 has
no published clip, it is the first roster hardware with one, opened the
same way. The server seeds the opening deployment's clips with the leads'. A preferred side that is still loading holds its place, so the stage does not
jump when it arrives. A switch to a pair whose clips are not read yet (a clicked point, the
Compare row or Compare below) keeps the last pair on the stage and readout, dimmed by
`motion-stale` as the inference chart is while it refetches, until the reads land. The
chart's badges and the Compare row follow the pick at once, and the prompt row keeps its
tiles. The stage also keeps the last pair, undimmed, until the next pair's first frames load,
for at most 800 ms, so a switch of pair or prompt never shows black between frames. Before
the first pair lands, `Skeleton`s hold the prompt row and stage. The loading status is
announced to screen readers only. The Compare row reads "[config] compare [pairing]", two selects
in the site's select style. The first picks what plays: each visible hardware's opening deployment;
with two precisions shown, the other precision's line on that GPU, drawn with the GPU's one engine;
and, with lossy lines on, each drawn lossy config; each at its lower-median latency deployment
(`compareConfigs`). A config in a precision other than BF16 has its own id, so the select never
names FP8 while BF16 plays, and both selects name that precision ("B200 · FP8"). A pick sets `r_clip` as a chart click does. The second follows
(`defaultPairing`): a lossy config's lossless twin; for a subject from `?unofficialrun=`, the
official cell of the same deployment on its GPU, else that GPU's official opening
(`officialCounterpart`); otherwise the subject's sealed Diffusers reference. It also offers each other visible
hardware's opening, the deployment the first select plays for it. The pair plays its own clip of the subject's prompt, seed and take; a
missing twin says so in place of the clip. That choice is the page URL's `r_vs` (`reference`,
`twin` or a hardware key), omitted while it is the subject's default pairing, so a shared link
reopens the same comparison. A new subject, from the row or the chart, returns it to the default;
a choice the subject lacks shows that default. Pills name each side (hardware and engine, then the GPU
count plus a lossy side's optimizations or "lossless"; or the reference, marked official)
and carry its speaker. Sides
from `?unofficialrun=` use `overlayRunColor` and an Unofficial run tag. Prompt & sources
lists the two sides shown.

The stage has four views: Wipe (default), Side by side, Toggle and Difference. Wipe stacks
the sides and clips the right one at a split. A mouse's split starts locked: dragging the
handle moves it, and a click on the clips or the handle unlocks it to follow the pointer, then
locks it again; `←`/`→` on the handle move it. Side by side places the two
clips next to each other and stacks them below 640 px. Toggle shows one side: a click on
the stage or `T` flips it, and holding Space shows the other side until release. Outside
Toggle, Space on the focused stage plays or pauses. Keys act only on the focused stage,
never on the document, and Space or Enter on a button inside it still activates that button.
From 820 px the prompt strip, the shown prompt and the view switcher share one row; narrower,
the strip and the prompt each take a full line. The prompt is the row's subject: 14 px ink
text clamped to two lines, with a More link when it overflows, after a semibold mono
`seed N` lead-in. "take N" appears in the lead-in and on tiles only when another loaded take
shares the prompt and seed, so production's one-take prompts show the seed alone. The strip
shows the tiles that fit, at most three plus the shown prompt's, and a "+N" tile that
expands it. A tile is the prompt's poster over its case id: the reference clip's poster for
that prompt, else the subject clip's. With neither, or when the image fails to load, it is a
text tile with the case id and seed. Posters load lazily as sized images and fade in over a
pulsing placeholder once loaded (`motion-media`). Resting the mouse
on a poster tile, or focusing it from the keyboard, loops the poster clip's muted web
rendition over the frame, faded in once it plays; the rendition is requested only then. A
touch only picks the prompt, and `prefers-reduced-motion` keeps the still frame. `clip-stage.ts` owns the stage's URL keys:
`r_prompt` (case id, `~take` after the first take, `diag:` for the matched-noise rerun),
`r_view` (omitted for Wipe), `r_clip` (the subject's `resultsPointKey`), `r_vs` (the pair,
omitted for the default pairing), `r_swap` (`1` while Swap is on) and `r_sheet` (the chart point
whose sheet a touch screen has open). Its writer
replaces only those keys, and the dashboard's `commit` keeps them while it rewrites the
results keys. They are page state only: the overview API request is built from the results
keys and never carries them. An unknown prompt shows the first prompt, and an unknown
or undrawn `r_clip` plays the default subject; both stay in the URL. Changing the
prompt, the subject or the pair pauses and rewinds both sides; the view, the split lock and
the audio source stay.

The shared transport drives real video elements through the pure state
machine in `clip-sync.ts` (`paused`, `loading`, `buffering`, `playing`, `ended`).
`useClipGroup` snapshots every active clip each
animation frame (time, `readyState`, `seeking`,
buffered range, `playbackRate`), hands the snapshots and the user intent to
`stepClipGroup`, and applies the returned actions; no playback rule lives in the
component, and overlay clips from `?unofficialrun=` go through the same step. Every view, Difference included, plays
each clip's `previewUrl`, the web rendition described in [Video History](./video-history.md),
and falls back to the sealed original when none exists or it fails to load. Two originals stream
at about 15 Mbit/s each, more than a phone link carries, and the B200 and H200 renditions of
zipper-close differ by 27.91 dB PSNR against 27.87 dB for their originals, so Difference reads the
renditions too. PSNR and the media link always use the original. When a
rendition plays, Prompt & sources says so. No clip media is requested before the
first Play: videos render with `preload="none"` and their side's poster. When both sides have
a poster, the Wipe split already works over them; otherwise an idle frame (prompt, pills and
a Play button) covers the stage. At the start of the clips each side's poster also lies over
its video as an image until every side has drawn a frame of its own (`use-first-frame.ts`):
WebKit stops painting a `poster` once `play()` is called, so an iPhone would otherwise show a
black stage while the clips load.
The first Play sets `preload="auto"` and calls `play()` on every clip inside the gesture. A clip
without data is left playing and is never paused to wait, because iOS loads nothing for a paused
clip; a clip that already has data is played and paused, so its later start needs no gesture.
`loading` waits until every clip can play from its time (`readyState >= 3`), holds the clips that
get there first and starts all together. It does not wait for full downloads, so a slow
connection gets `buffering` waits mid-play instead. While a clip lacks data in a wait, the
transport shows `Loading N%` or `Buffering N%`, the share of the shared duration buffered by the
slowest clip.
The leader is the audible clip when audio is on, otherwise the first clip that is not waiting
for data. A follower drifting more than 40 ms gets a 10% `playbackRate` nudge and returns to the
base speed once within 10 ms. No clip is seeked while it plays: when one is more than 250 ms
behind, the clips ahead pause into `buffering` until it is within 40 ms, then all start
together. That wait begins at once when the clip behind lacks data, otherwise only 2 s after
the last start. Clips more than 1 s apart in a wait are seeked to the leader.
Scrubbing seeks every clip and restarts through `loading`. With Loop off the group stops at the shared
playable duration; it pauses when the selection changes. A hidden page pauses the clips but
keeps a pending `loading` or `buffering` start, which goes on once the page is visible, so
switching tabs while a clip downloads does not cancel Play. The time display
and scrubber refresh at most ten times per second.
Audio starts muted. Each playable side's speaker makes it the one audible clip, the
reference included; pressing it again mutes. A prompt switch keeps the audible source.
Hiding or failing the selected audio source restores mute. The layout effect that owns `muted` reapplies it
whenever the overview is revealed again behind a deployment detail, since React would
not reapply an unchanged prop. Audio selection is local playback state and
does not change the media, metrics, URL selectors or read-only API response.

Below the stage the transport holds Play, the scrubber, the time, Swap and Inspect. Swap
exchanges the sides' places (left and right in Wipe and Side by side, or top and bottom when
Side by side stacks, and the order of the Toggle buttons); the subject and its pair keep their roles, so the stage label and the facts
below still read subject against pair; `r_swap` keeps it in a shared link. Inspect opens a drawer with frame step, speed, zoom
and loop. Its state is local to the stage and survives prompt and subject changes. Frame step
pauses the group and seeks every side to the middle of the previous or next frame, so a
browser that rounds the seek still shows that frame; `←`/`→` on the focused stage do the same.
The frame rate is the workload's recorded `plan.generation.fps` (`resultMetadata`) and the
frame count its `frame_count`, capped by the playable duration; without a frame rate frame
step is disabled. Speed (0.25×, 0.5×, 1×) is the group's base `playbackRate`: drift
nudges stay within 10% of it, and every resume, scrub and source reload returns to it, never
to 1×. Zoom (1×, 2×, 4×) applies one CSS transform to both sides and the Difference canvas;
while zoomed, dragging the stage pans both, and `Esc` resets the zoom and the split lock.
Loop is on by default: at the shared end every side seeks to 0 together and restarts through
`loading`, so neither side loops on its own. Each control records a `video_results_` event.

Difference displays an amplified absolute RGB difference between the two sides at
matched playback time (within 0.12 s); the pair is an explicitly bound official
Diffusers reference MP4. Hardware and step
count alone never establish a reference. It shows "Both sides need a clip" when a side
has no playable media, and fails closed for unequal frame geometry or blocked
cross-origin pixel access. Blob media sends `access-control-allow-origin: *` and every
video sets `crossOrigin="anonymous"`. This preview is not a
sealed PSNR result. Distilled and full-step workloads are not silently equated.
Below the stage, a readout (`VideoClipReadout`) describes the pair. Its first line names
both sides with their GPU count, server layout and lossy optimizations, and tags the side
from `?unofficialrun=` as the unofficial run, with its `overlayRunColor` dot; against its own
GPU's official lead, the readout names that lead "B200 official". Under it, a pale panel holds
one row of cells split by vertical dividers, with values in mono. The reference pair follows
the board's order: the clip's PSNR against the reference (the sealed pair), the subject's wall
time for this prompt (that request's duration), one "$ per clip" cell, then the cell's mean
energy per valid clip in kJ. "$ per clip" is modeled TCO on the participating GPUs, the chart's
basis; its help gives the cost per video-second and the allocated basis.
Against another GPU, a speed cell leads the same four, and each cell adds that GPU's
value. For cost and energy the line first says how the subject stands against it ("29% cheaper
than H100 · $0.096"; a ratio from twice apart, `compareLower` in `format.ts`); the readout never
forms a cross-GPU quality score. Speed is the ratio of the two cells'
p50, the deployment median the chart plots, written "N× faster" or "N× slower". It never
divides one prompt's wall times, so a cell never mixes the two bases. A lossy subject against
its lossless twin leads with a green-tinted "Speed vs lossless" (its value turns green only when
the lossy config is faster), then one "Paired scores: Planned" cell standing for PSNR, SSIM and
LPIPS against lossless, which no scorer computes yet, then PSNR against the reference, cost and
energy. The reference pair stays PSNR-only; SSIM and LPIPS are planned only against the lossless
twin. Without a lossless twin, speed, the paired scores and the twin's line under every other
cell read "—", since no value will follow; speed also reads "—" when either p50 is missing. Any
other value that was not measured reads "Not measured yet", never a placeholder number, and the
matched-noise rerun shows only its PSNR. Every pair fits one row from 1024 px; below that the
cells take 2 columns. How we score quality follows it as its own disclosure. A side
without published media shows its reason (no matched clip,
unpublished run, no sealed reference pair) in place of the video, and a clip that
fails to play offers Retry. The reference's recorded update/sigma-point counts, Diffusers
revision and media link sit in Prompt & sources with the subject's run, artifact,
runtime and media source. The Difference label identifies the amplified browser
preview; its help carries the full qualification.

## Per-clip quality

Per-clip quality is independent of the original candidate ZIP. It comes from the trusted
`h3-quality-<run>-<attempt>` artifact described in [Video History](./video-history.md).
The attachment binds run, artifact, source, manifest, cell, slot, case, prompt, seed, media
path and SHA256. Model, generation and fairness must match the public reference descriptor,
and the reference is the descriptor case with the same prompt, seed and case settings. Both
full-plan hashes are retained when an unrelated case changed. A clip the scorer did not
compare shows its reason (invalid clip, checksum mismatch, no reference or settings differ) in
place of PSNR. A named run that is not published shows PSNR and these reasons without media,
and marks every clip of an artifact the scorer could not read. Publication does not store that
unreadable state, so a later successful score can still attach.

`evaluator.media.compare_media` compares every decoded RGB24 pixel/frame using
full-stream MSE and peak=1 after division by 255, without resizing, trimming or
best-offset alignment. Finite PSNR is shown in dB; exact decoded equality is labelled
separately with null PSNR. Missing and incompatible pairs stay empty. These are
descriptive cross-engine measurements, with no quality threshold or release claim.
The reference uses its recorded Diffusers revision and schedule; the current protocol
has 49 updates / 50 sigma points.

The UI and overview JSON share the same exact per-clip association. JSON returns
all groups under `clipQuality`, so case navigation changes presentation only.
The deployment detail's Validity tab links to these per-clip scores. Cell-granularity CSV has no
per-clip PSNR aggregate. Official and exact named channels retain their approval rules.

中文：质量附件独立于原始候选 ZIP，来自 [Video History](./video-history.md) 所述的可信 `h3-quality-<run>-<attempt>` 产物，精确绑定运行、产物、来源、manifest、测量单元、slot、用例、prompt、seed、媒体路径与 SHA256。模型、生成配置和公平性配置必须与公开参考描述文件一致，参考视频是描述文件中 prompt、seed 和用例配置都一致的用例；其他用例发生变化时仍保留双方完整计划哈希。评分器未比较的视频在 PSNR 位置显示原因（无效视频、校验和不符、无参考视频或配置不一致）。未发布的指定运行显示 PSNR 和上述原因，但不显示视频；评分器无法读取的产物，其中每条视频都会标明。发布时不存储这种无法读取的状态，因此之后评分成功时仍可附加。PSNR 对比全部解码 RGB24 像素和帧；完全一致单独标注，缺失或不兼容配对保持为空。该数值不代表语义质量或发布合格。JSON 返回全部用例组，CSV 不虚构逐条 PSNR 汇总值，发布批准规则不变。

The local replay can also attach a separately sealed matched-noise diagnostic.
The prompt filmstrip puts this labelled rerun first while retaining every
original CI case. Its videos, reference and PSNR use new native receipt/media
identities. Prompt & sources shows those native identities, not the original CI
run as the producer. The diagnostic leaves latency, energy and cost empty; the
performance dashboard continues to show the original cohort.

Overview JSON marks groups with `scope: ci | matched-noise-diagnostic`. Diagnostic
groups have null `take`, `pointId` and `slotId`; `contextPointId` and quality `origin`
identify the original CI context without assigning its measurements to the rerun.
The same shared grouping supplies the UI and API, including dismissed
overlays. No new URL selector is needed because the API returns every group.
Captured-noise and topology agreement describe the retained execution receipts,
not a calibrated quality verdict or proof of a hardware-only effect.

中文：本地回放还可加载独立封存的相同初始噪声诊断。Prompt 列表优先展示明确标注的重跑选项，同时保留全部原 CI 用例。新视频、参考和 PSNR 使用各自的 native 回执与媒体身份；来源面板显示实际 native 运行。诊断视频不沿用原 CI 的延迟、能耗或成本，下方性能图表仍展示原样本组。overview JSON 用 scope 区分 CI 与诊断；诊断的 take、pointId 和 slotId 为 null，contextPointId 与 origin 仅记录原 CI 上下文。UI 与 API 共用分组和叠加筛选，API 返回全部组，因此无需新增 URL 参数。噪声与拓扑记录一致不代表质量合格，也不能单独证明硬件效应。

## How we score quality

A full-width bordered disclosure below the readout (`QualityMethod.tsx`), collapsed by
default, explains how quality is measured. It states today's method: each clip's PSNR
against the official Diffusers reference, over every decoded frame of the same prompt and
seed. An HTML/CSS diagram across the panel shows the paired lossless method, marked
"Planned", because no scorer computes paired SSIM or LPIPS yet: GPU, engine, server layout,
prompt and seed held fixed; a lossless and a lossy run; PSNR, SSIM and LPIPS over every
decoded frame; the median and the worst clip over the scored prompts (up to 20). A note box
says the plan also runs the lossless config twice, and the gap between those runs would be
the noise floor. A callout with a left rule asks "Why not score against the official
reference?". Once the visible leads' clips load, it gives their live range.
`referencePsnrRange` (`quality-method.ts`) takes the finite PSNR of lossless CI clips and
skips lossy leads, the matched-noise rerun, and identical, incompatible and unscored pairs;
one clip, or equal scores, read as a single value. Until one clip counts, the callout has no
numbers; no range is hard-coded. It then gives the reason in the readout's words, from one
shared sentence (`PIXELS_DIFFER` in `VideoClipReadout.tsx`): different engines and parallel
layouts produce different pixels from the same prompt and seed. Show me (`showMeTarget`)
plays the B200 lead against its reference in Wipe and reveals the stage as Compare below
does (`showOnStage` in `VideoDashboard.tsx`). When B200 is lossy or has
no playable reference, it plays the first lead that has one; without one the button
is absent. With `?unofficialrun=`, Show me tries the named run's leads first, whatever their
hardware, as the stage does. Full methodology opens the quality guide at `/vgx/quality` (`/zh/vgx/quality` from `/zh`) in the
same tab; see [VideoGenX quality guide](./videogenx-quality-guide.md). Events:
`video_results_quality_method_opened`, `video_results_quality_show_me`,
`video_results_quality_methodology_clicked` and `video_results_lossy_see_changes`.

中文：读数区下方有一个通栏、带边框、默认收起的“质量评分方法”说明（`QualityMethod.tsx`）。它先说明目前的方法：每条视频与官方 Diffusers 参考视频比较 PSNR，使用相同的 prompt 和 seed，逐帧比较全部解码画面。横跨面板的 HTML/CSS 示意图展示标为“计划中”的无损配对方法，因为目前还没有评分器计算配对的 SSIM 或 LPIPS：GPU、引擎、服务器布局、prompt 和 seed 保持不变；分别进行无损运行和有损运行；对全部解码帧计算 PSNR、SSIM 和 LPIPS；报告已评分的 prompt（最多 20 条）中的中位数和最差一条。一个灰底提示框说明，按计划无损配置还会再运行一次，两次运行之间的差距即为本底噪声。左侧带竖线的提示块提出“为什么不以官方参考视频为基准评分？”。可见代表部署的视频加载后，它先给出实时的 PSNR 范围：`referencePsnrRange`（`quality-method.ts`）只取无损 CI 视频的有限 PSNR，跳过有损代表部署、相同初始噪声重跑，以及完全一致、不兼容和未评分的配对；只有一条视频或分数相同时显示单个数值。还没有可计入的视频时，提示块不带数字，范围也从不写死。随后用读数区的同一句话（`VideoClipReadout.tsx` 中的 `PIXELS_DIFFER`）说明原因：不同引擎或并行配置即使使用相同的 prompt 和 seed，生成的像素也会不同。“播放示例”（`showMeTarget`）以卷帘视图播放 B200 代表部署与其参考视频，并像“在下方对比”一样把对比区滚入视野（`VideoDashboard.tsx` 中的 `showOnStage`）；B200 为有损配置或没有可播放的参考视频时，改为播放第一个有参考视频的代表部署，都没有时不显示该按钮。使用 `?unofficialrun=` 时，与对比区一致，先尝试指定运行的代表部署，无论其硬件是什么。“完整方法说明”在当前标签页打开质量指南 `/vgx/quality`（`/zh` 页面打开 `/zh/vgx/quality`），详见 [VideoGenX 质量指南](./videogenx-quality-guide.md)。事件为 `video_results_quality_method_opened`、`video_results_quality_show_me`、`video_results_quality_methodology_clicked` 和 `video_results_lossy_see_changes`。

## Cost

Both bases are kept as evidence: participating boards and allocated boards. The chart
uses participating boards; the clip stage and
the deployment detail show both. Videos per GPU-hour = valid clips × 3600 / (wall seconds ×
the participating GPU count). An
allocation must be evidenced; participating count is never substituted for it.
TCO per video = recorded GPU count × registry $/GPU-hour / measured clips/hour.
Cost per video-second = hourly GPU cost / `videoSecondsPerHour`, the validated
decoded output seconds per measurement wall hour. This rate includes only valid
measured requests and excludes warmup. Requested plan duration remains workload
and filter metadata: a 5-second request can produce 124 frames at 24 fps, or
5.1667 decoded seconds. Owning and rental tiers reuse `hardware.ts` and the shared
hardware registry. These are modelled costs, not measurements or API bills.

Missing output duration for any valid measured request, or a legacy History projection
without `videoSecondsPerHour`, leaves video-second throughput and per-video-second cost
null; requested duration is never a fallback. Per-video costs can remain available.

## Race board

The race board answers who leads the selected metric and by how much. `resultsRaceBoard`
(`race-board.ts`) ranks the chart's lossless lines, one per hardware, precision and run
channel, so Best engine shows one row per chip and shown precision, and an engine filter
shows that engine's rows. The dashboard and the overview API call it with the same
projection and state, so the API's `raceBoard` is what the page draws. Lossy lines and their
twins stay on the chart but never rank.

One control row sits under the chart title. Rank by (`r_y`), shown in the Chart and Table
views, picks the metric the board ranks and the chart plots, Interactivity by default:

- Interactivity: decoded clip seconds ÷ p50, in × real time; 1× generates video as fast as
  it plays.
- Throughput: video-seconds per GPU-hour, one request at a time.
- Cost: the cell's tier-aware cost per video-second × 100, in ¢. Each row carries the
  $/GPU-hour rate behind it, which the hover card and a phone's row details show.
- Energy: GPU kJ per video-second, GPU boards only.

Old links with the retired chart metrics `videosPerGpuHour`, `videoSecondsPerDollar` and
`kjPerClip` open Throughput, Cost and Energy. Decoded seconds per clip come from
`videoSecondsPerHour`, as cost per video-second does. Requested duration is never a fallback,
so a cell without decoded durations, like every cell of the committed fixture, is unranked on
all four.

GPUs per deployment (`r_race_gpus`) is Best by default: each entry ranks at its own best GPU
count for the metric. A number ranks every entry's deployment at that count, the one its
line joins there, and the GPU axis bands that count. Order is the better value, then fewer
GPUs, then the earlier run, then hardware and engine order; values within a
relative 1e-9 tie, so float noise never orders two rows. `r_race_gpus` must be a positive
whole number; a count no official deployment has resolves to Best, and the page drops it
from the URL once results and any named run have loaded, since that run may bring the
precision whose official deployments have the count. Choosing Best clears it. The control
shows in the Chart view only: the Table view lists every plotted deployment and has no rail,
so a GPU count changes nothing there. Chip config history plots runs over
time, so it shows neither this control nor the board.

Rows follow the Precision control, and each shown precision is a tier ranked on its own. No
score yet compares an FP8 clip with its BF16 twin, so a faster FP8 row never takes a BF16
rank: FP8 ranks beside BF16, with its own ranks from 1, #1 and margin. BF16 comes first, then
the other tiers in the Precision control's order. A `?unofficialrun=` run in another precision
brings that precision's tier into view and never adds or moves a row in another tier.

The rail takes the place of the legend's hardware rows in the chart's legend slot, above the
legend's switches and keys. From 1024 px the shared chart wrapper pins that slot's column to
the plot's height and scrolls inside it; on /vgx the column takes its content's height
instead (`results.module.css`, on the wrapper's `data-slot="chart-legend-frame"` node), so
every row and the switches show and the chart row grows when the rail is taller than the
plot. A pinned point's details replace the column and still fill the plot's height. Each
tier is a list of its own, headed by its precision ("FP8")
whenever the chart's pills name it, so BF16 alone keeps one list with no heading. Each row
shows rank, colour, hardware, engine and GPUs, the value and a lane; each tier's #1 is tinted
and states, on a line of its own, its margin over the tier's #2 ("43% faster than #2", "Level
with #2" under 1%). The engine, GPU count and unofficial mark sit beside the hardware where
they fit; in a narrow column they wrap under it, breaking only between parts, so a phone
cuts none. The chart draws one lossless line per hardware, precision and run
channel, so #2 is always another chip. A `?unofficialrun=` row keeps its GPU count and is
marked unofficial ("SGLang · 16 GPU · unofficial", only the last word in the overlay colour),
since in Best mode it may rank on more GPUs than the official #1. It says
where it would place among the official rows of its tier, by value, then GPU count, then run,
behind an official row level on all three, and never moves an official rank.
Entries without a row are listed muted as not ranked, one per hardware, precision and run
channel, naming their precision as the pills
do, with the reason: no published price for the tier, no run at the selected count, no valid
measurement (such as invalid power under Energy), or no matched run. A chip that ranks in
BF16 is still listed for FP8 when its FP8 deployments have no value. A missing value never
ranks as 0. Interactivity lanes run from 0 to real time; the other metrics share one
round-number scale across tiers.

The chart stays quiet: only each tier's #1 line carries a pill, and other lines fade while a
row is hovered or selected. Hovering a row brings its line forward and rings the deployment
it ranks at; no line label covers the ring. Clicking a row or a point selects the row
(`r_race_row`, page state like the clip stage's keys; a key without a row selects nothing
but stays in the link, so a key naming a named run's row selects it once the run loads), and
the chart point's click still pins its details panel and plays its clips. On
Interactivity the hovered or selected official row also draws its compute limit as a dashed
line in its colour, labelled "Compute limit 0.539× (computed)". On a phone a tap opens the
row's numbers under it instead of hovering.

The compute limit is computed, not measured: decoded clip seconds × participating GPUs ×
the GPU's dense BF16 peak (`DENSE_BF16_TFLOPS` in `lib/catalog/dense-bf16.ts`, which the GPU
specs page also reads) ÷ (the workload's transformer PFLOP per clip × 1000).
`TRANSFORMER_PFLOP` has one entry, MiniMax-H3 at 1344×768, 124 frames and 49 steps (172.5
PFLOP). It counts one transformer pass per denoising step, without classifier-free guidance,
the text encoder or the VAE, so a deployment that skips work this count assumes can pass its
limit; the hover card then says "Past its 0.539× compute limit (computed)" instead of a
share above 100%. Only a BF16
row has a limit, since another precision runs at another peak. Other workloads and hardware
the GPU specs page does not list, such as A100, get none, and named-run rows never carry
one.

Race one clip (Interactivity, Chart view) replays one clip in every lane of every tier at its
measured p50 at 4× speed, with one real-time lane above the tiers; the race clock appears once
it starts. Each chart line stays faded until its row finishes, and no line carries a pill
while a race runs. Each tier's official #1 takes the winner's colour, even when an unofficial row
finishes first. Once the last lane has finished, the chart draws its usual marks again (the
leaders' pills, and the ring and compute limit of a hovered or selected row), while the rail
keeps every finish time and offers Race again. A new metric, GPU count or set of rows, the Table view, a PNG export, and a
click on a row or on a chart point that selects one, end the race, running or finished: the
rail shows its values again, no line stays faded and the leaders' pills return. A row clicked during or after a race is
always selected, never cleared, so its ring, its compute limit and, on a phone, its numbers
show. Hovering while a race runs brings no line forward. Reduced motion, read when the race starts, jumps to the finish. The
export ends the race before the image is made, so every ratio shows the ranked board: Auto
clones the page, and 16:9 and 1:1 redraw the chart. The race is presentation only. The controls record
`video_results_race_metric_changed`, `video_results_race_gpus_changed` (`gpu_count`, null
for Best), `video_results_race_started` (`gpu_count`) and `video_results_race_row_selected`.

中文：排行榜回答「当前指标谁领先、领先多少」。`resultsRaceBoard`（`race-board.ts`）为图表中的无损曲线排名，每种硬件、精度和运行通道一条，因此「最优」引擎下每种芯片的每种已显示精度一行，筛选引擎时显示该引擎的各行。仪表板和 overview API 用同一份投影和状态调用它，API 返回的 `raceBoard` 就是页面绘制的内容。有损曲线及其无损对照仍画在图表上，但不参与排名。

图表标题下方是一行控件。「排名依据」（`r_y`）在图表视图和表格视图中都显示，决定排行榜排名和图表绘制的指标，默认为交互性：交互性为解码视频秒数 ÷ p50，以实时速度的倍数表示，1× 表示生成速度与播放速度相同；吞吐量为每 GPU 小时生成的视频秒数，每次只处理一个请求；成本为数据点按成本层级计算的每视频秒成本 × 100，单位为美分，每行带有对应的 GPU 小时单价，显示在悬停卡片和手机上展开的行详情中；能耗为每视频秒 GPU 能耗，仅统计 GPU 板卡。

带有已停用图表指标 `videosPerGpuHour`、`videoSecondsPerDollar` 和 `kjPerClip` 的旧链接分别打开吞吐量、成本和能耗。每条视频的解码秒数与每视频秒成本一样取自 `videoSecondsPerHour`，从不回退到请求时长，因此没有解码时长的数据点（例如仓库 fixture 中的全部数据点）在四项指标上都不排名。

「每个部署的 GPU 数」（`r_race_gpus`）默认为「最优」：每个条目按该指标下自身表现最好的 GPU 数排名。选择具体数字时，每个条目取其曲线在该 GPU 数下连接的部署，GPU 坐标轴也会标出该 GPU 数。排序依次比较数值优劣、GPU 数（少者在前）、运行时间（早者在前），最后按硬件和引擎顺序；相对差距在 1e-9 以内的数值视为相同，浮点误差不会决定两行的先后。`r_race_gpus` 须为正整数；没有正式部署的 GPU 数按「最优」处理。页面要等结果和指定运行（如有）都加载完成后，才把它从 URL 中移除，因为指定运行可能带来另一种精度，而该精度的正式部署恰好有这个 GPU 数。选择「最优」也会清除它。该控件只在图表视图中显示：表格视图逐行列出图表绘制的全部部署，没有排行榜，GPU 数在那里不起作用。芯片配置历史按时间绘制各次运行，因此不显示该控件和排行榜。

各行跟随「精度」控件，每种已显示的精度各成一个精度档，单独排名。目前还没有评分能比较 FP8 视频和对应的 BF16 视频，因此更快的 FP8 行不会占用 BF16 的名次：FP8 在 BF16 旁边另行排名，名次从 1 开始，有自己的第 1 名和领先幅度。BF16 排在最前，其余精度档按「精度」控件的顺序排列。其他精度的 `?unofficialrun=` 运行会让该精度的精度档显示出来，但不会在其他精度档中新增或改变任何行。

排行榜在图表的图例位置取代图例中的硬件行，位于图例的开关和说明上方。宽度不小于 1024 px 时，共享的图表容器把这一栏固定为绘图区的高度，超出部分在栏内滚动；在 /vgx 上这一栏改为随内容增高（`results.module.css`，作用于容器中 `data-slot="chart-legend-frame"` 的节点），各行和开关全部可见，排行榜比绘图区高时图表所在的一行随之增高。固定数据点后，详情面板取代这一栏，高度仍与绘图区一致。每个精度档自成一个列表；图表的系列标签写明精度时，列表以该精度为标题（如「FP8」），因此只显示 BF16 时仍是一个没有标题的列表。每行列出名次、颜色、硬件、引擎和 GPU 数、数值和一条进度条；每个精度档的第 1 名以底色突出，并另起一行写明它对本档第 2 名的领先幅度（如「比第 2 名快 43%」，不足 1% 时为「与第 2 名持平」）。引擎、GPU 数和非官方标记放得下时与硬件名同行，栏宽不够时折到硬件名下方，只在各项之间换行，手机上也不会被截断。图表在每种硬件、精度和运行通道下只画一条无损曲线，因此第 2 名总是另一种芯片。`?unofficialrun=` 指定运行的行保留 GPU 数并标为非官方（如「SGLang · 16 张 GPU · 非官方」，只有「非官方」使用叠加运行的颜色），因为「最优」下它排名所用的 GPU 数可能多于正式第 1 名；它只写出自己在本精度档正式行中可排第几名：依次比较数值、GPU 数和运行时间，三项都与某一正式行相同时排在该行之后，不改变正式排名。没有排名的条目以浅色列为未排名，每种硬件、精度和运行通道一条，像系列标签一样写明精度，并注明原因：该成本层级没有公开价格、所选 GPU 数下没有运行、没有有效测量（例如功率无效时的能耗），或没有匹配的运行。在 BF16 下有名次的芯片，如果其 FP8 部署没有数值，仍会在 FP8 下列为未排名。缺失的数值不会按 0 参与排名。交互性的进度条从 0 到实时速度，其他指标在各精度档间共用一个取整的刻度。

图表保持简洁：只有每个精度档第 1 名的曲线带有系列标签，悬停或选中某一行时其他曲线变淡。悬停某行会突出其曲线，并圈出它排名所用的部署，系列标签不会遮住这个圆圈。点击某行或某个数据点即选中该行（`r_race_row`，与对比区的参数一样只是页面状态；找不到对应行的值不选中任何行，但会保留在链接中，因此当它指向指定运行的行时，该行会在运行加载完成后被选中），点击数据点仍会固定其详情面板并播放其视频。在交互性下，被悬停或选中的正式行还会以本行颜色画出算力上限虚线，并标注「算力上限 0.539×（计算值）」。手机上轻点一行会在其下方展开该行的数值，而不是悬停。

算力上限是计算值而非测量值：解码视频秒数 × 参与计算的 GPU 数 × 该 GPU 的 BF16 稠密峰值算力（`lib/catalog/dense-bf16.ts` 中的 `DENSE_BF16_TFLOPS`，GPU 规格页也读取这份数据）÷（该工作负载每条视频的 transformer PFLOP × 1000）。`TRANSFORMER_PFLOP` 目前只有一项：MiniMax-H3，1344×768、124 帧、49 步，172.5 PFLOP。它按每个去噪步一次 transformer 前向计算，不含 classifier-free guidance、文本编码器和 VAE；部署若跳过了已计入的那部分 transformer 计算，就可能超过上限，此时悬停卡片写「超过其 0.539× 算力上限（计算值）」，而不显示超过 100% 的比例。只有 BF16 的行有上限，因为其他精度的峰值算力不同。其他工作负载以及 GPU 规格页未列出的硬件（如 A100）没有上限，指定运行的行也不带上限。

「竞速生成一段视频」仅在交互性下的图表视图中提供：以 4 倍速按各行实测 p50 在每个精度档的每条赛道上回放一段视频的生成过程，并在各精度档上方附一条实时赛道；开始后显示竞速计时。每条曲线在对应行完成前保持变淡，竞速进行期间所有曲线都不带系列标签。每个精度档的正式第 1 名都以胜出者的颜色显示，即使非官方行先完成也是如此。最后一条赛道跑完后，图表恢复平时的标记（各精度档第 1 名的系列标签，以及悬停或选中行的圆圈和算力上限），排行榜仍保留各行的完成用时，并提供「再赛一次」。更换指标、GPU 数或参与排名的行，切换到表格视图，导出 PNG，点击某一行或点击能选中某一行的数据点，都会结束竞速，无论竞速正在进行还是已经跑完：排行榜恢复显示数值，曲线不再变淡，各精度档第 1 名的系列标签恢复显示。竞速期间或跑完后点击某一行总是选中该行，不会取消选中，因此它的圆圈、算力上限以及手机上的行详情随即显示。竞速进行期间悬停不会突出任何曲线。开启减少动态效果时（每次开始时读取）直接显示结果。导出会先结束竞速再生成图片，因此各种比例的 PNG 都显示排名后的排行榜：「自动」比例复制页面，16:9 和 1:1 重新绘制图表。竞速只影响展示。控件记录 `video_results_race_metric_changed`、`video_results_race_gpus_changed`（`gpu_count`，「最优」时为 null）、`video_results_race_started`（`gpu_count`）和 `video_results_race_row_selected` 事件。

## Touch screens and phones

Behaviour follows `useIsCoarsePointer` and layout the 767 px phone breakpoint; mouse and keyboard
behaviour is unchanged, and all of it is presentation only.

- Under 768 px the page leads with the clips: a title row, the stage, one sentence with each
  side's median latency and cost per clip, the transport, the Compare row and a sideways strip of
  every prompt; the intro, chart and the rest follow. The order is CSS only. With no `r_vs` a
  phone opens the subject against another GPU of the same workload, engine and GPU count
  (`phonePairing`); the server guesses a phone from the User-Agent so the first paint shows that
  pair, and the phone writes it to `r_vs`.
- A tap on the chart goes to the nearest point within 22 px (`tapTarget`) and opens
  `VideoPointSheet` in place of the pinned panel: the point's clip, four figures, Compare, Share
  and View telemetry, then the panel's other rows. The open point is `r_sheet`.
- On the stage a sideways drag moves the Wipe split, a tap plays or pauses, and only the handle
  locks. A phone on its side keeps the picture, header and transport in view.
- Small controls get a 44 px hit area (`results.module.css`), the race board sits above the
  plot and a tapped row opens its numbers, the legend's switches are compact under the plot, deployment
  labels start off, How to read is folded, and wide tables fade at a cut-off edge
  (`use-scroll-fade.tsx`).
- `format.ts` writes every latency, cost and energy with about three significant figures at
  every width; the API and CSV keep every digit.

## Control coverage

Both language routes stream in two parts. The document carries the page shell,
with the controls for the URL-selected state and a loading status. The shell is
`inert` (visible but not operable), because the dashboard remounts in its place and
would drop edits made there. The
dashboard with the complete bounded History cohort and exact selected clip
metadata replaces it once the server reads finish; the browser does not read
History on its own while that is pending. Without video storage, or when the History
read came back incomplete (`X-VideoGenX-Incomplete: 1`, see
[Video History](./video-history.md#publication-and-discovery)), the server seeds
nothing and the browser reads History as before. Hydration reuses successful and
known-missing reads; failures retain the existing retry path. Later media sources
appear independently without clearing matching clips. Videos request no media
before the first Play (`preload="none"`, see Synchronized clips). Derived posters are
allowed only when bound to a receipt: the renditions job writes the first decoded frame of
the sealed original with a receipt keyed by its SHA256 (see
[Video History](./video-history.md#web-playback-renditions)), and they load as images.
`url`, PSNR and the media link stay on the sealed original MP4. The server reads come from the shared tagged cache described in
[Video History](./video-history.md#publication-and-discovery), so only the first
read after a publication waits on storage. This is a presentation-only loading
change: the read-only API selectors, defaults, calculations and
official/unofficial source membership remain unchanged.

中文：中英文页面分两段流式输出：文档先带出页面骨架，即 URL 所选状态的控件和加载提示。骨架设为 `inert`（可见但不可操作），因为仪表板会在原处重新挂载，在骨架中所做的修改会丢失；
服务端读取完成后，再以带有完整有界 History 数据和所选视频元数据的仪表板替换它，
等待期间浏览器不会自行读取 History；未配置视频存储，或 History 读取结果不完整（带 `X-VideoGenX-Incomplete: 1`，见 [Video History](./video-history.md#publication-and-discovery)）时，服务端不预填数据，仍由浏览器读取 History。hydration 复用成功读取和已确认缺失的结果；失败仍可重试。
后续媒体源独立显示，不会先清空仍匹配的视频。首次播放前视频不请求任何媒体（`preload="none"`，详见 Synchronized clips 一节）。
只允许绑定回执的派生封面：转码 job 截取封存原始视频解码后的第一帧，并写入按其 SHA256 记录的回执
（见 [Video History](./video-history.md#web-playback-renditions)），封面作为图片加载。`url`、PSNR 和视频文件链接仍使用封存的原始 MP4。服务端读取来自 [Video History](./video-history.md#publication-and-discovery)
中描述的共享标签缓存，只有发布后的首次读取需要等待存储。这只是加载方式的调整，
不改变只读 API 的选择项、默认值、计算或正式／指定运行的来源归属。

| Control                                                                      | Read-only API coverage                                                                                         |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Model, workload, resolution, duration, mode, steps, engine, date             | `r_*` selection fields                                                                                         |
| Named run (stored or read live)                                              | `unofficialrun`, separate overlay cells preserving approval                                                    |
| Deadline, cost tier                                                          | Same pure calculations in `resultProjection`                                                                   |
| X metric, open deployment                                                    | `r_x`, `r_point`; every axis value is in each cell                                                             |
| Retired hardware toggles and Optimal only                                    | `r_hidden`, `r_optimal` accepted but ignored                                                                   |
| Engine comparison, Lossy optimizations                                       | `r_lossy` (`r_compare` is retired and ignored); presentation only, every cell carries `metadata.optimizations` |
| Precision                                                                    | `r_prec`; `params.precisions` resolved, `options.precisions`, `metadata.precision`                             |
| Fixed GPU basis, all GPU counts                                              | `r_basis`, `r_gpus` accepted but ignored; `params.costBasis` resolves to participating                         |
| Profit estimator (removed)                                                   | `r_api`, `r_price_t2v`, `r_price_i2v`, `r_price_r2v`, `r_utilization` accepted but ignored                     |
| Deployment labels, detail tab, pinned point                                  | Presentation only                                                                                              |
| Chart/Table view, Log Scale, High Contrast                                   | Presentation only; `r_log` and `r_hc` are page state, and the table lists cells the API already returns        |
| Clip transport, audio source, Difference, case navigation, theme, Share      | Presentation only; published media metadata uses the existing read-only media contract                         |
| Clip subject, its pair and Swap                                              | Presentation only; `r_clip`, `r_vs` and `r_swap` are page state                                                |
| Phone order, opening pair, stage sentence, prompt strip, point sheet         | Presentation only; `r_sheet` is page state and every figure shown is already in the point's cell               |
| Number format, readout comparison lines, compact legend, phone label default | Presentation only; rounding and wording of values every cell already carries, no new selector or calculation   |
| Race board above the plot under 1024 px, a phone's tapped row                | Presentation only; the row's numbers are its `pointKey` cell's, which the API already returns                  |
| How we score quality, Show me, See what changes                              | Presentation only; the PSNR range comes from the existing published media reads                                |
| Cohort help, prompt/source and hash disclosures, media link                  | Presentation only; existing history and published media reads provide their data                               |
| Rank by tabs (chart Y), GPUs per deployment                                  | `r_y`, `r_race_gpus`; `raceBoard` carries precision tiers, unranked reasons and resolved `metric` and `gpus`   |
| Race one clip, chart focus marks                                             | Presentation only; they replay or highlight each row's `p50`, `pointKey` and `limit` from `raceBoard`          |
| Race board row selection and hover                                           | Presentation only; `r_race_row` is page state naming a `raceBoard.tiers[].rows[].key`; the API rejects it      |

Admin/publication handlers, private artifacts and credentials are excluded.
Video results controls and the new disclosures/media link record `video_results_*`
events. Shared `InfoHelp` retains its `selector_option_help_opened` event. Tests cover projection/API parity, both GPU bases,
nulls and invalid power, sample floors, overlay filtering, chart series for official
and overlay runs, race board ranks and would-place rows, deployment detail history, clip alignment, real
browser playback and difference failure, bilingual layout and 390px overflow.

## 中文说明

`/vgx` 与 `/zh/vgx` 共用结果页，沿用现有路由、功能开关、History 和封存媒体读取器。
未记录服务端布局（TP、Ulysses）的早期数据点无法与同一 GPU 数量下已记录布局的数据点区分，因此会被同一硬件、GPU 数量和并发数下更新的数据点取代；通过运行信息选择更早的运行时仍会显示。
比较要求固定的 20 条视频 C1 工作负载，每种硬件至少 10 个有效样本；完整身份包含模型版本、
生成参数、prompt、seed 和测量语义。较短 smoke、未完成及未匹配结果不混入比较。
历史记录保留尚无发布批准的存储结果；默认图表仅接纳发布回执与原始来源及 checkout 匹配的记录。
发布批准与 full-sweep 或发布资格验收分开。
页面沿用推理与 AgentX 的两级布局。概览页首将筛选分为基准测试配置（模型、工作负载、引擎）、图表配置（X 轴指标）、对比历史趋势和运行信息。各组的排列与推理页的控件卡片一致。模型选择器和图表标题中的模型名称与 logo 取自 `models.ts` 中的条目，未收录的模型显示其 Hugging Face ID。对比历史趋势中的芯片配置最多可选 4 个部署，并可限定日期范围；图表随即按时间顺序绘制各部署的每次运行并标注运行日期，指定的叠加运行中匹配的部署单独成一组，表格、视频和成本说明仍按所选运行显示。运行信息沿用推理页的运行日期和运行选择器：每个正式部署显示其在所选运行或之前的最新运行，运行链接打开对应的 GitHub Actions 运行。图表中的每条曲线只绘制排行榜在各 GPU 数下排名所用的部署，而不是所选工作负载的全部实测部署。X 轴可选每个部署的 GPU 数或单条视频延迟（见 X-axis metric 一节），所有部署生成的视频时长和帧率相同时，延迟坐标轴的标题会注明这两项；
Y 轴为「排名依据」所选的排行榜指标（见 Race board 一节）：交互性（默认，以实时速度的倍数表示，对数坐标，1× 处有一条实时虚线）、每 GPU 小时生成的视频秒数、每视频秒成本（美分）或每视频秒 GPU 能耗。图表标题写明模型和指标，下一行写明单位、成本标签页下的成本层级，以及每个部署一次只处理一个请求。
排行榜取代图例中的硬件行，位于图例位置：宽度不小于 1024 px 时在绘图区旁边，更窄时在绘图区上方；没有匹配运行的硬件在各行下方列为未排名。图例保留在排行榜下方（更窄时在绘图区下方），不再有硬件行，提供“对数缩放”开关（Y 轴改用对数刻度；交互性固定使用对数坐标，不显示该开关）、部署标签开关、「有损优化」开关，以及精度、引擎、有损曲线和指定运行的说明。图例“高级”中的“高对比度”开关与推理页图表一样，为各硬件换用高对比度配色。硬件显示开关、“重置筛选”、图例项的悬停高亮和数据点对话框已随硬件行一并移除。图表卡片使用 `ChartSection`，带有共享的图表按钮（PNG 导出、overview API `format=csv` 的 CSV、图例开关和缩放重置）；按钮旁是与推理页相同的“图表/表格”切换，表格视图用共享的 `DataTable`（`VideoResultsTable`）逐行列出图表绘制的部署（含指定运行），数值和写法与图表一致，每行可打开遥测详情，此时不提供 PNG 导出和缩放重置。图表标题放在图表说明中，导出的 PNG 也会带上标题，但不包含标题下方的那一行排行榜控件。图表下方的 `ResultContext` 页脚与推理页一致，列出更新时间和来源；在成本标签页上还可切换成本层级，标明固定使用的参与计算 GPU 口径，并列出各硬件 TCO $/chip/hr 价格表（`TcoPriceTable`）及价格来源链接。
每种硬件、runtime 和运行通道各为一组，在每个 GPU 数下连接排行榜在该处排名所用的部署：数值更优者优先，其次 GPU 更少，再次运行更早。默认每种硬件在每种已显示精度下只绘制一条无损曲线，即前沿面积最大的一条（`frontierArea`，与推理页每个 SKU 选最优曲线的 hypervolume 规则相同），指定运行单独评选。数据中有两个引擎时，图表配置里的引擎选择器可选「最优」（默认）或单个引擎；曾用于绘制全部引擎的 `r_compare` 仍可传入，但会被忽略。`optimizations.ts` 判定声明的优化项是否有损，未登记的优化项按有损处理；有损曲线不参与评选，存在时图例中的「有损优化」开关可以把它们以虚线加入，并在开关下方列出，例如 “H100 (NVIDIA Sol Engine · Sol-Attn + FirstBlockCache)”。有损曲线只显示该 GPU 所画引擎的曲线，因此不会带来第二个引擎；每条有损曲线都会带上它的无损对照曲线：`losslessTwin`（`deployment.ts`）只把有损数据点与同一运行、硬件、引擎、GPU 数量和服务器布局的无损数据点配对，并优先选择相同并发数。无损对照曲线只用于对比，不会作为硬件的代表出现在卡片或视频中。有损曲线下方的说明指出，有损配置以部分画质换取速度，以各配置自身无损运行为基准的评分尚在计划中；其中的“查看画面变化”（`seeChangesPair`，`quality-method.ts`）以卷帘视图播放一个已绘制的有损数据点及其无损对照，并像“在下方对比”一样把对比区滚入视野。指定运行的有损数据点优先，且只与同一运行配对；其次按 B200 和名单顺序，取各硬件的有损代表部署。两个数据点都可能有视频时才显示该操作。目前生产数据没有有损测量单元，因此这部分用 fixture 验证。没有任何控件能让同一 GPU 出现两个引擎：「最优」、引擎选择器、有损曲线和“对比”一行都保持每张 GPU 一个引擎；芯片配置中，某张 GPU 已选一个引擎的配置后，其他引擎在该 GPU 上的配置不可选（`oneEnginePerGpu`）。排行榜各行在硬件旁写明引擎，例如 “H100 SGLang · 8 张 GPU”。有损部署不会作为硬件的代表出现在卡片、视频或证据对比中。悬停数据点时显示共享的精简悬停卡片（`chartHoverCard`）：硬件与引擎、排行榜指标的数值、单条视频中位用时、GPU、部署和并发数；交互性下另注明该数值占算力上限的比例，成本下注明对应的 $/GPU-hr 单价。已存储数据点的卡片顶部显示它在当前 prompt 下的封面。对比区尚未读取该数据点的视频时，卡片先保留封面的位置，并像 `Skeleton` 一样闪动；指针在该数据点上停留 250 ms 后，发起与点击相同的读取，读取完成后封面填入该位置，若该数据点没有封面或读取失败，则收起这一位置；点击该数据点会重新读取。停留到其他数据点上会中止这次读取，它也不计入对比区的加载状态。实时读取的指定运行数据点没有媒体，卡片只显示文字。点击后打开共享的数据点详情面板（`ChartPointDetails`）：日期、两个坐标轴的数值，随后先列能耗、功率和功率上限，再列并发数、参与和分配的 GPU、有效视频数、部署、不在 X 轴上的各项延迟、成本和 Runtime；非官方运行的数据点在两处都会标出运行编号。GitHub Actions 运行链接和“查看遥测”位于面板固定的操作行，无需滚动即可看到；点击“查看遥测”进入部署详情（`r_point`）。同一次点击还会在下方对比区播放该部署的视频（`r_clip`），面板中的“在下方对比”会等对比区所需的视频读取全部完成后，再用 `scrollIntoView({ block: 'nearest' })` 把对比区及其播放控件滚入视野，并让焦点落在对比区上，这样随读取结果出现的 prompt 行不会把对比区挤出视野；仅点击数据点不会滚动页面。只有已存储的数据点（有 `publishedAt`）可能有视频：实时读取的指定运行的数据点画成空心，点击只固定其详情；已存储但没有视频的数据点仍由对比区显示空状态。对比区两侧播放的数据点分别标有“播放中”和“基线”。在读者第一次选择视频之前（点击数据点、“对比”一行、“在下方对比”或“查看画面变化”），其余已存储的数据点会以系列颜色向外扩散的圆环闪动；开启 `prefers-reduced-motion` 时圆环保持静止。圆环位于数据点内部，悬停和缩放引起的重绘不会让它重新开始，PNG 导出也不包含它。数据点和曲线切换到新数据时，与推理页散点图一样用 300 ms 平滑移动；开启 `prefers-reduced-motion` 时直接跳到新位置。移动过程中每一帧都会重绘标记、系列标签和数据点标签，使它们始终贴着数据点。样本组加载时，图表卡片显示推理页的 `ChartCardSkeleton`（绘图区高度与图表相同），而不是空图表；加载状态只向屏幕阅读器播报。图上已有数据点时重新加载，图表卡片以 `motion-stale` 变暗。这些标记和空心点由自定义图层绘制，它从 ref 读取选择并通过 `D3ChartHandle` 重绘；选择不会进入图表的数据、图层、悬停配置或坐标轴配置，因为其中任何一项变化都会重建图表，并关闭刚刚固定的详情面板。同一图层用推理页图表的曲线标签（`renderLineLabels`）为排行榜每种精度第 1 名的曲线、每条有损曲线及其无损对照命名：厂商 logo 加曲线名称（如“B200 (SGLang)”），底色为曲线颜色；有损曲线带虚线描边，指定叠加运行使用 `overlayRunColor`。排行榜中被悬停或选中的行，其曲线也会带上标签；芯片配置历史为每条曲线命名。共享的布局让标签彼此不重叠，并避开视频标记、已显示的数据点标签和排名所用部署上的圆圈；标签始终留在绘图区内，跟随缩放和平移，也会出现在 PNG 导出中。绘图区窄于 480 px 时，叠加运行只为焦点曲线绘制系列标签，避免手机画面被非官方标签覆盖。开启部署标签时，GPU 数标签只显示在焦点系列上，即播放中、基线和悬停的系列，以及排行榜中被悬停或选中的行对应的系列；靠近边缘的标签会移回绘图区内，会与其他标签重叠的则不显示。曲线、数据点、排行榜色点、系列标签以及对比区、“对比”一行和读数中的色点使用站点的硬件配色（`useThemeColors`），与推理页图表一致。详情页页首使用 `DashboardSectionHeader` 并带分享按钮。详情入口在 `history.state` 中做标记，
刷新或前进后页内返回仍会弹出该条目，浏览器后退也会回到原滚动位置；概览在后台保持挂载，视频和图表状态不会丢失。
详情页分为遥测、有效性、来源三个标签页。功率时间序列不在 History 中：详情页打开时从该部署的产物读取（`use-power-trace.ts`；`format=published`，尚未存储的指定运行用 `format=live`），读取期间以 `Skeleton` 占位；History 记录的有效采样点数量为 0 时不发起读取。未知或已筛除的 `r_point` 回到概览，结果加载后会从 URL 中移除，该部署重新出现或分享时不会再打开它。“如何解读这些结果”在宽度不小于 768 px 时始终展开，在手机上收成一行默认折叠的说明。尚未采集的指标在“如何解读”中列出，
不使用占位图表或示意数值。功率无效时不展示功率或能耗结论。

视频对比只读取已存储产物，核对 prompt、seed、重复次数和生成配置后同步播放。视频区接在图表卡片的分隔线下方，在与卡片同宽的双侧对比区（`VideoClipStage`）中播放：左侧为配对视频（基线），右侧为对比对象。画面高度不超过窗口高度减去 18rem，窗口较矮时对比区和播放控件一起收窄并居中，使“对比”一行、画面、播放控件和读数区一起留在页首下方的视野内；并排视图按两个画面的宽度计算这一上限。`r_clip` 指向的数据点若在图表中绘制，就以它为对比对象；否则通过 `?unofficialrun=` 指定的运行若有可见数据点，无论是否有视频，都以它为对比对象；否则默认对比对象为 B200 的起始部署（`stageOpenings`）：B200 代表部署所在曲线上延迟处于下中位的数据点。这样对比区从曲线中段开始（在 1、2、4、8 张 GPU 中为 4 张），而不是从卡片和对比所用的最高效一端，或成本最高的最快一端开始。B200 没有已发布视频时，改用名单中第一个有视频的硬件，并按同样规则选择部署。服务端会连同各代表部署一起预取起始部署的视频。优先的硬件仍在加载时会先占住位置，加载完成后画面不会跳到别的硬件。切换到视频尚未读取的一组对比时（点击数据点、“对比”一行或“在下方对比”），对比区和读数区先保留上一组，并像推理页图表重新获取数据时那样以 `motion-stale` 变暗，读取完成后再切换；图表标记和“对比”一行会立即跟随新的选择，prompt 行也保留原有卡片。新一组的首帧加载完成前（最长 800 ms），对比区同样保留上一组但不变暗，因此切换对比或 prompt 时画面不会先变黑。第一组读取完成前，prompt 行和对比区以 `Skeleton` 占位。加载状态只向屏幕阅读器播报。“对比”一行写作“[配置] 对比 [配对]”，由两个与站内样式一致的下拉框组成。第一个选择播放的对象：每种可见硬件的起始部署；显示两种精度时，再加上该 GPU 另一种精度的曲线，使用该 GPU 唯一的引擎；开启有损曲线时，再加上每个已绘制的有损配置；均取其延迟处于下中位的部署（`compareConfigs`）。BF16 以外精度的配置使用独立的 ID，因此播放 BF16 时下拉框不会显示 FP8，两个下拉框也都会写明该精度（如 “B200 · FP8”）。选择后与点击图表一样写入 `r_clip`。第二个自动跟随（`defaultPairing`）：有损配置配其无损对照，来自 `?unofficialrun=` 的对象配同一 GPU 上部署相同的官方数据点，没有时配该 GPU 的官方起始部署（`officialCounterpart`），其余对象配各自已封存的 Diffusers 参考；也可以改选其他每种可见硬件的起始部署，即第一个下拉框为该硬件播放的部署。配对一侧播放与对象相同 prompt、seed 和重复次数的视频；找不到无损对照时，画面位置会说明原因。这一选择写入页面 URL 的 `r_vs`（`reference`、`twin` 或硬件键），与对象的默认配对相同时省略，因此分享链接能还原同一组对比；通过该行或图表换成新对象时，配对回到默认；对象没有所选项时显示参考。每侧左上或右上的标签注明硬件与引擎，随后是 GPU 数量（有损一侧另注优化项，无损对照注明“无损”），或注明参考并标为“官方”，并带有扬声器按钮；`?unofficialrun=` 叠加运行使用 `overlayRunColor`，并标注“非官方运行”。“Prompt 与来源”列出画面中的两侧。
对比区有四种视图：卷帘（默认）、并排、切换和差异。卷帘视图把两侧叠放，右侧画面从分界线处裁切。使用鼠标时分界线默认锁定：拖动分界线按钮可移动分界线，点击画面或分界线按钮可解锁，使其跟随指针，再次点击重新锁定；焦点在按钮上时可用 `←`/`→` 移动分界线。并排把两段视频左右排列，宽度小于 640px 时改为上下排列。切换一次只显示一侧：点击画面或按 `T` 切换，按住空格键可临时查看另一侧，松开后复原；在其他视图中，焦点位于对比区时按空格键播放或暂停。快捷键只作用于获得焦点的对比区，不监听整个页面；对比区内按钮上的空格键和回车键仍触发按钮本身。宽度不小于 820px 时，prompt 列表、当前 prompt 和视图切换器排在同一行；更窄时，列表和 prompt 各占一整行。prompt 是这一行的主体：14px 正文色文字，最多显示两行，超出时提供“展开”链接，前面是等宽半粗体的 `seed N`。只有另一个已加载的重复与它的 prompt 和 seed 相同时，开头和卡片上才显示“第 N 次”，因此生产数据中只有一次重复的 prompt 只显示 seed。列表显示放得下的卡片，最多三张，另加当前 prompt 的卡片，以及一个展开全部的“+N”卡片。每张卡片是 prompt 的封面加用例 ID：优先使用该 prompt 参考视频的封面，其次使用对比对象视频的封面；两者都没有或图片加载失败时，显示写有用例 ID 和 seed 的文字卡片。封面按固定尺寸延迟加载，加载完成后在闪动的占位上淡入（`motion-media`）。鼠标停留在封面卡片上或用键盘聚焦该卡片时，会在封面上循环播放该视频的静音网页版本，开始播放后淡入；只有这时才请求该版本。触摸只会选择 prompt，开启 `prefers-reduced-motion` 时保持静止封面。`clip-stage.ts` 负责对比区自己的 URL 参数：`r_prompt`（用例 ID，第二次及之后的重复加 `~take`，相同初始噪声重跑加 `diag:` 前缀）、`r_view`（卷帘视图时省略）、`r_clip`（对比对象的 `resultsPointKey`）、`r_vs`（配对视频，为默认配对时省略）、`r_swap`（互换两侧时为 `1`）和 `r_sheet`（触屏设备上打开的数据点面板）。它只改写这几个参数，仪表板的 `commit` 改写结果参数时也会保留它们。这些参数只是页面状态：overview API 请求由结果参数构成，不会携带它们。未知的 prompt 显示第一条；未知或未绘制的 `r_clip` 播放默认对象；两者都仍留在 URL 中。切换 prompt、对比对象或配对视频会暂停并把两侧都回到开头，视图、分界线锁定和音源保持不变。
所有视图（包括“差异”视图）都优先播放 `previewUrl` 指向的网页转码版本，没有转码版本或转码版本加载失败时播放封存的原始视频。两段原始视频的码率各约 15 Mbit/s，超出手机网络的承载能力；而 zipper-close 的 B200 与 H200 转码版本之间的 PSNR 为 27.91 dB，原始视频之间为 27.87 dB，因此“差异”视图也读取转码版本。PSNR 和视频文件链接始终使用原始视频。播放转码版本时，“Prompt 与来源”中会注明。首次点击播放前不请求任何视频媒体：视频以 `preload="none"` 渲染，并显示各自一侧的封面。两侧都有封面时，卷帘分界线在播放前即可使用；否则由待播放画面（prompt、两侧标签和播放按钮）覆盖对比区。首次播放时在点击手势内改为 `preload="auto"` 再预热。浏览器只把 `preload` 视为提示，因此这只是尽力而为。
同步播放由 `clip-sync.ts` 中的纯函数状态机驱动（暂停、加载、缓冲、播放、结束五个状态），`useClipGroup` 只负责采集每个视频的快照并执行返回的动作，`?unofficialrun=` 叠加视频走同一套逻辑。播放开始时，每一侧的首帧图片会盖在视频上，直到两侧都画出自己的一帧（`use-first-frame.ts`），因此 iPhone 在视频加载期间不会黑屏。还没有数据的视频会保持播放状态，不会为了等待而被暂停，因为 iOS 不会为已暂停的视频加载数据；已经有数据的视频则在手势内播放后立即暂停。加载状态等到每个视频都能从当前时间播放（`readyState` 不低于 3）为止，先就绪的视频停在原处，全部就绪后一起开始，不再等待完整下载。等待期间只要有视频缺少数据，控制条就显示“加载中 N%”或“缓冲中 N%”（以最慢视频已缓冲的共享时长百分比计）。拖动进度条和结束后重播同样经过加载状态。开启音频时以有声视频为主，否则以第一个不缺数据的视频为主。偏差超过 40 毫秒时，通过把 `playbackRate` 微调 10% 来纠正。播放过程中不对任何视频 seek：某个视频落后超过 250 毫秒时，领先的视频暂停并进入缓冲状态，等它追到 40 毫秒以内后再一起开始；等待中相差超过 1 秒的视频才会 seek 到主视频的时间点。时间显示和进度条每秒最多刷新十次。
对比区下方的控制条包含播放、进度条、时间、“互换两侧”和“检查”。互换两侧只交换两侧在画面中的位置：卷帘视图交换左右，并排视图交换左右（窄屏上下排列时交换上下），切换视图交换按钮顺序。对比对象与配对视频的角色不变：对比区的无障碍标签仍为“对比对象 对比 配对视频”，下方指标仍属于对比对象。“检查”展开逐帧、播放速度、缩放和循环播放控件，这些状态只保存在对比区本地，切换 prompt 或对比对象时保留。逐帧会暂停两侧视频，并把它们 seek 到上一帧或下一帧的中点，即使浏览器对 seek 时间取整，也会显示目标帧；焦点位于对比区时按 `←`/`→` 效果相同。帧率取自工作负载记录的 `plan.generation.fps`（`resultMetadata`），总帧数取自其 `frame_count`，且不超过可播放时长对应的帧数；缺少帧率时逐帧按钮不可用。播放速度（0.25×、0.5×、1×）是整组视频的基准 `playbackRate`：偏差微调不超过该速度的 10%，恢复播放、拖动进度条和重新加载视频源后都回到该速度，而不是回到 1×。缩放（1×、2×、4×）对两侧视频和差异画布施加同一个 CSS 变换；放大后拖动画面会同时平移两侧，按 `Esc` 恢复原始大小，并把分界线恢复为默认的锁定状态。循环播放默认开启：到达共享结尾时两侧一起 seek 回 0，再经过加载状态同时重新开始，不会出现一侧单独循环；关闭后视频停在共享结尾。每个控件都会记录 `video_results_` 前缀的事件。
默认静音。点击任一可播放一侧的扬声器按钮即只播放这一侧的声音，参考视频也可以；再次点击恢复静音。切换 prompt 时保留当前音源，隐藏音源或音源播放失败后恢复静音。从部署详情返回总览时，负责 `muted` 的 layout effect 会重新应用音源选择，因为 React 不会重新设置没有变化的 prop。音源选择只影响本地播放，不改变媒体、指标、URL 参数或只读 API 返回内容。
“差异”视图是两侧视频在相同播放时刻（相差不超过 0.12 秒）的浏览器 RGB 差异预览，配对视频是明确绑定的官方 Diffusers 参考，与封存的全帧 PSNR 测量分别展示。不能根据硬件型号或步数推断参考身份。
任一侧没有可播放的视频时显示“两侧都需要有视频”；帧尺寸不一致或无法跨域读取像素时显示不可用。Blob 媒体返回 `access-control-allow-origin: *`，所有视频都设置了 `crossOrigin="anonymous"`。蒸馏与完整步数分组保留。
对比区下方的读数区（`VideoClipReadout`）说明当前这一对视频。第一行列出两侧的名称、GPU 数量、服务器布局和有损优化项，并把来自 `?unofficialrun=` 的一侧标为非官方运行，色点使用 `overlayRunColor`；与同一 GPU 的官方代表部署对比时，读数区把后者称为“B200 官方运行”。其下是一块浅色面板，各格排成一行、以竖线分隔，数值使用等宽字体。与参考对比时按设计稿的顺序显示：该视频相对参考的 PSNR（已封存配对）、对比对象在当前 prompt 下的出片时间（该请求的时长）、一格“每条视频成本”，以及所选测量单元每条有效视频的平均能耗（单位为 kJ）。“每条视频成本”按参与 GPU 估算 TCO，与图表口径一致；每视频秒成本和按分配 GPU 估算的口径放在该格的说明中。与其他 GPU 对比时，速度一格排在最前，其余四格各附上该 GPU 一侧的数值，成本和能耗两格先用一句话说明对比对象与它的差距（“比 H100 低 29% · $0.096”）；读数区不构造跨 GPU 的质量分。速度是两个测量单元 p50 之比，即图表所画的部署中位数，写作“加速 N×”或“耗时为其 N 倍”。速度不用单个 prompt 的出片时间计算，因此同一格内不会混用两种口径。有损对象与其无损对照对比时，先显示带浅绿底色的“速度（相对无损对照）”（只有有损配置更快时数值才显示为绿色），随后一格“配对评分：计划中”代表相对无损对照的 PSNR、SSIM 和 LPIPS，目前还没有评分器计算；之后是相对参考的 PSNR、成本和能耗。与参考对比时只显示 PSNR；SSIM 和 LPIPS 只计划在与无损对照配对时计算。没有无损对照时，速度、配对评分以及其余各格下方无损对照的那一行都显示“—”，因为之后也不会有数值；任一侧缺少 p50 时，速度同样显示“—”。其他未测量的值显示“尚未测量”，不用占位数字代替；相同初始噪声重跑只显示其 PSNR。在 1024px 及以上，每种对比都排成一行；以下为 2 列。读数区下方是单独的“质量评分方法”折叠说明。没有已发布媒体的一侧在画面位置显示原因（没有匹配的视频、未发布的运行、暂无封存的参考配对），无法播放的视频提供“重试”。参考视频记录的更新次数和 sigma 点数、Diffusers 版本及视频文件链接，与对比对象的 prompt、seed、重复次数、
运行、产物、Runtime 和媒体来源一起放在“Prompt 与来源”中。
触屏和手机：行为以 `useIsCoarsePointer` 为准，布局以 767 px 的手机断点为准，鼠标和键盘的行为不变，这些都只是展示层的变化。宽度小于 768 px 时页面先展示视频：标题行、对比区、一句话写出两侧的延迟中位数和每条视频成本、播放控件、“对比”一行和列出全部 prompt 的横向滚动条，随后才是简介、图表和其余部分；顺序只由 CSS 调整。URL 中没有 `r_vs` 时，手机上的配对视频是工作负载、引擎和 GPU 数量相同的另一种 GPU（`phonePairing`），服务端根据 User-Agent 判断是否为手机，手机会把这一配对写入 `r_vs`。轻点图表会选中 22 px 内最近的数据点（`tapTarget`），并打开 `VideoPointSheet` 代替固定面板：该数据点的视频、四个数值、“对比”“分享”和“查看遥测”，以及固定面板的其余内容；打开的数据点记录在 `r_sheet` 中。在对比区横向拖动可移动卷帘分界线，轻点画面播放或暂停，只有分界线按钮可以锁定。较小的控件有 44 px 的点按区域，排行榜位于绘图区上方，轻点一行会展开该行的数值，图例的开关在绘图区下方改为紧凑布局，部署标签默认关闭，“如何解读这些结果”默认折叠，宽表格在被截断的一侧渐隐。`format.ts` 统一延迟、成本和能耗的写法（约三位有效数字），API 和 CSV 仍保留完整精度。

成本同时按参与计算和分配的 GPU 数量估算，分配证据缺失时不填补；图表固定使用参与计算的 GPU 口径，对比区和部署详情仍同时展示两种口径。代表性部署表，以及 GPU 数量和 GPU 口径选择器，均已移除。界面与 overview API 始终包含全部 GPU 数量；旧链接中的 `r_gpus`、`r_basis`、已停用的 `r_hidden`（图例的硬件显示开关）和 `r_optimal`（仅最优），以及已移除的利润估算器参数（`r_api`、`r_price_t2v`、`r_price_i2v`、`r_price_r2v`、`r_utilization`）会被忽略。分享和导出链接不写入取默认值的参数。`r_workload` 使用模型 slug（如 `minimax-h3`），无论筛选条件如何，都指向该模型硬件覆盖最多的工作负载；其他工作负载使用数据点 ID，旧链接中的数据点 ID 仍可解析。视频秒吞吐量和每视频秒成本使用有效测量请求的实际解码视频时长，不包含 warmup；请求时长仅用于工作负载身份与筛选。
任何有效测量请求缺少视频时长，或旧 History 投影没有 `videoSecondsPerHour` 时，上述指标保持为空，不以请求时长代替。每条视频成本仍可在证据充分时计算。
页面与只读 API 以一次请求最多读取五页 History，并补充更早部署各自的最新来源，共用选择和计算逻辑，`r_*` 参数可以分享，其中对比区的 `r_view`、`r_prompt`、`r_clip`、`r_vs`（配对）、`r_swap`（互换两侧）和 `r_sheet`（触屏设备上打开的数据点面板）、选中的排行榜行 `r_race_row`，以及图表“对数缩放”和“高对比度”开关的 `r_log`、`r_hc`（对应推理页的 `i_log`、`i_hc`），只保留在页面 URL 中，不是 API 参数，overview API 会将其视为未知参数而拒绝；`?unofficialrun=` 只读取指定运行。
已存储的运行保留其发布批准状态；不在 History 中的运行，通过 `/api/video-runs?run=<id>&format=live` 从其 GitHub 产物实时读取：
只取每个原生 `h3-results` 配置的最新一次尝试，按显式字节区间读取 JSON 文档，并用 `SHA256SUMS` 和 manifest 身份校验。
这类条目未经批准，没有 `publishedAt`，也不附带媒体，因此视频面板不显示它们，横幅会注明该运行尚未发布。
实时读取失败时，页面显示读取失败提示和重试按钮，overview API 返回上游状态码。
`?unofficialrun=` 参数名不区分大小写，PR 可视化评论中的 `?unofficialRun=` 链接同样有效。指定运行单独放入 overlayCells；选中期间，即使已批准也不进入正式结果或工作负载构成。overlayCells 保留所有匹配的 GPU 数，不再按 GPU 数量筛选。链接指定了运行但没有 `r_workload` 时，如果该运行在默认工作负载下没有数据点，页面会切换到该运行所测的工作负载（每个运行只切换一次，并像手动选择一样写入 `r_workload`）；overview API 仍使用默认工作负载。
投影和 API 默认优先选择有已批准结果的工作负载；仅由指定运行提供的工作负载须明确选择，
或在没有匹配的已批准结果时作为回退。
指定运行可以移除；清除叠加运行后不会将未批准数据转为正式结果。
移除时，工作负载选择仅在已批准选项中仍然有效时保留。overview 默认返回 JSON；`format=csv` 下载当前筛选的正式及指定运行数据点，保留来源、工作负载、运行、产物和批准状态，标明单位及两种 GPU 成本口径。`duration_s` 保留计划请求时长，`video_seconds_per_s` 表示每测量秒生成的有效解码视频秒数。最后四列（`interactivity_x_real_time`、`video_seconds_per_gpu_hour`、`cost_cents_per_video_s`、`gpu_board_energy_kj_per_video_s`）是图表所绘、排行榜所排的四项指标，按所选 GPU 口径和成本层级、用同一组 `RESULTS_Y_METRICS` 函数计算。缺失值保留为空单元格，CSV 不缓存。
读取不会启动 GPU、写入 Blob 或发布媒体。测试覆盖 API 一致性、样本门槛、
两种成本口径、缺失证据、图表中的正式与叠加数据点、排行榜排名与预计名次、部署详情历史记录、同步视频与中英文 390px 布局。
