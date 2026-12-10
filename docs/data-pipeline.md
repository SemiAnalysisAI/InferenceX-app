# Data Pipeline

## Identity, corrections and limits

- Results measured outside our CI (OpenAI's Jalapeño points, CoreWeave's July Vera Rubin NVL72 curve) exist only in the database, as `workflow_runs` rows with fixed `github_run_id` -1 to -3. No artifact can rebuild them. Each snapshot has its own row so the benchmark natural key cannot fold one snapshot's points into another's; a new snapshot takes the next unused negative id.
- The newest normal run of a curve replaces it whole, including which variants are absent. An AgentX curve is model, hardware, framework, precision and workload. Workflow conclusion is not a completeness signal. Ship a delta as an append-only run (changelog entries all `append-only: true`) whose shared lines keep their image and whose benchmark-affecting code changes touch only the new points.
- Correct data only through the registries in `packages/db/src/etl/run-overrides.ts`, never one-off production SQL. Ingest replays them, so a re-ingest cannot restore a purged or corrected point. For a run in `RUN_FRAMEWORK_OVERRIDES`, selectors name the served framework.
- GPU counts and topology are part of config identity. A mapper fix changes only future ingests. Stored rows need an audited reconciliation, because a blind re-ingest leaves the wrong config beside the corrected one.
- On a fixed-sequence multinode row InferenceX replaces the declared role GPU counts with the power manifest's placement only when the point binds to its own completed window. A point without one keeps the declared counts, so one job's points split across configs when the declaration differs from the placement. The replaced rows carry `topology_env_mismatch_warning` in `power_audit.warnings`, which does not withhold power.
- postgres.js stores JSON text bound to a jsonb parameter as a jsonb string. Pass the object (`jsonbParam`, `sql.json`) or cast `${json}::text::jsonb`. Neon HTTP hides the bug.
- Chunked and sliced storage exists because of hard limits: 1 GB per Postgres value, 268,435,455 bytes per JSONB array, 64 MiB per Neon HTTP response, 4 bytes per character in Postgres regex.
- Request-serving reads parse a timeline of up to 16 MiB of JSON in one piece (`REQUEST_TIMELINE_IN_MEMORY_JSON_BYTES`) and stream larger ones. The ceiling is below ingest's 128 MiB on purpose, because these reads run in request-serving functions.
- The agentic point detail loads only aggregates and chart data by default; the request timeline and one endpoint's full server-metric arrays load when their own view opens. The split is a scale invariant, not only a transport optimization: one point can hold more than 150,000 requests, so a full document in the default view multiplies JSON parsing, React Query memory and cache transfer.
- Server-log search lowercases through a table generated on the database (`packages/db/src/queries/server-log-pg-lower.ts`) that mirrors PostgreSQL 17 `lower()` under the builtin `C.UTF-8` locale, because JavaScript's `toLowerCase` differs. Regenerate it when the PostgreSQL major version or the locale changes.
- TRT-LLM disaggregated decode workers re-report prompts received from prefill (TensorRT-LLM #19743), so aggregate prompt and hit-rate metrics come from prefill endpoints. Never infer worker roles from ports or metric names.
- ATOM KV capacity is `atom:kv_cache_blocks_total × block_size × DCP`. Never sum worker `pool_blocks` or multiply by TP.
- Never group or sum server-metric series on an exact `start_ns`. Sums go on the shared canonical grid anchored at t=0; per-instant grouping drew 1/N of the cluster total and emptied the hit-rate chart.
- The AgentX producer writes disaggregated throughput per total chip. The app rescales it on read, but raw-SQL readers such as MCP see the per-pool basis only after `admin:db:backfill-agentic-disagg-throughput`.

## Reading the Public Database From a Downstream Deployment

- `admin:db:sync-public` is insert-only, so later public purges, backfills and redactions of already-synced rows never reach the target.
- `admin:db:migrate --yes --downstream` reserves ids from 10^12 so combined responses never collide. A database already filled by the sync must be rebuilt with only its own runs.
- Append-only runs extend curves only within their own database.
- A downstream deployment caches public responses in its own CDN and blob store, so every public purge or redaction needs a purge there too.

## PowerX Telemetry Storage (`gpu_metric_*`, migration 016)

- Receipts prove transport, not coverage. A `matched` receipt does not prove latest-curve visibility, and `no_power_points` never means power was validated.
- A row with `require_power: true` and no valid power is a failed point, because a failed job's AgentX results still upload and a job can pass without measuring power. Ingest, backfill lookups and `?unofficialrun=` overlays leave it out; the run's other points publish, and the previous run's point at that concurrency leaves the latest curve.
- A withheld row still counts as its attempt's copy of the point, so a rerun that loses required power withholds a point an earlier attempt measured.
- A multinode AgentX point with launcher-collected power fails its InferenceX job on invalid power yet carries `require_power: false`, so it still publishes, with power marked invalid.
- Per-GPU statistics cover the whole recording, including startup and warmup, not only the serving window.
- `gpu_metric_samples` is the source of truth, and the sample blob is served while its `ingested_at` equals the series'. Edit samples only through ingest, which restamps `ingested_at`; a manual SQL edit leaves the old blob served.

To repair one run's telemetry:

1. Retain the original artifact bytes, sidecars and receipt, and snapshot the affected rows.
2. `bun run admin:db:backfill-gpu-metrics --run RUN_ID --attempt ATTEMPT --artifact NAME --dry-run`, then rerun with `--receipt /abs/path/power-publication.json --yes`. Add `--force` after a parser fix.
3. GitHub recovery takes only the current attempt. Replay older or expired artifacts from retained bytes through `admin:db:ingest:ci`; never substitute another attempt's artifacts.
4. `bun run admin:cache:invalidate <origin>`, `bun run admin:cache:warmup <origin>`, then `bun packages/db/src/verify-power-publication.ts <receipt> <origin>`.
5. Undo by restoring the snapshot under the same identities. Never delete a shared series to repair one point.

## Operator runbooks

- Migrations: no workflow or deploy applies main-database migrations, so apply them before deploying code that reads them. Run `admin:db:check-migrations`, record any file whose schema already exists with `insert into schema_migrations (filename) values ('<file>')`, then run `admin:db:migrate --yes`. The app and ingest must use the same database.
- To check `latest_benchmark_points`, `benchmark_presence_runs` or `benchmark_curve_run_lines` against a full recompute, compare it before and after its `refresh_*` function inside a transaction you roll back.
- Run `admin:db:compact-server-logs` against the direct endpoint (no `-pooler` in the host); the pooler drops connections at 16 and above. Each connection holds up to about 1 GB while it compacts a large file, so `--concurrency` multiplies memory.
- Log redaction: `admin:db:backfill-log-redaction` is a dry run until `--write`. Then run `admin:cache:invalidate -- <app-url> --immediate`, because log responses carry a one-year `s-maxage`. Neon child branches and point-in-time history keep the raw text. `--url-map` files are the only record of private repositories' run URLs; keep them out of git and CI logs.
- Recompute Agentic Metrics: test on a snapshot branch, then staging with the preview's parser version; production uses its own deployed parser version. After a child-database repair, refresh that preview's `CACHE_NAMESPACE` and `BLOB_CACHE_PREFIX` and redeploy it.

## Not yet enforced

- Bump `CHART_SERIES_VERSION`, `REQUEST_TIMELINE_VERSION`, `REQUEST_CHART_DATA_VERSION`, `STATS_VERSION`, `GPU_STATS_VERSION`, `GPU_SAMPLE_BLOB_FORMAT_VERSION` or `SUMMARY_FORMAT` when its output changes, then run the matching backfill after deploy.
- A write to `chart_series`, `request_timeline_gz` or `aggregate_stats` also writes or clears its summary, chart-data or sketch columns in the same statement.
- `chart_series` is a jsonb object, never a jsonb string.
- A main-database migration is applied before the code that reads it merges.
- Redaction rules and `etl/log-redaction.vectors.json` stay identical to the InferenceX uploader's copy.
