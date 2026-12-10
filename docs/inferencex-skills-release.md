# Releasing the InferenceX skills package

## Ownership and setup

- Published `@semianalysisai/inferencex-skills` versions are immutable. Releases dispatch `Publish InferenceX skills` ([workflow](../.github/workflows/publish-skills.yml)) from the default branch, `main`; dispatch needs repository write access.
- An npm package owner configures the trusted publisher once: organization `SemiAnalysisAI`, repository `InferenceX-app`, workflow `publish-skills.yml`, no environment, direct `npm publish` allowed. Configurations created after 2026-09-03 default to staged publishing. No npm token secret is used.
- Local steps use the same scripts as the workflow: `packages/skills/scripts/release.mjs prepare`, then `verify-release.py candidate`, `agents`, `check-agent` and `public` (see `--help`).

## Qualifying a candidate

- Choose an unused stable version, bump the package metadata, CLI version and in-package install examples together, merge, then prepare from the merged commit into a new output directory per attempt.
- Keep `tested_source_commit` separate from the archive identity; repreparing identical bytes must not rewrite which source was tested.
- The qualification JSON is a reviewed declaration, not proof that the runs happened. Keep the Actions artifacts and native transcripts it cites.
- Live smoke scopes are release fixtures, not prices or causal claims. If a positive scope stops returning observations, choose another available workload; never weaken the gate to pass an empty export. Use `--date` for a reproducible cutoff.
- Deterministic tests, live installed-script verification and a native agent run are separate checks. Run native explicit-use acceptance and [discovery acceptance](./inferencex-skills-discovery.md) whenever instructions, examples, installer behaviour or export semantics change. Record the runtime version, command, model, prompt, exit status, transcript and `result.md`.
- Codex with `workspace-write`: pass the prepared project to `-C`, add `--skip-git-repo-check` and `--add-dir <project>/.agents`. Never broaden the sandbox or install elsewhere.
- `check-agent` checks data only, so a reviewer also reads what the agent's install, status and forced-reinstall preview steps printed and confirms unmanaged files were kept. A different reviewer checks the narrative: per-GPU watts, deployment joules and provisioned estimates stay distinct; missing is not zero; observation dates stay separate from snapshot and retrieval time; API reads are not new runs; AgentX filters are exact and case-sensitive; no rankings or quality scores; the installed skill supplied the workflow. Never approve from the agent's own statement.
- A failed attempt stays failed. Record the fix and rerun affected acceptance, on a new archive whenever packaged source changes.

## Publishing

- Dispatch with the version, the accepted archive SHA-256 and the qualification JSON: build the inputs with `jq` and pipe them to `gh workflow run publish-skills.yml --json`. Keep the input file.
- If public verification fails after `npm publish`, the version already exists. Rerun only `verify-release.py public` into a new evidence directory; never rerun publication or bump the version to hide the failure.
- Announce availability only after public verification passes.

## Recovering missing GitHub release assets

- If npm publication succeeded but a later step failed, do not rerun the workflow. Within 30 days, download that run's `inferencex-skills-release-<run-id>` artifact into a new directory and keep the reviewed hash from the original dispatch; never repackage or recompute it.
- Run maintainer scripts only from a clean checkout at the manifest's `source_commit`, which must equal the run's `headSha`. The original candidate `verification.json` must show `status: "passed"` and `mode: "candidate"`.
- Rerun only public verification with every value of the candidate's `scope`, then build a new `release-summary.json` from the original candidate, the qualification and the new public attempt. Leave earlier records unchanged.
- Create the release only after `gh release view` confirms it is missing; authentication or network errors prove nothing. An existing tag must already point at `source_commit`. Never overwrite existing assets; differing assets need maintainer review.
- If the original candidate or qualification evidence is gone, stop rather than fabricate a passed record. Recovery never runs `npm publish`.

## Not yet enforced

- Version pins agree: in-package install examples match `package.json`; after public verification, `packages/app/src/lib/api/published-inferencex-skills.json`, both version defaults in `check-skills-api.yml` and the install commands in `docs/inferencex-api-examples.md` move together.
- `docs/releases/inferencex-skills-<version>.md` exists, in English followed by a `## 中文说明` section, before the version bump merges; today only the publish run checks it.
- Commands in these docs match the arguments of `release.mjs` and `verify-release.py`.
- Asset recovery is manual; a `release-summary.mjs recover <run-id>` command should run the checks above.
