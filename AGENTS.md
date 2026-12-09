# AGENTS.md

InferenceX App is a Next.js dashboard for ML inference benchmark data: Neon PostgreSQL → `/api/v1/*` routes → React Query hooks → D3 charts. Setup, scripts and package layout are in [README.md](./README.md). `@/*` maps to `packages/app/src/`.

Before handing off, run `bun run typecheck`, `bun run lint`, `bun run fmt`, `bun run check:typography` and `bun run test:unit`. Tests and CI enforce the repository's mechanical rules; when one fails, its message says what to change. The sections below hold what no check can catch, and each `docs/<area>.md` does the same for one subsystem: read the one for the area you touch.

## Changes and review

- A behavior change ships a test that fails without it; [docs/testing.md](./docs/testing.md) says at which layer. Easter-egg themes and games are the exception.
- Cursor Bugbot re-reviews every push. Before merging, wait for its check, then fix or answer each new thread and resolve it.

## Cross-repository changes

- Pareto logic changes land in both InferenceX and InferenceX-app, with matching regression tests and cross-linked PRs.
- `packages/app/src/lib/power/power_model/` is a file-for-file port of InferenceX `power_model`. A change on either side has a companion PR on the other, each linking the other. Upstream lands first; the app PR then bumps `REVISION` in `packages/app/scripts/generate-power-model-parity.py` and regenerates the manifest, fixture and thresholds copy. Never hand-edit those JSON files. A port-only change is allowed only when it moves the port closer to the pinned upstream; cite the upstream lines it mirrors.

## Public views and the read-only API

- A change to a filter, view or page ships its `/api/v1/views/*` change and its `packages/skills` change in the same PR. Reuse the dashboard's pure transforms so UI and API cannot compute different numbers, return the resolved parameters, and keep missing measurements and source identities.
- Extend `packages/skills`; never add a second installer or skill package.
- Raw-data routes return raw DB data; keep them separate from the view projections.
- Never expose feedback, credentials, private artifacts, admin actions or mutations to satisfy coverage; record a concrete reason for each surface left out. A feature gate alone is not evidence that data is sensitive.
- A change to an API route, parameter, response shape, status code, authentication or caching updates `packages/app/src/lib/api/api-documentation.ts` in the same change. `api-route-catalog.test.ts` only forces a new digest: before updating one, check whether the reference, its Chinese copy, the examples or the OpenAPI schema need the change too.

## Charts

- A feature on inference or evaluation chart data must also work for unofficial-run overlays (`?unofficialrun=`), a separate code path. Use `overlayRunColor(runIndex)` for overlay strokes and labels, respect `activeOverlayHwTypes` and per-run dismissals, cover the overlay path in one test, check it with a `?unofficialrun=<run id>` URL loaded, and say in the PR that overlays work or why they cannot.

## Chinese (/zh)

- Every user-visible string has a Chinese equivalent, chart internals and option labels included. Client components read a component-local `STRINGS = { en, zh }` through `useLocale()`, server components take a `locale` prop from the `/zh` page, and registry names carry `labelZh`. The `en` values keep the original strings byte for byte.
- Editing an English page or post updates its Chinese sibling in the same PR.
- Follow [docs/chinese-copy.md](./docs/chinese-copy.md) for wording, and load `review-zh-copy` before opening or reviewing a PR that touches user-visible Chinese. Its findings are advisory; the Chinese maintainer decides.

## Catalog

- For a new model or GPU, ask for the PR or GitHub Actions run URL before anything else, then follow [docs/adding-entities.md](./docs/adding-entities.md).
- Verify total and active parameter counts against the Hugging Face model card before changing a label. Point releases keep or change sizes in non-obvious ways, and HF metadata often counts an MTP head or embedding table that the label leaves out. `model-architectures.test.ts` pins the known traps.

## Not yet enforced

Rules a check could enforce but none does yet. Delete a line when its check lands; more sit under the same heading in `docs/*.md`.

- PR and issue titles read `<English title> / <中文标题>`, and PR bodies fill the template's AI model disclosure and `中文` blocks.
- Commit bodies carry a `中文：` translation of the subject and key points.
- Interactive elements call `track()` from `@/lib/analytics/analytics` with the tab name as the event's section. Use `useSearchTracking`, `useDialogCloseTracking`, `selectionAnalyticsContext` and `analyticsPlacement()` rather than ad-hoc calls.
- `packages/app/src/lib/routing/dashboard-routes.ts` is the only dashboard route list; nothing stops a second array.
- Every dashboard control and URL param maps to a views-API parameter or a recorded presentation-only reason; nothing checks `URL_STATE_KEYS`.
- No workflow runs `bun run security` (`bun audit`). Run it on a dependency bump and never suppress an advisory without a written reason.
