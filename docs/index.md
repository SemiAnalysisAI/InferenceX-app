# InferenceX Docs

Design rationale and non-obvious conventions. Repo-wide rules are in [AGENTS.md](../AGENTS.md).

## Docs

- [App Source Organization](./source-organization.md) covers import and refactor conventions for app source.

- [API Skill Examples](./inferencex-api-examples.md) shows how to install the public API skill, query benchmarks, and export measured PowerX data.
- [Public Site API](./public-site-api.md) maps site pages to published GETs and records control coverage and exclusions.
- [PowerX System Power](./powerx-system-power.md) covers the modeled chassis and rack power, its assumptions, and the offline comparison export.
- [PowerX Permanent View](./powerx-permanent-view.md) covers the measured-energy power metrics, their share links, and the power timeline.
- [PowerX Tutorial](./powerx-tutorial.md) covers the `.mdx` source behind `/pwx/tutorial`, its syntax, and its widgets.
- [API Skill Releases](./inferencex-skills-release.md) is the runbook for preparing, verifying, publishing, and recovering `inferencex-skills` releases.
- [API Skill Discovery](./inferencex-skills-discovery.md) is the acceptance protocol for implicit skill discovery in fresh Codex and Claude Code projects.
- [CLI Compatibility](./inferencex-cli-compatibility.md) covers the CLI contract, exit semantics, platform scope, and legacy migration.

- [Architecture](./architecture.md) explains the client-first data flow, deliberate API exceptions, URL state, and caching choices.
- [D3 Charts](./d3-charts.md) covers render phases, zoom and tooltip behavior, animation, and Pareto highlights.
- [Video History](./video-history.md) covers the read-only published H3 catalog, source identity, metric boundaries, and retained-data replay.
- [VideoGenX dashboard](./videogenx-dashboard.md) covers shared workload selection, deployment metrics, Compare, and missing-data rules.
- [VideoGenX Quality Guide](./videogenx-quality-guide.md) covers `/vgx/quality`, its pinned reference PSNR read, the illustrative sweet-spot chart, and layout stability.
- [Data Pipeline](./data-pipeline.md) covers DB schema and migration rules, ETL design, audited purges and backfills, and agentic and PowerX storage.
- [Ingesting Runs](./ingesting-runs.md) is the runbook for manually ingesting a GitHub Actions benchmark run.
- [Deployment Configuration](./deployment-configuration.md) lists the environment variables, GitHub variables, and GitHub secrets the app and workflows read, and which of them are required.
- [GPU Specs](./gpu-specs.md) covers unit conventions, topology invariants, and hardware gotchas.
- [TCO Calculator](./tco-calculator.md) covers the calculator's interpolation, cost metrics, unofficial-run overlays, and estimator design.
- [Adding Entities](./adding-entities.md) has the checklists for adding models, GPUs, precisions, sequences, and frameworks.
- [Testing](./testing.md) covers test requirements, quality standards, and the pre-commit checklist.
- [Site Search](./site-search.md) covers how header search indexes and ranks pages, plus its performance and SEO guarantees.
- [Typography](./typography.md) covers type tokens, heading components, chart font sizes, and the `check:typography` gate.
- [Data Transforms](./data-transforms.md) covers power boundaries, prefix-cache tier shares, and hardware-key gotchas in the chart data pipeline.
- [State Ownership](./state-ownership.md) explains where shared chart state lives and how URL state is restored across navigation.
- [Blog](./blog.md) covers MDX content, frontmatter and scheduled publishing, captions, heading IDs, and math.
- [CollectiveX](./collectivex.md) covers the separate Neon database filled by uploading results directories, run identity and merging, the ingest CLI and maintenance workflow, the operator runbook, and the shared reader.
- [Chinese Pages (/zh)](./i18n.md) explains why /zh pages are hand-authored and how hreflang and blog translation pairing work.
- [Chinese Copy Editorial Guide](./chinese-copy.md) covers audience, register, terminology, the review workflow, and the PR checklist for Chinese copy.

- [Agentic Workload Explorer](./agentic-workload-explorer.md) covers the feature-gated explorer over a frozen, anonymized ProxyTrace snapshot and its separate read replica.
- [Huawei SKU configurations](./ubenchx-huawei-skus.md) documents the 950PR table on TPC Skyline, source limitations and API coverage.
- [Trainium3 copy bandwidth](./ubenchx-trainium3-bandwidth.md) documents the two Trainium3 series on HBM Bandwidth, their on-device timing, chip speed bins and API coverage.
- [Trainium3 microbenchmark set](./ubenchx-trainium3.md) covers the benchmark-set switcher of the hub, the `/ubx/trainium3/*` views, the pinned data files and their generators, the shared result format and the `hardware=trainium3` API.
- [Blackwell microbenchmark set](./ubenchx-blackwell.md) covers the `/ubx/blackwell/*` views of one NVIDIA B200, the pinned microbench-blackwell data files and their generators, what the set shares with the Trainium3 one, and the `hardware=blackwell` API.
- [Rubin microbenchmark set](./ubenchx-rubin.md) covers the `/ubx/rubin/*` views and the `hardware=rubin` API.
- [Ascend 950PR microbenchmark set](./ubenchx-huawei.md) covers the `/ubx/huawei/*` views of Huawei's Ascend 950PR, what the set shares with the Trainium3 and Blackwell ones, and the `hardware=huawei` API.
- [OperatorX](./operatorx.md) covers the GEMM and routed MoE explorer, compact comparison reads, artifact persistence, deployment, and local verification.
