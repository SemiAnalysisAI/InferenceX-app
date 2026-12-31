# Testing

## Structure

**Unit tests**: colocated with source (`*.test.ts` next to `*.ts`), run with `bun test` in every package. `bun run test:unit` in a package runs its suite; in `packages/app`, path substrings filter files (`bun run test:unit src/lib/api`), and a filter that matches no file fails. `bun run test:unit:coverage` in `packages/app` writes one report per pass, to `coverage/node` and `coverage/jsdom`.

`packages/app/scripts/test-unit.ts` runs files in parallel on half the CPUs, and `bun test --parallel` gives each file a fresh global object and module registry, so stubs, mocks and module state never leak between files. Files whose first lines include `// @test-environment jsdom` run in a second pass with `src/test/setup-dom.ts` preloaded, which installs a fresh jsdom window; every other file runs without DOM globals, as server code does. `src/test/setup.ts` is preloaded for all files. `mock.module` patches modules that are already imported, but a module whose import-time code reads a mocked dependency must be imported after the mock. Helpers bun:test does not ship (`stubGlobal`, `stubEnv`, `mocked`, `waitFor`, and fake timers backed by `@sinonjs/fake-timers`) live in `src/test/helpers.ts`. Unit tests never read the developer's `.env`. The db suite starts through `packages/db/scripts/test-unit.ts`, which builds the migrated PGlite template once and runs files on a third of the CPUs. Db tests that run production SQL connect the real postgres.js driver to PGlite over a Unix socket with `pgliteDriverSql` from `packages/db/src/lib/test-pglite.ts`, so they see what production sees, including bigint columns read back as strings and JSON parameters typed by the server. Pass JSON fixtures as objects, since a JSON string bound to a `jsonb` parameter is stored as a JSON string.

Require hooks are the exception to that isolation. Bun 1.4 keeps a `require.extensions` hook that a file installs (loading `tsx/cjs` installs several) and calls it in later files on the same worker, where tsx's hook blocks the worker forever. After each file, `src/test/setup.ts` compares every `require.extensions` entry, enumerable or not, with how the file found it. If any was added, replaced or deleted, it restores them and fails that file, so mock the module that installs the hook. It also puts back `Module._resolveFilename`, which Next's require hook replaces legitimately and bun does not carry into later files. bun applies no timeout while a file loads, so the runner also watches each pass: when no test file or test starts or finishes for 60 s, it stops the pass, names the files still running, and fails, well before CI's job timeout. A stall in the node pass skips the jsdom pass. Debugging, watch and type-check sessions idle on purpose, so the watchdog stays off under `--inspect`, `--inspect-brk`, `--inspect-wait`, `--watch`, `--check` or `BUN_INSPECT`. Ctrl+C reaches bun test through the runner, which still removes its temporary heartbeat directory.

**Component tests**: Cypress, in `packages/app/cypress/component/`. Use these for isolated UI behavior with controlled providers, routes, and API intercepts.
**Integration tests**: Cypress, in `packages/app/cypress/e2e/`. Use these for page routing, browser history, API fixture mode, and cross-component workflows. Config: `packages/app/cypress.config.ts`.

## Requirements (Mandatory)

Enforced by `@pr-claude` — missing/low-quality tests are flagged 🔴 BLOCKING.

1. New utility functions → colocated unit test
2. Component-local UI behavior → Cypress component test in `cypress/component/`
3. Route, navigation, or cross-component behavior → Cypress integration test in `cypress/e2e/`
4. Bug fixes → regression test at the narrowest layer that reproduces the bug
5. Run `bun run test:unit` and the local smoke suite, `bun run test:e2e`, before considering a task complete. The full E2E suite runs in CI and is available locally as `bun run test:e2e:full`.

## Easter egg themes and games

The site uses a single interface with light and dark appearances. A saved system preference follows the device. The old novelty themes and games have been retired. Their saved preferences resolve to the closest standard appearance before paint, and embeds retain their requested appearance. These preferences only affect presentation.

Easter eggs have no compatibility or uptime guarantees and may be deleted at any point without notice or migration.

