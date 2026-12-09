# OperatorX

## Compact comparison reads

- Rolling out a new projection or timeline table: run `bun run admin:db:migrate:operatorx -- --yes`; grant SELECT on the new table to the `DATABASE_OPERATORX_READONLY_URL` role when owner default privileges do not cover it; preview, then run `bun run admin:db:backfill:operatorx-comparisons -- --all --yes`; deploy; purge `/api/v1/invalidate?scope=operatorx`; warm the GEMM and MoE comparisons.
- GitHub delivers `repository_dispatch` only to workflows on the default branch. Backfill or re-ingest a run by starting `Ingest OperatorX Results` manually with its run ID.
- Deployments that share one Blob store need distinct cache namespaces or `BLOB_CACHE_PREFIX` values, or they read each other's merged comparisons.
- `BLOB_CACHE_PREFIX` with `BLOB_READ_WRITE_TOKEN` turns on the shared merged-comparison cache. The run-list query still runs on every request, so measure the gain in the deployment's own region.
- `packages/app/scripts/benchmark-operatorx.ts` reproduces the read benchmark (`--help` lists its inputs). Captured normalized inputs leave out raw SQL and normalization cost, so never report its result as an end-to-end production speedup.

## Reading results

- With Shared cases only off, each accelerator's median covers its own cases and quantization formats, so the bars describe each accelerator and are not matched-shape speedups.
- FP8 cases measured only with fp32 block scales and only with ue8m0 block scales never overlap, so an empty shared set can be correct.
- `natural` MoE routing keeps the uniform-random expert estimate, so a few low-token sharded `natural` cases sit up to 7 % above the roof. That is expected, not a bytes bug.
- Ascend 950PR queued NPU timing uses different graph, launch-shield, cache and throttle policies from the GPU runs, so combined plots do not imply one protocol.
- Never replace measured latencies with synthetic values during manual verification.

## Not yet enforced

- Bump `OPERATORX_COMPARISON_VERSION` or `TIMELINE_VERSION` whenever the persisted projection or timeline derivation changes; nothing catches a missed bump.
- Every OperatorX URL key maps to a views or compare API parameter or is listed as presentation-only, and scatter keys never collide with the compare API's `roofline*` selectors.
- OperatorX's Ascend 950PR bandwidth reference (`packages/db/src/operatorx/hardware.ts`) and uBenchX's Huawei MBU peak (`components/ubenchx/ubenchx-data.ts`) are separate literals that must stay equal.
