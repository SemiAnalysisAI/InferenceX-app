# Video performance history

`/vgx` and `/zh/vgx` show the cross-hardware dashboard (see [VideoGenX dashboard](./videogenx-dashboard.md)), which reads the stored History described here. The **Performance history** list that sat below the dashboard has been removed, and its `history-hardware`, `history-concurrency` and `history-query` URL keys are ignored. The earlier per-run viewer, trade-off chart and CI-run browser were removed with the dashboard rebuild, and so were the reads only they used: the `discovery`, `results` and `tradeoff` views of `/api/v1/views/video`, and the CI run listing, artifact ZIP download and `format=media` alias of `/api/video-runs`. Clips are compared in the dashboard's Compare panel.

## Read path

`GET /api/video-runs?format=history&page=1` returns a versioned UI projection of existing stored H3 indexes. Adding `pages=2` to `pages=5` returns that many consecutive pages in one response, with the same entries and `nextPage` as reading them one at a time. A read from `page=1` then appends, after those pages, each older approved entry that holds a qualified cell (`qualifies` in `points.ts`, keyed by workload, hardware and deployment) no newer approved entry holds (`latestOlderEntries` in `points.ts`), so every deployment's latest source reaches the dashboard however many newer sources other deployments publish; those entries reappear on the later pages that contain them. The route lists `h3-video-media/v1/runs/` and `h3-video-media/v1/approvals/` metadata, validates pathname identities, sorts by index storage time (artifact ID breaks ties), and reads one History snapshot (see below). An entry comes from the snapshot only while its record still names the index upload time and the approval receipt upload time it was built from. Any other index on the requested pages is projected directly, as before, from its full stored index and receipt. The read never downloads media, never writes and never calls the publication path. A matching immutable receipt under `h3-video-media/v1/approvals/` marks an entry `approved: true`. Missing or invalid receipts leave it in History with `approved: false`. This UI transport is not a stable public benchmark API.

Reads do not call GitHub: the H3 source repository is public, and only the authorized publication POST confirms its visibility, on every call.

### History snapshot

A snapshot is one immutable JSON object at `h3-video-media/v1/runs/history/v<projection>/<milliseconds>-<suffix>.json` that maps each index pathname to its projected entry and the receipt upload time it was verified against (null without a receipt). Readers use the newest snapshot of the current `VIDEO_HISTORY_PROJECTION` (`src/lib/video/video-history-store.ts`). After the authorized POST approves an artifact, it writes a new snapshot that keeps every still-current record and adds that artifact's entry, then deletes all older snapshots except the one it replaced. `POST /api/video-runs` with the body `{"history":"backfill"}` and the same bearer secret projects every index without a current record. The Warm After Deploy workflow calls it after each production promotion, and it writes nothing when every record is current. A receipt that cannot be read during a build leaves that index out of the snapshot rather than recording it as unapproved. The projection version is part of the path. A test pins a digest of the sources that produce entries, so a change that could alter them bumps the version, and the next backfill rebuilds the snapshot. A write reads every snapshot of the current projection and lists them again after its put. When another writer meanwhile put a snapshot with other records, or deleted one this write listed, the write starts over on the changed History, with at most three attempts in all, so racing writers keep each other's records.

The projection groups all cells under the original source inside one artifact entry. It reuses `storedBundle`, `servingCells`, `storedFidelityBundle`, and the existing tradeoff calculations. Invalid or unavailable indexes remain explicit error entries. Original execution time comes from `ci.started_at`; index publication time is separate and must never be substituted for execution time. Original run IDs and export run IDs remain distinct.

Two launchers produce the serving matrix, and `serving.ts` keys the contract on the manifest's `evidence_kind`. The legacy controlled GPU supervisor (`controlled_h3_gpu`) wrote `controlled_serving_smoke` receipts, device inventories, power-limit snapshots and fully timed request records. The native srt-slurm launcher (`srt_slurm_h3_service`, InferenceX #2916) writes `srt_slurm_h3_service_receipt` receipts that seal a `h3_native_power` document (`power.valid`, the receipt's `power.sha256` and the measurement phase must agree), per-cell InferenceX sidecars (`aggregate.json`, `benchmark_concurrency_<N>.json`; a `power_valid` of 0 or an `energy_normalization` other than `clips` withholds the number), and a matrix-level `power_verified` verdict shown on the source line. Native bundles name no GPU model: the projection reads `ci.site.gpu_model` when present, else the registry SKU in `ci.ci.runner_name`, else leaves the hardware empty. When an srt-client run record carries no per-request latency, the harness summary median (`latency_median_seconds`, with `valid_clips_per_second` cross-checked against the matrix cell) stands in for P50; throughput comes from the valid clip count and measurement wall seconds, and P90 still needs the per-request population. Power that is not `valid` renders as not measured, never as a number.

Allocated GPU counts require retained Slurm `AllocTRES` or the validated AMD allocation binding; a native power document's `expected_gpu_count` describes telemetry coverage and cannot establish the reservation. Without allocation evidence, the count and allocation-normalized metrics remain null.

Each observation also carries the cell's participating and allocated GPU counts, measurement wall seconds, requested clip duration and frame count, summed mean board watts, summed recorded enforced limits (null when no limit snapshot exists), the configured `tp_size` / `ulysses_degree` / `attention_backend` and the endpoint's replica count (`execution.deployment.replica_count`, null for bundles that predate it). The nullable `workloadKey` carries the full canonical workload identity when complete; prompts and seeds cannot be replaced by the shortened display label. These are additive, nullable fields under the same `schemaVersion: 1`; the hardware dashboard reads at most five pages in one request and derives every displayed metric from them, so the browser never parses an artifact bundle for the chart. The per-sample GPU power trace is the exception: at 1 Hz it outweighed every other History field together, so `results.powerSamples` carries only the count of valid measurement-window samples and the deployment detail view reads the trace from the artifact.

`videoSecondsPerHour` carries the validated decoded video seconds from technically
valid measured requests divided by measurement wall seconds, multiplied by 3600.
Warmup requests are excluded, and every valid measured request must have a positive
recorded media duration. Fresh History projections emit this nullable field;
older stored projections may omit it, which the dashboard treats as null. Missing
output duration leaves video-second throughput, per-video-second cost and revenue
unavailable.
`durationSeconds` remains the requested plan duration for workload identity and
filters; it never substitutes for decoded output duration.

### Stored clips

The clip player needs only a small part of a stored artifact: its clip records, media URLs, file checks and PSNR. `artifactClips` (`artifact-clips.ts`) keeps just those, by point ID, so a page reads about 0.1 MB per artifact instead of 1.25 MB. A clips file is one immutable JSON object at `h3-video-media/v1/clips/v<projection>/<run>/<artifact ID>/<milliseconds>-<suffix>.json`. The time is when its inputs were read, and readers use the newest file, so a slower writer never replaces newer clips. A write is skipped when the newest file already holds the same clips.

`recordClips` (`src/lib/video/video-clips-store.ts`) runs at three points:

- The authorized POST writes the clips after it attached the quality. Like an unwritten History snapshot, an unwritten file fails the publication with 502.
- The renditions job writes them again after its last encode, now with the web media.
- The History backfill also writes the clips of every stored artifact without a file, and its response counts them under `clips`.

`GET /api/video-runs?format=clips&run=<run>&artifact=<artifact ID>` returns the newest file. Without one, the clips are built from the stored artifact on each read. When `artifactClips` can return something else, bump `VIDEO_CLIPS_PROJECTION`: a test pins a digest of its sources, and the next production promotion writes the new files.

中文：视频播放器只需要已存产物的一小部分：视频记录、媒体 URL、文件检查和 PSNR。`artifactClips`（`artifact-clips.ts`）只保留这些内容，按数据点 ID 存放，因此页面读取每个产物约 0.1 MB，而不是 1.25 MB。每个文件是上述路径下的一个不可变 JSON，文件名中的时间是读取输入数据的时间，读取时使用最新的文件，因此较慢的写入方不会覆盖更新的数据。最新文件内容相同时不写入。

