---
name: write-inferencex-whitepaper
description: Use when asked to write, scaffold or update an InferenceX whitepaper, its executive-summary PDF, or its /whitepaper/[slug] landing page.
---

# Writing an InferenceX whitepaper

A whitepaper (cover plus two pages) anchors one headline economic claim to the live benchmark, and its landing page at `/whitepaper/<slug>` presents the same claim. `amd-mi355x-32b-revenue-per-gigawatt-kimi-k3` is the reference; open its registry entry and `examples/mi355x-kimi-k3.json` before starting. Compute the numbers once into the spec JSON, then copy them into the `WHITEPAPERS` entry in `packages/app/src/lib/content/whitepapers.ts`.

## Inputs and scope

- Ask for what is missing; do not invent it: the claim and the scenario it holds under (model, SKU, framework, operating point), the scope boundaries, the cost profiles (estimator tiers, or a custom $/GPU/hr with its provenance), a clean product render on white, and whether disclosures apply.
- Respect the user's scope: no competitor or framework bar "for context". Never name a third-party research firm in copy, PRs, commits or code comments.
- No disclosure or "commissioned by" line unless the user asks.
- Two scenarios fit the fixed page plan; more need a layout change.

## Numbers

- The headline must reproduce `/infx/profit-estimator-per-gigawatt` for the same model, SKU, framework, interactivity, utilization and cost tier.
- Pull the AgentX rows with the `inferencex` skill (latest run per config, correct trace, P90 interactivity, input/output split, cache hit rate). Interpolate the operating point with `.claude/skills/write-inferencex-blog/iso_interactivity.py`, the port of the chart's interpolation; it refuses to extrapolate.
- Formulas follow `packages/app/src/components/calculator/profit-estimator.ts`. Common mistakes: board TDP instead of all-in kW from the TCO model; cached input not billed at the cached price; $/M tok at 100% utilization next to revenue at 60%; calling a cost tier "double" when it is not exactly 2x.
- Take token prices from the model's OpenRouter page at the data date and record the URL. Compute break-even utilization for each cost profile, because reviewers ask.
- Recompute revenue per GW-year in a fresh shell before writing. Every number in prose comes from the spec or the registry, rounded the same way everywhere ($32.6B in body copy, "$32B" only in the title).

## Copy

- Length is the main quality lever. The PDF holds one Summary paragraph, one bold callout, two figures, four method bullets and one source line; the landing page carries the abstract, five findings, the method steps and assumptions.
- Lead with the number and its condition ("$32.6B of revenue per GW-year at P90 45 tok/s/user and 60% utilization"). Name the mechanism behind each finding, not its importance. No "delve", "robust", "seamless", "landscape", "leverage", "underscore", "pivotal", no "not just X but Y", no em-dash chains, no closing recap.
- Title: `<Vendor> <SKU> <Model> Can Generate Up to $<N>B of Revenue per GigaWatt per Year`. Cover line: `Published by SemiAnalysis InferenceX Team - <Month YYYY>`.
- The figure card title copies the estimator's verbatim (`<Model> Agentic Revenue & Profit Estimates per GigaWatt Per Year at P90 <N> tok/s/user Interactivity`), and cost-tier strings copy the estimator's `Cost Tier` values. Captions say what changed between figures and the resulting profit per chip-hour.
- The zh copy translates every field.

## PDF and landing page

```bash
SKILL=.claude/skills/write-inferencex-whitepaper; OUT=/tmp/wp-<slug>
python3 $SKILL/pipeline/cutout.py render.png $OUT/<sku>-transparent.png   # prints WxH for the registry
python3 $SKILL/pipeline/make_charts.py $SKILL/examples/<slug>.json $OUT
python3 $SKILL/pipeline/build_pdf.py   $SKILL/examples/<slug>.json $OUT
NODE_PATH=$(npm root -g) node $SKILL/pipeline/render_pdf.js $OUT          # paper.pdf + per-page bodyH/bodyBox
pdftoppm -r 60 -png $OUT/paper.pdf $OUT/pg
```

- Needs Python 3 with matplotlib, numpy, Pillow and scipy; Playwright Chromium on the global npm path; poppler. Start the spec by copying `examples/mi355x-kimi-k3.json`. Choose `y_max` so the tallest bar sits near 70% of the axis. Only `pipeline/assets/amd_mark.png` ships as a `vendor_mark`, so a paper for another vendor adds its own mark PNG first.
- On overflow, cut copy first, then shorten a caption, then reduce chart height; never shrink type below `build_pdf.py`'s sizes.
- Look at every rasterized page: title wraps, KPI tile alignment, chart label collisions, header trace against the title, footer trace against the page number.
- Make `cover.webp` from page 1 at 150 dpi.
- Landing page: put numbers in the registry, never in JSX; links go through the `whitepaper-links.tsx` components. Screenshot dark and light at 1440 and 390 widths and check for overflow, clipped text and low contrast.

## Not yet enforced

- `render_pdf.js` only prints overflow; check `bodyH == bodyBox` on both content pages yourself.
- Subtitle `Executive Summary - <Topic> Analysis` (plain hyphen) and no "White Paper" in the title.
- No orphan files under `public/whitepaper/<slug>/`: delete assets an earlier revision no longer references.
