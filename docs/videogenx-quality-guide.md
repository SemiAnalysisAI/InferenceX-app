# VideoGenX quality guide

## Maintenance

- `REFERENCE_PSNR_RUN_ID` is pinned on purpose to show one engine across GPUs; do not move it to the latest run.
- InferenceX `video-generation/README.md#reference-psnr` links to `/vgx/quality`, so keep that path.
- Under `E2E_FIXTURES=1` the pinned run is absent from fixture History, so the guide shows its unavailable box; that is expected.
- The refresh window is the five-minute video read cache, not `revalidate = 3600`, and a failed read stays cached until the next revalidation.
- The `tradeoff` widget's data is invented. When paired runs exist, replace `EXAMPLES` with paired-quality scores and `losslessTwin` latency ratios, and remove the "Illustrative" badge.

## Not yet enforced

- The guide's prose (`content/videogenx/quality.mdx` and its `zh/` sibling) states no measured number; widgets compute every value from published results at render time.
