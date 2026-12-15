# VideoGenX results (/vgx)

`VideoDashboard` renders the feature-gated `/vgx` and `/zh/vgx`; all copy lives in component-local `STRINGS`. Storage, publication and renditions are in [video-history.md](./video-history.md); the quality argument is in [videogenx-quality-guide.md](./videogenx-quality-guide.md).

## Selection and evidence

### Read path

- One read of five History pages (`pages=5`, more is a 400) plus each deployment's older latest source feeds `videoPoints` → `resultProjection` ([Read path](./video-history.md#read-path)).
- `videoPoints` keeps only approved entries, so an unapproved source never becomes an official cell; it charts only as a named-run overlay.
- The browser keeps that one read and rederives on URL change; later pages feed repeatability only.
- `GET /api/v1/views/video` runs the same projection and reports `coverage`. `view=overview` (default) returns the chart, table and detail cells. `view=scaling`, `view=repeatability` and `view=detail` (with `r_point`) share the page's calculations. The API also supports `view=engines`. Only `view=repeatability` reads the later pages.
- No URL can publish, write storage or start GPU work.

### Admission and latest cell

- `qualifies` needs a complete run at concurrency 1, exactly 20 scheduled clips, at least 10 valid clips, a recorded workload key and `RESULTS_HARDWARE`.
- The identity holds model revision, generation settings, prompts, seeds and measurement semantics, so cells differing in any never compare.
- MI355X is listed before its first matched run; other hardware appears only with qualified data.
- Missing metadata is never filled from a runtime SHA or hardware name.
- `latest` (`results.ts`) groups cells by workload, then `latestVideoCells` keeps the newest per hardware, deployment and concurrency.
  - Deployment = runtime (engine, declared optimizations, precision) plus GPU count, TP and Ulysses.
  - A cell without a recorded layout yields to a newer one with the same runtime, GPU count and concurrency, since the two are indistinguishable. Selecting an older run still shows it.

### Workloads

- The header summarizes the model, resolution, delivered clip length and selected precisions. **Edit** opens the model, workload and precision controls in Benchmark Config. **Done** closes them. **All deployments** moves focus to the current results view and scrolls it into view without changing the selection or URL.
- A workload is its menu summary (model, resolution, clip length, fps, steps, mode); identities it cannot tell apart are versions.
- The run in view picks the version, so two versions never share a chart, Chip config history or clip pair.
- A point ID of any version selects the workload. `r_date` and `r_run` then pick the run, defaulting to the latest run and so the newest version.
- The default workload covers the most hardware among approved cells; when no approved cell matches, the named run's cells decide.
- Picking a workload resets run, date, point, Chip configs, engine and filters, which belong to the old workload.

### Results URL keys

The address bar names each selection the way the rest of the site does; the API keeps the `r_` names.

