# Contributing to InferenceX App

Thanks for helping improve the InferenceX dashboard. This guide covers how to set up, what a pull request needs, and how to show reviewers what you changed. Repo-wide engineering rules live in [AGENTS.md](./AGENTS.md), and subsystem docs are indexed in [docs/index.md](./docs/index.md). Read both before opening a PR; where this guide and AGENTS.md overlap, AGENTS.md is the source of truth.

## Getting set up

1. Follow [Getting Started](./README.md#getting-started) in the README to install dependencies with Bun, point the app at a database, and run `bun run dev`.
2. Work on a branch in your fork or in this repo. Never push to `main`.
3. Keep each PR to one change. Unrelated fixes go in separate PRs.

## Before you open a PR

Run the checks that apply to your change. The pre-commit hook (`lefthook.yml`) runs lint, format, typecheck and the typography check on staged files.

```bash
bun run lint
bun run fmt
bun run typecheck
bun run test:unit
bun run test:e2e        # for UI changes
```

See [Testing](./docs/testing.md) for which tests a change needs.

Some changes carry extra requirements that block review if missing:

- Added, changed or removed filters, views or pages need the matching read-only API and `packages/skills` changes in the same PR ([details](./AGENTS.md#read-only-coverage-for-public-views)).
- New or changed indexable pages ship their `/zh` sibling ([details](./AGENTS.md#chinese-website-pages-zh--mandatory-for-all-indexable-surfaces)).
- API route or response changes update the API documentation registry ([details](./AGENTS.md#api-reference-and-contract-synchronization)).
- Pareto, chart interpolation and power model changes stay in sync with the InferenceX repo, with cross-linked PRs.

## Pull request requirements

- **Bilingual title and description.** Title format: `<English title> / <中文标题>`. Keep English visible and put the Simplified Chinese translation in one collapsed `<details><summary>中文</summary>` section at the end. See [docs/chinese-copy.md](./docs/chinese-copy.md) for the translation bar.
- **Short, readable summary.** Explain the problem, the change and why it matters, so a reviewer understands the PR without expanding any section.
- **AI model disclosure.** Name the exact model and version that prepared the PR, plus every delegated agent's model, or write `No AI used`.
- **Fill in the [PR template](./.github/pull_request_template.md).**
- **Resolve every review thread.** Cursor Bugbot re-reviews on every push, so loop until a push produces no new findings.

## Screenshots and videos of before and after

Every PR that changes anything a user can see (pages, charts, tooltips, layout, copy, styling, news entries) must include screenshots **and** a video showing the feature before and after the change. Reviewers should not need to check out your branch to see what changed.

1. **Capture before and after.** Take the before capture on `main` (or production) and the after capture on your branch, with the same page, filters, viewport and theme so the two line up. Include the `/zh` page when its copy changed.
2. **Mark what changed.** In every screenshot and in the video, draw a **red circle or red rectangle** around each part that changed, on both the before and the after capture. If nothing visible changed in one region, leave it unmarked.
3. **Record a short video.** Show the feature in use: hover, click, filter or scroll through the changed behavior. Keep the red markers on screen while the changed area is visible.
4. **Add background music to the video** so reviewers stay engaged while watching. Keep it at a volume that does not drown out any narration, and use music you have the right to share.
5. **Attach the files directly to the PR** (drag them into the description or a comment) so GitHub shows them inline. A link to an external host alone is not enough.
6. **Keep captures clean.** Do not show credentials, tokens, admin pages or private data.

Agents opening PRs on someone's behalf follow the same rules and post the captures themselves.

## Code style

- TypeScript, React and D3, formatted with oxfmt and linted with oxlint. See [Code Style & Tooling](./AGENTS.md#code-style--tooling).
- User-facing text follows [docs/typography.md](./docs/typography.md).
- Code comments explain why, not what. Keep them short.
- Commit messages are English only. Squash merges take the bilingual PR title.

## Reporting bugs and requesting features

Open a GitHub issue with a bilingual title and description, steps to reproduce, the page URL with its query string, and a screenshot with the problem circled in red.

## License

By contributing, you agree that your contributions are licensed under the repository's [LICENSE](./LICENSE).