- Do not add unit, Cypress component, Cypress E2E, or CI checks for easter egg features. The only exceptions are the two main-site isolation checks listed below.
- The mandatory test requirements above do not apply to them. Reviewers, including `@pr-claude`, must not flag missing tests on easter egg code as blocking or request them.
- When an existing easter egg feature test fails or slows CI, delete it. Do not fix or extend it. This does not apply to the two retained isolation checks.
- Do not add CI jobs, shards, fixtures, or infrastructure for them.

Retain and maintain exactly these two checks:

- `packages/app/src/lib/optional-theme-imports.test.ts`: prevents eager optional code, engine, asset, and font imports into normal pages.
- `packages/app/cypress/e2e/optional-theme-isolation.cy.ts`: checks normal light/dark pages, embeds, resource loading, and SEO, including recovery from retired preferences and switching between light and dark.

Keep their existing support helper and E2E browser setup. Do not expand these checks into gameplay, decorative styling, or visual-fidelity tests. Ordinary light/dark UI, dashboard, export, and announcement tests remain required; those are not easter egg tests.

## Pre-commit Checklist

```bash
bun run dev -- --hostname 0.0.0.0 --port 3000 &
curl --retry 10 --retry-delay 2 --retry-connrefused -sSf http://localhost:3000 >/dev/null
bun run test:unit
bun run test:e2e
```

## Runtime and CI Sharding

The local `bun run test:e2e` command is a curated smoke suite across the core page, chart, overlay, localization, and component paths. It is the default agent and developer check and is intended to stay under one minute once the app is running.

The complete suite is `bun run test:e2e:full`. It runs all Cypress component and integration specs. GitHub Actions runs that same coverage as eight component shards (Chrome) plus 32 integration shards per browser, on 32 vCPU Modal runners (`modal-ubuntu-latest`). One runner runs the eight component shards at once. Four runners per browser each build the app once and run eight integration shards at once through `.github/scripts/run-cypress-shards.sh`. Eight at once take Chrome no longer than four. Sixteen at once on one runner was slower for Chrome and timed out for Firefox, and a runner that is asked for 64 GB of memory hangs instead of failing (56 GB works). The script prints a failed shard's log last and unfolded, and the job uploads its screenshots as `cypress-screenshots-<browser>-<shards>`. To rerun one shard locally, start the fixture build and run `SPLIT=32 SPLIT_INDEX1=<n> SPLIT_FILE=timings.json bunx cypress run` in `packages/app`. A job's wall time is its slowest shard, and a shard is never shorter than its longest spec, so a spec that outgrows the others (one took 133 seconds before it was split) holds up the whole run. Keep each spec file under about 18 seconds: split a longer one into files that call suites from `cypress/support/`, as the uBenchX and CollectiveX specs do, rather than adding shards. Pull requests run Chrome only. Firefox runs in the merge queue, nightly (in `SemiAnalysisAI/InferenceX-app` only), and on manual dispatch, following Cypress's cross-browser guidance. The CI workflow is the merge gate for the full E2E suite.

Each integration runner builds the app with `E2E_FIXTURES=1` and then runs `next start`. The build takes about 20 seconds with no cache, which is faster than waiting for a shared build job and downloading its output. The fixture build skips Next's TypeScript pass because Lint & Format typechecks the workspace. The Modal jobs mount no caches: they install `node_modules` from the lockfile and download the Cypress binary on every run, about 10 seconds together. They set up Bun and Node with plain steps rather than a shared action, because referencing an action of this repository makes the runner download the whole repository during job setup, about 14 seconds per job. The Chrome runner that holds the last shards is also the only one that runs `check:bundle` and `check:route-budgets`. About one connection in a hundred from a Modal runner to github.com opens and is never answered, while a new connection is answered at once; git waits five minutes on such a connection. Each Modal job therefore starts `.github/scripts/github-relay.py` first and points github.com at it in `/etc/hosts`. The relay repeats an unanswered TLS hello on a new connection, which the client cannot tell from a slow answer, so the checkout and every later download recover in about two seconds. `api.github.com` showed no such hangs in 2,400 connections and is left alone. Lint & Format and the unit tests skip `setup-node` because they run on Bun. The required checks `E2E tests` and `Unit tests` are jobs that start only when a test job failed or was cancelled, and then fail. When every test job passes they are skipped, which GitHub counts as passing, so a green run does not wait for one more runner. They run on `ubuntu-slim`, which starts a job sooner than the other runners.

