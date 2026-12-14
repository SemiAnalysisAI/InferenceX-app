# PowerX Tutorial

`/pwx/tutorial` and `/zh/pwx/tutorial` render `packages/app/content/powerx/tutorial.mdx` and
`zh/tutorial.mdx` through
`compileBlogMdx(raw, locale, createTutorialComponents(locale, POWERX_TUTORIAL_WIDGETS))`. The pages
are the only rendering target; the files are not written for GitHub.

Who owns what:

- Shared with other guides under `src/components/tutorial/`: the article shell, MDX map, callout,
  widget frame and chips.
- Shared under `src/lib/tutorial/tutorial-content.ts`: the loader, metadata and JSON-LD.
- `tutorialIndexable` in the same file ties a guide's `robots` and its sitemap pair to its
  dashboard tab, so both pages are indexed and listed in the sitemap.
- PowerX supplies its `POWERX_TUTORIAL` config (`src/lib/powerx/tutorial.ts`) and widgets.
- The config is the whole per-guide surface: content path, route, SEO prefix, eyebrow, the tab the
  back link returns to, that link's analytics event, and the test-id prefix.

## Syntax

- Markdown with GFM, as in the blog.
- `<Callout kind="note">` (or `tip`, `important`, `warning`, `caution`) renders `TutorialCallout`,
  a ruled aside, not a card. Leave blank lines around the body so it parses as paragraphs.
- `<Widget name="<key>" alt="…" />` mounts an interactive widget (below).
- The FAQ is the last H2 and consists only of `<details><summary>` items.
- Front matter is exactly `title`, `description`, `updated` (`'YYYY-MM-DD'`).

## Page shape

The page is one reading column (`max-w-5xl` container, 72ch prose) with wider section rhythm than
the blog. The body opens with the ladder widget before the first H2, so the hero (eyebrow, title,
dek from front matter) is followed by the first visual. Every H2 gets a running number from the
`h2` override in `components/tutorial/tutorial-mdx-components.tsx`; there is no "On this page" list.

## One visual grammar

Every chart, diagram and readout uses the same three fills, declared by `GrammarLegend` and drawn
by `GrammarSwatch` (`powerx/widgets/widget-chrome.tsx`):

- **solid** = measured telemetry.
- **outlined** (hairline stroke, 14 % wash) = modeled by the power model.
- **dashed** = rated or assumed (TDP, all-in provisioned, PUE).

Hue carries the chip and comes from `useThemeColors().resolveColor(hwKey)`; the flow diagram has no
chip and uses `--brand`. Do not add a palette.

## Interactive widgets

`<Widget name>` takes a key of `POWERX_TUTORIAL_WIDGETS` (`src/components/powerx/widgets/index.ts`)
and renders that `'use client'` component with `locale` and `alt`, wrapped in `div[data-layout]` at
the registry's layout: `bleed` (container width: ladder, flow, measured-vs-modeled) or `column`
(72ch).

Widgets:

- `ladder` (hero): one chip per power-model system (`LADDER_HARDWARE`: H100, H200, B200, B300,
  GB200 NVL72, GB300 NVL72, MI300X, MI325X, MI355X) → `PowerLadder`.
  - Input: the validated Kimi-K3.1-Pro AgentX point nearest 50 tok/s/user (`LADDER_PRESET`, any
    precision; the PowerX default) from `/api/v1/views/inference`.
  - A chip with no such point gets a labelled example input at 60 % of TDP.
  - The chip is page state (`hardware-store.ts`, hash `hw`) that `load` and `worked-example`
    follow.
- `flow`: `FlowSvg`, hover or focus a node for its sentence; vertical under 640 px.
- `measured-vs-modeled`: `y_measuredJPerOutputToken` and `y_utilityModeledJPerOutputToken` for the
  same points, one emphasis toggle (hash `mm`), crosshair tooltip with the ratio.
- `load`: one slider (hash `ld`) from 0 W to TDP through `loadSweep`; a small-multiples strip shows
  which modeled parts follow the GPU and which stay flat.
- `views`: the four dashboard views as rows with what each reads, the controls it adds and an Open
  link, plus a Show As % of TDP row under Power Draw for its three panels.
  - Links come from `guideHref` (`src/lib/powerx/views-guide.ts`).
  - Its URL states are inlined so the dashboard's metric registry stays out of the tutorial
    bundle.
  - `views-guide.test.ts` holds them to the tab's own `selectPowerXView`, so a link opens exactly
    what clicking the tab would.
- `validity`: the five validator checks as `<details>` rows with reason code, audit fields, source.
- `run-config`: platform and topology visible, workload and strictness under "More options"
  (hash `rc`).
  - Output: one YAML block with Copy, citations in a muted line (`run-config.ts` returns them
    separately).
  - Each snippet is a real matrix entry at `INFERENCEX_CONFIG_REVISION`, cut to its first
    search-space row.
  - Strictness is best effort (no field), `power: true`, or `power: true` plus `cpu-power: true`.
  - Options the matrix or clusters reject are disabled with the reason, and an old hash moves to
    the nearest valid pick (`normalizeRunConfig`).
- `worked-example`: the hero's point as a compact ladder plus a six-value readout and three links.

Numbers come only from the power model port (`computeBasis` → `buildLadder`), `HW_REGISTRY`, or the
views API. Nothing measured is embedded in source. Every control tracks
`powerx_tutorial_<widget>_<action>`.

### Layout stability

Widgets never move the page. The server render cannot measure width and the views API answers
after paint, so anything sized by either reserves its final box in CSS:

- An SVG's height is mirrored by a container query (`BANDS` in `power-ladder.tsx`, the flow
  orientation, the chart height).
- A loading state renders the example invisibly in the loaded layout.
- Text that changes on hover or load sits in a box sized by its longest variant.
- Ladder label rows snap to the width bands, and each band reserves its tallest height across
  30–105 % of TDP, so a measured point lands in the example's box.
- `cypress/component/powerx-tutorial-layout.cy.tsx` fails on any reported layout shift.

### Adding a widget

1. Write the pure model in `src/lib/powerx/<name>.ts`.
2. Build the component on the shared `components/tutorial/widget-chrome.tsx` (`WidgetFrame`,
   `Chips`) and the PowerX `widgets/widget-chrome.tsx` (`CopyButton`, `GrammarLegend`, `useView`,
   `useWidgetHash`).
3. Register it with a layout in `widgets/index.ts`.
4. Add the `<Widget>` line to both `.mdx` files.
5. Add it to the layout spec.
