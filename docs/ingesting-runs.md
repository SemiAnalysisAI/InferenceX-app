# Manual Run Ingest

## Before ingesting

- CI ingests `SemiAnalysisAI/InferenceX` sweeps itself; ingest by hand only approved runs that need it.
- Run from a fresh `origin/main` worktree (`git worktree add --detach /tmp/ifx-app-ingest origin/main`, copy `.env`, `CYPRESS_INSTALL_BINARY=0 bun install --frozen-lockfile`) with the Bun version in the root `packageManager`. A stale checkout lacks newer model and GPU mappings and skips their rows.
- Supply database credentials through your approved channel. Never commit `.env` or paste tokens or database URLs into issues, PRs or logs.
- The ingest writes to `DATABASE_WRITE_URL`. Print only its host (`new URL(value).host`), and identify the database by its data: the public database already holds the newest CI-ingested InferenceX runs, so compare `select max(github_run_id), max(date) from workflow_runs` with the latest run on the public dashboard.
- Writing to the public database needs explicit publication approval for the run and its artifacts, including server logs and trace payloads. Never ingest confidential or NDA data into it; a successful ingest is not publication clearance.
- `bun run admin:db:check-migrations` must pass. If a listed file's schema is already in the database, record it with `insert into schema_migrations (filename) values ('<file>')`; otherwise review the files and run `bun run admin:db:migrate` once the target is confirmed.
- Inspect the run and its artifacts with `gh api`. Read framework and model from artifact names, confirm the model prefix and hardware are registered (`UNMAPPED_ENTITIES_OUTPUT=<path>` reports skipped rows), confirm artifacts have not expired, and size the `multinode_server_logs_*` artifacts.

## Ingest

- `GITHUB_TOKEN` must read the source repository, and the artifact helpers also call `gh`. An exported token overrides your stored `gh` login, so check access with the run metadata command using the credentials you intend to use. To use the stored login without printing it (not under shell tracing): `T="$(env -u GITHUB_TOKEN -u GH_TOKEN gh auth token)" && export GITHUB_TOKEN="$T" GH_TOKEN="$T"; unset T`.
- In another organization, a 404 means the token cannot see the repository; a 403 naming an enterprise policy, such as a classic-token lifetime limit, means that token type is blocked, and the stored `gh` login usually passes.
- Small server logs: from `packages/db`, `bun --env-file=../../.env src/ingest-ci-run.ts --download "https://github.com/$REPO/actions/runs/$RUN"`. It attaches server logs to points and deletes its temporary directory, so download artifacts separately if you want to compare against them later.
- Large server logs: download everything else into a directory you keep, stop if any download fails, then ingest in CI mode. Selection is the latest artifact per logical name and does not check retry success. Trace replay and server metrics survive only when the `agentic_*` artifacts hold the AIPerf profile and metrics exports, including `server_metrics_export.json`; inspect them first and verify the stored metrics afterwards.

```bash
cd /tmp/ifx-app-ingest/packages/db
DEST="$(mktemp -d "/tmp/ifx-ingest-$RUN.XXXXXX")"
bun -e '
import { dedupeArtifactsByLogicalName, downloadArtifact, listRunArtifacts } from "./src/lib/github-artifacts";
const [repo, runId, dest] = process.argv.slice(1);
for (const a of dedupeArtifactsByLogicalName(listRunArtifacts(repo, runId)).values()) {
  if (a.name.startsWith("server_logs_") || a.name.startsWith("multinode_server_logs_")) continue;
  console.log(a.name);
  await downloadArtifact(a, dest);
}' "$REPO" "$RUN" "$DEST" &&
ATTEMPT="$(gh api "repos/$REPO/actions/runs/$RUN" --jq '.run_attempt')" &&
INGEST_RUN_ID="$RUN" INGEST_RUN_ATTEMPT="$ATTEMPT" INGEST_ARTIFACTS_PATH="$DEST" INGEST_REPO="$REPO" \
  bun --env-file=../../.env src/ingest-ci-run.ts
```

## Reading the summary and after

- `failed run (0 successful)`: a selected artifact had no successful requests. Confirm the expected successful points were stored; the line alone does not prove a good retry was selected.
- `Auto-captured unexpected metrics`: numeric fields outside `METRIC_KEYS`, still stored in `metrics`. Add a key to `METRIC_KEYS` when it should become a first-class metric.
- `missing sibling artifact` above zero: some agentic points lack trace replay, so check the `agentic_*` downloads. Zero does not prove every server-metrics export is present.
- `Changelog: N written`: every ingest writes at least one entry, from the run's `changelog-metadata` artifact or else a fallback named after the run with no `config_keys`, which the changelog popover hides. Set keys or text with a `CHANGELOG_BACKFILLS` entry in `packages/db/src/etl/run-overrides.ts`, never by hand.
- From `packages/db`, preview overrides with `bun --env-file=../../.env src/apply-overrides.ts --run-id "$RUN" --allow-unregistered-run`, review, then rerun with `--yes`.
- Writes are live at commit, but cached responses persist until invalidated. Public dashboard: `gh workflow run cache-refresh.yml --repo SemiAnalysisAI/InferenceX-app --ref main`; if its `Invalidate cache` step succeeded, a cancelled warm-up needs nothing. Another deployment: `bun run admin:cache:invalidate "<deployment-url>"` with its `INVALIDATE_SECRET`. Never dispatch the public workflow for an unrelated database or deployment.
- Verify against the source artifacts in the database you wrote: per point, concurrency, per-GPU throughput, mean TTFT and attached server metrics, then output throughput, E2EL and TPOT. Agentic ITL and interactivity can differ from legacy artifact fields because ingest uses full-response metrics, so assume no fixed tolerance. Then check the run's points in the dashboard's AgentX view.
- Remove only the download directory and worktree you created, including the copied `.env`.

## Previews and data behavior

- `?unofficialrun=<run-id>` looks in `SemiAnalysisAI/InferenceX`, then each repository in `INFERENCEX_SOURCE_REPOS`, with the deployment's `GITHUB_TOKEN`; an unlisted or unreadable repository returns 404. The route is unauthenticated, so never list a confidential repository on the public deployment.
- To preview locally, stop any dev server (Next runs one per directory) and pass settings on the command line instead of editing `.env`: from `packages/app`, `INFERENCEX_SOURCE_REPOS="$REPO" GITHUB_TOKEN="$(gh auth token)" bun --env-file=../../.env next dev --turbopack`. Official curves still need `DATABASE_READONLY_URL`. Unregistered models and GPUs preview under raw identities but are skipped by ingest ([Adding Entities](./adding-entities.md)).
- A run is dated by its `created_at`, not by a later attempt.
- Re-ingest upserts; it is not a reset and need not replace already-linked trace payloads.
- A newer run does not delete an older run's points; [Data Pipeline](./data-pipeline.md) defines latest-view selection. Removing data goes through the run-override registry.
