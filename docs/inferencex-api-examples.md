# InferenceX API skill examples

## Install

- Needs Node 24+ and npm. Run from your project, then start an agent there. Queries need only public HTTPS: no checkout, API key or database credentials.
- Codex: `npm exec --yes --package @semianalysisai/inferencex-skills@1.2.0 -- inferencex-skills install --target codex`. Claude Code: same with `--target claude`.
- Installed copies never self-update: rerun with a newer version and `--force`, after saving local edits.

## Example requests

- Latest observations: "Show up to five latest available DeepSeek-V4-Pro observations, raw model dsv4, single-turn with 8192 input and 1024 output tokens. Include observation IDs, hardware, framework, concurrency, measurement dates and source links, and report the matching count before sampling."
- PowerX ([cookbook](../packages/skills/skills/inferencex-api/references/powerx.md)): "Export strictV2 PowerX data for DeepSeek-V4-Pro, raw model dsv4, 8192/1024 single-turn, with the full evidence bundle. Explain units and missing measurements."
- Empty selection: "Same export with exactly 7 input and 13 output tokens. If no rows match, keep the empty result and run the cookbook's same-scope diagnostic instead of another workload."
- AgentX ([cookbook](../packages/skills/skills/inferencex-api/references/agentx.md#start-with-agentx)): "List the replay datasets and their exact slugs, then export the latest AgentX summaries for DeepSeek-V4-Pro as JSON with response evidence. Show up to five result IDs with dates, hardware and trace availability."
- Provenance ([cookbook](../packages/skills/skills/inferencex-api/references/provenance.md)): "Where did InferenceX result <result ID> come from? Show its run, image and configuration, and read at most one 16,384-character log window."
- TCO ([cookbook](../packages/skills/skills/inferencex-api/references/tco.md)): "Compare DeepSeek-V4-Pro at 8192/1024 and 50 median output tok/s/user with my rates: b200 $3.60/GPU-hour, mi355x $1.80/GPU-hour. Preserve missing points and state the limits."
- Framework update ([cookbook](../packages/skills/skills/inferencex-api/references/releases.md)): "Did GLM-5 observations on MI355X change between two SGLang images? Match workload and configuration and save descriptive median TTFT differences with evidence."
- CollectiveX ([cookbook](../packages/skills/skills/inferencex-api/references/collectivex.md)): "Compare two existing CollectiveX runs as JSON, matching operation, backend, precision, topology and byte counts."
- Pareto frontier and hinterland: [recipe](../packages/skills/skills/inferencex-api/references/pareto.md).

## Reading the results

- The skill reads existing observations. It never launches benchmarks or grades answer quality.
- `avg_power_w` is mean watts per GPU; `joules_per_output_token` is whole-deployment GPU energy per output token. Neither is provisioned or facility energy. Do not add prefill and decode GPU counts when the roles share GPUs.
- A missing metric is not zero, and an empty selection does not prove that no benchmark ran.
- Deprecated models such as DeepSeek-V4-Pro stay queryable; their data, raw API contracts and saved links are unchanged.
- A dataset catalog entry alone does not establish which replay dataset a result used.
- TCO and framework comparisons are descriptive, not causal or statistical verdicts.

## Not yet enforced

- These install pins equal `packages/app/src/lib/api/published-inferencex-skills.json` and change only after public verification.
