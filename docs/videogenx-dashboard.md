# VideoGenX results (/vgx)

## Publication and cost

- Publication approval is not full-sweep or release qualification, nor quality acceptance. Never word stored or approved data as qualified.
- The browser and the URL never publish, write storage or start GPU work. A selected named run stays an overlay in every view, even when approved.
- Costs are modeled TCO, not measurements or API bills. `costPerGpuHour` over the shared hardware registry is the only rate source; add no second rate table.
- Cost and GPU-seconds per clip spread the whole measurement wall time over the valid clips, so time spent on failed requests is charged to them.
- GPU-board energy excludes host, chassis and facility. The electricity tier (`r_tier=e`) prices that energy on participating boards only, because idle allocated boards were not metered.

## Comparisons

- Compare only within one complete canonical workload identity; never average across resolution, duration or mode. Identities that share a menu summary are versions of one workload, and two versions never share a chart, history or clip pair.
- MI355X is listed before its first matched run as a target, not as a claim that the model runs there. Other hardware appears only once it has admitted data.
- Never infer missing metadata from a runtime SHA, hardware name, requested duration or participating GPU count. Unmeasured values read "Not measured yet", never a placeholder.
- 20 clips at concurrency 1 cannot support a tail percentile, so /vgx shows the median and per-clip range, not P90 or P95.
- A cell published before server layouts were recorded looks like a recorded layout at the same GPU count, so a newer cell supersedes it.

## Quality

- Reference PSNR is descriptive: no threshold, no cross-GPU quality score, no release claim. Different engines and parallel layouts give different pixels from one prompt and seed.
- Difference is an amplified browser preview, not a sealed PSNR. A reference comes only from an explicit binding, never from hardware or step count.
- Difference reads pixels only because Blob media sends `access-control-allow-origin: *` and every video sets `crossOrigin="anonymous"`; dropping either breaks it.
- FP8 is a precision tier, not a lossy optimization. Reference PSNR summaries use lossless BF16 leads only, because an FP8 gap also holds quantization.
- The default precision comes from the shared `resolveEffectivePrecisions`, so a change made there for AgentX also moves /vgx.
- Production has no lossy cells yet, so the lossy lines and See what changes are verified on fixtures only; recheck them on the first real lossy run.

## Not yet enforced

- Stage URL keys (`r_view`, `r_prompt`, `r_clip`, `r_vs`, `r_swap`, `r_sheet`, `r_log`, `r_hc`) stay out of `RESULTS_QUERY_PARAMS`, every view of the video API rejects them, and `DASHBOARD_API_COVERAGE.video` records each presentation-only control.
