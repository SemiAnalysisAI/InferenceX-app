# Typography

## Rules

- Chart font sizes are numeric px from `CHART_TYPE` in `packages/app/src/lib/d3-chart/typography.ts` (`px()` for `.attr('font-size', …)`), never CSS variables: the PNG export bakes `var()` only for colour attributes, so a CSS-variable font size collapses in exported images.
- Labels, kickers and legends use title case, `text-xs font-medium text-muted-foreground` and normal tracking. Headings weigh 500 or 600 at most and get hierarchy from size and colour. `tracking-heading` is for `text-4xl` and larger, `tracking-eyebrow` for easter-egg themes only, and mono for code, IDs, hashes, commands and numeric meta.
- `text-2xs` and `text-3xs` have no paired line-height on purpose: dense tables inherit theirs.
- A Card is a solid surface. Do not nest a bordered panel in a Card just to group, and never put a chart in a Card that only adds a border.
- Radii nest: `rounded-xl` for page and section surfaces, `rounded-lg` for panels, `rounded-md` for controls, `rounded-sm` for items inside a control. A child is never rounder than its parent.
- Two to five fixed options render as visible `aria-pressed` toggles; a long or data-driven multi-choice list uses `MultiSelect`; a segmented control holds one value.
- Reuse `Stat` (not a local `StatCard`), `EmptyState`, `InfoHelp`, `ControlPanel` and the shared controls in `packages/app/src/components/ui/`.
- Reading pages wrap in `ARTICLE_PAGE_CLASS`, or `READING_PAGE_CLASS` with a sidebar, plus `READING_TOP_CLASS`. Body text uses `READING_TEXT_CLASS` and inline links `READING_LINK_CLASS`; muted colour is only for an explicit lead.

## Not yet enforced

- Chart font-size literals outside `src/lib/d3-chart/` bypass `CHART_TYPE` and are not gated.
- `uppercase` with wide tracking on labels is not gated.
