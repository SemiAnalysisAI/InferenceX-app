# Video performance history

## Approval and trust

- A receipt is the only approval. The publication endpoint owns merge provenance, so a fork, another branch or a manual dispatch cannot approve; a manual dispatch only republishes an approved artifact.
- Receipts are immutable, the first writer wins, and reads never recompute them, so a serving-reader change cannot unapprove stored entries. Reading v1 receipts is a permanent compatibility path: never migrate or drop it.
- Quality is trusted from the uploading workflow's identity (`video-quality.yml` on main), not from the scorer revision in `quality.json`.
- Quality usually lands after publication. To attach it in Blob, rerun the Publish H3 media run while its selection is unexpired, or dispatch h3-media with the same `run_id`. Postgres gets it only from a rerun of the original Ingest video results run; the manual dispatch never reaches Postgres.

## Publication and discovery

- Each merge publication is written twice: `h3-media` to Blob and `ingest-video` to the VideoGenX Postgres database, where all selected artifacts commit in one transaction or none do. The site reads Blob unless `VIDEOGENX_SOURCE=database`.
- An artifact already in Postgres under a different approval fails the whole publication; a rerun adds only a missing quality attachment.
- Publications approved before `ingest-video` existed, or that it failed to write, are copied from Blob with `bun run admin:db:backfill:videogenx`: read-only by default, `-- --yes` inserts, and `-- verify [--run RUN]` exits 1 on any difference between Blob and Postgres that a reader could see: the order of rows inside one live publication counts only where two of them hold the same cell. A publication can no longer be copied once its selection artifact or a selected bundle expires.
- `unstable_cache` keys include the compiled callback, so the page render and the HTTP route keep separate entries. The `video` tag purge clears both; purge by hand with `POST /api/v1/invalidate?scope=video`.
- An incomplete History read is never cached and must surface as a retryable failure, not an empty chart.
- After a `VIDEO_HISTORY_PROJECTION` bump, Warm After Deploy backfills the snapshot. Two racing writers can drop a record, which heals at the next publication or backfill.

## Evidence boundaries

- Execution time is `ci.started_at`, never publication time. The benchmark checkout is `git_commit`, which can differ from `ci.head_sha`.
- Postgres `published_at` is the selection artifact's creation time, not the commit time, so publications order as dispatched whichever job commits first. A backfilled row carries the Blob index upload time instead.
- An allocated GPU count needs Slurm `AllocTRES` or the AMD allocation binding; a native `expected_gpu_count` only describes telemetry coverage.
- Latency and throughput span submission to downloaded media; energy spans the generation window on participating boards.
- Renditions and posters are presentation only: metrics, PSNR and the media link read the sealed original.
- Fixture `approved: true` flags are synthetic. Replay never approves, and a reader accepting an old plan does not qualify a new workload.
- No global execution-time sort exists: reads scan index metadata only, never every full index.

## Not yet enforced

- The History cache key (`video:history:vN`, `video-read-cache.ts`) must change with the cached shape; derive it from `VIDEO_HISTORY_PROJECTION` so the source pin forces the bump.
- Changing `RENDITION_ARGS` needs a new `RENDITION_PROFILE`, or existing receipts skip the re-encode.
