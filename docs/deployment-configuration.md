# Deployment Configuration

Operational values (benchmark source repositories, target sites, Deployment Protection
bypass) are read from the environment, GitHub repository variables, or secrets. There
are no defaults: a required value that is unset fails the script or workflow step that
needs it, with an error naming the variable.

Site identity stays fixed in code: the canonical `SITE_URL`, the API reference base
URL, About and FAQ repository links, and the H3 video repository.

## Runtime environment

Set these in the app's hosting environment or in the repository root `.env` for
scripts.

| Variable                                              | Required                                                                                            | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INFERENCEX_SOURCE_REPOS`                             | optional                                                                                            | Comma-separated `owner/repo` list searched after `SemiAnalysisAI/InferenceX` for unofficial-run overlays, live GPU metrics, live eval samples, and ETL workflow-run lookups. Entries are trimmed and deduplicated; a malformed entry is an error.                                                                                                                                                                                                                                                                     |
| `VERCEL_PROTECTION_BYPASS_SECRET`                     | optional                                                                                            | Sent as `x-vercel-protection-bypass` by the cache invalidate and warmup scripts, the H3 media warmer, the PowerX publication verifier, and the CollectiveX ingest CLI's cache purge.                                                                                                                                                                                                                                                                                                                                  |
| `INFERENCEX_APP_URL`                                  | `warm-video-results.ts`, and `verify-power-publication.ts` without an origin argument               | Origin for those two scripts. The verifier's origin argument wins when given. The cache scripts keep their localhost default.                                                                                                                                                                                                                                                                                                                                                                                         |
| `INGEST_REPO`                                         | ingest, backfill, and artifact-preparation scripts when no argument or run URL names the repository | Repository for those scripts. `ingest-ci-run`, `ingest-operatorx`, and the backfills take a `[repo]` argument or a full run URL first. CI-mode `ingest-ci-run` and `prepare-ci-artifacts` always require it. `backfill-server-log-files`, `backfill-gpu-metrics` and `backfill-runtime-metadata` first look up a run without `html_url` in the log-redaction URL maps (`~/.inferencex/redacted-run-urls/*.jsonl`).                                                                                                    |
| `DATABASE_READONLY_URL`                               | yes, for the app                                                                                    | Read-only connection for the dashboard API routes. Read-only admin scripts and the MCP server use it too.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `PUBLIC_DATABASE_READONLY_URL`                        | optional, for a downstream deployment                                                               | Read-only connection to the public database. When set, the app shows public results next to its own: list reads combine both databases, and a log, trace, eval sample, or GPU telemetry with an id below 10^12 is read from the public one. See [Showing public results on a downstream deployment](#showing-public-results-on-a-downstream-deployment).                                                                                                                                                              |
| `DATABASE_DRIVER`                                     | optional                                                                                            | `neon` (serverless HTTP) or `postgres` (TCP) for the app's database clients. When unset, hosts ending in `.neon.tech` use `neon` and all others use `postgres`. Admin scripts always use `postgres`.                                                                                                                                                                                                                                                                                                                  |
| `DATABASE_SSL`                                        | optional                                                                                            | `false` disables TLS, and `true` or `require` requires it. When unset, TLS is required except for loopback hosts. Read by the app, the admin scripts, and the MCP server.                                                                                                                                                                                                                                                                                                                                             |
| `CACHE_NAMESPACE`                                     | optional, but give each deployment that shares a cache a distinct value                             | Prefixes the server cache keys and the `db`, `collectivex`, and `operatorx` cache tags, so one deployment never serves or purges another deployment's cached data.                                                                                                                                                                                                                                                                                                                                                    |
| `BLOB_CACHE_PREFIX`, `BLOB_READ_WRITE_TOKEN`          | optional                                                                                            | Vercel Blob storage. The blob response cache and the content-addressed copies that `request-timeline`, `request-chart-data` and `trace-histograms` redirect to run only when both are set. A full invalidation deletes every blob under the prefix except the `content/` subtree, which only an immediate invalidation deletes, so deployments that share a Blob store need distinct prefixes. H3 video storage needs only `BLOB_READ_WRITE_TOKEN`. Both features turn themselves off when their variables are unset. |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | optional                                                                                            | PostHog project key and the host for server-side events. Without the key, analytics is off. The browser always sends to the first-party `/ingest` path, which `next.config.ts` rewrites to `us.i.posthog.com`, so only server-side capture reads the host (default `https://us.i.posthog.com`). Both are inlined at build time (see [Vercel project](#vercel-project)).                                                                                                                                               |
| `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`      | optional, at build time, set together                                                               | Production builds upload source maps to PostHog only when both are set.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GITHUB_TOKEN`                                        | yes, for GitHub-backed features                                                                     | Reads Actions runs and artifacts. Without it, `/api/unofficial-run`, `/api/gpu-metrics` live telemetry, and `/api/v1/eval-samples-live` return 500, and framework release requests go out unauthenticated. The header and footer star count is read through `/api/v1/github-stars`, which uses the token when set.                                                                                                                                                                                                    |
| `INFERENCEX_REQUEST_ANALYTICS`                        | optional                                                                                            | `0` turns off the proxy's server-side count of `inferencex-cli` and skill API requests. Counting runs only on Vercel production and preview deployments with `NEXT_PUBLIC_POSTHOG_KEY` set.                                                                                                                                                                                                                                                                                                                           |
| `NEXT_PUBLIC_ROUTE_VIEW_TRANSITIONS`                  | optional, at build time                                                                             | `1` wraps page content in React `ViewTransition` for route transitions. Any other value leaves it off.                                                                                                                                                                                                                                                                                                                                                                                                                |
| `SERVER_LOG_MAX_FILE_BYTES`                           | optional, ingest and backfill scripts                                                               | Per-file cap on stored server log text (default 128 MiB). See [Data pipeline](./data-pipeline.md).                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `OPERATORX_SOURCE`                                    | optional                                                                                            | `database`, the behavior when unset, reads `DATABASE_OPERATORX_READONLY_URL`. `local` reads `OPERATORX_LOCAL_ARTIFACT_DIR` and works only in development. Any other value makes `/api/v1/operatorx/*` return 503.                                                                                                                                                                                                                                                                                                     |
| `VIDEOGENX_SOURCE`                                    | optional                                                                                            | `database` reads the VideoGenX History and published-artifact views from `DATABASE_VIDEOGENX_READONLY_URL`. Unset, or any other value, reads Vercel Blob, as before the VideoGenX database existed.                                                                                                                                                                                                                                                                                                                   |

`GITHUB_TOKEN` must be able to read Actions runs and artifacts in every listed source
repository. Artifacts from every listed repository are served to any caller through
`/api/unofficial-run`, `/api/gpu-metrics`, and `/api/v1/eval-samples-live`.

The CollectiveX ingest reads no GitHub repository: an operator uploads a local results
directory with `bun run admin:db:ingest:collectivex --dir <path>` (see
[CollectiveX](./collectivex.md)). With `APP_URL` and `VERCEL_INVALIDATE_SECRET` set in the
environment, the CLI also purges the `collectivex` cache tag after a write.

### Feature variables

The production block of `.env.example` lists the core connection, cache, and analytics
variables. The deployed app also reads the variables below. Each one backs a single
feature, which fails as described when the variable is unset.

| Variable                           | Read by                                            | When unset                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVALIDATE_SECRET`                | `POST /api/v1/invalidate`                          | Requests return 500 with `INVALIDATE_SECRET is not set`, except requests to the shared `staging` preview that carry `x-vercel-protection-bypass`. When it is set, a missing or wrong bearer token returns 401. Set it to the value of the `VERCEL_INVALIDATE_SECRET` GitHub secret.                                                                                                                                                                                                                                              |
| `FEEDBACK_SECRET`                  | `POST /api/v1/feedback`                            | Submissions return 500 with code `E_CRYPTO`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `DATABASE_WRITE_URL`               | `POST /api/v1/feedback`                            | Submissions return 500 with code `E_CRYPTO`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `DATABASE_COLLECTIVEX_WRITE_URL`   | `/api/v1/collectivex/*`                            | The routes read through this primary connection, so they return errors.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DATABASE_OPERATORX_READONLY_URL`  | `/api/v1/operatorx/*`                              | The routes return 503 with `The OperatorX database is not configured`.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `DATABASE_VIDEOGENX_READONLY_URL`  | `/api/video-runs` with `VIDEOGENX_SOURCE=database` | History and published-artifact reads return 502.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DATABASE_PROXYTRACE_READONLY_URL` | `/api/v1/agentic-workload-explorer/*`              | The routes return 500.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `NEWS_SLACK_WEBHOOK_URLS`          | `POST /api/v1/news/notify`                         | No Slack messages are sent: the route returns 200 without checking anything else, so the deploy step passes. Set it to one or more Slack incoming webhook URLs separated by commas or whitespace. After each production promotion, `Warm After Deploy` posts every `/news` entry a webhook has not received yet. A webhook seen for the first time is seeded with the current entries without posting. Delivery state lives in Vercel Blob under `news-slack/v1/`, so `BLOB_READ_WRITE_TOKEN` is required when webhooks are set. |

`DATABASE_COLLECTIVEX_READONLY_URL` is not read by the app routes. Every CollectiveX
route reads through `DATABASE_COLLECTIVEX_WRITE_URL`.

A copy of this repository should replace the owner in `.github/CODEOWNERS` with its own.

### Showing public results on a downstream deployment

A copy of this repository can show public results next to its own without copying any data:

1. Create the deployment's database and, with `DATABASE_WRITE_URL` pointing at it, run
   `bun run admin:db:migrate --yes --downstream` before the first ingest.
2. Set `PUBLIC_DATABASE_READONLY_URL` in the Vercel project to a read-only connection to the
   public database. `DATABASE_READONLY_URL` stays the deployment's own database.
3. Add the same value as the `PUBLIC_DATABASE_READONLY_URL` GitHub secret. `Cache Refresh`
   then refreshes the site hourly so new public results appear.
4. Do not run `Sync Runs From Public Database`.
5. To publish runs to the public site, create a `public-promotion` environment with required
   reviewers holding `PUBLIC_DATABASE_WRITE_URL` and `PUBLIC_VERCEL_INVALIDATE_SECRET`, then
   run `Promote Runs To Public Database`. A promoted run moves to the public database and the
   site keeps showing it from there.

If step 1 was skipped, every page fails with an error that names the command to run.
Behavior and limits are in [Data pipeline](./data-pipeline.md#reading-the-public-database-from-a-downstream-deployment).

### Vercel project

The Vercel project's Root Directory is `packages/app`. Vercel reads `vercel.json` only
from the Root Directory, so the project configuration lives in `packages/app/vercel.json`,
and the repository root `.vercelignore` assumes that layout. It defines no cron jobs.

`next.config.ts` sets the caching headers for files in `public/` (`/images`, `/brand`,
`/logos`, `/decorative`, `/whitepaper`, favicons and `og-image.png`):
`public, max-age=86400, stale-while-revalidate=604800`. File names there are reused across
deploys, so they are not marked immutable. Optimized images (`/_next/image`) are served as
WebP with a one-day `minimumCacheTTL`. `src/proxy.ts` runs only for API requests from the
`inferencex-cli` and `inferencex-skill` user agents, embed pages, legacy Inference power links,
gated saved model selections, model-route aliases and retired profit percentiles, compare
share links with query state, and dashboard paths from before the `/infx` and `/opx` split. Those
old paths (`/inference`, `/agentx`, `/operatorx`, and the rest) get one 308 to the path in
`dashboard-routes.ts`, keeping the `/zh` prefix, subpath and query. The table lives in
`lib/routing/legacy-dashboard-redirect.ts` and is built from each route's `legacyPath`. Bare `/infx`
goes to the Inference tab. Its `config.matcher` must stay a static literal, so its list of model
aliases has to change whenever `COMPARE_MODEL_ALIASES` does, and its list of old first segments
whenever a `legacyPath` does (`proxy.test.ts` checks both).

`patches/next@16.3.3.patch` (root `patchedDependencies`) fixes the self-hosted image optimizer
used by `next start`, including CI. Unpatched, Next reads a local source image through a mocked
request that reuses the browser's socket. When the browser cancels that image (a navigation, or a
new `srcset` pick after a resize), the source read is dropped and the optimization never
finishes. Next shares one optimization per image URL, width and format, so every later request
for that variant hangs until the server restarts, and pages using it never fire `load`.
`src/lib/runtime/next-image-optimizer-patch.test.ts` fails if a Next upgrade drops the patch;
re-create it with `bun patch next` unless the new release fixes `fetchInternalImage`.

`NEXT_PUBLIC_*` values, such as `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`,
are inlined into the client bundle at build time. After changing one in the Vercel
project, redeploy for the new value to take effect.

## GitHub Actions

### Variables

| Name              | Required                             | Effect                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`         | yes, by every workflow that uses it  | Site targeted by cache invalidation and warmup, OperatorX, CollectiveX and video ingest invalidation, post-deploy OperatorX warmup, H3 media warmup, and PowerX verification on the `production` ingest target.             |
| `BENCHMARK_REPO`  | yes, by every workflow that uses it  | Repository whose benchmark artifacts the ingest workflows download and that dispatches `stage-results`. When it is not `SemiAnalysisAI/InferenceX`, also list it in `INFERENCEX_SOURCE_REPOS` for the app's GitHub lookups. |
| `STAGING_APP_URL` | `staging` target and `stage-results` | Site invalidated by the `staging` ingest target and linked from staged chart comments.                                                                                                                                      |
| `PUBLIC_APP_URL`  | optional, by `promote-to-public`     | Public site invalidated and warmed after a promotion. Defaults to `https://inferencex.semianalysis.com`.                                                                                                                    |

### Secrets

`GITHUB_TOKEN` is provided by GitHub and is not listed. In `SemiAnalysisAI/InferenceX-app`,
`SLACK_WEBHOOK_URL` is the failure alarm, so `ingest-results`, `ingest-operatorx`, `ingest-collectivex`,
`ingest-video`, `stage-results`, and the `h3-media` publication job check it before doing any other work. Other
repositories send no Slack alerts and do not need it. `stage-results` also checks `PAT` up front.
`ingest-operatorx` checks `APP_URL`, `VERCEL_INVALIDATE_SECRET`,
`DATABASE_OPERATORX_WRITE_URL`, and `INFX_MAIN_PAT` in its first step, and
`ingest-collectivex` checks `APP_URL`, `VERCEL_INVALIDATE_SECRET`, and
`DATABASE_COLLECTIVEX_WRITE_URL`. `ingest-video` checks `DATABASE_VIDEOGENX_WRITE_URL`,
`BLOB_READ_WRITE_TOKEN`, `INFX_MAIN_PAT`, `APP_URL`, and `VERCEL_INVALIDATE_SECRET`.
`backfill-server-log-files` checks `INFX_MAIN_PAT` before the backfill. `apply-run-overrides`,
`backfill-server-log-files`, and `recompute-agentic-metrics` check `DATABASE_WRITE_URL`
before writing to the production database.

| Secret                            | Required                                                 | Used for                                                                                                                                    | Workflows                                                                                                                                                                                                                                                                |
| --------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SLACK_WEBHOOK_URL`               | yes, in `SemiAnalysisAI/InferenceX-app`                  | Incoming webhook for ingest and H3 publication failure alerts and unmapped-entity alerts.                                                   | `ingest-results`, `ingest-operatorx`, `ingest-collectivex`, `ingest-video`, `stage-results` (passed to `ingest-results`), `h3-media`                                                                                                                                     |
| `DATABASE_WRITE_URL`              | yes, for writes to the production database               | Production database write connection.                                                                                                       | `apply-run-overrides`, `ingest-results` on the `production` target, `backfill-server-log-files` and `recompute-agentic-metrics` without `neon-branch`, `sync-run-from-public-db`, `promote-to-public`                                                                    |
| `PUBLIC_DATABASE_READONLY_URL`    | yes, by `sync-run-from-public-db`; optional otherwise    | Read-only connection to the public InferenceX database. The sync copies runs from it; on its own it turns on the hourly `Cache Refresh`.    | `sync-run-from-public-db`, `cache-refresh` (scheduled runs)                                                                                                                                                                                                              |
| `PUBLIC_DATABASE_WRITE_URL`       | yes, by `promote-to-public`, in `public-promotion`       | Write connection to the public InferenceX database that promoted runs are copied into, with the public ingest role's privileges.            | `promote-to-public`                                                                                                                                                                                                                                                      |
| `PUBLIC_VERCEL_INVALIDATE_SECRET` | yes, by `promote-to-public`, in `public-promotion`       | The public site's `INVALIDATE_SECRET`, used to invalidate it after a promotion.                                                             | `promote-to-public`                                                                                                                                                                                                                                                      |
| `DATABASE_STAGING_WRITE_URL`      | yes, for the `staging` target                            | Write connection for the Neon `staging` branch.                                                                                             | `ingest-results`, `stage-results`                                                                                                                                                                                                                                        |
| `DATABASE_OPERATORX_WRITE_URL`    | yes, by `ingest-operatorx`                               | OperatorX database write connection for migrations and ingest.                                                                              | `ingest-operatorx`                                                                                                                                                                                                                                                       |
| `DATABASE_COLLECTIVEX_WRITE_URL`  | yes, by `ingest-collectivex`                             | CollectiveX database write connection for migrations and run deletion.                                                                      | `ingest-collectivex`                                                                                                                                                                                                                                                     |
| `DATABASE_VIDEOGENX_WRITE_URL`    | yes, by `ingest-video`                                   | VideoGenX database direct (not `-pooler`) write connection for migrations and publication ingest; migrations hold a session advisory lock.  | `ingest-video`                                                                                                                                                                                                                                                           |
| `INFX_MAIN_PAT`                   | yes                                                      | Reads Actions runs and artifacts in `BENCHMARK_REPO`.                                                                                       | `ingest-results`, `ingest-operatorx`, `ingest-video`, `stage-results`, `backfill-server-log-files`, `recompute-agentic-metrics` with `restore-missing-trace`                                                                                                             |
| `PAT`                             | yes, by `stage-results`; optional for `ingest-results`   | Sends the `stage-results-started`, `stage-results-completed` and `ingest-results-completed` repository dispatch events to `BENCHMARK_REPO`. | `stage-results`, `ingest-results` (dispatched merge ingests only; a failed report never fails the ingest)                                                                                                                                                                |
| `NEON_API_KEY`                    | yes, for Neon branch operations                          | Resolves named Neon child branches and restores or syncs the `staging` branch.                                                              | `ingest-results` on the `neon-branch` target, `backfill-server-log-files` and `recompute-agentic-metrics` with `neon-branch`, `stage-results` with `reset-staging-database`, `sync-staging-database`                                                                     |
| `NEON_PROJECT_ID`                 | with `NEON_API_KEY`                                      | Neon project that holds those branches.                                                                                                     | Same as `NEON_API_KEY`                                                                                                                                                                                                                                                   |
| `VERCEL_INVALIDATE_SECRET`        | yes, for cache invalidation outside the `staging` target | Bearer token for `/api/v1/invalidate`. It must equal the app's runtime `INVALIDATE_SECRET`.                                                 | `apply-run-overrides`, `backfill-server-log-files`, `cache-refresh`, `ingest-collectivex`, `ingest-operatorx`, `ingest-results`, `promote-to-public`, `recompute-agentic-metrics`, `sync-run-from-public-db`                                                             |
| `VERCEL_PROTECTION_BYPASS_SECRET` | optional                                                 | Deployment Protection bypass sent with requests to `APP_URL` and by the cache scripts.                                                      | `apply-run-overrides`, `backfill-server-log-files`, `cache-refresh`, `h3-media`, `ingest-collectivex`, `ingest-operatorx`, `ingest-results` on the `production` target, `promote-to-public`, `recompute-agentic-metrics`, `sync-run-from-public-db`, `warm-after-deploy` |
| `BLOB_READ_WRITE_TOKEN`           | yes, by `h3-media` and `ingest-video`                    | Writes H3 web renditions and their receipts, and the media of each video publication. Must name the production app's Blob store.            | `h3-media`, `ingest-video`                                                                                                                                                                                                                                               |
| `VERCEL_STAGING_BYPASS_SECRET`    | yes, for the `staging` and `neon-branch` targets         | Vercel automation bypass for the staging and preview deployments.                                                                           | `ingest-results`, `stage-results`, `sync-staging-database`                                                                                                                                                                                                               |

Values reach scripts only through step `env:`, never by inline expression in a `run:`
block.

`Apply Run Overrides` and `Recompute Agentic Metrics` write to the `DATABASE_WRITE_URL`
secret and invalidate `APP_URL`. Recompute and `Backfill Server Log Files` write that
database only from the repository's default branch. `check-skills-api`, `publish-skills`,
`sync-staging-database`, `h3-media`, and `ingest-video` operate the public site and its staging database,
so they run only in `SemiAnalysisAI/InferenceX-app`, as do the nightly `tests-e2e` run and
the Slack alerts. `Apply Run Overrides` also runs only there: its overrides name public runs,
which a downstream database never holds. `sync-run-from-public-db` copies runs
from the public database into a downstream deployment's `DATABASE_WRITE_URL`, and
`promote-to-public` moves runs the other way, so both run everywhere except
`SemiAnalysisAI/InferenceX-app`. `Warm After Deploy` skips the video History snapshot on a
deployment without video storage and the OperatorX APIs on one without an OperatorX database.

### Staging prerequisites

The `staging` ingest target and `stage-results` expect:

- a Neon branch named `staging`, whose write connection is `DATABASE_STAGING_WRITE_URL`
- a Git branch named `staging`, which `stage-results` moves to the head of the repository's
  default branch before each ingest, creating it when missing
- a Vercel preview deployment of that Git branch
- `STAGING_APP_URL` pointing at that preview

`/api/v1/invalidate` accepts the `x-vercel-protection-bypass` header in place of
`INVALIDATE_SECRET` only on the preview built from the `staging` Git branch
(`VERCEL_ENV=preview` and `VERCEL_GIT_COMMIT_REF=staging`). Every other deployment
requires the bearer token.
