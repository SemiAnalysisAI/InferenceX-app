# Deployment Configuration

Operational values come from the environment, GitHub repository variables or secrets. `.env.example` lists the runtime variables.

## Shared infrastructure

- Give each deployment that shares a server cache a distinct `CACHE_NAMESPACE`, and each that shares a Blob store a distinct `BLOB_CACHE_PREFIX`: a full invalidation deletes everything under its prefix except `content/`.
- Artifacts from every repository in `INFERENCEX_SOURCE_REPOS` are served to any caller, so list only repositories whose Actions artifacts may be public. `GITHUB_TOKEN` must read runs and artifacts in all of them. When the `BENCHMARK_REPO` Actions variable is not `SemiAnalysisAI/InferenceX`, list that repository here too, or the app's GitHub lookups miss the runs ingest stored.
- `NEXT_PUBLIC_*` values are inlined at build time; redeploy after changing one.
- The Vercel Root Directory is `packages/app`, and Vercel reads `vercel.json` only from there.
- The app's `INVALIDATE_SECRET` must equal the `VERCEL_INVALIDATE_SECRET` GitHub secret. Only the preview built from the `staging` Git branch accepts the protection-bypass header instead.
- `ingest-video` needs `DATABASE_VIDEOGENX_WRITE_URL` as a direct connection (no `-pooler` in the host), because its migrations hold a session advisory lock, and a `BLOB_READ_WRITE_TOKEN` for the production app's Blob store, which `h3-media` also writes.
- The site reads VideoGenX History and published artifacts from Blob until `VIDEOGENX_SOURCE=database` is set beside `DATABASE_VIDEOGENX_READONLY_URL`.
- `public/` file names are reused across deploys, so they are not cached as immutable.
- A copy of this repository replaces the owner in `.github/CODEOWNERS`.

## Next.js patch

The `next` patch in `patches/` (root `patchedDependencies`) carries the open upstream fix vercel/next.js#101452. Next 16.4.5 and later strip `Content-Encoding` from Route Handler responses while still sending the encoded body, which breaks the precompressed `/api/v1` responses. It also holds React Flight timing hunks, which `next-flight-timing-patch.test.ts` guards. On a Next upgrade, re-create it with `bun patch next` and drop only the hunks the release has fixed.

## Showing public results on a downstream deployment

1. With `DATABASE_WRITE_URL` pointing at the deployment's database, run `bun run admin:db:migrate --yes --downstream` before the first ingest.
2. Set `PUBLIC_DATABASE_READONLY_URL` in Vercel to a read-only connection to the public database; `DATABASE_READONLY_URL` stays the deployment's own.
3. Add the same value as a GitHub secret, so `Cache Refresh` refreshes the site hourly.
4. Do not run `Sync Runs From Public Database`.
5. To publish runs, create a `public-promotion` environment with required reviewers holding `PUBLIC_DATABASE_WRITE_URL` and `PUBLIC_VERCEL_INVALIDATE_SECRET`, then run `Promote Runs To Public Database`.

## Staging prerequisites

The `staging` ingest target and `stage-results` need a Neon branch named `staging` (`DATABASE_STAGING_WRITE_URL`), a Vercel preview of the `staging` Git branch, and `STAGING_APP_URL` pointing at it. `stage-results` moves the Git branch itself.

## Not yet enforced

- `.env.example` should list every variable the app and ingest scripts read; nothing compares it with `process.env` reads.
