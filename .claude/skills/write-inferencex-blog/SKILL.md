---
name: write-inferencex-blog
description: Use when asked to draft or write an InferenceX benchmark blog post (GPU, framework, precision or model comparison, or a PR-driven performance change).
---

# Writing an InferenceX blog post

A post anchors one headline number to a dashboard Pareto chart, verified per-concurrency tables, and the upstream PR that caused it. Before drafting, read these reference posts in `packages/app/content/blog/` for voice and arc: `inferencex-v2-nvidia-blackwell-vs-amd-vs-hopper.mdx` (series voice), `mi355x-glm5-fp8-sglang-40-cheaper-than-b200.mdx` (AMD-vs-NVIDIA cost with MTP and non-MTP tables), `mi355x-qwen3-5-sglang-v0-5-12-up-to-17x.mdx` (version-bump time series with `_unreachable_` cells).

## Sources and numbers

- Ask the user for the dashboard CSV, the chart image, the preset ("instant link") URL, the upstream framework PR, the InferenceX recipe PR, any tweet framing, and for cross-vendor or cross-generation posts a `/infx/gpu-specs` radar screenshot of just the compared SKUs. Push for the CSV before writing.
- Source priority: the user's CSV, then the chart image, then the public API (`inferencex` skill) as a sanity check and for fields the CSV lacks (TPOT, run IDs, image tags).
- Check ISL/OSL from the data, not the chart header; the title, lede, tables and caption all use the same workload. From history, take the highest `run_attempt` per `github_run_id`, then the latest date per config, concurrency and ISL/OSL.
- Look up model specs (total and active parameters, experts and top-K, attention type, context window, release date) with WebSearch and cite the source; never carry them over from an earlier generation.
- Cost: `$/M tok = TCO $/GPU/hr × 1e6 / (3600 × tok/s/GPU)` with the `costh` rate from `HW_REGISTRY`, so tables match the chart. For a cost ratio r, the saving is 1 − 1/r, computed from unrounded costs: 1.421x is about 29.6% lower cost, not 42.1%.
- Bandwidth: always say uni-directional and convert Gbit/s to GB/s in the same sentence. NVLink 5 is 900 GB/s uni-di per GPU, ConnectX-7 is 400 Gbit/s = 50 GB/s uni-di, so the ratio is 18x. `gb200-nvl72-kimi-k2-5-vllm-wide-ep-3x-vs-b200.mdx` (lines 25 and 116, and its zh sibling) still says 36x; flag it.
- Iso-interactivity values come only from `python3 .claude/skills/write-inferencex-blog/iso_interactivity.py` (JSON on stdin; options in its docstring), never from your own interpolation. Pass $/M tok with `"reciprocal_of": "throughput"`. Put every TP recipe of one hardware in one points list. A `null` result renders as `_unreachable_` and its ratio as `_∞_`.
- With only a chart image: point labels are GPU counts, not concurrency; read 5–7 (interactivity, value) points per curve, feed them to the helper, and say in the post that the per-concurrency tables need a fresh CSV dump to match the chart.

## Post structure