| Selection                       | Address bar                                                                                                         | API                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Model, run date, run            | `g_model`, `g_rundate`, `g_runid`                                                                                   | `r_model`, `r_date`, `r_run`      |
| Workload, X metric              | `i_vwork`, `i_vx` (PowerX's video keys)                                                                             | `r_workload`, `r_x`               |
| Precision, engine, Optimal Only | `i_prec`, `i_fw`, `i_optimal`                                                                                       | `r_prec`, `r_engine`, `r_optimal` |
| Y metric                        | `i_metric`, `y_` prefixed (`y_videosPerGpuHour`)                                                                    | `r_y`, unprefixed                 |
| Hardware                        | `i_active`, the hardware shown                                                                                      | `r_hidden`, the hardware hidden   |
| Chip configs, date range        | `i_gpus`, `i_dstart`, `i_dend`                                                                                      | `r_configs`, `r_from`, `r_to`     |
| VideoGenX-only settings         | `v_resolution`, `v_duration`, `v_mode`, `v_steps`, `v_lossy`, `v_deadline`, `v_tier`, `v_rates`, `v_kwh`, `v_point` | the same names with `r_`          |

- `i_vwork`: a model slug (`minimax-h3`, its best-covered approved workload) or a source point ID.
- `g_model`, `v_resolution`, `v_duration`, `v_mode`, `v_steps` still filter workloads and cells; no control writes them.
- `i_active` lists the shown hardware from `RESULTS_HARDWARE`, so hardware added to that list later starts hidden in a link saved with a selection.
- An old link's `r_` keys still read, and the page swaps them for the new names in the address bar. Accepted and ignored: `r_gpus` and `r_basis` (every GPU count shows; cost uses participating GPUs), `r_compare`, and the profit estimator's `r_api`, `r_price_t2v`, `r_price_i2v`, `r_price_r2v`, `r_utilization`.
- Page-only, so the overview request never carries them: `v_view`, `v_prompt`, `v_clip`, `v_vs`, `v_swap`, `i_log`, `i_hc`, `i_linelabel`, `i_frameworklabel` ([Stage URL keys](#stage-url-keys)).
- `resultsSearch` drops defaults from URL writes and API/CSV links; `resultsSearch(state, 'api')` writes the API names.
- The /vgx query is never read into the URL state other tabs share (`url-state.ts`), and tab links into /vgx carry no `g_model`, so a model never crosses between /vgx and the LLM tabs.
- Share copies the address bar's `g_`, `i_` and `v_` keys (`shareParamScopes`), not `resultsSearch`.

### Named run

- `?unofficialrun=<id>` reads only that run. The UI matches the key in any case; the API takes `unofficialrun` or `unofficialruns`, not both.
- A run outside the History read is read live (`format=live`): unapproved, no `publishedAt`, no media.
  - It reads the newest attempt of each native `h3-results` configuration and range-reads only JSON documents and `SHA256SUMS`.
  - It verifies them against `SHA256SUMS` and the manifest identity (`video-live-run.ts`).
  - Its clips show PSNR or the unscored reason over an empty tile, and the banner says the run is unpublished.
- While selected it appears only in `overlayCells`, even if approved, and compares only with its own workload version.
  - It is excluded from `cells` and `workloadMix` (`resultProjection` filters out its `runId`), and `overlayCells` keeps every matching GPU count.
- Its cells must pass `qualifies` and the workload filters, like official cells.
- With no `r_workload` and no cell in the default workload, the page opens once per run on the run's best-covered workload and writes `r_workload`. The API keeps the default.
- Dismissal clears `r_workload` when no approved cell has it, so it never promotes an unapproved source.
- A failed live read shows the failed-read notice with Retry; the API returns the source status.

### API responses

- JSON is the default; `format=csv` exports `cells` and `overlayCells` with identities, approval and both GPU cost bases.
- Both formats are `private, no-store`; a missing value is an empty CSV cell.
- Every API `workloadKey` (cells, `chipConfigs`, top level) is the workload's compact `options.workloads` key. /vgx keeps canonical keys because cell metadata and clip pairing read them.
- `options.workloads` has one entry per workload at the version in view (the selected one's, else its newest) and carries its canonical `identity` once.
- `workloadMix` holds the other workloads at their newest version, one cohort each, never averaged across resolutions, durations or modes.
- CSV `duration_s` is the requested plan duration; `video_seconds_per_s` is validated decoded output seconds per wall second.
- `client_min_s`/`client_max_s` (JSON `deliveryMin`/`deliveryMax`) are the fastest and slowest valid clip; no tail percentile is exported.

### Find a deployment

- **Maximum wait per video** is the time allowed from sending each request to finishing its download. A 60 s limit selects deployments where all 20 measured videos arrived within 60 s each. This filter leaves playback length unchanged.
- **Find by time** (`VideoDeploymentFinder.tsx`) uses the same `deadlineChoices` as overview JSON. It considers the selected workload's filtered `cells`, including engines the chart omits. Only approved, verified deployments with concurrency 1, 20 of 20 valid client delivery times and no known lossy optimization qualify. PSNR does not affect ranking.
- `measured` counts these deployments. `quickestMax` is the smallest of their slowest delivery times in seconds, or null when none qualify. `byTime` lists `runId:pointId` keys for deployments whose slowest delivery met `r_deadline` (default 120 s), ordered by client median then key. Future deliveries may take longer.
- `participating` and `allocated` rank those matches by cost per video, omitting missing or nonpositive estimates. Electricity alone has no allocation ranking. Switching between GPUs used and full allocation only changes the dialog. The chart keeps its participating basis and no URL key records this choice.
- Compare opens Wipe with the fastest median against the cheapest deployment, or Diffusers if both picks coincide or no match has a price. Another match can be compared against the fastest. Comparing saves a non-default limit in `v_deadline` and pins both sides in `v_clip` and `v_vs`, including `v_vs=reference` on any screen size. Closing without comparing discards the draft time limit. Price edits apply immediately across the page.

## Precision

- Precision comes from the sealed `aggregate.json`; older cells read as BF16.
- `r_prec` holds only an explicit pick. The default is BF16 plus the named run's precisions, so an FP8 named run still overlays.
- The default comes from AgentX's shared `resolveEffectivePrecisions`, so a change there also moves /vgx.
- Precision narrows cells, runs, Chip configs and workload mix, never the selected workload.
- Non-BF16 joins the runtime key (`vllm-omni@fp8`), so FP8 never replaces BF16. BF16 keys stay bare, so old Chip config links resolve.
- A lossy cell pairs only with a lossless twin of the same precision (`losslessTwin`), so an FP8 lossy line never compares with a BF16 cell.
- FP8 is a tier, not a lossy optimization: Best ranks within each precision, so FP8 never decides the BF16 winner.
- Each GPU shows one engine per run channel: the BF16 winner's, else the first shown precision's. Other precisions draw that engine's best line, or none.
- `leadCell` prefers BF16 cells, however fast FP8 is.
- FP8 leads stay out of the reference PSNR range and Show me ([How we score quality](#how-we-score-quality)).
- API: `params.precisions` is the resolved shown list, `options.precisions` the workload's available precisions, `metadata.precision` each cell's; CSV has a `precision` column.

## Chart

### Chart controls

- Model names and logos come from `models.ts`; an unlisted model shows its Hugging Face ID.
- `results-chart.ts` registers each X and Y metric with its label, unit and better direction.
- `r_y` is `usdPerClip` (default), `usdPerVideoSecond`, `videoSecondsPerDollar`, `videosPerGpuHour` or `kjPerClip`; any other value opens on `usdPerClip`.
- Engine (`r_engine`) picks Best (default) or one engine. It shows with two engines or while `r_engine` is set, so a link can return to Best.
- Compare history: Chip config (`r_configs`, at most 4) and an optional `r_from` / `r_to` range.
  - The chart plots every run of each pick in time order, plus the named run's match; nothing is dominated.
  - The clips and cost caption keep the selected run.
- Run context (`r_date`, `r_run`): each official deployment shows its latest run on or before the selected one.
- CSV export is the overview API's `format=csv` for the page's `r_*` state, so CSV and API share one selection.
- The API returns per-cell `deadlineAttainment` and `deadlineGoodput` at the selected `r_deadline`.

### X-axis metric

- `r_x` is `p50` (default) or `gpus`; other values, including old `p90`, open on `p50`.
- 20 clips are too few for a tail percentile, so there is no P90 or P95.
- `gpus` plots participating GPUs on a log scale, ticked at measured counts. Point labels are hidden because they name GPU counts.
- Axes use the inference scatter's tick logic: ten ticks, `formatNumber` on x, `compactAxisTickFormat` on a linear y and `logTickFormat` on a log y; both keep three significant figures under 1, so sub-cent electricity ticks stay apart.
- `gpus` sets `rankOn: 'p50'` because a GPU count describes a deployment, so frontiers and Best match the median view.
- A cell without a recorded GPU count is neither placed nor ranked on the `gpus` axis, so it cannot dominate a sibling and then vanish.
- Chip config history fixes each deployment's GPU count, so it offers and plots only `p50` (`plottedXMetric`) while `r_x=gpus` stays in the URL.

### Series and lossy lines

- Each hardware, runtime and run channel is one series with its own Pareto frontier, so Optimal only never lets one runtime hide another.
- By default each hardware draws one lossless series per shown precision, the largest `frontierArea`. A named run ranks on its own.
- One engine per GPU: Best, Engine, lossy lines and the Compare row each keep one. Chip config disables a second engine on a picked GPU (`oneEnginePerGpu`).
- `optimizations.ts` counts an unknown optimization key as lossy, so an unreviewed optimization never competes for Best.
- Lossy series never rank and never lead a hardware in cards, clips or comparisons.
- `r_lossy=1` adds dashed lossy lines for the GPU's drawn engine, each with its lossless twin as a non-leading comparison line.
- `losslessTwin` matches run, hardware, engine, precision, workload, GPU count and server layout.
  - It prefers the same concurrency, then a twin whose optimizations the lossy cell also declares.
- See what changes (`seeChangesPair`, `quality-method.ts`) plays a lossy cell against its twin in Wipe, then reveals the stage like Compare above.
  - It prefers the named run's lossy cells, so an overlay pairs within its run; then `SUBJECT_ORDER` (B200 first) and each hardware's lossy lead.
  - It is absent unless both cells may have clips.
- Production has no lossy cells yet, so the lossy note and See what changes are verified on fixtures only.

### Points and selection

- Only stored cells (`publishedAt` set) may have clips. A live named run's points draw hollow, and a click only pins details.
- A stored cell without clips still plays, to the stage's empty state.
- The hover card is the inference scatter's `scatterHoverCard`: GPU (framework), precision and concurrency, the two readings and the setup line. The video rows are the clip sample and what a click does to the clips, above the shared pin hint.
- Resting 250 ms on a point starts the clip read a click would make, for the hover card's poster.
  - Moving to another point aborts it, and it never counts as stage loading.
  - No poster or a failed read closes the reserved box; a click reads again.
- A mouse click plays the deployment (`v_clip`) and never scrolls the page; a tap only pins it ([Touch screens and phones](#touch-screens-and-phones)).
- The pinned panel's Compare above scrolls to and focuses the stage only after every stage read lands, because a landing read shifts the stage.
- Badges, hollow points, rings and labels form a custom layer that reads the selection from a ref and redraws via `D3ChartHandle`.
- Keep the selection out of the plot's data, layers, tooltip and scales: a new config rebuilds the plot and closes the pinned panel.
- Points glide 300 ms to new data (none under `prefers-reduced-motion`). The custom layer redraws every frame, so badges and label pills stay on their points.
- Until the first clip pick, every playable point except the playing and baseline ones pulses a ring; under `prefers-reduced-motion` it stays still.
  - The ring lives inside its point, so redraws do not restart it; PNG export omits it.
- Marks are placed in the inference order: clip badges (`badgeBox`), then line pills (`renderLineLabels`), then point labels (`placePointLabels`).
  - A badge takes the first slot around its point that covers no other badge, ringed point (`RING_REACH`) or line: above, below, beside, shifted to a side, then one row further out. When every slot covers something it takes the one that covers least.
  - Pills and point labels keep off every point mark (`MARK_REACH`, or `RING_REACH` on a ringed point, its own point's ring included) and the badges; a point label tries above, below, then further out, and hides when no slot is free.
- Below 480 px plot width, overlay lines outside the focus series get no label pill, so unofficial pills never cover a phone.
  - Official lossless pills outside Chip config history shorten to the hardware name, plus the precision when two show or it is not BF16 (`namedPrecision`).
- Advanced has the inference Line Labels and Framework Line Label switches: one hides every pill, the other drops the engine from lossless pills, as a narrow plot does.
- Chart marks, legend, pills and the stage, Compare row and readout dots all take `colorFor` from `useThemeColors`, so one hardware has one color everywhere.
- The legend follows the inference `ScatterGraph` legend. It lists only hardware with cells the Y metric can place, in `getModelSortIndex` order, labelled `getDisplayLabel` "GPU (Engine)".
  - A click isolates a shown GPU (`computeToggle`), the last shown GPU restores all, and × hides one; hidden rows stay, unchecked.
  - A GPU the Cost Tier has no rate for gets no row; the price table under the chart lists it as n/a.
  - Reset filter, as on inference, is off while every listed GPU shows (hidden keys for unlisted hardware do not count) and clears every hidden key.
- Points the Y metric cannot place for a missing rate or GPU power measurement are named in the chart notices (`resultsUnplotted`, shared `UnplottedNote`), grouped by reason with a count per GPU, as inference's `UnplottedPowerNote` does. A point that has the rate or power but is missing for another reason, such as no throughput, is not counted.

### Views and loading

- The first cohort read shows `ChartCardSkeleton`; a reload with points plotted dims the card with `motion-stale`.
- Chart, Table and Scaling share the current selection. Switching views leaves the URL unchanged.
- Non-chart views load on first use in a transition, so the card keeps the last view meanwhile.
- Either dim starts one fast beat (`--motion-dur-fast`) late, so a reread or switch that draws at once never flickers.
- Scaling appears when a visible chip has comparable deployments. A named run (`?unofficialrun=<id>`) gets separate lines marked unofficial.
- Table lists the plotted cells, fastest median first. The first columns show GPU × participating count, median seconds per clip with min–max, and estimated dollars per clip. The caption names the price tier and GPU basis. The GPU column stays pinned when scrolling to the other metrics and View telemetry.
- **Compare** selects a published deployment (`v_clip`) and brings the player into view. In the legend table it also closes the dialog. Hidden GPUs and unpublished rows only offer **View telemetry**. Published rows can still lack a playable clip.
- The chart title sits in the caption so PNG exports carry it.
- How to read lists uncollected measurements. Never ship a placeholder chart, illustrative value or uncalibrated rating.

## Deployment detail

### Navigation

- `r_point` opens one deployment, overlays included.
- Opening pushes a history entry marked in `history.state`, so in-page Back pops it even after reload or Forward.
- Either Back restores the overview's scroll position.
- The overview stays mounted under React `Activity`, so clip media and chart state survive the visit.
- An unknown, filtered or hidden `r_point` falls back to the overview and leaves the URL, so it cannot reopen later.

### Evidence labels

- The detail has four tabs: Telemetry, Configuration (`VideoDeploymentConfig.tsx`, `settings.ts`), Validity and Sources. Validity links to per-clip PSNR in the clips section.
- Configuration shows an unpassed launch flag as "Not set at launch (engine default applies)" and an absent field as "Not recorded by this run".
- Technical validity implies no quality acceptance or release qualification.
- A native-harness median is never relabeled client latency.
- Failed power validation leaves power and energy null. GPU-board energy excludes host, chassis and facility.

### Artifact read

- History omits the power trace, launch record, peak memory and time split ([History snapshot](./video-history.md#history-snapshot)). The detail reads them from the artifact on open (`use-published-cell.ts`).
- The read uses `format=published`; a 204 for the named run retries with `format=live`. A non-OK status shows a "could not be loaded" notice.
- The power panel is the PowerX per-chip telemetry view the AgentX point uses (`GpuTelemetryPanels`), fed by `videoPowerTelemetry` (`power-telemetry.ts`): one line per GPU from `per_gpu_watts`, measurement window only, under `powerTrace`'s validity rules.
  - A trace with only totals and no `per_gpu_watts` says Not recorded rather than drawing a total as a chip.
  - Collector comes from `power.semantics.scope` (DCGM on NVIDIA, the AMD device metrics exporter on MI355X); `power.source` names only the harness (`srt-slurm`).
  - GPUs are numbered in `power.gpu_uuids` order. `videoPowerSeries` buckets the same rows into a PowerX `GpuPowerSeries`.
- The per-GPU power chart is available in VideoGenX even when PowerX is locked. When PowerX is unlocked in this browser, a link below the chart opens [Over Time](./powerx-permanent-view.md#video-scenario-i_seqvideo-clip) on `/pwx` with the deployment's model, workload, precision and `i_vpoint`. If VideoGenX doesn't chart that engine for this GPU, PowerX selects its first deployment.
- The trace `Skeleton` shows only when History marks power valid and does not record zero samples (older History has no count). Otherwise the panel says Not recorded.
- Switching deployments keeps the previous read's trace, time split, peak memory and Configuration on screen, dimmed by `motion-stale`, until the new read lands. `Skeleton`s show only on the first read.

### Reproduce

- The detail's Reproduce button and a chart point's Reproduce action open the inference Reproduce sheet (`ReproduceSheet.tsx`) with Command, Config and Environment tabs, built by `videoReproduce` (`reproduce.ts`) from the point's artifact. The detail passes the read it already made; a chart point reads its artifact when the sheet opens, the live read included for a named run.
- Command shows the server environment exports and command `gpu-job.json` recorded, one flag per line and shell-quoted. Older artifacts fall back to the spec argv without an environment; with neither, the tab points to Config. No client command exists: the InferenceX video client runs `plan.json`.
- Config shows `spec.json`, `plan.json` and `configuration.json`. Environment lists the image, engine, runtime and model revisions, GPUs, cluster, Slurm allocation, launcher, client environment and build, InferenceX commit, workflow and run, "Not recorded" where the artifact has none.
- The header links the workflow run and the submission guide (`video-generation/SUBMITTING.md`).

## Synchronized clips

### Reads and pairing

- `VideoResultsClips` reads each artifact once with `format=published` and caches it, so switching back costs no read.
- `204` means no published clips; for the named run it retries with `format=live`, which has no media.
- Other failures show Retry clips, which rereads only the failed sides.
- A side's read must resolve to exactly one manifest source (`publishedResultsSide` throws otherwise), so clips never mix sources.
- Clips pair only on one generation configuration, prompt, seed and take (`resultsClipGroups`). A side missing its recorded model, revision or generation pairs nothing.
- The reference is the one explicit reference in the clips' quality records; hardware or step count never selects it.
- Missing media never hides numeric evidence. The side states why: no matched clip, unpublished run, no sealed reference pair, or no lossless twin.
- A clip that fails to play offers Retry.

### Subject and baseline

- Subject (`stageSubject`), first match wins:
  - the visible point named by `v_clip`;
  - a visible point of the named run, with or without media;
  - B200's opening, else the first roster hardware with a playable clip.
- An opening (`stageOpenings`) is the lower-median p50 point of the lead's non-queueing frontier, so the stage starts mid-curve.
- The server seeds each opening's clips with the leads', so the first render never refetches the stage's deployment.
- A preferred side still loading holds its place, so the stage does not jump.
- In the readout, Deployment picks the subject (`v_clip`) and Baseline picks its comparison (`stageOptions`, `v_vs`). By default the baseline is on the left.
- The menus show median time and estimated cost per valid clip. The engine and layout under either picker open that deployment's telemetry. Playback pauses while the detail view is open. Returning to the same pair keeps the frame and wipe position. The Diffusers link opens Sources & original clips.
- Baseline options: the sealed Diffusers reference, a lossy subject's lossless twin, and every drawn point and hardware opening.
  - An approved deployment picked in the finder stays available on either side while it matches the filters, even if the chart omits its engine.
  - The subject's own hardware is included, so B200's 4 GPUs can be read against its 2.
- Default pairing (`defaultPairing`), written as no `v_vs`:
  - lossy subject: its lossless twin;
  - named-run subject: the same deployment's official cell on its GPU, else that GPU's opening (`officialCounterpart`);
  - otherwise the reference.
- A subject with no sealed reference for any prompt opens on `phonePairing` without writing `v_vs`; the reference stays selectable.
- A picked deployment baseline survives a subject change (`nextPairing`), so the Baseline badge stays.
  - Reference, twin and default reset, and so does a baseline the reader then plays as subject.
- A named-run side uses `overlayRunColor` and an Unofficial run tag.
- Against its own GPU's official cell, the readout names that side "<GPU> official", so the pair never reads "B200 against B200".
- Two deployments of one GPU go by identity ("B200 · 2 GPU") for the same reason.

### Stage URL keys

- `clip-stage.ts` owns these keys, and its writer replaces only them:
  - `v_prompt`: case id, plus `~take` after take 1;
  - `v_view`: omitted for Wipe;
  - `v_clip`: the subject's `resultsPointKey`;
  - `v_vs` and `v_swap` (`1` while on);
  - the chart's `i_log` and `i_hc`, plus `i_linelabel` and `i_frameworklabel` (`0` while off).
- `v_vs` is `reference`, `twin` or a `resultsPointKey`; an old hardware key resolves to that hardware's opening (`pairingValue`).
- The dashboard's `commit` keeps these keys while rewriting results keys.
- An unknown prompt shows the first. An unknown or filtered-out `v_clip` plays the default subject. Both stay in the URL.
- An `v_vs` the subject does not offer shows its default pairing.

### Switching and loading

- A switch to an unread pair keeps the last pair on stage and readout, dimmed by `motion-stale`, until the reads land.
- During the hold, the chart's Playing and Baseline badges and the Compare row follow the new pick at once. Only the stage and readout wait.
- A switch to an already-read pair keeps the last pair, undimmed, until the next posters settle. That wait is at most 800 ms (`FRAME_WAIT_MS`), so a switch never shows black.
- A hold that waited on a read stays dimmed through those posters, so it never brightens just before it is replaced.
- The stage and readout show loading placeholders until the cohort and the subject's first read land.
- Changing prompt, subject or baseline pauses and rewinds both sides; view, split lock and audio source stay.

### Media

- Every view plays `previewUrl`. It falls back to the sealed `url` when no rendition exists or it fails to load ([Web playback renditions](./video-history.md#web-playback-renditions)).
- PSNR and the media link always use the original.
- Preview compression can change the pixel differences shown in Difference.
- Stage videos start with `preload="none"`. Play or a scrub starts loading.
- The first Play sets `preload="auto"` and calls `play()` on every clip inside the gesture.
  - A clip without data keeps playing, since iOS loads nothing for a paused clip.
  - A clip with data is played and paused, so its later start needs no gesture.
- Posters cover each video until every side draws a frame (`use-first-frame.ts`), since WebKit stops painting `poster` after `play()`.
- A prompt tile shows the reference's poster, else the subject's, else a text tile with case id and seed.
- `take N` appears only when another loaded take shares the prompt and seed.
- Tile posters load lazily. The poster clip's muted rendition is requested only on mouse hover or keyboard focus, which loop it.
  - A touch only picks the prompt.
  - `prefers-reduced-motion` keeps the still frame.

### Playback sync

- `stepClipGroup` in `clip-sync.ts` holds every playback rule; `useClipGroup` only snapshots clips and applies its actions, overlay clips included.
- `loading` starts all clips together once each has `readyState >= 3`, without full downloads, so slow links see `buffering` mid-play.
- During a wait the transport shows `Loading N%` or `Buffering N%`: the share of the shared duration the slowest clip has buffered.
- The leader is the audible clip, else the first not waiting for data.
- A follower drifting over 40 ms gets a 10% `playbackRate` nudge until within 10 ms.
- No playing clip is seeked. One over 250 ms behind pauses the others into `buffering` until within 40 ms.
  - The wait starts at once if it lacks data, else 2 s after the last start.
  - Clips over 1 s apart in a wait are seeked to the leader.
- A scrub while playing, and Loop (default on) at the shared end, seek every clip together and restart through `loading`, so no side loops alone.
  - During a drag the thumb, time and frame number follow the input directly. A busy clip keeps only the newest pending target and seeks to it on `seeked`.
  - Previews use `fastSeek` where available. Release records one scrub event and commits the exact time on both clips. An identical exact seek already in flight counts toward this commit. The last `seeked` event can resume playback as soon as both clips are ready.
- With Loop off the group stops at the shared playable duration, the shortest clip's.
- During playback the time display, scrubber and buffering share refresh at most every 100 ms (`DISPLAY_INTERVAL_MS` in `use-clip-group.ts`). The playhead updates the controls directly, so normal playback during a wipe does not re-render the stage. Sync still steps every frame.
- A hidden page pauses but keeps a pending `loading` or `buffering` start. It resumes when visible, so switching tabs mid-download does not cancel Play.
- Audio starts muted. A side's speaker makes it the one audible clip, the reference included; pressing it again mutes.
- A hidden or failed audio source restores mute; a prompt switch keeps it.
- `useClipGroup`'s layout effect owns `muted`, so an `<Activity>` reveal reapplies it.

### Stage controls

- Play/Pause, the timeline, elapsed and total seconds, Swap and Inspect sit under the picture. When frame count and fps give a duration, the timeline works before the first Play. Scrubbing from this idle state loads both clips and keeps them paused, applying the latest target as metadata arrives. The shorter playable duration bounds the seek and frame steps.
- At 1024 px and wider, browsers with the Fullscreen API enabled can enlarge the stage and its playback controls. Use the same button or Escape to exit. Full screen leaves the URL and pairing unchanged.
- Four views, in `v_view`: Wipe (default, omitted), `side`, `toggle`, `diff`.
- Wipe starts locked on a mouse. Click the picture to let the split follow the pointer. On touch, drag across the picture or grab the 44 px strip along the split. Vertical swipes outside the strip can scroll the page.
  - `useWipe` moves the divider and mask without re-rendering the clips. The split position and lock are local to the stage and leave the URL and API response unchanged.
  - Once a sideways swipe starts outside the strip, the stage can temporarily disable page scrolling and follow the same finger through a browser `pointercancel`. Fast starts, nested scrollers and zoomed pages keep blocking scroll on each touch move instead. Releasing or canceling the touch restores scrolling.
- Keys act only on the focused stage, never the document. Space and Enter on an inner button still press it.
  - Space plays or pauses; in Toggle, holding it peeks at the other side.
  - `T` flips Toggle.
  - `←`/`→` step a frame; on the Wipe handle they move the split instead.
  - `Esc` resets zoom and the split lock.
- Swap exchanges the pictures, selectors and paired metric columns. The headline still compares the same deployment against the same baseline.
  - `v_swap=1` keeps it in a shared link.
- Audio and Inspect (frame step, speed, zoom, loop) are local stage state. They change no URL key, media, metric or API response.
  - Inspect survives prompt and subject changes.
- Frame step pauses the group and seeks every side to a frame's middle, so rounding browsers still show it.
  - It needs `plan.generation.fps` and caps `frame_count` at the playable duration.
- Speed (0.25×, 0.5×, 1×) is the base `playbackRate`; nudges, scrubs and reloads return to it, not 1×.
- Zoom (1×, 2×, 4×) applies one transform to both sides and the Difference canvas, so they stay aligned while panning.
- Difference shows the two sides' RGB difference ×4, whatever the pairing, only for times within 0.12 s.
  - It shows "Both sides need a clip" when a side has no playable media.
  - It fails closed on unequal frame geometry or blocked cross-origin pixel reads.
  - Pixel reads work only because Blob media sends `access-control-allow-origin: *` and every video sets `crossOrigin="anonymous"`. Dropping either breaks Difference.
  - It is a preview, never a sealed PSNR result.

### Readout

- The headline shows the subject’s median generation time in seconds and estimated dollars per valid clip on participating GPUs, with relative differences against the baseline. In MiniMax H3 run `46727428714`, the median was 37.1 s on four B200s and 208 s on four A100s. The unrounded medians give **5.61× faster** on B200. At ownership rates of USD 1.73 and 0.78 per GPU-hour respectively, its estimated cost was **61% lower** (USD 0.071 vs 0.180 per clip).
- Diffusers supplies a reference picture without serving measurements. Its headline shows the subject's median and estimated cost. Two deployments have a cost comparison only when both have an estimate.
- **Per valid clip** groups median time, mean GPU-board energy in kJ and estimated costs. **Full allocation** appears if any recorded allocation differs from the participating count. If the cheaper deployment changes on this basis, the headline shows both percentage differences. Electricity costs cover measured boards only, so this tier omits the allocation row. Bars compare magnitudes within a row only.
- Cost and energy help report the percentage difference and, at 2× or more, the ratio (`compareLower`). Cost help also gives dollars per video-second and the allocated basis.
- **This prompt** lists wall time and PSNR against the sealed reference. Neither enters the speed ratio or a cross-GPU quality ranking.
- Paired scores stand for PSNR, SSIM and LPIPS against the lossless twin, which no scorer computes yet. The reference pair stays PSNR-only.
- A dash means no value will come (no twin, missing p50). Other gaps read "Not measured yet", never a placeholder number.
- `populationLine` reports valid, failed and unstarted requests, recorded failure classes and concurrency. It combines matching complete samples and lists differing samples separately.
- Each shown side's measured requests without a valid clip are listed with case, seed, recorded outcome and seconds.
- For a deployment baseline, `comparePoints` flags different runs and their dates, missing precision or server layout, and invalid power measurements.
- Speed help includes the medians and the total-time speedup if it differs from the median speedup by more than 5%. It also shows scaling efficiency when GPU counts differ but workload, hardware, engine, recorded precision, optimizations and concurrency match. Efficiency divides the baseline's GPU-seconds per valid clip by the subject's. GPU-seconds per valid clip = wall seconds × participating GPUs ÷ valid clips.
- Two workloads never form a ratio.
- Sources & original clips lists both shown sides' run, artifact, runtime and media source. It says when a rendition plays.
  - For the reference it adds update and sigma-point counts, Diffusers revision and media link.

## Quality

### Per-clip PSNR

- PSNR comes from a trusted Video Quality artifact, not the candidate ZIP. Trust and binding rules are in [Per-clip reference quality](./video-history.md#per-clip-reference-quality).
  - Each reference descriptor has its own `<family>-<run>-<attempt>` artifact. `quality-family.ts` picks it by `workload_plan.plan_id` in the sealed manifest and, for Wan2.2, the GPU generation:
    - `h3-quality` for `h3-native-engine-release-v2` (H3 `release-v1`) on every GPU;
    - `h3-v2-release-v2-quality` for `h3-shared-release-v2` (H3 `release-v2`) on every GPU;
    - `wan22-hopper-quality` for `wan22-t2v-a14b-release-v1` (Wan2.2 480p) on H100 and H200;
    - `wan22-v2-hopper-quality` on H100 and H200 and `wan22-v2-blackwell-quality` on B200 and B300 for `wan22-t2v-a14b-720p-shared-release-v1` (Wan2.2 720p).
  - Any other plan or hardware reads none, so its clips show no PSNR.
  - A Wan2.2 reference is the official Diffusers pipeline run on the same GPU generation with the engines' CUDA-generator noise; the reference help note names that generation.
- The plan's `model_id`, `model_revision`, `generation` and `fairness` must equal the descriptor's. The reference is the descriptor case with the same prompt, seed and case settings.
- Matching is per plan field and per case, not by plan hash, so an edit to another case does not unpair a clip. Both `plan_sha256` values are kept as provenance.
- A skipped clip shows `invalid_candidate`, `checksum_mismatch`, `no_reference` or `settings_mismatch` in place of PSNR. Every clip of an artifact the scorer could not read shows `unreadable`.
- An unknown reason leaves that clip unlabeled instead of dropping every pair.
- For an unstored named run, the overview JSON reads PSNR live from `/api/video-runs` (`format=live`), as the UI does.
- PSNR covers every decoded RGB24 frame of the full stream, with no resizing, trimming or best-offset search.
- `identical` and `incompatible` pairs carry `psnrDb: null`. A clip with no pair has `quality: null`.
- Every pair is `unjudged` with `releaseQualified: false`: PSNR has no threshold, so never gate on it.
- JSON uses the UI's selected artifacts and matching helper, so the two cannot disagree. Change both together.
- JSON returns every group in `clipQuality`, whose `status` is `ready`, `partial` or `unavailable` by how many selected sides read.
- CSV has no PSNR column.

### How we score quality

`QualityMethod.tsx` is the collapsed panel under the stage readout. The argument is in the [quality guide](./videogenx-quality-guide.md#argument).

- The paired SSIM/LPIPS diagram says Planned because no scorer computes it yet. `MethodDiagram` is shared with the guide, so edit it once.
- `referencePsnrRange` counts finite PSNR only from visible lossless BF16 leads (`referenceExact`), because an FP8 gap includes quantization.
- The range is null until one clip counts, and the callout then shows only the reason. One clip or equal scores read as one value; no range is hard-coded.
- Show me (`showMeTarget`) plays a visible lead against its Diffusers reference in Wipe.
  - It tries named-run leads, then `SUBJECT_ORDER` (B200 first), skipping lossy, FP8 and unreferenced leads.
  - With no target the button is hidden.
- Show me and See what changes ([Series and lossy lines](#series-and-lossy-lines)) both go through `showOnStage`.
- The reason sentence, `PIXELS_DIFFER`, is shared with the clip readout.
- Full methodology links `videoQualityGuidePath(locale)`: `/vgx/quality`, or `/zh/vgx/quality` from `/zh`.
- Events: `video_results_quality_method_opened`, `video_results_quality_show_me`, `video_results_quality_methodology_clicked` and `video_results_lossy_see_changes`.

## Cost

### Formulas

- Videos per GPU-hour = valid clips × 3600 ÷ (wall seconds × participating GPUs).
- Cost per video = GPUs × $/GPU-hour ÷ clips per hour. Per video-second, divide the hourly cost by `videoSecondsPerHour`.
- Video-seconds per $1 (`videoSecondsPerDollar`) = 1 ÷ cost per video-second, null when that cost is null.
- Electricity (`r_tier=e`) = joules per clip ÷ 3.6e6 × `r_kwh`, on participating boards only.
- $/GPU-hour comes only from `costPerGpuHour` (`hardware.ts`) over the shared hardware registry, so add no second rate table.
- Tiers (`r_tier`): `h` owning, `r` rental, `u` custom rates (`r_rates`, `hardware:rate` pairs) with owning as the fallback.
- These are modeled costs, not measurements or bills.

### Rules

- The chart, readout and deployment finder share one tier selector and editable price table. They use `v_tier`, `v_rates` and `v_kwh` on the page and `r_tier`, `r_rates` and `r_kwh` in API and CSV links. Editing or resetting a price updates the shared projection.
- The chart uses participating boards; the stage and deployment detail show both bases.
- A missing allocation stays null, never the participating count. An allocation below the participating count gives null cost.
- Wall time includes failed requests, so valid clips carry their cost. The readout's GPU-seconds per clip use the same basis.
- `videoSecondsPerHour` counts valid decoded output seconds per wall hour, without warmup.
- One valid request without output duration, or a legacy History projection without the field, nulls per-video-second metrics. Per-video cost stays; requested duration is never a fallback.
- Requested duration is filter metadata. A 5 s request can decode to 124 frames at 24 fps (5.17 s), and labels show the delivered length.

## Touch screens and phones

Touch gestures follow `useIsCoarsePointer`. The phone layout uses `MOBILE_VIEWPORT_QUERY` (767 px).

- At 1024 px and wider, the readout sits beside the player. On phones, the player, headline and deployment pickers come before the scrollable prompt strip.
- In portrait below 640 px the timeline spans the player above the other controls. Landscape keeps a single row. The timeline captures touch from the first movement. Browsers with `pointerrawupdate` can start seeks early with a mouse or finger. Keyboard control stays native.
- With no `v_vs` and a reference default, a phone opens `phonePairing`: the slowest deployment on another GPU with the same workload, engine and GPU count.
- The server guesses a phone from the User-Agent, so the first paint shows that pair. The phone writes it to `v_vs` once its clips load.
- A tap pins the point in the shared `ChartPointDetails` panel, in the legend slot (under the plot on a phone), as on the inference chart. The tap leaves the stage alone; the panel leads with the point's clip (`VideoPointClip`, in the panel's `media` slot at the top of its scrolling details, narrow enough that the clip and its caption show in full on a phone), and its Compare above stages the point and closes the panel.
- Small controls get a 44 px hit area (`results.module.css`).
- Phones start with deployment labels off, a compact legend and How to read folded; wide tables fade at the cut edge (`use-scroll-fade.tsx`).
- `format.ts` gives latency and energy about three significant figures at every width, not only on phones. Dollars keep enough digits never to show $0. API and CSV keep every digit.

## Streaming and server seeding

- Both locale routes stream an `inert` shell, then the server-seeded dashboard. The shell is inert because the remount would drop edits.
- A seed replaces the browser's own History read, so the server seeds only a complete read.
- Without storage, or with `X-VideoGenX-Incomplete: 1`, the server seeds nothing and the browser reads History.
- Server reads use the shared tagged cache ([Publication and discovery](./video-history.md#publication-and-discovery)), so only the first read after a publication waits on storage.
- Hydration reuses successful and 204 reads. A failed read keeps the client retry.
- Later media sources appear without clearing clips that still match.
- A derived poster loads only when bound to its rendition receipt ([Web playback renditions](./video-history.md#web-playback-renditions)).
- Seeding changes no API selector, default, calculation or official/unofficial source membership.

## Control coverage

AGENTS.md requires read-only API coverage for every view and control. Admin and publication handlers, private artifacts and credentials are excluded.

| Control                                                               | Read-only API coverage                                                                                    |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Model, workload, resolution, duration, mode, steps, engine, date, run | `r_model`, `r_workload`, `r_resolution`, `r_duration`, `r_mode`, `r_steps`, `r_engine`, `r_date`, `r_run` |
| Compare history chip configs, date range                              | `r_configs` (at most 4), `r_from`, `r_to`                                                                 |
| Hardware visibility, named run (stored or read live)                  | `r_hidden`, `unofficialrun`; separate `overlayCells` keep their approval                                  |
| Benchmark Config disclosure, All deployments jump                     | Presentation only. The selectors reuse the workload and precision keys.                                   |
| Cost tier and rate edits in the chart, readout and finder             | `r_tier`, `r_rates`, `r_kwh` in the same `resultProjection`.                                              |
| Deployment finder, time limit and cost basis                          | `r_deadline` and overview JSON `deadlineChoices`. Both rankings are returned.                             |
| X and Y metrics, Optimal only, open deployment                        | `r_x`, `r_y`, `r_optimal`, `r_point`; each cell has every axis value                                      |
| Engine comparison, Lossy optimizations                                | `r_lossy`; `r_compare` ignored; cells carry `metadata.optimizations`                                      |
| Precision                                                             | `r_prec`; `params.precisions`, `options.precisions`, `metadata.precision`                                 |
| Fixed GPU basis, all GPU counts                                       | `r_basis`, `r_gpus` ignored; `params.costBasis` is `participating`                                        |
| Profit estimator keys (retired)                                       | `r_api`, `r_price_t2v`, `r_price_i2v`, `r_price_r2v`, `r_utilization` parsed and ignored                  |
| Deployment labels, legend-row highlight, detail tab, pinned point     | Presentation only                                                                                         |
| Chart/Table, sort, search, legend table, Log Scale, High Contrast     | Presentation of overview cells. `i_log` and `i_hc` are page settings.                                     |
| Table actions                                                         | Compare picks `v_clip`. View telemetry uses `v_point` (API `view=detail` with `r_point`).                 |
| Line Labels, Framework Line Label (Advanced)                          | Presentation; `i_linelabel`, `i_frameworklabel` page state                                                |
| Clip transport, full screen, audio, Difference, prompts, theme, Share | Presentation of published media. Frame count and fps allow seeking before metadata loads.                 |
| Clip subject, baseline (any listed deployment), Swap                  | Presentation; `v_clip`, `v_vs` (point key; old hardware keys resolve), `v_swap`                           |
| Readout, speed and cost headline, limits, scaling efficiency          | Presentation of cell fields using `speedVs`, `compareLower` and `comparePoints`.                          |
| Failed-request list                                                   | Presentation; the side's published artifact                                                               |
| Responsive layout, opening pair, prompt strip, point clip             | Presentation of the same overview cells and published media.                                              |
| Number format, readout lines, compact legend, phone label default     | Presentation; rounding of cell values                                                                     |
| How we score quality, Show me, See what changes                       | Presentation; published media reads                                                                       |
| Cohort help, prompt/source and hash disclosures, media link           | Presentation; History and published media reads                                                           |
| Scaling view: speedup and efficiency per added GPU                    | `view=scaling`; `scalingView` in `scaling.ts`, shared with the page                                       |
| Engine comparison (API only)                                          | `view=engines` uses `enginesView` in `engine-rows.ts`.                                                    |
| Deployment detail repeatability                                       | `view=repeatability`; `repeatability.ts` over every published History page                                |
| Deployment detail time split                                          | `view=detail` with `r_point`; `timeSplit` (`time-split.ts`) from the point's artifact                     |
| Deployment detail peak memory                                         | `view=detail`; `peakMemoryMb` beside `cardMemoryGb`                                                       |
| Deployment detail Configuration tab                                   | `view=detail`; `settings`, `gpuLayout`, `launchArgv` (`settings.ts`)                                      |
| Reproduce sheet (detail button, chart point action)                   | `view=detail`; `reproduce` (`reproduce.ts`)                                                               |
| Deployment detail power trace                                         | `view=detail`; `powerTrace`, `[]` when power is invalid                                                   |

- "Ignored" keys are still accepted, so old links and API calls keep working.
- `format=csv` is overview-only; the other views return 400 with it.
- Parity tests live in `packages/app/src/app/api/v1/views/video/route.test.ts`.
- Video results controls, disclosures and the media link record `video_results_*` events. Shared `InfoHelp` keeps `selector_option_help_opened`.

## 中文说明

`VideoDashboard` 渲染受功能开关控制的 `/vgx` 和 `/zh/vgx`；所有文案都在组件内的 `STRINGS` 中。存储、发布和网页转码版本见 [video-history.md](./video-history.md)；质量评分的论证见 [videogenx-quality-guide.md](./videogenx-quality-guide.md)。

### 选择与证据

#### 读取路径

- 一次读取五页 History（`pages=5`，更多页返回 400），再补上每个部署更早的最新来源，一起交给 `videoPoints` → `resultProjection`（见 [Read path](./video-history.md#read-path)）。
- `videoPoints` 只保留已批准的条目，因此未批准的来源不会成为正式测量单元，只能作为指定运行叠加显示。
- 浏览器只保留这一次读取，URL 变化时重新推导；后续页面只用于可重复性。
- `GET /api/v1/views/video` 使用相同的投影并返回 `coverage`。默认的 `view=overview` 返回图表、表格和详情所用的测量单元。`view=scaling`、`view=repeatability` 和 `view=detail`（需带 `r_point`）与页面共用计算逻辑。API 还支持 `view=engines`。只有 `view=repeatability` 会读取后续页面。
- 任何 URL 都不能发布、写入存储或启动 GPU 任务。

#### 准入与最新测量单元

- `qualifies` 要求完整运行、并发 1、恰好 20 条计划视频、至少 10 条有效视频、已记录的工作负载 key，且硬件属于 `RESULTS_HARDWARE`。
- 身份包含模型版本、生成参数、prompt、seed 和测量语义，任一项不同的测量单元都不会互相比较。
- MI355X 在首次匹配运行之前就会列出；其他硬件只有在有合格数据时才出现。
- 缺失的元数据不会用 runtime SHA 或硬件名称补齐。
- `latest`（`results.ts`）先按工作负载分组，再由 `latestVideoCells` 为每个硬件、部署和并发数保留最新的测量单元。
  - 部署 = runtime（引擎、声明的优化项、精度）加 GPU 数量、TP 和 Ulysses。
  - 未记录服务端布局的测量单元，与 runtime、GPU 数量和并发数相同的更新测量单元无法区分，因此会被后者取代。如果选中的是更早的那次运行，仍会显示它。

#### 工作负载

- 页首列出模型、分辨率、实际视频时长和所选精度。点击“编辑”可展开“基准测试配置”，选择模型、工作负载和精度。点击“完成”可收起配置。“全部部署”会滚动到图表或表格并将焦点移到该区域，保留当前选择和 URL。
- 工作负载由菜单摘要（模型、分辨率、视频时长、帧率、步数、模式）确定；摘要无法区分的身份是同一工作负载的不同版本。
- 当前查看的运行决定版本，因此两个版本不会出现在同一张图表、同一条芯片配置历史或同一组对比视频中。
- 任一版本的数据点 ID 都会选中该工作负载。随后由 `r_date` 和 `r_run` 选择运行，默认是最新运行，也就是最新版本。
- 默认工作负载是已批准测量单元中覆盖硬件最多的一个；没有匹配的已批准测量单元时，由指定运行的测量单元决定。
- 选择工作负载会重置运行、日期、数据点、芯片配置、引擎和筛选条件，因为它们属于原来的工作负载。

#### 结果 URL 参数

地址栏中的各项选择与网站其他页面同名；API 仍使用 `r_` 参数名。

| 选择项                  | 地址栏                                                                                                              | API                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 模型、运行日期、运行    | `g_model`、`g_rundate`、`g_runid`                                                                                   | `r_model`、`r_date`、`r_run`      |
| 工作负载、X 轴指标      | `i_vwork`、`i_vx`（PowerX 的视频参数）                                                                              | `r_workload`、`r_x`               |
| 精度、引擎、仅最优      | `i_prec`、`i_fw`、`i_optimal`                                                                                       | `r_prec`、`r_engine`、`r_optimal` |
| Y 轴指标                | `i_metric`，带 `y_` 前缀（`y_videosPerGpuHour`）                                                                    | `r_y`，不带前缀                   |
| 硬件                    | `i_active`，列出显示的硬件                                                                                          | `r_hidden`，列出隐藏的硬件        |
| 芯片配置、日期范围      | `i_gpus`、`i_dstart`、`i_dend`                                                                                      | `r_configs`、`r_from`、`r_to`     |
| 仅 VideoGenX 使用的设置 | `v_resolution`、`v_duration`、`v_mode`、`v_steps`、`v_lossy`、`v_deadline`、`v_tier`、`v_rates`、`v_kwh`、`v_point` | 同名的 `r_` 参数                  |

- `i_vwork`：模型 slug（如 `minimax-h3`，指向该模型覆盖最好的已批准工作负载）或来源数据点 ID。
- `g_model`、`v_resolution`、`v_duration`、`v_mode`、`v_steps` 仍会筛选工作负载和测量单元，但没有控件写入它们。
- `i_active` 从 `RESULTS_HARDWARE` 中列出显示的硬件，因此之后加入该列表的硬件在保存了选择的链接中默认隐藏。
- 旧链接中的 `r_` 参数仍可读取，页面会在地址栏中换成新参数名。接受但忽略：`r_gpus` 和 `r_basis`（始终显示全部 GPU 数量；成本按参与计算的 GPU 估算）、`r_compare`，以及利润估算器的 `r_api`、`r_price_t2v`、`r_price_i2v`、`r_price_r2v`、`r_utilization`。
- 以下参数只属于页面状态，overview 请求不会携带：`v_view`、`v_prompt`、`v_clip`、`v_vs`、`v_swap`、`i_log`、`i_hc`、`i_linelabel`、`i_frameworklabel`（见[对比区 URL 参数](#对比区-url-参数)）。
- `resultsSearch` 在写入 URL 和生成 API/CSV 链接时去掉默认值；`resultsSearch(state, 'api')` 写出 API 参数名。
- /vgx 的查询参数不会读入其他标签页共享的 URL 状态（`url-state.ts`），进入 /vgx 的标签页链接也不带 `g_model`，因此模型不会在 /vgx 与 LLM 标签页之间互相带入。
- 分享复制的是地址栏中的 `g_`、`i_` 和 `v_` 参数（`shareParamScopes`），而不是 `resultsSearch`。

#### 指定运行

- `?unofficialrun=<id>` 只读取该运行。UI 匹配参数名时不区分大小写；API 接受 `unofficialrun` 或 `unofficialruns`，但不能同时传入。
- 不在 History 读取范围内的运行改为实时读取（`format=live`）：未批准，没有 `publishedAt`，也没有媒体。
  - 它只取每个原生 `h3-results` 配置的最新一次尝试，按字节区间只读取 JSON 文档和 `SHA256SUMS`。
  - 读取结果用 `SHA256SUMS` 和 manifest 身份校验（`video-live-run.ts`）。
  - 它的视频在空白画面上显示 PSNR 或未评分原因，横幅注明该运行尚未发布。
- 选中期间，它只出现在 `overlayCells` 中（即使已批准），并且只与自己的工作负载版本比较。
  - 它被排除在 `cells` 和 `workloadMix` 之外（`resultProjection` 按 `runId` 过滤掉它），`overlayCells` 保留所有匹配的 GPU 数量。
- 它的测量单元与正式测量单元一样，必须通过 `qualifies` 和工作负载筛选。
- 没有 `r_workload` 且默认工作负载中没有它的测量单元时，页面会为每个运行切换一次，打开它覆盖最好的工作负载并写入 `r_workload`。API 仍使用默认工作负载。
- 移除指定运行时，若没有已批准的测量单元属于该 `r_workload`，就清除它，因此不会把未批准的来源提升为正式结果。
- 实时读取失败时显示读取失败提示和“重试”；API 返回来源的状态码。

#### API 响应

- 默认返回 JSON；`format=csv` 导出 `cells` 和 `overlayCells`，包含身份、批准状态和两种 GPU 成本口径。
- 两种格式都是 `private, no-store`；缺失值在 CSV 中为空单元格。
- API 中的每个 `workloadKey`（测量单元、`chipConfigs`、顶层）都是该工作负载在 `options.workloads` 中的短 key。/vgx 内部保留 canonical key，因为测量单元元数据和视频配对要读取它。
- `options.workloads` 每个工作负载一项，取当前查看的版本（所选工作负载取所选版本，其余取最新版本），canonical `identity` 只给出一次。
- `workloadMix` 包含其他工作负载的最新版本，每个工作负载一个样本组，不会跨分辨率、时长或模式求平均。
- CSV 的 `duration_s` 是计划请求时长；`video_seconds_per_s` 是每墙钟秒生成的、经校验的有效解码视频秒数。
- `client_min_s`/`client_max_s`（JSON 中为 `deliveryMin`/`deliveryMax`）是最快和最慢的有效视频用时；不导出尾部分位数。

#### 按时限选择部署

- **每条视频最长等待时间**从发出请求算到对应视频下载完成。设为 60 秒时，只有 20 条实测视频各自的交付耗时都不超过 60 秒的部署才达标。这个筛选条件不影响视频的播放时长。
- **按时限选**（`VideoDeploymentFinder.tsx`）和概览 JSON 共用 `deadlineChoices`。比较范围是所选工作负载下筛选后的 `cells`，包括图表未绘制的引擎。只纳入已获批准、通过校验、并发数为 1、20 条视频均有有效客户端交付耗时且未使用已知有损优化的部署。PSNR 不参与排序。
- `measured` 是这些部署的数量。`quickestMax` 是各部署最慢交付耗时中的最小值（秒），没有符合条件的部署时为 null。`byTime` 列出最慢一条视频也在 `r_deadline`（默认 120 秒）内交付的部署键 `runId:pointId`，按客户端交付耗时中位数升序排列，同值时按键排序。今后的交付耗时可能更长。
- `participating` 和 `allocated` 分别按参与计算和已分配的 GPU 核算单条视频成本，将按时交付且成本已知、为正的部署按成本升序排列。仅计电费时，`allocated` 为空。切换计费口径只影响弹窗，图表始终按参与计算的 GPU 计价，URL 不记录此选项。
- 点击对比按钮，卷帘视图会对比耗时中位数最短和成本最低的部署。若两者相同或所有达标部署都缺少报价，则与 Diffusers 参考视频对比。也可以选择其他达标部署，与最快的部署对比。开始对比时，非默认时限写入 `v_deadline`，配对写入 `v_clip` 和 `v_vs`。即使在桌面端选择参考视频，也会写入 `v_vs=reference`，确保手机端打开链接时对照不变。直接关闭弹窗不会保存试填的时限。价格修改立即在全页生效。

### 精度

- 精度取自封存的 `aggregate.json`；早期测量单元按 BF16 处理。
- `r_prec` 只保存读者的明确选择。默认是 BF16 加上指定运行的精度，因此 FP8 指定运行仍会叠加显示。
- 默认值来自 AgentX 共用的 `resolveEffectivePrecisions`，修改它也会影响 /vgx。
- 精度会筛选测量单元、运行、芯片配置和工作负载构成，但不改变所选工作负载。
- BF16 以外的精度会并入 runtime key（`vllm-omni@fp8`），因此 FP8 不会取代 BF16。BF16 的 key 不带后缀，旧的芯片配置链接仍能解析。
- 有损测量单元只与相同精度的无损对照配对（`losslessTwin`），因此 FP8 有损曲线不会与 BF16 测量单元比较。
- FP8 是一个精度档位，不是有损优化：“最优”在每种精度内分别评选，因此 FP8 不会决定 BF16 的胜出者。
- 每张 GPU 在每个运行通道只显示一个引擎：BF16 胜出者的引擎，否则取第一个已显示精度的引擎。其他精度绘制该引擎的最佳曲线，没有则不画。
- `leadCell` 优先选择 BF16 测量单元，无论 FP8 有多快。
- FP8 代表部署不计入参考 PSNR 范围，也不参与“播放示例”（见[质量评分方法](#质量评分方法)）。
- API：`params.precisions` 是解析后的显示列表，`options.precisions` 是该工作负载可用的精度，`metadata.precision` 是每个测量单元的精度；CSV 有 `precision` 列。

### 图表

#### 图表控件

- 模型名称和 logo 取自 `models.ts`；未收录的模型显示其 Hugging Face ID。
- `results-chart.ts` 为每个 X 和 Y 指标登记标签、单位和优劣方向。
- `r_y` 可取 `usdPerClip`（默认）、`usdPerVideoSecond`、`videoSecondsPerDollar`、`videosPerGpuHour` 或 `kjPerClip`；其他值按 `usdPerClip` 打开。
- 引擎选择器（`r_engine`）可选“最优”（默认）或单个引擎。数据中有两个引擎或已设置 `r_engine` 时才显示，因此链接总能切回“最优”。
- 对比历史趋势：芯片配置（`r_configs`，最多 4 个）和可选的 `r_from` / `r_to` 日期范围。
  - 图表按时间顺序绘制每个所选配置的每次运行，外加指定运行中匹配的部署；不做支配筛选。
  - 视频和成本说明仍按所选运行显示。
- 运行信息（`r_date`、`r_run`）：每个正式部署显示其在所选运行或之前的最新运行。
- CSV 导出就是页面 `r_*` 状态对应的 overview API `format=csv`，因此 CSV 与 API 共用同一套选择。
- API 按所选的 `r_deadline` 返回各测量单元的 `deadlineAttainment` 和 `deadlineGoodput`。

#### X 轴指标

- `r_x` 可取 `p50`（默认）或 `gpus`；其他值（包括旧的 `p90`）按 `p50` 打开。
- 20 条视频不足以计算尾部分位数，因此没有 P90 或 P95。
- `gpus` 以对数刻度绘制参与计算的 GPU 数，刻度落在实测的数量上。数据点标签隐藏，因为它们写的就是 GPU 数。
- 坐标轴沿用推理散点图的刻度逻辑：十个刻度，x 轴用 `formatNumber`，线性 y 轴用 `compactAxisTickFormat`，对数 y 轴用 `logTickFormat`；两者对小于 1 的刻度保留三位有效数字，因此不足一美分的电费刻度不会合并。
- `gpus` 设置 `rankOn: 'p50'`，因为 GPU 数描述的是部署本身，前沿和“最优”因此与中位数视图一致。
- 未记录 GPU 数的测量单元在 `gpus` 轴上既不绘制也不参与排名，因此不会先支配同组部署、随后又消失。
- 芯片配置历史固定了每个部署的 GPU 数，因此只提供并绘制 `p50`（`plottedXMetric`），`r_x=gpus` 仍留在 URL 中。

#### 系列与有损曲线

- 每种硬件、runtime 和运行通道各为一个系列，各自计算 Pareto 前沿，因此“仅最优”不会让一个 runtime 遮住另一个。
- 默认每种硬件在每种已显示精度下只绘制一条无损系列，即 `frontierArea` 最大的一条。指定运行单独评选。
- 每张 GPU 一个引擎：“最优”、引擎选择器、有损曲线和“对比”一行都只保留一个。芯片配置中某张 GPU 已选一个引擎后，其他引擎在该 GPU 上不可选（`oneEnginePerGpu`）。
- `optimizations.ts` 把未登记的优化项按有损处理，因此未经审核的优化不会参与“最优”评选。
- 有损系列从不参与排名，也不会作为硬件的代表出现在卡片、视频或对比中。
- `r_lossy=1` 为该 GPU 所画引擎加入虚线有损曲线，每条都附带其无损对照，仅作对比，不作为该硬件的代表曲线。
- `losslessTwin` 要求运行、硬件、引擎、精度、工作负载、GPU 数量和服务端布局一致。
  - 优先选相同并发数，其次选有损测量单元也声明了其优化项的对照。
- “查看画面变化”（`seeChangesPair`，`quality-method.ts`）以卷帘视图播放有损测量单元及其无损对照，然后像“在上方对比”一样把对比区滚入视野。
  - 指定运行的有损测量单元优先，因此叠加运行只在本运行内配对；其次按 `SUBJECT_ORDER`（B200 在前）和各硬件的有损代表部署。
  - 只有两个测量单元都可能有视频时才显示。
- 生产数据目前没有有损测量单元，因此有损说明和“查看画面变化”只在 fixture 上验证过。

#### 数据点与选择

- 只有已存储的测量单元（有 `publishedAt`）可能有视频。实时读取的指定运行数据点画成空心，点击只固定其详情。
- 已存储但没有视频的测量单元仍会播放，结果是对比区的空状态。
- 悬停卡片使用推理散点图的 `scatterHoverCard`：GPU（框架）、精度与并发、两项读数和部署行。视频专属的行是视频样本说明，以及点击对视频的作用，位于共享的固定提示之上。
- 指针在数据点上停留 250 ms，会发起与点击相同的视频读取，为悬停卡片取得封面。
  - 移到其他数据点会中止这次读取，它也不计入对比区的加载状态。
  - 没有封面或读取失败时收起预留的位置；点击会重新读取。
- 鼠标点击会播放该部署（`v_clip`），不会滚动页面；轻点只固定其详情（见[触屏与手机](#触屏与手机)）。
- 点击固定面板中的“在上方对比”后，要等对比区的所有读取完成，才滚动到对比区并聚焦，因为读取结果到达会让对比区位移。
- 标记、空心点、圆环和标签组成自定义图层，从 ref 读取选择并通过 `D3ChartHandle` 重绘。
- 选择不得进入图表的数据、图层、悬停提示（tooltip）或坐标轴：配置一变就会重建图表，并关闭固定的详情面板。
- 数据点用 300 ms 平滑移动到新数据（`prefers-reduced-motion` 下直接跳转）。自定义图层每帧重绘，因此标记和系列标签始终贴着数据点。
- 读者第一次选择视频之前，除播放中和基线外，每个可播放的数据点都会闪动圆环；`prefers-reduced-motion` 下保持静止。
  - 圆环位于数据点内部，重绘不会让它重新开始；PNG 导出不包含它。
- 标记按推理图表的顺序放置：先放视频徽标（`badgeBox`），再放系列标签（`renderLineLabels`），最后放数据点标签（`placePointLabels`）。
  - 徽标选用其数据点周围第一个不遮挡其他徽标、带圆环的数据点（`RING_REACH`）或曲线的位置：依次为上方、下方、侧边、偏向一侧，再向外一行。所有位置都有遮挡时，选遮挡最少的位置。
  - 系列标签和数据点标签避开每个数据点标记（`MARK_REACH`，带圆环的数据点为 `RING_REACH`，包括自身数据点的圆环）和徽标；数据点标签依次尝试上方、下方和更远的位置，没有空位时隐藏。
- 绘图区窄于 480 px 时，焦点系列以外的叠加曲线不画系列标签，因此手机画面不会被非官方标签覆盖。
  - 芯片配置历史以外的正式无损曲线标签缩短为硬件名称；显示两种精度或该精度不是 BF16 时再附上精度（`namedPrecision`）。
- “高级”中提供推理图表的“曲线标签”和“曲线框架标签”开关：前者隐藏全部系列标签，后者像窄绘图区一样去掉无损曲线标签中的引擎名。
- 图表标记、图例、系列标签，以及对比区、“对比”一行和读数区的色点都从 `useThemeColors` 取 `colorFor`，因此同一硬件在各处颜色一致。
- 图例沿用推理 `ScatterGraph` 的图例：只列出 Y 轴指标能绘制的硬件，按 `getModelSortIndex` 排序，标签为 `getDisplayLabel` 的“GPU (Engine)”。
  - 点击某个已显示的 GPU 会只保留它（`computeToggle`），点击最后一个已显示的 GPU 恢复全部，× 隐藏单个 GPU；隐藏的行保留并取消勾选。
  - 当前成本档位没有报价的 GPU 不列入图例；图表下方的价格表将其列为 n/a。
  - 与推理图表一样，所有列出的 GPU 都显示时“重置筛选”禁用（隐藏未列出的硬件不计入），点击后清除全部隐藏项。
- Y 轴指标因缺少报价或 GPU 功率测量而无法绘制的数据点会写进图表说明（`resultsUnplotted`，共享的 `UnplottedNote`），按原因分组并列出每个 GPU 的数量，与推理的 `UnplottedPowerNote` 一致。有报价或功率、但因其他原因（例如没有吞吐量）缺失的数据点不计入。

#### 视图与加载

- 首次读取样本组时显示 `ChartCardSkeleton`；图上已有数据点时重新加载，卡片以 `motion-stale` 变暗。
- “图表”“表格”和“扩展性”共用当前选择，切换视图不改变 URL。
- 图表以外的视图在首次使用时于 transition 中加载，因此加载期间卡片保留上一个视图。
- 两种变暗都延迟一个短暂间隔（`--motion-dur-fast`）才开始，因此即时完成的重新读取或切换不会闪烁。
- 可见芯片有可比较的部署时才显示“扩展性”。指定运行（`?unofficialrun=<id>`）单独成线，标为“非官方”。
- “表格”只列出图上已绘制的部署，按耗时中位数从低到高排列。前三列依次是 GPU 型号 × 参与计算的数量、单条视频耗时中位数及最短和最长耗时（秒）、单条视频的估算成本（美元）。表格上方注明价格口径和 GPU 计数口径。横向滚动可查看其余指标和“查看遥测”按钮，GPU 列始终固定在左侧。
- 可见且已发布的部署提供“对比视频”，与图表中的“在上方对比”一样，会选中该部署（`v_clip`）并跳转到对比区。图例表格也提供这一操作，选中后会关闭弹窗。已隐藏的 GPU 只保留查看遥测的入口。已发布表示可以查询视频，仍可能缺少可播放的文件。
- 图表标题放在图表说明中，因此导出的 PNG 也会带上标题。
- “如何解读这些结果”列出尚未采集的测量。不得上线占位图表、示意数值或未经校准的评级。

### 部署详情

#### 导航

- `r_point` 打开一个部署，叠加运行的部署也可以。
- 打开时推入一条在 `history.state` 中做了标记的历史记录，因此刷新或前进后，页内返回仍会弹出该条目。
- 两种返回都会恢复概览的滚动位置。
- 概览在 React `Activity` 下保持挂载，因此查看详情期间视频媒体和图表状态不会丢失。
- 未知、已筛除或已隐藏的 `r_point` 回到概览并从 URL 中移除，之后不会再打开。

#### 证据标注

- 详情有四个标签页：遥测、配置（`VideoDeploymentConfig.tsx`、`settings.ts`）、有效性和来源。有效性标签页链接到视频对比区的逐条视频 PSNR。
- 配置中未传入的启动参数显示为“启动时未设置（使用引擎默认值）”，缺失的字段显示为“本次运行未记录”。
- 技术有效性不代表质量验收或发布资格。
- 原生 harness 的中位数不会改称客户端延迟。
- 功率校验失败时功率和能耗为空。GPU 板卡能耗不包括主机、机箱和机房设施。

#### 产物读取

- History 不含功率时间序列、启动记录、峰值显存和耗时拆分（见 [History snapshot](./video-history.md#history-snapshot)）。详情页打开时从产物读取它们（`use-published-cell.ts`）。
- 读取使用 `format=published`；指定运行返回 204 时改用 `format=live` 重试。其他非 OK 状态显示“无法加载”提示。
- 只有 History 标记功率有效、且没有记录为 0 个采样点时（旧版 History 没有该计数），功率图才显示 `Skeleton`。否则面板显示“未记录”。
- VideoGenX 的逐卡功率图无需解锁 PowerX 即可查看。当前浏览器已解锁 PowerX 时，图下方会显示链接，按该部署的模型、工作负载、精度和 `i_vpoint` 打开 [PowerX 功率时序图](./powerx-permanent-view.md#video-scenario-i_seqvideo-clip)。如果 VideoGenX 未绘制该 GPU 上该引擎的曲线，PowerX 会选中首个部署。
- 切换部署时，上一次读取的功率图、耗时拆分、峰值显存和配置保留在屏幕上，并以 `motion-stale` 变暗，直到新的读取完成。`Skeleton` 只在首次读取时出现。

#### 复现

- 详情页的“复现”按钮和图表数据点的“复现”操作会打开与推理页相同的复现面板（`ReproduceSheet.tsx`），包含命令、配置和运行环境三个标签页，内容由 `videoReproduce`（`reproduce.ts`）根据该数据点的产物生成。详情页复用自己已读取的产物；图表数据点在面板打开时才读取，指定运行同样支持实时读取。
- 命令标签页展示 `gpu-job.json` 记录的服务端环境变量导出和启动命令，每个参数一行并做 shell 转义。较早的产物退回到 spec 中的 argv，不含环境变量；两者都没有时，标签页引导到“配置”。客户端没有单独的命令：InferenceX 视频客户端按 `plan.json` 运行。
- 配置标签页展示 `spec.json`、`plan.json` 和 `configuration.json`。运行环境列出镜像、引擎、Runtime 版本、模型与模型版本、GPU、集群、Slurm 资源分配、启动器、客户端环境与构建、InferenceX commit、工作流和工作流运行，产物中没有的值显示为“未记录”。
- 面板顶部链接到工作流运行和提交指南（`video-generation/SUBMITTING.md`）。

### 同步视频对比

#### 读取与配对

- `VideoResultsClips` 对每个产物只用 `format=published` 读取一次并缓存，因此切换回来不会再次读取。
- `204` 表示没有已发布视频；对指定运行会改用 `format=live` 重试，该格式不含媒体。
- 其他失败显示“重试加载视频”，只重新读取失败的一侧。
- 每一侧的读取必须解析到唯一的 manifest 来源（否则 `publishedResultsSide` 抛错），因此视频不会混用来源。
- 只有生成配置、prompt、seed 和 take（第几次重复）都相同的视频才会配对（`resultsClipGroups`）。缺少已记录模型、版本或生成参数的一侧不参与配对。
- 参考是视频质量记录中唯一明确指定的参考；硬件型号或步数不会决定参考。
- 缺少媒体不会隐藏数值证据。该侧会说明原因：没有匹配的视频、运行未发布、没有封存的参考配对，或没有无损对照。
- 无法播放的视频提供“重试”。

#### 对比对象与基线

- 对比对象（`stageSubject`）按顺序取第一个符合条件的：
  - `v_clip` 指向且符合当前筛选条件的数据点；
  - 指定运行中可见的数据点，无论是否有媒体；
  - B200 的起始部署，否则取名单中第一个有可播放视频的硬件。
- 起始部署（`stageOpenings`）是代表部署非排队前沿上 p50 处于下中位的数据点，因此对比区从曲线中段开始。
- 服务端连同各代表部署一起预取起始部署的视频，因此首次渲染不会重新读取对比区的部署。
- 优先的一侧仍在加载时会先占住位置，因此对比区不会跳变。
- 在读数区，“部署配置”选择对比对象（`v_clip`），“对照配置”选择基线（`stageOptions`、`v_vs`）。默认基线在左侧。
- 两个菜单都列出每条有效视频的耗时中位数和估算成本。点击任一菜单下的引擎与布局信息即可查看该部署的遥测数据。查看详情时暂停播放，返回同一组视频时保留当前画面和分隔线位置。Diffusers 下方的链接打开“数据来源与原始视频”。
- 基线选项：封存的 Diffusers 参考、有损对象的无损对照，以及每个已绘制的数据点和各硬件的起始部署。
  - 在“按时限选”中选定的部署只要仍符合筛选条件，即使其引擎未绘制在图表中，也可在对比区两侧选用。
  - 对象所在的硬件也在其中，因此 B200 的 4 张 GPU 可以与它的 2 张 GPU 对比。
- 默认配对（`defaultPairing`），此时不写入 `v_vs`：
  - 有损对象：其无损对照；
  - 指定运行的对象：同一 GPU 上部署相同的正式测量单元，没有时取该 GPU 的起始部署（`officialCounterpart`）；
  - 其余对象：参考。
- 对象在所有 prompt 下都没有封存的参考时，以 `phonePairing` 打开，不写入 `v_vs`；参考仍可选择。
- 读者选定的部署基线在更换对象后保持不变（`nextPairing`），因此“基线”标记也不移动。
  - 参考、无损对照和默认配对会重置；读者随后把基线选为对象时也会重置。
- 指定运行的一侧使用 `overlayRunColor`，并标注“非官方运行”。
- 与同一 GPU 的正式测量单元对比时，读数区把那一侧称为“<GPU> 官方运行”，因此不会出现“B200 对比 B200”。
- 出于同样原因，同一 GPU 的两个部署按身份区分（“B200 · 2 GPU”）。

#### 对比区 URL 参数

- `clip-stage.ts` 负责以下参数，它的写入只替换这些参数：
  - `v_prompt`：用例 ID，第二次及之后的重复加 `~take`；
  - `v_view`：卷帘视图时省略；
  - `v_clip`：对比对象的 `resultsPointKey`；
  - `v_vs` 和 `v_swap`（开启时为 `1`）；
  - 图表的 `i_log` 和 `i_hc`，以及 `i_linelabel` 和 `i_frameworklabel`（关闭时为 `0`）。
- `v_vs` 取 `reference`、`twin` 或某个 `resultsPointKey`；旧链接中的硬件 key 解析为该硬件的起始部署（`pairingValue`）。
- 仪表板的 `commit` 改写结果参数时会保留这些参数。
- 未知的 prompt 显示第一条。`v_clip` 不存在或被筛除时播放默认对象。两者都仍留在 URL 中。
- 对象不提供的 `v_vs` 显示其默认配对。

#### 切换与加载

- 切换到尚未读取的一组时，对比区和读数区保留上一组并以 `motion-stale` 变暗，直到读取完成。
- 保留期间，图表上的“播放中”“基线”标记和“对比”一行立即跟随新选择，只有对比区和读数区等待。
- 切换到已读取的一组时，上一组不变暗地保留到新封面就绪。这段等待最长 800 ms（`FRAME_WAIT_MS`），因此切换时不会黑屏。
- 因等待读取而变暗的画面在这些封面就绪期间保持变暗，因此不会在被替换前一刻先变亮。
- 样本组和对比对象的首次读取完成前，对比区和读数区显示加载占位。
- 切换 prompt、对比对象或基线会暂停两侧并回到开头；视图、分界线锁定和音源保持不变。

#### 媒体

- 所有视图都播放 `previewUrl`。没有网页转码版本或转码版本加载失败时，回退到封存的 `url`（见 [Web playback renditions](./video-history.md#web-playback-renditions)）。
- PSNR 和视频文件链接始终使用原始视频。
- 预览视频经过压缩，可能影响“差异”视图显示的像素差异。
- 对比区视频默认不预加载（`preload="none"`）。播放或拖动进度条时才开始加载。
- 首次播放在点击手势内设置 `preload="auto"`，并对每个视频调用 `play()`。
  - 还没有数据的视频保持播放，因为 iOS 不会为已暂停的视频加载数据。
  - 已有数据的视频播放后立即暂停，因此之后开始播放不再需要手势。
- 封面盖在每个视频上，直到每一侧都画出一帧（`use-first-frame.ts`），因为 WebKit 在 `play()` 之后不再绘制 `poster`。
- prompt 卡片显示参考的封面，否则显示对比对象的封面，再没有则显示写有用例 ID 和 seed 的文字卡片。
- 只有另一个已加载的重复与它的 prompt 和 seed 相同时，才显示“第 N 次”（`take N`）。
- 卡片封面延迟加载。只有鼠标悬停或键盘聚焦时，才请求封面视频的静音转码版本并循环播放。
  - 触摸只会选择 prompt。
  - `prefers-reduced-motion` 下保持静止封面。

#### 同步播放

- 所有播放规则都在 `clip-sync.ts` 的 `stepClipGroup` 中；`useClipGroup` 只采集视频快照并执行返回的动作，叠加运行的视频也一样。
- `loading` 等每个视频都达到 `readyState >= 3` 后一起开始，不等完整下载，因此慢速网络会在播放中途看到 `buffering`。
- 等待期间控制条显示“加载中 N%”或“缓冲中 N%”，即最慢视频已缓冲部分占共享时长的比例。
- 主视频是有声视频，否则是第一个不缺数据的视频。
- 跟随视频偏差超过 40 ms 时，把 `playbackRate` 微调 10%，直到偏差回到 10 ms 以内。
- 播放中不对任何视频 seek。某个视频落后超过 250 ms 时，其他视频暂停并进入 `buffering`，直到差距回到 40 ms 以内。
  - 落后的视频缺少数据时立即开始等待，否则在上次开始 2 s 后才等待。
  - 等待中相差超过 1 s 的视频会 seek 到主视频的时间点。
- 播放中拖动进度条，以及循环播放（默认开启）到达共享结尾时，所有视频一起 seek 并经过 `loading` 重新开始，因此不会有一侧单独循环。
  - 拖动时，滑块、时间和帧号随输入实时更新。每个视频在 seek 期间只保留最新的目标时间，收到 `seeked` 后再跳转。
  - 浏览器支持 `fastSeek` 时，拖动中的预览使用该方法。松手时只记录一次拖动事件，并让两段视频精确定位到最终时间。如果视频已在精确跳转到该时间，就沿用这次跳转。两段视频都就绪后，最后一个 `seeked` 事件即可恢复播放。
- 关闭循环播放时，整组停在共享的可播放时长，即最短视频的时长。
- 播放时，时间显示、进度条和缓冲比例最多每 100 ms 刷新一次（`use-clip-group.ts` 中的 `DISPLAY_INTERVAL_MS`）。播放进度直接更新控件，正常播放时拖动分隔线不会使对比区重新渲染。同步逻辑仍每帧执行。
- 页面隐藏时暂停，但保留尚未开始的 `loading` 或 `buffering`。页面重新可见时恢复，因此下载中途切换标签页不会取消播放。
- 默认静音。点击一侧的扬声器只播放这一侧的声音，参考视频也可以；再次点击恢复静音。
- 音源被隐藏或播放失败时恢复静音；切换 prompt 时保留音源。
- `muted` 由 `useClipGroup` 的 layout effect 负责，因此 `<Activity>` 重新显示时会重新应用。

#### 对比区控件

- 画面下方有播放或暂停按钮、进度条、已播放时间和总时长（秒），以及“互换两侧”和“检查”。如果能按帧数和帧率算出时长，首次播放前即可拖动进度条。两段视频开始加载但保持暂停，读到元数据后跳转到最后选定的时间。跳转和逐帧定位都以较短视频的可播放时长为限。
- 宽度达到 1024 px 且浏览器启用全屏 API 时，可将对比画面和播放控件一起放大。再次点击全屏按钮或按 Esc 即可退出。全屏不改变 URL 或配对。
- 四种视图，记录在 `v_view` 中：卷帘（默认，省略）、`side`（并排）、`toggle`（切换）、`diff`（差异）。
- 使用鼠标时，卷帘分界线默认锁定。点击画面即可让分界线跟随指针。使用触屏时，可在画面上横向滑动，也可拖动分界线所在的 44 px 宽区域。在该区域外纵向滑动仍可滚动页面。
  - `useWipe` 移动分界线和遮罩时不会触发视频组件重新渲染。分界线的位置和锁定状态仅保存在对比区内，不改变 URL 或 API 响应。
  - 在拖动条以外开始横向滑动后，对比区可以临时禁止页面滚动。即使浏览器发出 `pointercancel`，分界线也会继续跟随同一根手指。起手过快、处于嵌套滚动区或页面已缩放时，会继续在手指每次移动时阻止滚动。松手或取消触摸后即可恢复滚动。
- 快捷键只作用于获得焦点的对比区，不监听整个页面。对比区内按钮上的空格键和回车键仍触发按钮本身。
  - 空格键播放或暂停；切换视图中按住空格键可临时查看另一侧。
  - `T` 在切换视图中换到另一侧。
  - `←`/`→` 逐帧移动；焦点在卷帘分界线按钮上时改为移动分界线。
  - `Esc` 恢复缩放和分界线锁定。
- “互换两侧”会同步交换画面、选择框和两列指标的位置。摘要中的对比对象和基线保持不变。
  - `v_swap=1` 让分享链接保留互换状态。
- 音频和“检查”（逐帧、播放速度、缩放、循环播放）是对比区的本地状态，不改变任何 URL 参数、媒体、指标或 API 响应。
  - “检查”的设置在切换 prompt 和对比对象时保留。
- 逐帧会暂停整组，并把每一侧 seek 到某一帧的中点，因此对时间取整的浏览器也会显示该帧。
  - 它需要 `plan.generation.fps`，并把 `frame_count` 限制在可播放时长以内。
- 播放速度（0.25×、0.5×、1×）是基准 `playbackRate`；微调、拖动进度条和重新加载后都回到该速度，而不是 1×。
- 缩放（1×、2×、4×）对两侧和差异画布施加同一个变换，因此平移时两侧始终对齐。
- “差异”视图显示两侧的 RGB 差异 ×4，与配对类型无关，只在两侧时间相差不超过 0.12 s 时显示。
  - 任一侧没有可播放媒体时显示“两侧都需要有视频”。
  - 帧尺寸不一致或跨域像素读取被阻止时，直接显示不可用。
  - 像素读取依赖两点：Blob 媒体返回 `access-control-allow-origin: *`，每个视频都设置 `crossOrigin="anonymous"`。去掉任一项，“差异”视图就会失效。
  - 它只是预览，不是封存的 PSNR 结果。

#### 读数区

- 摘要显示对比对象的生成耗时中位数（秒）及按参与计算的 GPU 估算的每条有效视频成本（美元），同时列出相对基线的差异。以 MiniMax H3 运行 `46727428714` 为例，4 张 B200 的耗时中位数为 37.1 秒，4 张 A100 为 208 秒。按未取整的中位数计算，B200 的**加速比为 5.61×**。按自有 GPU 单价估算（B200 和 A100 分别为每张每小时 1.73 美元和 0.78 美元），每条视频成本分别为 0.071 和 0.180 美元，B200 **低 61%**。
- Diffusers 只提供参考画面，没有部署性能数据。此时摘要显示对比对象自身的耗时中位数和估算成本。只有两个部署都有成本估算时，摘要才比较成本。
- “每条有效视频”列出部署的耗时中位数、GPU 板卡平均能耗（kJ）和估算成本。记录的 GPU 分配数量与参与数量不同时，另列“按分配 GPU”估算的成本。若按这一口径计费后成本高低发生逆转，摘要会显示两种口径的百分比差异。仅计电费时，只计入实测板卡，不显示分配成本行。条形长度仅用于同一行内的比较。
- 成本和能耗的说明给出百分比差异，较大值达到较小值的 2 倍时还显示倍数（`compareLower`）。成本说明还列出每视频秒成本和按分配 GPU 估算的成本。
- “当前 prompt”列出出片时间和相对封存参考视频的 PSNR。这两项不参与加速比计算，也不用于跨 GPU 的质量排名。
- 配对评分代表相对无损对照的 PSNR、SSIM 和 LPIPS，目前还没有评分器计算。与参考的配对只有 PSNR。
- 显示横线表示不会有数值（没有无损对照、缺少 p50）。其他缺口显示“尚未测量”，不用占位数字代替。
- `populationLine` 列出有效、失败和未开始的请求数、已记录的失败类别，以及并发数。两侧样本均完整且数量、并发数一致时合并显示，有差异时分别列出。
- 每个显示的一侧中，没有产出有效视频的测量请求逐条列出用例、seed、记录的结果和耗时。
- 基线是部署时，如果两侧来自不同运行，`comparePoints` 会注明运行日期。缺少精度或服务端布局记录、功率测量无效时也会提示。
- 速度说明列出两侧的耗时中位数。按总耗时计算的加速比与按中位数计算的结果相差超过 5% 时，两者都会显示。如果 GPU 数量不同，但工作负载、硬件、引擎、已记录的精度、优化项和并发数一致，还会显示扩展效率，即基线与对比对象每条有效视频的 GPU 秒数之比。每条有效视频的 GPU 秒数 = 墙钟秒数 × 参与计算的 GPU 数 ÷ 有效视频数。
- 两个工作负载之间不计算任何比值。
- “数据来源与原始视频”列出两侧的运行、产物、runtime 和媒体来源，并注明是否在播放转码版本。
  - 对参考视频，另列更新次数和 sigma 点数、Diffusers 版本以及视频文件链接。

### 质量

#### 逐条视频 PSNR

- PSNR 来自可信的 Video Quality 产物，而不是候选 ZIP。信任与绑定规则见 [Per-clip reference quality](./video-history.md#per-clip-reference-quality)。
  - 每个参考描述文件有自己的 `<family>-<run>-<attempt>` 产物。`quality-family.ts` 按封存 manifest 中的 `workload_plan.plan_id` 选择，Wan2.2 再按 GPU 代际选择：
    - `h3-native-engine-release-v2`（H3 `release-v1`）在所有 GPU 上读取 `h3-quality`；
    - `h3-shared-release-v2`（H3 `release-v2`）在所有 GPU 上读取 `h3-v2-release-v2-quality`；
    - `wan22-t2v-a14b-release-v1`（Wan2.2 480p）在 H100 和 H200 上读取 `wan22-hopper-quality`；
    - `wan22-t2v-a14b-720p-shared-release-v1`（Wan2.2 720p）在 H100 和 H200 上读取 `wan22-v2-hopper-quality`，在 B200 和 B300 上读取 `wan22-v2-blackwell-quality`。
  - 其他计划或硬件不读取任何产物，其视频不显示 PSNR。
  - Wan2.2 参考视频由官方 Diffusers pipeline 在同一代 GPU 上、使用与引擎相同的 CUDA generator 噪声生成；参考说明会注明该 GPU 代际。
- 计划中的 `model_id`、`model_revision`、`generation` 和 `fairness` 必须与描述文件一致。参考是描述文件中 prompt、seed 和用例配置都相同的用例。
- 按计划字段和用例逐项匹配，而不是按计划哈希，因此修改其他用例不会让视频失去配对。两侧的 `plan_sha256` 都保留作溯源。
- 跳过的视频在 PSNR 位置显示 `invalid_candidate`、`checksum_mismatch`、`no_reference` 或 `settings_mismatch`。评分器无法读取的产物，其所有视频都显示 `unreadable`。
- 未知原因只让该视频不带标注，不会丢弃所有配对。
- 对未存储的指定运行，overview JSON 与 UI 一样，从 `/api/video-runs` 实时读取 PSNR（`format=live`）。
- PSNR 覆盖完整视频流中每一帧解码后的 RGB24 画面，不缩放、不裁剪，也不搜索最佳偏移。
- `identical` 和 `incompatible` 配对的值为 `psnrDb: null`。没有配对的视频为 `quality: null`。
- 每个配对都是 `unjudged`，且 `releaseQualified: false`：PSNR 没有阈值，不得用它做门槛。
- JSON 使用与 UI 相同的所选产物和匹配函数，因此两者不会不一致。修改时两边一起改。
- JSON 在 `clipQuality` 中返回每一组，其 `status` 按读取成功的所选侧数量取 `ready`、`partial` 或 `unavailable`。
- CSV 没有 PSNR 列。

#### 质量评分方法

`QualityMethod.tsx` 是读数区下方的折叠面板。论证见[质量指南](./videogenx-quality-guide.md#argument)。

- 成对 SSIM/LPIPS 的示意图标注“计划中”，因为还没有评分器计算。`MethodDiagram` 与指南共用，只需改一处。
- `referencePsnrRange` 只统计可见的无损 BF16 代表部署（`referenceExact`）的有限 PSNR，因为 FP8 的差距包含量化误差。
- 至少一条视频计入之前范围为空，提示框只显示原因。只有一条视频或分数相同时显示单个值；范围从不硬编码。
- “播放示例”（`showMeTarget`）以卷帘视图播放一个可见代表部署及其 Diffusers 参考。
  - 先尝试指定运行的代表部署，再按 `SUBJECT_ORDER`（B200 在前），跳过有损、FP8 和没有参考的代表部署。
  - 没有目标时隐藏该按钮。
- “播放示例”和“查看画面变化”（见[系列与有损曲线](#系列与有损曲线)）都通过 `showOnStage` 播放。
- 原因说明 `PIXELS_DIFFER` 与读数区共用。
- 完整方法说明链接 `videoQualityGuidePath(locale)`：`/vgx/quality`，从 `/zh` 进入时为 `/zh/vgx/quality`。
- 事件：`video_results_quality_method_opened`、`video_results_quality_show_me`、`video_results_quality_methodology_clicked` 和 `video_results_lossy_see_changes`。

### 成本

#### 公式

- 每 GPU 小时视频数 = 有效视频数 × 3600 ÷（墙钟秒数 × 参与计算的 GPU 数）。
- 每条视频成本 = GPU 数 × $/GPU 小时 ÷ 每小时视频数。每视频秒成本用每小时成本除以 `videoSecondsPerHour`。
- 每 1 美元视频秒数（`videoSecondsPerDollar`）= 1 ÷ 每视频秒成本；该成本为空时也为空。
- 电费（`r_tier=e`）= 每条视频焦耳数 ÷ 3.6e6 × `r_kwh`，只计参与计算的板卡。
- $/GPU 小时只来自共享硬件登记表上的 `costPerGpuHour`（`hardware.ts`），不要另建价格表。
- 成本层级（`r_tier`）：`h` 自有、`r` 租用、`u` 自定义价格（`r_rates`，`hardware:rate` 对），缺失时回退到自有价格。
- 这些是建模成本，不是测量值或账单。

#### 规则

- 图表、读数区和“按时限选”弹窗共用价格选择器和可编辑价格表。页面参数为 `v_tier`、`v_rates` 和 `v_kwh`，API 和 CSV 链接使用相应的 `r_tier`、`r_rates` 和 `r_kwh`。编辑或重置价格会更新同一套结果。
- 图表使用参与计算的板卡；对比区和部署详情同时显示两种口径。
- 缺少分配数量时保持为空，不用参与数量代替。分配数量小于参与数量时成本为空。
- 墙钟时间包含失败请求，因此由有效视频承担其成本。读数区的每条视频 GPU 秒数使用同一口径。
- `videoSecondsPerHour` 统计每墙钟小时的有效解码视频秒数，不含 warmup。
- 任一有效请求缺少输出时长，或旧 History 投影没有该字段时，每视频秒指标为空。每条视频成本保留；不用请求时长代替。
- 请求时长只是筛选元数据。5 s 的请求在 24 fps 下可能解码为 124 帧（5.17 s），标签显示实际交付的时长。

### 触屏与手机

触屏手势由 `useIsCoarsePointer` 判断。手机布局使用 `MOBILE_VIEWPORT_QUERY`（767 px）。

- 宽度达到 1024 px 时，读数区与播放器并排。手机上先显示播放器、对比摘要和部署选择器，再显示可横向滚动的 prompt 缩略图。
- 竖屏且宽度小于 640 px 时，进度条位于其他控件上方，与播放器等宽。横屏时进度条和控件保持在同一行。手指一移动，滑块就跟随。在支持 `pointerrawupdate` 的浏览器中，使用鼠标或手指都可以更早开始跳转。键盘仍按浏览器原生方式操作。
- 没有 `v_vs` 且默认配对为参考时，手机以 `phonePairing` 打开：另一种 GPU 上工作负载、引擎和 GPU 数量相同的部署中最慢的一个。
- 服务端根据 User-Agent 判断是否为手机，因此首次绘制就显示这一组。手机在视频加载后把它写入 `v_vs`。
- 轻点会把数据点固定到共享的 `ChartPointDetails` 面板中，面板位于图例位置（手机上在图表下方），与推理图表相同。轻点不改变对比区；面板先显示该数据点的视频（`VideoPointClip`，位于面板可滚动详情顶部的 `media` 位置，宽度较窄，手机上视频和说明文字都能完整显示），其中的“在上方对比”会把该点放到对比区并关闭面板。
- 较小的控件有 44 px 的点按区域（`results.module.css`）。
- 手机默认关闭部署标签、使用紧凑图例并折叠“如何解读这些结果”；较宽的表格在截断边缘渐隐（`use-scroll-fade.tsx`）。
- `format.ts` 在所有宽度下（不只是手机）把延迟和能耗写成约三位有效数字。美元保留足够的位数，不会显示 $0。API 和 CSV 保留全部位数。

### 流式输出与服务端预填

- 两种语言路由先流式输出一个 `inert` 页面骨架，再输出服务端预填的仪表板。骨架设为 inert，因为重新挂载会丢弃在其中做的修改。
- 预填数据会取代浏览器自己的 History 读取，因此服务端只预填完整的读取结果。
- 没有视频存储，或带有 `X-VideoGenX-Incomplete: 1` 时，服务端不预填，由浏览器读取 History。
- 服务端读取使用共享的标签缓存（见 [Publication and discovery](./video-history.md#publication-and-discovery)），因此只有发布后的首次读取需要等待存储。
- hydration 复用成功和 204 的读取结果。失败的读取保留客户端重试。
- 后续到达的媒体来源不会先清空仍然匹配的视频。
- 派生封面只有绑定到其转码回执时才加载（见 [Web playback renditions](./video-history.md#web-playback-renditions)）。
- 预填不改变任何 API 选择项、默认值、计算或正式／非官方来源归属。

### 控件覆盖

AGENTS.md 要求每个视图和控件都有只读 API 覆盖。管理和发布 handler、私有产物和凭据不在此列。

| 控件                                                       | 只读 API 覆盖                                                                                             |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 模型、工作负载、分辨率、时长、模式、步数、引擎、日期、运行 | `r_model`、`r_workload`、`r_resolution`、`r_duration`、`r_mode`、`r_steps`、`r_engine`、`r_date`、`r_run` |
| 对比历史趋势的芯片配置、日期范围                           | `r_configs`（最多 4 个）、`r_from`、`r_to`                                                                |
| 硬件显示、指定运行（已存储或实时读取）                     | `r_hidden`、`unofficialrun`；单独的 `overlayCells` 保留批准状态                                           |
| 展开基准测试配置、跳转至全部部署                           | 仅展示。选择器沿用工作负载与精度参数。                                                                    |
| 图表、读数区和“按时限选”弹窗中的价格档位和单价             | 同一套 `resultProjection` 使用 `r_tier`、`r_rates`、`r_kwh`。                                             |
| 选部署、交付时限和计费口径                                 | `r_deadline` 和概览 JSON 的 `deadlineChoices`。同时返回两种成本口径的排序。                               |
| X 与 Y 指标、仅最优、打开的部署                            | `r_x`、`r_y`、`r_optimal`、`r_point`；每个测量单元都带有全部坐标轴数值                                    |
| 引擎对比、有损优化                                         | `r_lossy`；`r_compare` 被忽略；测量单元带有 `metadata.optimizations`                                      |
| 精度                                                       | `r_prec`；`params.precisions`、`options.precisions`、`metadata.precision`                                 |
| 固定 GPU 口径、全部 GPU 数量                               | `r_basis`、`r_gpus` 被忽略；`params.costBasis` 为 `participating`                                         |
| 利润估算器参数（已停用）                                   | `r_api`、`r_price_t2v`、`r_price_i2v`、`r_price_r2v`、`r_utilization` 接受但忽略                          |
| 部署标签、图例行高亮、详情标签页、固定的数据点             | 仅展示                                                                                                    |
| 图表与表格、排序与搜索、图例表格、对数缩放、高对比度       | 展示 overview 返回的测量单元。`i_log`、`i_hc` 为页面状态。                                                |
| 表格行操作                                                 | “对比视频”使用 `v_clip`。“查看遥测”使用 `v_point`，对应 API 的 `view=detail` 和 `r_point`。               |
| 曲线标签、曲线框架标签（高级）                             | 展示；`i_linelabel`、`i_frameworklabel` 为页面状态                                                        |
| 播放控件、全屏、音频、差异视图、prompt、主题、分享         | 展示已发布媒体。帧数和帧率已知时，加载媒体元数据前即可拖动进度条。                                        |
| 对比对象、基线（任一列出的部署）、互换两侧                 | 展示；`v_clip`、`v_vs`（数据点 key；旧硬件 key 可解析）、`v_swap`                                         |
| 读数区、速度与成本摘要、对比限制、扩展效率                 | 使用 `speedVs`、`compareLower` 和 `comparePoints` 展示测量单元字段。                                      |
| 失败请求列表                                               | 展示；该侧已发布的产物                                                                                    |
| 响应式布局、起始配对、prompt 缩略图、数据点视频            | 展示同一组 overview 测量单元和已发布媒体。                                                                |
| 数字格式、读数区说明行、紧凑图例、手机标签默认值           | 展示；测量单元数值的取整                                                                                  |
| 质量评分方法、播放示例、查看画面变化                       | 展示；已发布媒体读取                                                                                      |
| 样本组说明、prompt/来源与哈希说明、视频文件链接            | 展示；History 和已发布媒体读取                                                                            |
| 扩展性视图：每增加 GPU 的加速比与效率                      | `view=scaling`；与页面共用 `scaling.ts` 中的 `scalingView`                                                |
| 引擎对比（仅 API）                                         | `view=engines` 使用 `engine-rows.ts` 中的 `enginesView`。                                                 |
| 部署详情的可重复性                                         | `view=repeatability`；`repeatability.ts` 基于全部已发布 History 页面计算                                  |
| 部署详情的耗时拆分                                         | `view=detail`（需带 `r_point`）；从该数据点的产物读取 `timeSplit`（`time-split.ts`）                      |
| 部署详情的峰值显存                                         | `view=detail`；`peakMemoryMb` 及 `cardMemoryGb`                                                           |
| 部署详情的配置标签页                                       | `view=detail`；`settings`、`gpuLayout`、`launchArgv`（`settings.ts`）                                     |
| 复现面板（详情按钮、图表数据点操作）                       | `view=detail`；`reproduce`（`reproduce.ts`）                                                              |
| 部署详情的功率时间序列                                     | `view=detail`；`powerTrace`，功率无效时为 `[]`                                                            |

- “被忽略”的参数仍会被接受，因此旧链接和 API 调用继续可用。
- `format=csv` 只适用于 overview；其他视图传入时返回 400。
- 一致性测试位于 `packages/app/src/app/api/v1/views/video/route.test.ts`。
- 视频结果的控件、说明展开和视频文件链接都会记录 `video_results_*` 事件。共享的 `InfoHelp` 保留 `selector_option_help_opened` 事件。
