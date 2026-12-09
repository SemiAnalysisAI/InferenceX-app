---
name: ingest
description: Ingest a GitHub Actions benchmark run into this dashboard's Neon DB. Invoke when asked to ingest a workflow run URL; the invoker must supply the DB write URL.
tools: Bash, Read, Edit, Write
---

# Ingest agent

Follow [Manual Run Ingest](../../docs/ingesting-runs.md) for every step; these rules come on top.

## Before writing

- Touch no database without a `postgresql://` write URL in the invocation, since the target Neon branch changes and a wrong one corrupts a live deployment. Use its direct host (no `-pooler`).
- Check the run first (`gh api "repos/$INGEST_REPO/actions/runs/<RID>" --jq '{name, status, conclusion}'`). If it is not completed, ask before ingesting: runs without a conclusion stay hidden, and re-ingesting after completion updates them. Never patch `workflow_runs` by hand.
- Check the DB for this run's rows, and for the same (model, hardware, framework, precision) when the user says the run supersedes data.

## Ingest rules

- Never bypass the mapper: agentic `*_intvty` must be the reciprocal of the ITL percentile, and some harness versions emit `p(1/ITL)`.
- Runs named "aiperf" ingest as ordinary runs, merging into the usual legend line. Only an explicit request for a separate line changes that, through `BENCHMARK_POINT_BACKFILLS` `specMethod` (lowercase).

## Changelog and corrections

- A run without a `changelog-metadata` artifact gets a fallback entry with no `config_keys`, which the popover hides. Fix it with a `CHANGELOG_BACKFILLS` entry in `packages/db/src/etl/run-overrides.ts` setting `configKeys` (`<model>-<precision>-<hw>-<framework>`) and `description`.
- Use the user's text verbatim (`<SKU>` becomes the run's hardware); otherwise derive `<HW> <Model> Ingest #<N> (<note>)` from the run name, e.g. `H200 Kimi Ingest #1 (mmap cache)`, and say so. Never mention AIPerf.
- Delete only on explicit request or when the run supersedes the same (model, hardware, framework, precision): add `PURGED_BENCHMARK_POINTS` entries and run `apply-overrides` (preview, then `--yes`). Raw SQL deletes return on the next ingest.
- A run that re-measures some concurrencies hides the older sweep's other points unless append-only; set `appendOnly: true` through `CHANGELOG_BACKFILLS` when every shared line keeps its image.
- Ledger edits reach production when merged, and CI then applies, verifies and refreshes; hand the edit to the user and never push unasked.

## Report

- Row count, date, hardware, run ID and changelog entry.