`recordClips` 在三处写入：授权 POST 附加质量结果之后，写入失败时与历史快照写入失败一样返回 502；`renditions` job 完成全部转码之后，这时带上网页播放用的媒体；History 补建也会为缺少文件的已存产物写入，数量在响应的 `clips` 中返回。没有文件时，`format=clips` 每次都从已存产物生成。`artifactClips` 的返回内容可能改变时，须提升 `VIDEO_CLIPS_PROJECTION`：测试固定其源码摘要，下一次生产发布会写入新文件。

## Publication and discovery

Published History pages, artifact documents and [clips](#stored-clips) are cached across requests and
instances in Next's tagged data cache under the `video` tag. An entry older than
5 minutes is served once more while Next refreshes it in the background; this only
bounds a read that raced a publication purge.
The page render and the HTTP route hold separate entries for the same page,
because Next keys `unstable_cache` on the compiled callback and the two bundles
differ, so a page read does not warm the view API and vice versa; each entry is
still shared across requests and instances, and the tag purge expires both.
These reads do not call GitHub. A page whose index or approval receipt could not be read, a
page read while storage is off, and absent media are returned but not retained,
so the next read tries storage again. Such a History page carries
`X-VideoGenX-Incomplete: 1`: the page shell seeds nothing from it and leaves History to
the browser, and the browser keeps the entries it received but shows the failed-read
notice with its retry, because the missing entries would otherwise read as an empty chart
without a retry; the view API answers 502 for such a page. A page past the end is empty for any page number,
so only page 1 is retained when empty. Unapproved entries are retained, because
an approval only appears through publication. A publication or backfill expires
the tag at once, also when it fails after a write, and
`POST /api/v1/invalidate?scope=video` does the same by hand. History is keyed by its first page and page count, and the dashboard, the view
API and the browser retry read the bounded cohort in one request. HTTP responses remain `private, no-store`. Replay keeps its existing
verified, read-only snapshot and bypasses this cache.

中文：已发布的 History 页、产物文档和[视频数据](#stored-clips)以 `video` 标签存入 Next 的数据缓存，跨请求、跨实例复用。
超过 5 分钟的条目会再返回一次，同时由 Next 在后台刷新；这只用于兜底与发布失效同时进行的读取。页面渲染与 HTTP 路由对同一页各自持有一份缓存条目：Next 以编译后的回调文本作为
`unstable_cache` 的键，而两个 bundle 并不相同，因此页面读取不会预热视图 API，反之亦然；
每份条目仍跨请求、跨实例共享，标签失效会同时清除两者。这些读取不调用 GitHub。
索引或批准回执读取失败的页、存储关闭时读到的页以及缺失的媒体会照常返回但不保留，下次仍会读取存储；这样的 History 页带有 `X-VideoGenX-Incomplete: 1`：页面骨架不用它预填数据，改由浏览器读取 History；浏览器保留已收到的条目，但显示读取失败提示和重试按钮，否则缺失的条目只会表现为一张没有重试入口的空图表；视图 API 对这样的页返回 502；
超出末页的页对任何页码都为空，因此只有第 1 页在为空时也会保留；未批准条目会保留，因为批准只会通过发布产生。发布或历史补建会立即让该标签失效，即使在写入后失败也是如此；
`POST /api/v1/invalidate?scope=video` 可手动触发同样的失效。History 按起始页与页数分别缓存，
仪表板、视图 API 和浏览器重试均在一次请求中读取全部有界分页。HTTP 响应仍为 `private, no-store`。
本地回放继续复用原有的已校验只读快照，不经过此缓存。

The `publish-video-results` repository dispatch supplies `source_run_id`, `merge_run_id` and `selection_artifact_id`, the ID of the selection artifact that Merge Ingest attempt uploaded. There is no scheduled all-runs publisher. The job lists only that run's artifacts (GitHub's, including later artifact pages, and the stored ones), then sends each run/artifact ID with the merge run ID and the selection artifact ID to bearer-protected `POST /api/video-runs` using the existing invalidation secret. An artifact that the merge selection does not name answers 409 and the job skips it. Failed artifacts do not prevent later artifacts from being attempted, but the job still fails, and it also fails when no artifact was published. A merge publication fails as well when it leaves out an artifact its selection names: the response to every merge POST lists the artifact IDs of the whole selection as `selectedArtifactIds`, and the job compares them with the artifacts it published. A failed or cancelled job alerts Slack. Authorization approves publication of the named source; it is not a benchmark qualification verdict.

The same event also starts `ingest-video.yml`, which writes the publication to the VideoGenX Postgres database (`DATABASE_VIDEOGENX_WRITE_URL`, schema in `packages/db/migrations-videogenx/`); reads still come from Blob. The job runs the App's merge provenance and bundle checks itself and downloads and verifies every selected bundle before its first write. It then uploads each bundle file to the content-addressed Blob path the publication above uses, skipping objects already stored there, and writes, in one transaction, one `vgx_artifacts` row per selected artifact with its index, approval receipt and quality attachment, the same JSON documents Blob stores. A missing or failing artifact fails the job with nothing written to Postgres. Each row's `published_at` is the creation time of the selection artifact, so Postgres orders publications as they were dispatched, as Blob does, whichever job commits first. After the commit the job expires the `video` cache through `POST /api/v1/invalidate?scope=video`. Quality usually lands after publication: re-run the original **Ingest video results** run, as with **Publish H3 media**, to add a quality attachment that was not available before. The rerun adds nothing else, and an artifact already stored with a different approval fails the whole publication. A manual `h3-media` dispatch by `run_id` does not reach Postgres. Each selection artifact has its own concurrency group, and a failed or cancelled job alerts Slack.

Publications approved before that job existed, or that it failed to write, are copied by an admin script run from the repository root. Every mode reads `BLOB_READ_WRITE_TOKEN`, `DATABASE_VIDEOGENX_WRITE_URL` and `GITHUB_TOKEN`. `bun run admin:db:backfill:videogenx` only reads: for each source run it prints the approved artifacts it would insert and those Postgres already holds. `-- --yes` inserts each publication in its own transaction, with each Blob document's text as is and the index upload time as `published_at`, then expires the `video` cache (`APP_URL`, `VERCEL_INVALIDATE_SECRET`). The quality document is the one stored for the result's own quality family (see [Per-clip reference quality](#per-clip-reference-quality)), so a result no family scores gets none. A row already stored, including one the ingest wrote, is left as it is, so a rerun inserts nothing. A version 2 receipt records the selected digests but not the selection artifact, so both modes read the merge run's `video-publication-selection` artifacts and take the one that names the bundle with both digests, checked as the ingest checks it. A rerun merge run uploads one selection per attempt and nothing records which one dispatched, so when several name the bundle the script stops and lists their IDs. Once the selection or a selected bundle expires, that publication can no longer be copied. A version 1 receipt predates selections, so its row has `receipt_version` 1, the manifest hash of the receipt's one observation source (the receipt may also list fidelity sources), and neither a selection artifact nor a `SHA256SUMS` hash (migration `002`). `-- verify [--run RUN]` also only reads. For one source run or all of them, it prints one line for each difference in the row set, the receipt columns, the documents, the media URLs and the History entry, and for each version 2 row whose stored selection artifact, read as the ingest reads it, does not name the artifact with the row's digests; it exits 1 on any. `--run` reads only that run's indexes. Without it, verify also lists the approved artifacts in Blob History order and in the Postgres History query's order, since a live row's `published_at` is the selection time and a backfilled row's the index upload time, and compares what that order shows readers: the sequence of publications, with consecutive rows from one source run counted as one, and each cell's latest point as the page selects it. Rows of one live publication share `published_at`, so their order inside it counts only where two of them hold the same cell.

A manual `workflow_dispatch` with a source `run_id` never approves. Its POST names no merge run and only republishes an artifact that already holds an approval: it reads the stored index and the recorded receipt, records History and attaches quality, and the renditions job follows. It reads storage alone, so it still works after the GitHub copy of the artifact expired. An artifact with no stored index or no receipt answers 409, nothing is stored for it, and the job skips it; the job fails when the run has no approved artifact.

The endpoint owns merge provenance, and the workflow asserts none. Before the first write of a POST that names a merge run, the App requires that run to be a `push` run of `.github/workflows/merge-ingest.yml` on `main`, at a commit that is on `main`, with public SemiAnalysisAI/InferenceX as both repository and head repository. The run must be in progress or successful; Merge Ingest sends the dispatch from its own last step, so it cannot be required to have succeeded. The App then reads the selection artifact the request names. It must be an unexpired `video-publication-selection` artifact of that merge run, so every request is bound to the selection that dispatched it, even after a rerun of Merge Ingest uploads another: `version` must be 1, `source_run_id` must be the requested run, and every selected bundle name must be exactly one unexpired artifact of the source run. A run or selection that fails any of these answers 403 and a failed GitHub read answers 502; neither approves anything. Bundle names and both digests come from that selection, never from the request body. One recipe can contribute an earlier attempt if it was not rerun. A superseded attempt or a bundle added after validation is not in the selection, so its POST answers 409. The manifest SHA256 and the SHA256 of the bundle's `SHA256SUMS` are each checked once: against the downloaded ZIP before a new artifact is stored, or, for an artifact that is already stored, against the stored manifest and the content address of the stored `SHA256SUMS`. The serving evidence of the bundle is validated at the same point, so a bundle that fails it is neither stored nor approved. The publication job serializes History writes with a bounded Actions queue (`queue: max`).

An entry is approved only by its receipt. A version 2 receipt carries the merge run ID and the two selected digests (`selected.manifestSha256`, `selected.sha256sumsSha256`), and only a merge approval writes one. The written receipt is read back byte for byte, which catches a concurrent approval. Receipts are immutable and the first writer wins. A read accepts a receipt of version 1 or 2 that names a merge run and lists one source for each stored source, matched by ID and kind, with that source's seal: the SHA256 of its stored manifest, or of `comparison.json` for a version 1 fidelity source. It does not recompute the receipt, so a later change to the serving reader cannot unapprove stored entries. Version 1 receipts were written before merge selections existed and nothing writes them any more. Reading them is the one permanent compatibility path: the entries they approve are not migrated.

中文：merge 来源由发布接口核验，工作流不做任何来源判断。带 merge 运行 ID 的 POST 在首次写入前必须满足：该运行是 `.github/workflows/merge-ingest.yml` 在 `main` 上由 `push` 触发的运行，所在提交位于 `main` 上，仓库和 head 仓库都是公开的 SemiAnalysisAI/InferenceX；运行须仍在进行或已经成功，因为 Merge Ingest 在自己的最后一步才发出发布事件，不能要求它已经成功。随后 App 读取请求指定的清单产物，它必须是该 merge 运行中未过期的 `video-publication-selection` 产物，因此即使重跑 Merge Ingest 又上传了一份清单，每个请求仍绑定到发出它的那份清单：`version` 必须为 1，`source_run_id` 必须是请求的运行，清单中每个结果包名称都必须对应来源运行中唯一一个未过期的产物。运行或清单不满足任一条件时返回 403，GitHub 读取失败时返回 502，两种情况都不批准任何产物。结果包名称和两个摘要都取自这份清单，不取自请求体。没有重跑的配置可以沿用早期 attempt；已被替换的 attempt 和校验后新增的产物不在清单中，对应的 POST 返回 409。manifest SHA256 和结果包 `SHA256SUMS` 的 SHA256 各只核对一次：新产物在存储前与下载的 ZIP 核对，已存储的产物则与已存 manifest 以及已存 `SHA256SUMS` 的内容寻址路径核对。结果包的 serving 证据也在这一步校验，校验不通过的结果包既不存储也不批准。发布 job 用有界的 Actions 队列（`queue: max`）串行写入 History。条目是否已批准只取决于回执：version 2 回执记录 merge 运行 ID 和清单中的两个摘要（`selected.manifestSha256`、`selected.sha256sumsSha256`），只有 merge 批准会写入。回执写入后会逐字节回读，以发现并发的批准。回执不可变，先写入者生效。读取时，回执为 version 1 或 2、记录了 merge 运行 ID，且按 ID 和类型为每个已存来源列出一个来源，其 SHA256 等于该来源的封存摘要（已存 manifest 的 SHA256；version 1 的 fidelity 来源则为 `comparison.json` 的 SHA256），即视为已批准；读取不会重新推算回执，因此之后修改 serving 读取逻辑不会让已存条目失去批准。version 1 回执写于合并清单出现之前，不会再有新的写入；读取 version 1 是唯一长期保留的兼容路径，它批准的条目不做迁移。手动 `workflow_dispatch` 不会批准任何产物：它的 POST 不带 merge 运行 ID，只重新发布已有批准回执的产物（读取已存索引和回执、写入 History、补附质量数据，随后运行转码 job）；它只读取存储，因此产物的 GitHub 副本过期后仍可重新发布。没有已存索引或回执的产物返回 409，不写入任何内容并被跳过，整次运行没有已批准产物时任务失败。

Native matrix artifacts use `h3-results-<run>-<attempt>-<recipe-fingerprint>` while legacy names remain readable. The sealed `artifact_name`, run/attempt, and `ci.head_sha` bind a new artifact to GitHub metadata. The actual benchmark checkout remains `git_commit`, which may differ from the Actions head when CI tests a merge commit. The authorized POST writes verified immutable objects before the index, then writes a separate immutable approval receipt bound to artifact identity, source seal and checkout, and finally records the artifact in a new History snapshot. A repeat with the same merge run and selection reuses the receipt, and a manual republish without a merge run ID only reads it; a receipt with a different merge run ID or selection does not authorize the source. Every public GET, including `format=published` on a cache miss, is read-only and returns 204 when stored media is absent. Legacy stored indexes and low-sample or failed sources remain in History, while only approval-backed observations enter default chart selectors; sample floors still apply.

### Per-clip reference quality

After approval and History, the authorized POST attaches per-clip PSNR from InferenceX's
Video Quality workflow. That workflow runs after every Run Sweep and uploads one artifact per
reference descriptor to its own run, each holding `quality.json`, the descriptor and
`SHA256SUMS`, and only when it lists a bundle. Each descriptor scores one workload plan:
`h3-quality-<run>-<attempt>` (`h3-v2.json`, MiniMax-H3 `release-v1`),
`h3-v2-release-v2-quality-<run>-<attempt>` (`h3-v2-release-v2.json`, MiniMax-H3 `release-v2`),
`wan22-hopper-quality-<run>-<attempt>` (`wan22-hopper.json`, Wan2.2 480p on H100 and H200), and
`wan22-v2-hopper-quality-<run>-<attempt>` and `wan22-v2-blackwell-quality-<run>-<attempt>`
(`wan22-v2-hopper.json` and `wan22-v2-blackwell.json`, Wan2.2 720p on H100 and H200, and on B200
and B300). Wan2.2 references are per GPU generation: the official Diffusers
pipeline runs on that generation with the engines' CUDA-generator noise, which differs between
Hopper and Blackwell. A Wan2.2 descriptor lists the hardware keys it covers in `hardware`, and its
scorer lists only bundles whose runner SKU is among them. The POST looks up
those names with GitHub's repository-wide artifact filter, starting at the result artifact's
attempt and continuing to the run's latest attempt, because a later attempt's artifact also
scores earlier bundles that were not rerun. `quality-family.ts` picks the one name from the
manifest's `workload_plan.plan_id` and, for Wan2.2, the hardware: `h3-native-engine-release-v2`
reads only `h3-quality`, `h3-shared-release-v2` only `h3-v2-release-v2-quality`,
`wan22-t2v-a14b-release-v1` only `wan22-hopper-quality` on `h100` or `h200`, and
`wan22-t2v-a14b-720p-shared-release-v1` only `wan22-v2-hopper-quality` on `h100` or `h200` or
`wan22-v2-blackwell-quality` on `b200` or `b300`. Any other plan or hardware reads nothing. The
hardware key is
the one its observations project; a GPU name that maps to no key is ignored. It trusts the newest
unexpired copy whose workflow run is `.github/workflows/video-quality.yml`, started by
`workflow_run` or `workflow_dispatch` on `main` at a commit that is on `main`, with
SemiAnalysisAI/InferenceX as both repository and head repository, so a fork pull request or
another branch cannot qualify. The scorer
revision inside `quality.json` is provenance, not trust. `SHA256SUMS` must seal `quality.json`
and the descriptor, and `references.descriptor_sha256` must match the descriptor. Each pair must
bind to the stored artifact by run, artifact, source, manifest SHA, cell, slot, case, prompt,
seed, media path and media SHA. Its reference must be the descriptor case with the same prompt,
seed and settings, at `<case_id>.mp4` with the listed SHA256. One failed check rejects the
whole attachment. The H3 descriptors pin the reference implementation
(`official-diffusers-t2va`) and schedule in their `fairness` block. Wan2.2 descriptors pin
`official-diffusers-t2v` and the schedule in a top-level `reference` block. The 480p spec has no
fairness (schema 1), so its descriptor and plans have `fairness: null`; the 720p spec keeps a
fairness block without the reference identity, which must still match the plan. An attachment that
lists the artifact is rejected when its descriptor has `hardware` without the artifact's hardware
key; the pair's reference carries those keys as `hardware`.

Reference MP4s come from the descriptor's release, which must be in SemiAnalysisAI/InferenceX.
Each is checked against the listed SHA256 and size and stored once at
`objects/<sha256>/<case_id>.mp4`, the same content-addressed path as candidate clips, so
playback and the Difference canvas read Blob media with cross-origin pixel access. The
attachment then goes once to `quality/<run>/<artifact name>_<artifact id>.json`, apart from the
immutable index. It holds the pairs and the unscored clips with their reason. Attachments are
stored per family: for example a `wan22-hopper-quality` attachment goes to
`quality/<run>/<artifact name>_<artifact id>.wan22-hopper-quality.json`, and an artifact reads
only its own family's path, so a result of another workload never reads an `h3-quality` attachment. Published media reads merge the attachment into the artifact. A share that only
marks the artifact unreadable is not stored, so a later successful score can still attach. A
missing, untrusted or failing quality artifact leaves the publication as it is, and the POST still
succeeds; its response reports `quality` as the attached pair count, null when none is available
yet, or `failed`.

Quality usually finishes after publication. Rerun the original **Publish H3 media** App workflow
run while its selection and source artifacts are available, or start a manual h3-media dispatch
with the same `run_id`. Either reuses the approved receipts, attaches any newly available quality
for those bundles, and runs the renditions job for the stored reference clips. The manual dispatch
needs no selection because it cannot approve: a superseded attempt or an unvalidated run stays
unapproved. It reads the stored index and receipt instead of GitHub's artifact metadata, so an
approved artifact can still be republished after its GitHub copy expired. A published run without
a quality artifact for its workload first needs a manual InferenceX Video Quality dispatch on `main`
with its `run_id` and latest `run_attempt`; then start the manual h3-media dispatch.

An unstored `?unofficialrun=` artifact is read with `format=live&run=<run>&artifact=<id>`: its
documents plus the same verified pairs and unscored clips, without media URLs. Its clips show
PSNR or the unscored reason over an empty media tile. Each artifact's live quality lookup, found or
not, is reused for 5 minutes.

中文：授权 POST 在批准和写入 History 之后，从 InferenceX 的 Video Quality 工作流附加逐条视频 PSNR。该工作流在每次 Run Sweep 完成后运行，按参考描述文件各上传一个产物到自己的运行中，内含 `quality.json`、描述文件和 `SHA256SUMS`，且只在列出了结果包时上传。每个描述文件只为一个工作负载计划评分：`h3-quality-<run>-<attempt>`（`h3-v2.json`，MiniMax-H3 `release-v1`）、`h3-v2-release-v2-quality-<run>-<attempt>`（`h3-v2-release-v2.json`，MiniMax-H3 `release-v2`）、`wan22-hopper-quality-<run>-<attempt>`（`wan22-hopper.json`，H100 和 H200 上的 Wan2.2 480p），以及 `wan22-v2-hopper-quality-<run>-<attempt>` 和 `wan22-v2-blackwell-quality-<run>-<attempt>`（`wan22-v2-hopper.json` 和 `wan22-v2-blackwell.json`，分别对应 H100/H200 与 B200/B300 上的 Wan2.2 720p）。Wan2.2 参考视频按 GPU 代际区分：官方 Diffusers pipeline 在该代 GPU 上运行，使用与引擎相同的 CUDA generator 噪声，而这一噪声在 Hopper 与 Blackwell 上不同。Wan2.2 描述文件在 `hardware` 中列出所覆盖的硬件 key，评分器只列出 runner SKU 在其中的结果包。POST 用 GitHub 仓库级产物名称筛选查找这些产物，从结果产物所属的 attempt 开始，一直查到运行的最新 attempt，因为后续 attempt 的质量产物也会为未重跑的早期结果包评分；查找哪个名称由 `quality-family.ts` 按 manifest 中的 `workload_plan.plan_id` 决定，Wan2.2 再按硬件决定：`h3-native-engine-release-v2` 只读取 `h3-quality`，`h3-shared-release-v2` 只读取 `h3-v2-release-v2-quality`，`wan22-t2v-a14b-release-v1` 在 `h100` 或 `h200` 上只读取 `wan22-hopper-quality`，`wan22-t2v-a14b-720p-shared-release-v1` 在 `h100` 或 `h200` 上只读取 `wan22-v2-hopper-quality`，在 `b200` 或 `b300` 上只读取 `wan22-v2-blackwell-quality`。其他计划或硬件不读取任何产物。硬件 key 取自其观测点投影出的硬件，无法映射到任何 key 的 GPU 名称不计入。它只信任最新且未过期、由 `.github/workflows/video-quality.yml` 以 `workflow_run` 或 `workflow_dispatch` 方式在 `main` 分支上、且基于 `main` 已有提交运行后上传的副本（仓库和 head 仓库都必须是 SemiAnalysisAI/InferenceX，因此 fork PR 或其他分支不会被采信）。`quality.json` 中的评分器 revision 只作溯源，不作为信任依据。`SHA256SUMS` 必须封存 `quality.json` 与描述文件，`references.descriptor_sha256` 必须与描述文件一致。每个配对须按运行、产物、来源、manifest SHA、测量单元、slot、用例、prompt、seed、媒体路径和媒体 SHA 绑定到已存产物；参考视频必须是描述文件中 prompt、seed 和配置都一致的用例，路径为 `<case_id>.mp4`，SHA256 与描述文件一致。任一检查失败即拒绝整个附件。H3 描述文件在 `fairness` 块中固定参考实现（`official-diffusers-t2va`）和调度；Wan2.2 描述文件在顶层 `reference` 块中固定 `official-diffusers-t2v` 和调度。480p spec 没有 fairness（schema 1），因此其描述文件和计划的 `fairness` 均为 null；720p spec 保留不含参考身份的 fairness 块，该块仍须与计划一致。附件列出该产物、而描述文件的 `hardware` 不含该产物的硬件 key 时，整个附件被拒绝；配对中的参考信息以 `hardware` 记录这些 key。参考 MP4 从描述文件指定的 release 下载（只接受 SemiAnalysisAI/InferenceX），核对 SHA256 和大小后存入 `objects/<sha256>/<case_id>.mp4`，与候选视频使用相同的内容寻址路径，因此播放和“差异”画布都读取允许跨域像素访问的 Blob 媒体。随后把附件一次性写入 `quality/<run>/<产物名>_<产物 ID>.json`，与不可变索引分开存放；附件包含配对，以及未评分视频及其原因。附件按产物类别分别存放：例如 `wan22-hopper-quality` 附件写入 `quality/<run>/<产物名>_<产物 ID>.wan22-hopper-quality.json`，每个产物只读取自己类别的路径。因此其他工作负载的结果不会读取 `h3-quality` 附件。读取已发布媒体时会把它合并到产物中。只标记该产物无法读取的结果不会存储，因此之后评分成功时仍可附加。质量产物缺失、不可信或校验失败时发布结果不变，POST 照常成功，响应中的 `quality` 为已附加的配对数量；暂无结果时为 null，附加失败时为 `failed`。质量评分通常晚于发布。在清单和源产物仍可用期间重新运行 App 原来的 **Publish H3 media** 工作流，或以相同 `run_id` 手动触发 h3-media，都会沿用已有的批准回执，为同一批已批准结果补附质量数据，并为参考视频生成网页转码版本。手动触发不需要清单，因为它不能批准：被替换的旧 attempt 和未经校验的运行仍是未批准状态。它读取已存索引和回执，不读取 GitHub 的产物元数据，因此已批准的产物在 GitHub 副本过期后仍可重新发布。已发布但缺少对应工作负载质量产物的运行，需先在 `main` 上以该 `run_id` 和最新 `run_attempt` 手动触发 InferenceX 的 Video Quality 工作流，再手动触发 h3-media。未存储的 `?unofficialrun=` 产物通过 `format=live&run=<run>&artifact=<id>` 读取，返回其文档以及同样校验过的配对和未评分视频，不含媒体 URL；这些视频显示 PSNR 或未评分原因，媒体位置留空。每个产物的 live 质量查找结果无论有无都复用 5 分钟。

### Web playback renditions

The sealed CI MP4s are about 10 Mbit/s with `moov` at the end. Browsers must download
most of each file before playback. After publication, the separate `renditions` job in
`h3-media` installs ffmpeg and runs `scripts/video-renditions.ts --run <source run>`.
Job failure leaves the publication and originals unchanged.

Dispatch with `backfill_renditions` to skip publication and process every stored index.
The job logs unreadable indexes and fails after encoding the remaining clips.

Only `publish` uses the bounded `h3-media-publication` queue. Rendition jobs have one
concurrency group per source run and one for backfills. Different runs can encode in
parallel. Uploads never overwrite existing files.

For each candidate or reference without a current receipt, the script verifies the sealed
MP4’s SHA256. `web-h264-crf23-g8` uses libx264 High, CRF 23, slow, yuv420p, copied audio
and faststart. A fixed eight-frame GOP without B-frames reduces decoding on seek.

Output must decode, support faststart and match the original duration within 0.05 s.
The script uploads `objects/<output sha256>/web-h264-crf23-g8.mp4` before recording
the ffmpeg version and arguments in
`renditions/<source sha256>/web-h264-crf23-g8/<output sha256>.json`.
Readers fall back to `web-h264-crf23` until the new receipt exists.

With ffmpeg, ffprobe and the store’s `BLOB_READ_WRITE_TOKEN`, run
`bun packages/app/scripts/video-renditions.ts --previews-only --dry-run` to list pending previews.
Limit by `--run <id>` or `--limit <n>`. Omit `--dry-run` to upload or use `--out-dir <dir>` to encode locally.

The same job also writes a poster for each sealed MP4: the `poster-f0-w672-q4` profile
decodes the first frame, with no seek, so the still matches the frame playback starts on.
It scales the frame to at most 672 px wide at the source aspect (672x384 for the
1344x768 clips) and writes one JPEG at `-q:v 4` with metadata stripped. The script rejects
a poster unless the original matched its recorded SHA256 and ffprobe reports one `mjpeg`
frame no wider than 672 px whose aspect is within 1% of the original. It uploads the JPEG
to `objects/<output sha256>/poster-f0-w672-q4.jpg`, then writes the receipt
`renditions/<source sha256>/poster-f0-w672-q4/<output sha256>.json` with its bytes, size,
the ffmpeg version and the arguments. The plan is per original and profile: each original
is downloaded and verified once, the poster encodes first, then the rendition, and a
profile with a receipt is skipped. `--previews-only` skips all posters. Changed encoding
arguments need a new profile id.

The [stored clips](#stored-clips) carry `previewUrl` and `posterUrl` for each clip and stored
reference whose sealed SHA256 has the matching receipt. A missing receipt leaves the field
absent. Renditions and posters are encoded after the publication purge, so the job ends by
writing the clips again, and pages show the new media once their cached clips are over 5
minutes old. Clips built without a stored file take the receipts from one listing shared across
instances. It refreshes in the background after 60 seconds, its cache key is versioned with the
value shape, and a failed listing serves the originals only. `url` stays the sealed original, and
metrics, PSNR and the media link never read a rendition or poster. Indexes, approvals and
History are unchanged.

中文：封存的 CI MP4 码率约 10 Mbit/s，`moov` 位于文件末尾。浏览器须先下载大部分文件才能播放。

发布成功后，`h3-media` 中独立的 `renditions` job 安装 ffmpeg 并运行 `scripts/video-renditions.ts --run <source run>`。该 job 失败不影响发布结果和原始视频。

手动触发时勾选 `backfill_renditions` 可跳过发布，处理所有已存索引。遇到无法读取的索引，脚本会记录日志，待其余视频转码完成后再将 job 标为失败。

只有 `publish` 使用 `h3-media-publication` 有界队列。每个来源运行有独立的转码并发组，补转任务共用一个组。不同运行可并行转码，上传不会覆盖已有文件。

候选或参考视频缺少当前配置的回执时，脚本先核对封存 MP4 的 SHA256。`web-h264-crf23-g8` 使用 libx264 High、CRF 23、slow、yuv420p 和 faststart，直接复制音频。每八帧一个关键帧，无 B 帧，减少跳转时的解码量。

输出须能解码，支持 faststart，时长与原始视频相差不超过 0.05 秒。脚本按上述路径先上传视频，再写入回执，记录输出 SHA256、ffmpeg 版本和参数。新回执生成前仍可读取 `web-h264-crf23`。

安装 ffmpeg 和 ffprobe，设置目标存储的 `BLOB_READ_WRITE_TOKEN`，用上述 `--dry-run` 命令列出补转计划。`--run` 指定运行，`--limit` 限制单次数量。去掉 `--dry-run` 即可上传，或用 `--out-dir` 本地转码。

同一 job 用 `poster-f0-w672-q4` 为封存的 MP4 生成封面。脚本从第一帧直接解码，按原始宽高比缩放到最宽 672 px（1344×768 缩至 672×384），以 `-q:v 4` 输出单张 JPEG 并去除元数据。

封面须通过两项校验。原始视频的 SHA256 须与记录一致。ffprobe 须报告单帧 `mjpeg`，宽度不超过 672 px，宽高比与原始视频相差不超过 1%。

脚本先上传 JPEG 到 `objects/<output sha256>/poster-f0-w672-q4.jpg`，再写入回执 `renditions/<source sha256>/poster-f0-w672-q4/<output sha256>.json`，记录字节数、尺寸、ffmpeg 版本和参数。

每个原始视频只下载和校验一次，先生成封面再转码。脚本按原始视频和配置跳过已有回执的任务。`--previews-only` 跳过所有封面。编码参数变化时须更换配置 ID。

[已存视频数据](#stored-clips)按封存 SHA256 查找回执，为每个视频和已存参考视频附加相应的 `previewUrl` 和 `posterUrl`。缺少回执时省略对应字段。

发布清除缓存后才生成预览和封面，因此该 job 最后会重新写入视频数据；页面缓存的数据超过 5 分钟后即换成新内容。没有已存文件时，回执取自各实例共享的列表缓存：列表 60 秒后在后台刷新，缓存键随值结构升级版本，读取失败时只返回原始视频。

`url` 始终指向封存的原始视频。指标、PSNR 和视频文件链接均使用原件。索引、发布批准和 History 不变。

## Evidence boundaries

- Only descriptive observations are stored: this version has no selected matched baseline and computes no before/after delta.
- Valid/completed/scheduled/failed counts stay separate. Missing or invalid metrics stay null. The projected P90 keeps its per-cell ten-sample floor.
- Latency and throughput use the submission-to-downloaded-media window. Energy uses the recorded generation window and participating GPU boards. Board energy is not facility energy.
- Fidelity, calibration and release qualification are recorded independently. Stored/published does not mean qualified.
- Global execution-time sorting and an editorial change/PR catalog require a later materialized catalog; the current implementation scans index metadata only, never all full indexes.

## Local replay

The metadata-only fixture answers published/media reads with 204, so server
preloading does not fall through to production. Without `BLOB_READ_WRITE_TOKEN`
the page skips that preload and the browser reads History itself, which is how
the fixture and a replay reach it. An explicit original-artifact replay still
supplies its verified media through the earlier replay gate.

中文：纯元数据 fixture 的 published/media 请求返回 204，避免服务端预读转而访问生产环境。
未设置 `BLOB_READ_WRITE_TOKEN` 时页面跳过该预读，由浏览器自行读取 History，fixture
和回放数据即由此到达浏览器。显式原始产物回放仍通过优先执行的回放分支提供已校验媒体。

Only in development, `E2E_FIXTURES=1` serves `cypress/fixtures/api/video-history.json` through the existing fixture loader and checksum manifest. The fixture is a metadata-only projection of retained H100/H200/B200 observations and two fidelity artifacts; it contains no infrastructure paths or video bytes. Its synthetic `approved: true` flags exercise the default chart layout and are not real publication receipts. Unknown publication timestamps remain null. The response header `X-VideoGenX-Replay: 1` causes a visible replay notice. These are historical retained observations, not newly measured results or a new publication.

For a local browser replay of original artifacts, set `E2E_FIXTURES=1` and
`E2E_VIDEO_REPLAY_MANIFEST=/absolute/replay-input.json` on the development server.
The JSON manifest contains absolute `zipPath` and `metadataPath` fields, plus
`expectedPlanSha256`, or an `artifacts` array of objects with those same fields.
The server independently verifies each original ZIP against its metadata and
plan hash, replaces History with their unapproved entries, and serves each exact
run/artifact pair and its MP4 byte ranges through `/api/video-runs`. Empty arrays,
duplicate run/artifact pairs, or any invalid member reject the entire collection.
The original ZIPs are read-only. Unknown identities and paths cannot use the production fallback while
this adapter is active. `format=replay-asset` is unavailable outside the gate.
This mode preserves the original `releaseQualified=false` verdict and never
creates an approval receipt. The ordinary fixture remains the default when no
explicit manifest is set. Restart the development server after changing the
manifest. The existing `unofficialrun` selector accepts one run ID; artifacts
from that run compare only when their canonical workloads match.

### Original CI ZIP reader check

The replay manifest may also contain
`quality: { path: "/absolute/h3-quality-dir", references: "/absolute/reference-dir" }`:
a downloaded `<family>-<run>-<attempt>` Video Quality artifact and the
reference release MP4s. The
reader uses the same seal and pair checks as publication (see Per-clip reference quality)
and verifies each referenced MP4 against the descriptor's SHA256 and size before exposing
scores or reference URLs. Private paths and free-text decoder errors never enter the JSON
response; public checks contain allowlisted names/status and only numeric or boolean
observations. Raw diagnostics remain in the sealed local attachment.

Original ZIPs stay unchanged. Duplicate pairs, substituted identities, unsafe paths
or invalid seals fail the attachment closed. Reference MP4s use the existing replay
byte-range path with a source identity scoped to the reference SHA256 and exact candidate
run/artifact membership; unbound cases are unavailable. This route remains
development-only. PSNR comes from complete decoded RGB24 comparison, not the browser
difference canvas. Exact equality and incompatible media have distinct statuses
with null PSNR. Original plan hashes, unjudged quality and releaseQualified=false
remain visible.

中文：回放配置可额外提供 `quality: { path, references }`，分别指向已下载的 `<family>-<run>-<attempt>` Video Quality 产物目录和参考 release 的 MP4 目录。读取器使用与发布相同的封印与配对校验，并按描述文件核对所引用 MP4 的 SHA256 和大小，精确绑定候选运行、产物、来源、manifest、测量单元、slot、用例、prompt、seed 和媒体 SHA。本机路径和解码器自由文本错误不进入 API；公开检查仅保留允许的名称、状态及数值或布尔观察值，完整诊断留在本地封存附件。重复配对、身份替换、不安全路径或封印失效均拒绝读取。参考视频按参考 SHA256 和候选 run/artifact 隔离，只提供该产物实际绑定的用例，不授予发布批准，也不修改原始 ZIP。

From `packages/app`, replay an unmodified native H3 CI ZIP with its original GitHub
artifact-object JSON and the expected sealed plan SHA256:

```sh
bun --no-env-file scripts/replay-video-artifact.ts original.zip github-artifact.json EXPECTED_PLAN_SHA256
```

The command reads local files only and disables `fetch`. It requires the original
archive size, SHA256 digest, artifact ID/name and workflow run/head identity, then
uses the same archive, bundle, serving, History and Results readers as the app.
It prints JSON containing each cell's plan hash, frame/case/distinct-prompt counts,
completion and power verdicts, both GPU counts, source errors and Results diagnostics
for every qualifying workload. Source errors, missing cells and mismatched expected
plan hashes produce a nonzero exit. Recorded benchmark failures remain in the report.

Local replay has no approval receipt: `approved` is false, `publishedAt` is null and
`officialPoints` is zero. Named diagnostics still obey the Results sample and workload
requirements. The command neither publishes metadata nor creates media URLs, and it
does not modify fixtures. Reader acceptance of an older plan does not qualify a new
workload or establish browser/API/playback, CI E2E, or release acceptance.

## 中文说明

从 `packages/app` 使用上述 `bun --no-env-file` 命令，可离线读取未改动的原始 CI ZIP、
GitHub 产物元数据和预期 plan SHA256。读取器校验原始字节摘要与执行身份，逐 cell 输出
实际工作负载、完成/失败计数、功率结论和参与/已分配 GPU 数；来源错误、空 cells 或 plan
哈希不符时以非零状态退出。此操作不写存储、不更新 fixture、不生成媒体地址，也不授予
发布批准；`officialPoints` 应为 0。旧工作负载读取成功不能代替新 workload 的 CI E2E、
页面/API/播放或发布验收。

`publish-video-results` repository dispatch 传入 `source_run_id`、`merge_run_id` 和 `selection_artifact_id`（该次 Merge Ingest attempt 上传的清单产物 ID）。不再定时扫描全部运行。任务只列举指定运行的产物（GitHub 上的产物及其后续分页，以及已存储的产物），把每个产物的运行 ID、产物 ID 连同 merge 运行 ID 和清单产物 ID，以现有失效密钥发送到受 Bearer 保护的 `POST /api/video-runs`。合并清单没有列出的产物返回 409，任务会跳过它。某个产物失败后继续尝试后续产物，但任务最终报告失败；没有任何产物发布时任务同样失败。merge 发布漏掉清单中任一产物时任务也会失败：每个 merge POST 的响应都在 `selectedArtifactIds` 中列出整份清单的产物 ID，任务用它核对自己已发布的产物。任务失败或被取消时发送 Slack 告警。此授权只批准指定来源的发布，不代表 benchmark 通过质量验收。指定来源 `run_id` 的手动 `workflow_dispatch` 不会批准，只重新发布已有批准回执的产物。

同一事件还会触发 `ingest-video.yml`，把这次发布写入 VideoGenX Postgres 数据库（`DATABASE_VIDEOGENX_WRITE_URL`，表结构见 `packages/db/migrations-videogenx/`）；读取仍走 Blob。该 job 自行执行 App 的 merge 来源核验和结果包校验，在首次写入前下载并校验清单中的全部结果包。随后把每个结果包文件上传到上述发布使用的内容寻址 Blob 路径，已存在的对象不再上传；再在一个事务中为每个入选产物写入一行 `vgx_artifacts`，以及它的索引、批准回执和质量附件，与 Blob 中存储的 JSON 文档相同。任一产物缺失或校验失败时 job 失败，Postgres 中不写入任何内容。每行的 `published_at` 取清单产物的创建时间，因此不论哪个 job 先提交，Postgres 都按 dispatch 顺序排列各次发布，与 Blob 一致。提交后，job 通过 `POST /api/v1/invalidate?scope=video` 使 `video` 缓存失效。质量评分通常晚于发布：与 **Publish H3 media** 一样，重新运行原来的 **Ingest video results** 运行，即可补入此前尚不可用的质量附件。重跑不会写入其他内容；已以不同批准回执存储的产物会使整次发布失败。以 `run_id` 手动触发 h3-media 不会写入 Postgres。每个清单产物使用独立的并发组，job 失败或被取消时发送 Slack 告警。

在该 job 上线之前已批准、或该 job 未能写入的发布，由一个管理脚本补入，需在仓库根目录运行。所有模式都读取 `BLOB_READ_WRITE_TOKEN`、`DATABASE_VIDEOGENX_WRITE_URL` 和 `GITHUB_TOKEN`。`bun run admin:db:backfill:videogenx` 只读：按来源运行列出将要插入的已批准产物，以及 Postgres 中已有的产物。`-- --yes` 为每次发布单独开一个事务插入，各文档按 Blob 中的原文写入，`published_at` 取索引的上传时间；完成后使 `video` 缓存失效（`APP_URL`、`VERCEL_INVALIDATE_SECRET`）。质量文档取自该结果所属产物类别的存储路径（见 [Per-clip reference quality](#per-clip-reference-quality)），没有对应类别的结果不写入质量文档。已存储的行（包括 ingest 写入的行）保持不变，因此重跑不会再插入任何内容。version 2 回执记录了清单中的两个摘要，但没有记录清单产物，所以两种模式都会读取该 merge 运行的 `video-publication-selection` 产物，按与 ingest 相同的方式核验，取以两个摘要列出该结果包的那份清单。merge 运行重跑时每次尝试都会上传一份清单，且没有记录说明是哪一份触发了发布，因此有多份清单列出该结果包时，脚本会停止并列出它们的 ID。清单或其中的结果包过期后，这次发布就无法再补入。version 1 回执早于合并清单，因此它的行 `receipt_version` 为 1，manifest 哈希取自回执中唯一的观测来源（回执还可能列出 fidelity 来源），既没有清单产物，也没有 `SHA256SUMS` 哈希（迁移 `002`）。`-- verify [--run RUN]` 同样只读：针对单个来源运行或全部运行，行集合、回执字段、文档、媒体 URL 和 History 条目每有一处不一致就输出一行；version 2 行中存储的清单产物按 ingest 的方式读取后，若没有以该行的两个摘要列出该产物，也输出一行。存在任何不一致时以状态码 1 退出。`--run` 只读取该运行的索引。不带 `--run` 时，verify 还会按 Blob History 的顺序和 Postgres History 查询的顺序分别排列已批准产物（ingest 写入的行以清单创建时间作为 `published_at`，补入的行则取索引上传时间），并比较这一顺序对读者可见的部分：发布的先后（同一来源运行的连续行算作一次发布），以及页面为每个单元格选出的最新数据点。同一次实时发布的各行 `published_at` 相同，因此它们之间的顺序只在其中两行落在同一单元格时才有影响。

原生矩阵采用 `h3-results-<run>-<attempt>-<recipe-fingerprint>`，旧名称仍可读取。封存的 `artifact_name`、run/attempt 和 `ci.head_sha` 对应 GitHub 元数据；实际 benchmark checkout 仍单独记录为 `git_commit`，测试 merge commit 时它可以不同于 Actions head。授权 POST 先写已校验的不可变对象，再写索引，然后写绑定产物身份、来源哈希和 checkout 的独立不可变批准回执，最后把该产物写入新的历史快照。merge 运行 ID 和清单都相同的重复请求会沿用已有回执，未提供 merge 运行 ID 的手动重新发布只读取回执；merge 运行 ID 或清单不同的回执不授权该来源。所有公开 GET（包括 `format=published` 未命中）都不写入；缺少媒体时返回 204。旧索引、失败或低样本来源仍在历史中；只有回执验证通过的观测进入默认图表，原有样本门槛继续适用。

历史快照是 `h3-video-media/v1/runs/history/v<projection>/<毫秒>-<后缀>.json` 下的一个不可变 JSON，按索引路径保存投影条目，以及构建时验证的批准回执上传时间（无回执时为 null）。读取只使用当前 `VIDEO_HISTORY_PROJECTION` 的最新快照。授权 POST 批准产物后写入新快照，保留仍然有效的记录并加入该产物，然后删除除被替换快照以外的旧快照。以同一 Bearer 密钥向 `POST /api/video-runs` 发送 `{"history":"backfill"}` 会为所有缺少有效记录的索引补建条目。Warm After Deploy 工作流在每次生产发布后调用它，所有记录有效时不写入。构建时读不到回执的索引不进快照，不会被记成未批准。投影版本写在路径中，测试固定生成条目的源码摘要，可能改变条目的修改须提升版本，下一次补建会重建快照。写入时读取当前投影版本的全部快照，写入后再列举一次。如果期间另一写入方写入了记录不同的快照，或删除了本次列举到的快照，本次写入会基于变化后的 History 重新执行，总共最多尝试三次，因此并发写入不会丢掉对方的记录。

`/vgx` 与 `/zh/vgx` 展示跨硬件仪表板（见 [VideoGenX 仪表板](./videogenx-dashboard.md)），其数据来自本文描述的已存储 History。仪表板下方原有的“性能历史”列表已移除，`history-hardware`、`history-concurrency`、`history-query` 这三个 URL 参数不再生效。原有的按运行查看结果、trade-off 图表与 CI 运行浏览已随仪表板重建移除，只供它们使用的读取接口也一并移除：`/api/v1/views/video` 的 `discovery`、`results`、`tradeoff` 视图，以及 `/api/video-runs` 的 CI 运行列表、产物 ZIP 下载和 `format=media` 别名。视频对比由仪表板的 Compare 面板提供。

历史读取列举既有发布索引与批准回执的元数据，按索引发布时间排序，并读取一份历史快照。记录仍对应索引与回执上传时间的条目直接取自快照，其余条目才读取完整索引与回执。`pages=2` 至 `pages=5` 在一次响应中返回连续多页，条目与 `nextPage` 和逐页读取相同。从 `page=1` 开始的读取还会在这些页之后附上更早的已批准条目：只要它持有任何更新的已批准条目都没有的合格数据点（由 `points.ts` 的 `qualifies` 判定，按工作负载、硬件与部署区分，见 `latestOlderEntries`），因此无论其他部署发布多少新来源，每个部署的最新来源都会进入仪表板；这些条目在包含它们的后续页中会再次出现。读取不下载或发布媒体，也不写入。原始执行时间取自 `ci.started_at`，与发布时间、重新导出的时间分开。索引无效时保留错误记录，缺失指标保留 null。已分配 GPU 数须有保留的 Slurm `AllocTRES` 或通过验证的 AMD allocation binding；原生功率文档的 `expected_gpu_count` 仅描述遥测覆盖范围，不能证明预留数量。缺少分配证据时，该数量及按分配数量归一化的指标保持 null。每个 cell 另附参与/已分配 GPU 数、测量窗口秒数、视频时长与帧数、板卡平均功率之和、记录的生效功率上限之和（无快照时为 null）、配置的 `tp_size` / `ulysses_degree` / `attention_backend`，以及端点的副本数（`execution.deployment.replica_count`，早于该记录的产物包为 null）；`workloadKey` 在信息完整时保留完整工作负载身份，prompts 与 seeds 不能由缩写显示标签替代。这些都是同一 `schemaVersion: 1` 下可为空的附加字段，硬件仪表板以一次请求最多读取五页，并据此推导全部指标，浏览器不再解析产物包。逐采样点的 GPU 功率时间序列除外：按 1 Hz 采样时，它比 History 其余字段的总和还大，因此 `results.powerSamples` 只保留测量窗口内有效采样点的数量，部署详情页再从产物读取时间序列。

serving 矩阵有两种来源，`serving.ts` 按 manifest 的 `evidence_kind` 区分契约：旧的受控 GPU supervisor（`controlled_h3_gpu`）写入 `controlled_serving_smoke` 回执、设备清单、功率上限快照和带完整计时的请求记录；原生 srt-slurm launcher（`srt_slurm_h3_service`，InferenceX #2916）写入 `srt_slurm_h3_service_receipt` 回执，并对 `h3_native_power` 功率文档做封印（`power.valid`、回执中的 `power.sha256` 与测量阶段必须一致），同时附带每个 cell 的 InferenceX sidecar（`aggregate.json`、`benchmark_concurrency_<N>.json`；`power_valid` 为 0 或 `energy_normalization` 不是 `clips` 时不显示对应数值），矩阵级的 `power_verified` 结论显示在来源行。原生产物包不记录 GPU 型号：投影优先读取 `ci.site.gpu_model`，其次从 `ci.ci.runner_name` 中识别注册表 SKU，都没有时硬件留空。srt-client 的运行记录没有逐请求延迟时，以 harness 汇总的中位延迟（`latency_median_seconds`；`valid_clips_per_second` 与矩阵 cell 交叉核对）代替 P50；吞吐量由有效视频数和测量窗口秒数计算，P90 仍需要逐请求样本。功率未通过 `valid` 校验时一律显示为未测得，不显示数字。

当前只存储观测值，未选择匹配基线，也不计算 before/after。延迟、吞吐量使用提交到下载完成的窗口；板卡能耗使用记录的生成窗口。保真度、阈值校准、发布验收分别记录。

仅在开发环境中，`E2E_FIXTURES=1` 使用保留结果的脱敏元数据回放，遵循现有 fixture 校验和清单，并显示回放提示。fixture 中合成的 `approved: true` 仅验证图表布局，不是实际批准回执。未知发布时间保持为空；这不是新测量或新发布。

原始产物的本地浏览器回放需在开发服务器设置 `E2E_FIXTURES=1` 和指向绝对路径的
`E2E_VIDEO_REPLAY_MANIFEST`。该 JSON 文件填写原始 ZIP、GitHub 元数据的绝对路径
`zipPath`、`metadataPath` 及 `expectedPlanSha256`；也可用 `artifacts` 数组列出多组相同字段。
服务器逐一核对每份原始 ZIP 的元数据和 plan hash，以各自的未批准记录替换 History，
并按准确的 run/artifact 身份通过现有 `/api/video-runs` 读取原始 MP4 字节。
数组为空、run/artifact 身份重复或任一成员校验失败时，整组回放均不可用。输入 ZIP 不会被修改；
未知身份或路径不会回退到线上读取，`format=replay-asset` 在此模式外返回 404。
原有 `releaseQualified=false` 结论保持不变，也不会生成批准回执；不配置显式 manifest 时仍使用普通 fixture。
修改 manifest 后需重启开发服务器。现有 `unofficialrun` 筛选仅接受一个 run ID；该运行内的产物
只有在完整工作负载身份一致时才会并排比较。

## Visual checks

The optional [worker](../.github/workflows/video-visual.yml) checks original MP4s with v2 approval receipts in the VideoGenX database. Publication, reference PSNR, audio and performance rankings are unaffected. Dashboard requests never submit jobs.

### Frame scan

1. Apply the VideoGenX migrations through ingest or `bun run --cwd packages/db src/migrate-videogenx.ts --yes` with the direct write connection. Verify migrations 003 and 004 and matching approval and index documents before enabling the worker.
2. In Actions, record the current `VGX_VISUAL_RUNS` value for rollback. Start with comma-separated source run IDs and `VGX_VISUAL_ENABLED=1`. Leave `VGX_VISUAL_SHADOW_RUNS` unset. The hourly worker runs at minute 17 UTC and accepts a dispatch on main. It needs only `DATABASE_VIDEOGENX_WRITE_URL`.
3. On a restricted deployment, set `VGX_VISUAL_PUBLIC=1` with `DATABASE_VIDEOGENX_READONLY_URL`. Test a release outside the previous sample. Match the approved digests in `/api/video-runs?format=clips&run=RUN&artifact=ID` to the release inventory. Switch to `format=scans` and require a complete result at the current revision per expected point and slot. Verify withdrawal.
4. A reader view pinned to earlier artifacts can hide finished scans. If a change is authorized, preserve its column limits and keep metered jobs and underlying tables inaccessible. Repeat the public check after deployment.
5. Set `VGX_VISUAL_RUNS=approved` to follow all version 2 approvals with index documents, including older backfills. Use `from:<first-source-run-id>` for a lower bound. Restore the previous setting to narrow future work. Existing scans remain visible.

The worker excludes withdrawn artifacts and verifies each receipt. Supported plans are H3 shared release-v2 and Wan 720p and 480p.

Each invocation selects at most 16 publications and starts up to 80 distinct original scans within a nine-minute processing budget. Named runs share the batch. Automatic discovery prioritizes the newest release and pending work before older backfills.

Read `scan_coverage` after each invocation.

| Count                              | Meaning                                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `publications`, `outside_scope`    | Approvals included and excluded by the run setting, before workload checks                                        |
| `undiscovered`, `skipped`          | In-scope publications awaiting enrollment and those with no eligible originals                                    |
| `pending`, `complete`, `withdrawn` | Distinct inputs in each state                                                                                     |
| `invalid`, `failed`, `overdue`     | Missing or inconsistent jobs, failed scans and inputs pending for over 24 hours. Any of these fails the workflow. |

Wait for discovery and pending work to drain. Reconcile skips and withdrawals against the release inventory. A missing slot, an empty list or a failed viewer request leaves coverage unverified.

The scan checks the original digest, decodes the video and verifies a signal record per frame. A missing record fails the scan. Each observation gives the count and the first time in seconds. On completion, null means no match. These patterns can be intentional. A completed scan does not establish overall quality or prompt fidelity.

- Near-black frames have maximum 8-bit luma ≤ 16.
- A low-change interval lasts at least 0.5 seconds. Each adjacent pair has mean absolute pixel change ≤ 0.255 on each of the three 8-bit YUV planes. A slow movement can qualify.
- A brightness burst contains at least six jumps and four direction reversals in 0.375 to 0.5 seconds. Gaps between jumps cannot exceed 0.125 seconds. Overlapping windows count once.
  - A jump changes mean luma by at least 20 levels and by at least 75% of the mean absolute pixel change. Adjacent frames must be at most 0.125 seconds apart. Brief or localized flicker can escape detection.

Scan identity binds the original digest and scan revision. Bump `SCAN_REVISION` for a change to these rules.

### Private NeuroSpark trial

The private job checks six questions against 11 timestamped images. It skips audio and supports only shared H3 and Wan 720p prompts. The public reader excludes these jobs. No runtime switch publishes model judgments. No video goes to a person for review.

1. Confirm permission to send the approved prompts and frames, data retention, served model revision, and a provider-side dollar limit. Store a dedicated `NEUROSPARK_API_KEY` in Actions only.
2. Set `VGX_VISUAL_LIMIT` to the lifetime reservations already spent plus two. Set `VGX_VISUAL_SHADOW_RUNS` to two explicit source IDs, one per workload. The private step rejects open-ended scopes. Missing enrollment prevents spending.
3. Match the two originals, model, private request IDs, usage and actual charges. Repeat the job and check for zero new calls. The request cap includes retries and withdrawn jobs. It cannot bound the bill in dollars.

Judge inputs bind the original digest, prompt, questions, model and judge revision. Bump `VISUAL_REVISION` for changes to the judge, evidence rules or sampling. Motion and consistency need two cited images. Identical images cannot affirm motion. An alias cannot attest which weights were served.

Before exposing any semantic question, test a fixed revision against independent positive and negative controls with known answers. Check stability on repeats and benign re-encodes. Report errors, abstentions and failures separately for each question and workload. Agreement alone does not establish accuracy. Public semantic answers require a separate code change.

### Stop and recover

- Unset `VGX_VISUAL_SHADOW_RUNS` and cancel active jobs to stop model calls. A request already sent may be charged. Scans can continue.
- Send only one paid request at a time. HTTP 429 or 503 allows one delayed retry. Every attempt counts. An expired request, an unexpected HTTP status, a model mismatch or unreadable usage blocks further calls. The workflow reports the lifetime count and fails while blocked. Reconcile the charge before withdrawing a blocked job.
- Failed scans stay visible as unavailable. After correcting the media or worker issue, reset only the affected non-billable job to `pending` to try again. Preserve its receipts and original digest.
- Disable the workflow and cancel active runs to stop all work. Unset `VGX_VISUAL_PUBLIC` and redeploy to hide all scans. To withdraw one result, change its job status to `withdrawn`. Open players refresh on refocus after 60 seconds. Preserve all rows for accounting.