- Slug: `{hardware}-{model}-{framework}-{claim}` or `{framework}-{version}-{hardware}-{model}-{claim}`, plus a comparator when relevant. Images go in `packages/app/public/images/{slug}/`, named for their content (`benchmark`, `{system}-rack`, `{topology}-topology`, `{feature}-timeline`, `specs-radar`), each as a `-light.png`/`-dark.png` pair (same file twice if only one exists); never `figure1`.
- Title: SKUs, model, headline ratio and the interactivity where it peaks ("GB200 NVL72 vs B200 on DeepSeek R1 670B: Up to 4.4x Throughput per GPU at 125 tok/s/user"). Subtitle: one sentence with the mechanism and the workload (precision, ISL/OSL). Frameworks, MTP and recipe details go in the body. Set `date` and `publishDate` to the same date and cite it in the lede. Copy the tag pattern of the closest reference post.
- Order:
  1. Lede, no heading: the headline number and workload in the first sentence, peak ratio in bold; then the upstream PRs, optionally ending with a short framing line.
  2. `<DashboardCTA href="{preset URL}">` so the click lands on the exact comparison.
  3. Hero `<Figure>` of the chart (light/dark, an alt text naming model, precision, ISL/OSL, both SKUs and toggles), before any prose.
  4. Model paragraph, then one paragraph on why this PR matters on this hardware. Architecture diagrams go right after the prose that motivates them.
  5. `## On-Paper Specs`, cross-SKU posts only: an intro noting the radar normalizes each axis to the cross-vendor maximum, the radar figure (caption names which SKU sets the compressed axes), and a table from `packages/app/src/lib/catalog/gpu-specs.ts` with rows HBM capacity, HBM bandwidth, dense FP4/FP8/BF16, scale-up BW per GPU (uni-di), scale-up world size, scale-up domain HBM capacity and bandwidth, and TCO, each with a B/A ratio; FP4 is `—` when a SKU lacks it. Then one paragraph bounding perf/$ between (FP8 ratio)/(TCO ratio) compute-bound and (HBM BW ratio)/(TCO ratio) memory-bound, and saying where the measured lift lands.
  6. `## What Shipped to Make This Happen`: each PR linked as `{org}/{repo} PR #{n}`, author, merge date, what it does, per-hardware fusion strategy, activation flags and the PR's own numbers; upstream first, recipe second.
  7. `## The Numbers`: workload, disaggregation, measurement date, cost formula and TCO values, then one table per (hardware, framework, spec method, TP, GPU count): reference first, headline winner second, fillers, then non-MTP. Columns `Conc | tok/s/GPU | tok/s/user | TPOT (ms) | $/M tokens`, right-aligned, every measured concurrency, rounded 1/1/2/2 decimals.
  8. `## Iso-Interactivity Cost Comparison`: "interpolated along each SKU's Pareto frontier", then 5–8 rows of `Interactivity | {A} $/M tok | {B} $/M tok | {A}/{B}` with the peak row bold. The first row has two real numbers; include a row where the gap narrows or flips, then explain why the gap peaks there and state the inversion plainly.
  9. The same hero `<Figure>` again, identical, followed by a `[Live chart]({preset URL})` link.
  10. `## What's Next…`: what the result does not cover, with links, closing with one sentence on where it is definitive.
  11. `## Acknowledgments` with X and GitHub handles, then the same `DashboardCTA` again.
  12. `<JsonLd>` FAQPage with five questions: headline ratio, what the PR does, why the gap peaks there, whether it holds for the other variant, what is not covered. Numbers match the body verbatim.
- A live `<HardwareChart>` follows the dashboard's engine guard, so it never overlays vLLM and SGLang lines for the same chip. When a table quotes a line the chart hides by default, say so next to the chart.

## House style

- Numbers carry the post. No "incredible" or "massive", and no vague positions such as "the middle of the curve": write "at 125 tok/s/user" or "in the 75–175 tok/s/user band", headings and captions included.
- Never name the interpolation method or chart code in reader-facing text; say "interpolated along each SKU's Pareto frontier".
- Do not use the "X, not Y" construction for emphasis. State X; if Y is a plausible wrong guess, address it in its own sentence or let the table answer it.
- Explain why around tables; do not restate their numbers in prose. Write 1–3 short paragraphs per explanation and expand only on request.
- Active voice; present tense for measured results, past for shipped PRs. Write "tok/s/user"; pick "$/M tokens" or "per million tokens" and stay consistent; spell out MTP (Multi-Token Prediction speculative decoding) once.
- Names: B200, H100, H200, B300, GB200 NVL72, GB300 NVL72, MI300X, MI325X, MI355X; SGLang, vLLM, TRT-LLM (TensorRT-LLM formally), Dynamo TRT-LLM, Dynamo vLLM, Dynamo SGLang, `mori-sglang`. Use em-dashes, not `--`.
- Link upstream and recipe PRs every time. Put cross-links (`/infx/gpu-specs`, earlier posts, TCO model) beside the sentence that earns the click, once, never in the lede. Save non-coverage for "What's Next".

## Review and handoff

- Do not commit, push or open a PR until the user explicitly approves; the numbers carry their name.
- Start the review editor as soon as the draft exists: `node .claude/skills/write-inferencex-blog/editor.mjs packages/app/content/blog/{slug}.mdx &`, then open http://127.0.0.1:4747/. It auto-saves the browser buffer, so before you edit the file on disk, tell the user to close the tab or press "↻ Reload from disk", or their stale buffer overwrites your edit. Stop it (`lsof -ti tcp:4747 | xargs -r kill`) before committing.
- Write the zh sibling at `packages/app/content/blog/zh/{slug}.mdx`.
- Bugbot flags numeric overstatement and claims the tables contradict; fix them in a follow-up commit.

## Not yet enforced

- No test rejects interpolation-method names (`monotone`, `Hermite`, `Steffen`, `spline`, `curveMonotoneX`, chart file or function names; 单调, 样条) in posts. Existing hits you must not copy: `mi355x-glm5-fp8-sglang-40-cheaper-than-b200.mdx:110`, `mi355x-qwen3-5-sglang-v0-5-12-up-to-17x.mdx:18,144`, `gb200-nvl72-vs-b200-disagg-deepseek-r1-fp4-dynamo-trt.mdx:157`, and their zh siblings.
- FAQ JSON-LD answer text must be plain text: no Markdown, emoji or curly quotes.