`bun run check:route-budgets` compares each route's first-load JavaScript (`firstLoadUncompressedJsBytes` in `packages/app/.next/diagnostics/route-bundle-stats.json`, written by `next build`) with `packages/app/scripts/route-bundle-budgets.json`. A route over its budget fails with its size, budget and overage. CI also passes `--base HEAD^1`: for a route over its budget, the script then compiles the commit the change merges into, without prerendering, and fails the route only if the change itself added more than `allowedGrowthBytes` (10 KiB). Every route drifts past its budget through many small changes, and the last of them should not have to answer for all. A route without an entry is held to `defaultBytes`, the budget of the bare `/_not-found` page, so a new page that ships client code needs its own entry. Entries for routes the build no longer has fail too, and so does a stats file that is empty or whose entries lack a route name or a finite byte count, so a change to Next's format cannot pass every route. When a change grows a route on purpose, or shrinks one (the check lists routes with slack), rebuild with `E2E_FIXTURES=1`, run `bun run check:route-budgets --update` to set every budget, and `defaultBytes`, to the size plus `tolerancePercent` (1%), and say why in the PR. To see which modules fill a route, run `bunx next analyze -o --snapshot <name>` in `packages/app`, then `bunx next analyze export --snapshot <name> --route '<route>'`, whose `part` records give each module's bytes per chunk.

`packages/app/timings.json` and `timings-firefox.json` are the committed Chrome
and Firefox `cypress-split` baselines. `component-timings.json` is the Chrome
component baseline. Their unit guard requires one positive duration for every
current spec and rejects removed entries.

CI uploads raw per-shard, per-test observations. Runs that include Firefox
validate the complete 72-shard matrix before publishing
`cypress-timing-baselines`. Refresh all three baselines from a successful full
run (dispatch the workflow on your branch to get one):

```sh
gh run download RUN_ID --pattern 'cypress-timings-*' --dir /tmp/cypress-observations
bun packages/app/scripts/refresh-cypress-timings.ts /tmp/cypress-observations
```

Use a fresh destination directory, review the generated diff and balance
report, and commit the baselines on a branch.
Do not invent timings or treat the plugin's merged output as a fresh full
measurement. Spec durations are Cypress's reported execution durations, not
whole-job wall time; checkout, dependency installation, and application build
time are not included.

`E2E_FIXTURES=1` serves the committed API snapshots under `packages/app/cypress/fixtures/api/`. Refresh them with `bun run --cwd packages/app capture:fixtures`. The capture script updates `_manifest.json`, which records the fixture shape, byte length, checksum, source, and capture timestamp. The manifest guard rejects partial or hand-edited snapshots; benchmark history must also contain at least two dates so replay tests cannot silently skip their substantive path. Fixture API responses are sent with `Cache-Control: no-store`. `cy.intercept` never sees a response the browser serves from its HTTP cache, so the production 60 s browser reuse would let an earlier test's response shadow a later test's stub.

Server-cache performance regressions must assert source-reader call counts for repeated identical inputs. Do not use elapsed-time thresholds: CI scheduling and cold-start variance make wall-clock assertions nondeterministic.

## Quality Standards

1. **No tautological tests** — every test must verify a real transformation
2. **Cover edge cases** — empty input, null, boundary values, error paths
3. **Meaningful assertions** — check specific values, not just truthiness
4. **Test behavior, not implementation**
5. **Realistic inputs** — real model names, GPU keys, sequence strings
6. **No shallow Cypress tests** — assert content/behavior, not just visibility
7. **Regression tests must reproduce the bug** with exact triggering input
8. **No inline Cypress timeout overrides** — use the global `defaultCommandTimeout` in `cypress.config.ts`. Never pass `{ timeout: N }` to individual commands.
