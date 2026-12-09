# CollectiveX

## Operating the database

- The CollectiveX database is the only copy of the results, so nothing can rebuild a deleted run. Archive before destructive maintenance: `pg_dump --table=cx_runs --table=cx_run_docs "$DATABASE_COLLECTIVEX_WRITE_URL" > cx-archive.sql`.
- Upload from the cluster checkout after `collectivex/run.sh`, one `source_sha` per upload, with `--pr` for every merged PR it publishes.
- Fix one case by uploading its corrected result; retract a run with `--delete-run <run_id>`.
- Routes read the primary so a response cached right after a purge never comes from a lagging replica.

## Data and page

- A contract change is a reader change plus a bump of the `version` in `cases.json` and every EP result. Reader fixes need no re-ingest.
- `known-support.ts` is curated by hand from InferenceX `platform_config.json` and failure investigations; update cell and note when upstream changes.
- swap_blocks rooflines are nominal references, not limits.
- The kv-transfer suite was archived on 2026-11-10; stored kv cases stay in the API, hidden on the page.

## Not yet enforced

- No route uses `getCollectiveXDb` (the replica client in `packages/db/src/connection.ts`); delete it.
