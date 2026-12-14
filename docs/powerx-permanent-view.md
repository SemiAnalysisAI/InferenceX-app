# PowerX Permanent View

How the PowerX article's power-boundary figures live on the PowerX tab (`/pwx`), which reuses the
`/infx/inference` chart engine with no second chart component. The measured-power UI, the four
power boundaries and their share links sit in the **Measured Energy** metric group, hidden until a
reader types ↑↑↓↓←→←→BA (the gate).

## Purpose

The article compares one deployment's power at four boundaries, where power is counted, from the
GPU board to the utility meter. Each reports W per GPU, J per output token and J per total (input +
output) token.

The dashboard already had GPU-measured telemetry (`measured*` metrics) and an ungated all-in
provisioned energy (`jOutput`). This view adds the other boundaries as ordinary y-axis metrics, so
every chart feature applies unchanged: zoom, tooltip, Perf Ruler, Optimal Only, Table, CSV, PNG,
`?unofficialrun=` overlay, share URL.

## Gate

The gate hides the Measured Energy group from the metric picker:

- The group is `gated: true` in `metric-registry.ts`.
- The boundary metrics are members of it (`POWER_BASIS_METRIC_CONFIG_KEYS` is spread into it).
- `ChartControls` hides a gated group while the gate is locked, unless the selected `i_metric`
  belongs to it.

A shared boundary link, for a reader who never unlocked the gate:

- On Historical Trends the chart renders.
- `/pwx` sends them to the landing page (`PowerXFeatureGate`).

## Boundaries

- [Data Transforms → Power boundaries](./data-transforms.md#power-boundaries) specifies
  formulas, null rules and the all-GPU normalization (`N_alloc` = prefill + decode GPUs for
  disaggregated rows).
- [PowerX System Power](./powerx-system-power.md) specifies the chassis and NVL72 tray models.

The ungated `jOutput` keeps its per-decode-GPU normalization. Its labels and the boundary metric's
`all GPUs` label tell the two apart in the selector, the availability list and CSV headers.

## Why the metric key carries the boundary

There is no `i_pbasis` URL parameter. The Boundary select in `MeasuredMetricControls` is
presentation over `selectedYAxisMetric`, like Per / Scope / Statistic / Display / Unit:
`measured-metric-config.ts` gives every Measured Energy key a `basis` (its boundary) and resolves
each control change to the nearest registered key.

Consequences:

- One share link per figure. `i_metric` already round-trips through every existing surface (share
  button, Historical Trends hand-off, Table, CSV header).
- Existing links are byte-identical: all `measured*` keys carry `basis: 'gpu-measured'`.
- A gated metric selected through a shared URL keeps its Measured controls, as the `measured*`
  siblings do.

On a derived boundary (not GPU measured):

- It publishes the `POWER_BASIS_FIELDS` quantities for the whole deployment: joules per output
  token and joules per total token, plus average watts on All in Measured.
- Per moves between output and total tokens.
- Choosing it keeps the current combination when it publishes that combination (GPU measured J per
  total token goes to the boundary's J per total token); otherwise the choice snaps to its first
  combination (average watts or joules per output token).
- Changing any other setting returns to GPU measured, so no control points at a key that does not
  exist.

The Y-axis dropdown's collapsed "Measured Power" / "Measured Energy" option for the other family
resolves through `changeMeasuredMetricConfig(key, { family })`, which keeps `basis`, so switching
family from the dropdown keeps the boundary. From a metric outside the measured families the option
opens on `MEASURED_METRIC_DEFAULTS[family]` (GPU measured).

The Boundary select tracks `inference_power_basis_changed { basis, family }` in addition to the
existing `inference_y_axis_metric_selected` fired by `ChartControls`. Its All in Measured option
carries the (i) help `ALL_IN_MEASURED_NOTE` (unmeasured components are modeled); the chart caption
states the same boundary, so the controls row has no separate footnote.

## J per active token

`y_measuredJPerActiveToken` divides the same GPU energy as J per total token by the tokens the
engine had to process: uncached prompt plus output.

- With `s` the cached share of prompt tokens, `1 / J_active = (1 − s) / J_total + s / J_output`,
  computed from the stored `joules_per_total_token` and `joules_per_output_token`
  (`lib/power/active-token-energy.ts`).
- It carries the same `power_valid` and disaggregated schema-2 gates (validity checks) and never
  changes either stored value.
- AgentX (`agentic_traces`) only. Fixed-sequence prompts share no cached prefix, so the metric is
  omitted there and the Per option is offered on the AgentX scenario only.

`s` is Measured on an aggregated row when all of these hold:

- The engine counted the same prompt tokens as the client: its `total_prompt_tokens` is within 1 %
  of requests × mean input.
- Each tier of its hit rate is a share in [0, 1]: the chip rate plus the CPU tier when KV offload
  is on, counted once for TRT-LLM, as in the tooltip's KV cache bar.
- The rate does not exceed the trace's theoretical rate, the most the trace can reuse.
- On a trace whose theoretical rate is above 0, the rate is above 0 too, since an engine that
  exports no hit counter stores 0.

The prompt-counter check exists because the engine's counter is summed over every scraped metrics
endpoint: a duplicated, double-role or partial scrape makes it disagree with the client totals, so
the hit rate from that scrape is not trusted.

Otherwise `s` is the trace's `theoretical_cache_hit_rate`, labelled Assumed:

- A disaggregated row is always Assumed: its stored rate averages prefill and decode workers, and
  decode workers count the KV they receive from prefill as hits, so it is not the prompt share
  prefill skipped computing.
- The real share is at most an Assumed `s`, so the value is an upper bound: the pinned card shows
  it as `≤` with a Why an upper bound note, and the hover card adds "upper bound" after the cached
  share.
- A point without a theoretical rate is omitted.

By surface:

- Hover card on this metric, pinned card, table, chart CSV and frontier points list: J/total token
  and the cached share with its Measured or Assumed source beside each J/active value.
- Views API: the value as `measuredJPerActiveToken`, with `measuredJPerTotalToken` and
  `cachedShareMeasured` or `cachedShareAssumed` beside it in the point's `metrics`.
- Horace He Metric toggle (uncached token basis): the value is computed before the toggle rescales
  J/total token, so the toggle moves neither it nor the stored J/total token shown beside it.
- Historical Trends: not offered, because a trend value blends points whose cached share may be
  Measured or Assumed, so it could not say which. Its Y-axis picker omits it, a selection carried
  over from PowerX shows a note instead of a chart, and `/api/v1/views/historical` returns 400 for
  `metric=measuredJPerActiveToken`.

## Median and P90 per query

Energy per query can be the mean, the median or the P90 of a point's requests, at the GPU, IT
and Facility boundaries. The control is Per-Query Statistic (Mean | Median | P90) under Advanced
when Energy Per is Query (`selectPowerXQueryStatistic` in `powerx-views.ts`).

Where the values come from:

1. The producer splits a point's window GPU energy across its completed requests by each one's
   active tokens (uncached prompt plus output).
2. It stores the median, the P90, the request count and the split source
   (`active_token_weight_source`).
3. The mean needs no split: the mean of the split is the stored J per query.

The split source sets the label a reader sees:

- Measured (`per_request`): the split used each request's cached tokens.
- Assumed (`uniform_share`): every request got the point's cached share.
- Assumed (`total_tokens`): the split ignored the cache.

Which points draw:

- Mean is the default, because every powered point has it. A link carrying a median or P90
  opens Advanced.
- A median or P90 exists only on rows ingested with the split. `queryEnergy` in
  `lib/power/query-energy.ts` keeps a split only with a positive median, a P90 at or above it,
  a whole request count and a known source.
- A point with the mean but no split is left out of Median and P90.
- The note under the control counts the rows Mean would show in the same view that have no
  split. The same view is the chart with or without Optimal Only, or the table, under the same
  legend, precisions and filters.

How each boundary is labelled:

- GPU median and P90 are Inference, as the control's (i) help and the cards' per-query line say.
- The axis label and table header carry only the unit, because "Inference" reads as the workload
  on this site. The Split by column says Measured or Assumed.
- IT and Facility scale the median and P90 by the same modeled over measured power ratio as the
  mean, so they are Modelled; Facility also has an Assumed PUE.

Where the statistic and its split show:

- Chart title: names the statistic, as in `Measured Wh per Query (P90)`. On PowerX the GPU mean
  reads `Measured Wh per Query (Mean)` through `powerXChartTitle`.
- Hover card: the split and its request count, when Median or P90 is plotted.
- Pinned card: the split and its request count, on every point that has a split.
- Table and chart CSV: the split and the request count beside a median or P90.
- Views API: `queryWeightSource` and `metrics.queryRequestCount` on median and P90 points only,
  and `queryEnergyOmitted`.
- Historical Trends: no median or P90, for the same reason as J per active token;
  `/api/v1/views/historical` returns 400 for them.

## Missing values

A point without a value for the selected boundary is omitted from that series only. The builders
never emit `{ y: 0 }`, and both the official and overlay paths filter by `metricKey in point`.

On the chart:

- Caption (`data-testid="power-basis-assumptions"`): names the boundary, the formula in words, the
  PUE constant and the chassis-model revision, so a screenshot records its method.
- Pinned tooltip's "Modeled system power" block (`tooltipUtils.ts` `modeledSystemPowerHTML`):
  renders only for `measured*` keys and the All in Measured keys (`isAllInMeasuredConfigKey`).
- On the two provisioned boundaries the caption is therefore the only per-chart provenance; it
  does not promise more.
- Empty state: when no point in the selection reports the selected telemetry axis, it says the
  selection has no measured GPU power (`noMeasuredDataHint`) instead of the generic hint.

## PowerX layout

`/pwx` and `/zh/pwx` render the shared `ChartDisplay` data pipeline and the same page chrome as
`/infx/inference`, so the two tabs read as one dashboard.

- PowerX writes the shared `i_metric` and `i_pcompare` state plus its own `i_role`
  ([GPU Role](#gpu-role-i_role)).
- Share links and `?unofficialrun=` overlays therefore work as on `/infx/inference`.

### Feature gate

PowerX sits behind the ↑↑↓↓←→←→BA feature gate. This is a client-side visibility flag, not
authentication.

- Uppercase `B` and `A`, no Enter: the letters are case-sensitive; use Caps Lock or Shift.
- Previously saved four-arrow unlocks are invalid when the updated app loads, so those visitors
  must enter the full code again.

What the gate controls:

- `/pwx` is a `feature-gated` route, so it is listed under **Hidden** only once the gate is
  unlocked.
- The AgentX point detail offers its PowerX view on the same condition.
- `PowerXFeatureGate` wraps `/pwx`, `/zh/pwx` and both tutorial pages. It renders nothing until it
  reads the gate on the client, and replaces a locked visitor onto the landing page (`/` or
  `/zh`), including after a relock.

What it does not protect:

- The gate lives in localStorage, so the server still sends the page and the read-only API is
  unchanged; the flag hides PowerX, it does not secure its data.
- An AgentX `?view=power` share link still opens that view for locked visitors.

### Header card

The header card (`DashboardSectionHeader` + `ChartControls`, as on `/infx/inference`) holds, top
to bottom:

1. Title and description.
2. The four views as a tab strip (`PowerXViewTabs`: Energy per Token, Power Draw, Breakdown, Over
   Time). `powerx-views.ts` maps each tab onto a metric + compare pair (see `selectPowerXView`).
3. The **Benchmark Config** fieldset: Model, Scenario, Precision through the shared selectors.
4. The **Chart Config** fieldset (`PowerXChartConfig`, in place of the Y-axis metric pick): the
   X-Axis Metric on Energy per Token and Power Draw, then the view's own controls (below).
5. The GPU Role on every view, under an **Advanced** disclosure (the legend's `DisclosureToggle`;
   closed on All GPUs, open when a link carries a role).
   - A control a role pins shows its lock, "Set by …" and "Why?".
   - They move to the Advanced header while it is closed.
6. The **Run context** (`WorkflowInfoDisplay`) and **Compare history** fieldsets. On Run context,
   Changelog sits at the far right as on `/infx/inference`.

Chart Config per view:

- Energy per Token: Boundary, Energy Per, and the Provisioned Bound toggle where rated lines exist.
- Power Draw: Boundary, Show As and Statistic.
- Breakdown: Compare At, Facility and Chart Style.
- Over Time: nothing more; its Concurrency, Highlight and Time Axis controls stay in the chart
  card.

Energy Per:

- The view opens on Energy Per: All tokens, J per input + output token, because aggregated serving
  shares GPUs between prefill and decode and cannot split their energy by phase.
- Only All tokens and Output carry the IT, Facility and rated boundaries (`ENERGY_METRICS` in
  `powerx-views.ts`).
- Active tokens: GPU measured on AgentX only; see [J per active token](#j-per-active-token).
- Query also carries the IT and Facility boundaries, and a link with its Median or P90 opens
  Advanced; see [Median and P90 per query](#median-and-p90-per-query).

On phones:

- The title row holds "PowerX" and an icon-only Share at its right edge, with the "How we measure
  power" card under the description.
- Benchmark Config keeps Model, Scenario and Precision in view.
- Chart Config, Run context and Compare history fold into "More chart controls" exactly as on
  `/infx/inference`.
- Under `md` the view tabs stay one underline row with short names (Energy, Power, Breakdown, Over
  Time) that fits 390 px without scrolling.
- Under `md` each Chart Config cell is the shared full-width native select
  (`SegmentedToggle variant="select"`), whose options read "label — hint"
  (`segmentedSelectOptionLabel`).

### Chart card

The chart card is AgentX's:

- Top: the h2 caption (model logo + title) and the Updated / Source line, with Chart/Table, Export
  and Reset at its top right.
- Beside the plot, in one 276 px column: the shared legend (no PowerX controls in the rail) or a
  clicked point's details.
- Footer: only the shared /infx/inference footer notes; the former collapsed "How we measure"
  details is gone, so there is no PowerX-specific note.
- The meaning of the GPU / IT / Facility tags (the basis pills) lives in each pill's `title`
  (`POWER_BASIS_TAG_TITLES`), not in prose.
- On phones the plot height is capped at 55 % of the viewport.
- A pinned point's "View power trace" action opens the Over Time view focused on that trace.

### Trace chart

Over Time is the base trace chart:

- Concurrency (`i_ptconc`, the most covered concurrency by default), Highlight and Time Axis sit
  in the card.
- Lines draw a centered 30 s rolling mean unless Raw 1-s Samples (`i_ptraw`) is on.
- Trace labels add the framework, parallelism or GPU count only where two drawn traces would read
  the same (`traceDistinctions`).

### Breakdown

Breakdown (`i_pcompare=breakdown`): the caption stays at the top of the card and the chip
comparison is the visual.

- The slider is Compare At (`i_at`, tok/s/user; default 80 clamped into the range the visible GPUs
  cover, `powerx/powerx-compare-at.ts`).
- It is presentation-only like `i_pbpoint` below, so the views API has no matching parameter.
- The stack legend above the bars is the only one.
- There is no boundary line chart on this view: the three boundaries are compared on Power Draw
  under Boundary: All.

The compared chip's drill-down (`PowerAnalysisPanels`):

- Shows the "across load" stacked bars / stacked area, drawn in the Chart Style Chart Config sets
  (`i_pbview`), with its Hardware select, TDP and All in Provisioned reference lines and PNG/CSV
  buttons.
- Is open inline under that chip's bar from the first render and follows the slider to whichever
  chip is nearest.
- Moves when you click a bar or pick another chip in the Hardware select.
- Collapse hides it for the session.

Chip rows keep a fixed order:

- Official lines in `HW_REGISTRY` order (the chart legend's, `orderBreakdownSeriesForDisplay`),
  unofficial-run lines after them in run order.
- A row never changes place when the slider moves or a chip is pinned.
- A chip with no point within 1.5× of the slider is named in the "Not benchmarked near" note.

### Per-chip compared point

Clicking a column of the open drill-down (stacked bars or stacked area) pins that chip's compared
point to that column (`i_pbpoint`).

Only that chip changes:

- Its row: bar, watts, `c<N> · <interactivity>` label, and a `×` marker whose `title` reads
  "Pinned to c<N> · click to follow the slider".
- The dashed outline in its drill-down.
- The parts list.
- The slider does not move and the other chips keep their slider-derived point.

How pins clear:

- The slider is the global control: moving it drops every pin.
- The Hardware select and Collapse keep the pins.
- The `×` marker unpins that chip alone.

The `i_pbpoint` value:

- `seriesKey:concurrency` pairs joined by commas (`b200_vllm|fp8:64`; `|run<N>` keys for
  `?unofficialrun=` lines), only for pinned chips.
- Read once on load; a pair naming a chip or a concurrency the view does not have applies to
  nothing.
- A presentation-only selector over data the views API already returns (`powerBreakdown=true`
  rows carry every point), so it adds no API selector.

### Touch

On a coarse pointer (`useIsCoarsePointer()`), the drill-down's hover label and tooltip give way to
a scrub. A mouse keeps the hover label and the click.

Scrubbing:

- A finger anywhere across the plot moves a solid rule to the nearest column
  (`nearestColumnIndex`, by column centre).
- The readout above the plot (`PowerBreakdownReadout`) reads that column: total W/GPU with its
  basis pill, `c<N> · <interactivity>`, and one chip per layer in stack order with the plot's
  swatches. Tapping a chip isolates the layer.
- The svg keeps `touch-action: pan-y`, so a vertical pan still scrolls the page; it is `none` only
  while a scrub is in progress.
- The plot's top margin is 16 px instead of 40 under the readout.

Tapping:

- A tap holds the column through the same compared-point pin as a desktop click (dashed outline,
  `i_pbpoint`) and nothing else.
- On touch a layer is isolated only from a readout chip, so the chart does not dim on the tap.
- The readout then says Pinned until the next scrub or the row's pin marker.
- The 44 px "Compare chips at N tok/s/user" button under the plot moves the slider to the
  readout's interactivity (the slider's own action, so every pin drops;
  `powerx_compare_at_scrub`). It is disabled while the slider already reads it.

### Breakdown on phones

Phones are PowerX under `md` (`useIsMobileViewport()`); from `md` up nothing changes.

Chip rows are 56 px cards (`data-layout="compact"`):

- First line: name and total W with its basis pill.
- Second line: `c<N> · <interactivity>` with the pin marker and "GPU NN%".
- One 8 px stacked bar with the same layer steps and hatches and no in-bar watt labels.

The parts list:

- Folds to its three largest IT parts by watts (the facility row always folds), plus an "All N
  parts · across load" row (`power-parts-toggle`, `aria-expanded`/`aria-controls`,
  `powerx_parts_expanded`) that opens the rest in place.
- Open, it shows 56 px rows (name, watts and share above the 8 px bar and the sparkline), keeps
  its order, and a tap pins a row where it is.
- When the list folds, a pinned part that sits in the remainder stays among the visible rows
  (`foldPowerPartRows`).
- The CSV export keeps every part.

With the touch readout above the plot, the drill-down plot is 260 px high instead of 380
(`PHONE_PLOT_HEIGHT`).

### Unplotted points

Points with measured GPU power but no modeled IT or Facility value are named, not dropped
silently. Every unavailable reason (`modelSystemPower` returning `unsupported`, including
`model-domain`) leaves no modeled watt figure, so there is no honest y position for a hollow
marker.

The chart notices carry `UnplottedPowerNote` instead:

- Built by `unplottedModeledPower` in `power-chip-coverage.ts` from the table's rows, in the same
  chip, precision, quick-filter, overlay-visibility and GPU Role scope.
- Content: a count, then one line per reason (the table's All-in Estimate Status labels) naming
  each chip with its point count.
- `?unofficialrun=` chips carry their run's legend color.
- Presentation only, with no API selector or field: the views API returns the same rows and
  reasons as `tableRows[].unavailableReason` for the IT and All in Measured metrics.

The wording follows what is on the plot:

- On the IT or Facility boundary (Boundary: IT or Facility): the points are not drawn at all ("Not
  drawn: N points …"), and "Show in table" opens the table, whose All-in Estimate Status column
  gives the reason per row.
- Under Boundary: All: the points keep their GPU position and only their IT and Facility lines are
  missing ("No IT (no PUE) or Facility line for N points with measured GPU power but no
  estimate").
  - The note does not claim they are drawn, because Optimal Only and axis limits can still hide a
    GPU point.
  - That table lists GPU rows without the status column, so the note has no table link.
- GPU and date comparisons draw no compare lines, so there the note only names points an IT or
  Facility chart leaves out.
- Embeds (`minimalChrome`) hide the Chart/Table toggle, so the note has no table link there either.
- The Breakdown view draws no scatter and keeps only its own "no system model" note.

### P0 additions (IT basis, headroom, load swings, labels)

#### IT-only basis

The IT-only basis (GPU plus modeled server, no PUE; `lib/power/power-basis.ts` `it-modeled`) is
`deploymentItWatts ÷ gpuCount`:

- From the same `modeledSystemPower` estimate B4 uses, i.e. the breakdown stack minus its
  `facility` part, never a new formula.
- `utilityModeledWatts = itModeledWatts × PUE` at every point.
- Metric keys `y_itModeledWatts` / `y_itModeledJPerOutputToken` carry the boundary through
  `i_metric` like the other bases: no new URL parameter, and old links are unchanged.
- `POWER_COUNT_LABELS` names the three boundaries GPU only / IT (no PUE) / Facility on PowerX:
  legend rows, pills, table series column, CSV.
- The scatter's line labels are the inference chart's label pills, one per GPU.
- The registry label is "All in Measured IT (no PUE)".

#### Boundaries on one chart

Boundary: All on Power Draw (and on Energy per Token under Energy Per: All tokens, Output or
Query) sets `i_pcompare=boundaries`:

- It draws all three per chip on one scatter (`COUNT_COMPARE_BASES`: GPU only solid, IT
  dashed, Facility dash-dot) with the Boundary legend section.
- The X-Axis Metric and Show As controls apply as on any Power Draw chart.

The **Provisioned Bound** toggle in Chart Config (Off | All-in provisioned):

- On the GPU-only metric it sets `i_pcompare=provisioned`, which draws exactly two lines per chip
  (`PROVISIONED_COMPARE_BASES`: GPU Level Measured solid, All in Provisioned dashed; no IT,
  Facility or GPU-level TDP line, to keep the chart readable).
- Turning it off returns to the single GPU-only series.
- The five-line `all` is reachable from share links only; turning the toggle off there returns to
  the three boundaries.

#### Pinned point and the Breakdown view

- **Pinned point**: changing the view or GPU Role releases the chart's pin
  (`PowerXChartPinSync`).
- **Breakdown** stacks IT plus the facility (PUE) part by default.
- The Include facility switch in Chart Config's Facility cell turns the PUE part off for IT only
  (`PowerXFacilitySwitch`, context state, not a URL parameter).
- `breakdownSeriesAtBoundary` derives the IT series from the breakdown, so the chip comparison,
  the drill-down and the tooltips agree.
- `FACILITY_PUE_NOTE` ("Facility = modeled IT power × assumed PUE") is the cell's tooltip and
  stays under the bars.
- Storage and out-of-rack networking are not listed as out of scope because they round to 0 %.

#### Headroom

**Headroom** = 1 − P90/TDP (Power Draw shown as % of TDP, no comparison).

Chart:

- `ScatterGraph` adds a `powerx-headroom` layer, beneath the lines, that shades between each
  chip's P90 line (P90 W × the point's own % TDP ÷ avg W) and 100 %.
- The y-axis reaches the rating, so the band ends at the dashed 100 % TDP line.
- Unofficial-run overlay lines get their own band in the run's color (`overlayRunColor`),
  filtered by `activeOverlayHwTypes`.

Table (`PowerXHeadroomTable`):

- Columns: avg W, P90 W, % TDP (P90) and headroom at 25 / 50 / 100 / 300 tok/s/user.
- Via `lib/power/headroom.ts` (`interpolateMetricAtInteractivity`), so the numbers
  match the chart's iso-interactivity readings; outside the measured range is "—".
- One row per overlay line and run follows the official rows (`runIndex`, run-colored dot, the
  run tag in the label).
- A CSV button (`source` column: official / unofficial) and one example sentence read
  from the official points.
- The views API serves the official rows with `headroom=true`.

#### Sizing to measured power

`PowerXGwSizing`, under the headroom table, sizes a gigawatt of GPU power at P90 × (1 + headroom)
against 1 GW ÷ TDP.

Inputs:

- Read at (`i_szat`, default 150 tok/s/user, presets 25 / 50 / 100 / 150 / 300): the
  interactivity of each line's P90 W, read through `lib/power/gw-sizing.ts` (`buildHeadroomRows`
  at that one interactivity, so the reading matches the table).
- Headroom (`i_szhr`, default 10 %, slider 0 to 60 %).
- Picked line (`i_szgpu`, click a bar; GB300 NVL72 by default).

Panels:

- Left: one bar per line with the gain and the GPU counts, overlay lines in their run color.
- Right: the picked line's GPUs per GW over headroom, the rating as a dashed line and the
  break-even headroom TDP ÷ P90 − 1 as an open dot.
- The headline counts the lines that gain nothing at the chosen headroom.

Coverage:

- Read at presets no line covers are disabled.
- A share-link pick no line covers reads at the nearest covered preset (log scale) with a note,
  without rewriting `i_szat`.
- Lines left out at the Read at are named under the controls.
- The views API serves the official rows with `sizing=true` (`sizingAt`, `sizingHeadroom`).

#### Load swings

`PowerLoadSwings` (Over Time, PowerX only) shows `lib/power/load-swing-stats.ts` per visible
trace in a table under the chart:

- Columns: peak, min, pre-window P5, window mean, P5/P95, max Δ1s / Δ5s in W and % TDP, ramp
  up/down W/s, volatility = std ÷ mean.
- Telemetry gaps are counted, never bridged.
- Pre-window P5 (`stats.preWindowP5`) reads the samples before the window (startup and warmup,
  or up to 60 s on a `power_audit_*` bundle), which can include requests, so it is not an idle
  measurement.
- The legend's × 72 per NVL72 Rack switch scales the table and rescales the y-axis.
- Per-point CSV / JSON links go to `GET /api/v1/gpu-metrics-point/stats?id=N[&format=csv|json]
  [&scale=gpu|nvl72][&role=all|prefill|decode|split]`, which runs the same function over the
  same stored buckets (`storedPowerSeries`).
- The caveat line under the chart reads "1 s samples · single node · inference only ·
  sub-second swings not captured".

#### Labels

`PowerBasisPill` (GPU / IT / Facility) tags readouts, table headers, the breakdown totals and the
tooltip's power-model block. Each pill's `title` is the tag's one-clause meaning (Measured GPU
power · GPU + modeled server, no PUE · IT × PUE).

## Video scenario (`i_seq=video-clip`)

VideoGenX measured power is a third scenario kind, Video (`video-clip`, `scenarios.ts`), next to
fixed-seq and agentic:

- Picking a video model in the model selector (its own "Video generation" group, offered on
  `/pwx` only) selects it; picking a token model leaves it.
- The inference views API rejects `scenario=video-clip` and points at
  `GET /api/v1/views/video?view=powerx`, which returns the same rows from the same transforms
  (`videoPowerXView`).

### Where the rows come from

- `videoPowerXCells` in `video-powerx.ts` is `/vgx`'s `resultProjection` cut by `chartedCells`
  under its default selection, so each GPU shows one engine, its BF16 winner's (else the first
  selected precision's), and no view compares engines.
- `videoPowerXPoint` maps a cell onto `InferenceData`.
- A cell whose power fails `cellPower` keeps its row without measured fields, so it is listed as
  not plotted rather than drawn at zero.

### Keeping video code off other routes

`video-powerx.ts` reads `/vgx`'s results code, so nothing mounted on every route imports it
statically: a static import would add it to every route's first-load JS, which
`check:route-budgets` measures. The lazy paths:

- The inference chart and Breakdown read the axes from `video-powerx-axis.ts` (no
  `components/video-benchmark` imports) and load the transforms with `useVideoPowerXModule` only
  on `/pwx`.
- `use-video-history.ts` loads the leaf `read-first-history.ts` inside its query, because an
  `import()` of History's own modules keeps all their exports in every bundle that imports them
  statically, such as `/vgx`'s.
- The per-GPU split is a `next/dynamic` chunk.
- The global filter holds only a slot for the video models it offers (`setVideoOffers`). The
  `/pwx` pages fill it (`VideoPowerXOffers`) and clear it on unmount, so no other route carries
  History or the transforms.
- `/vgx`'s PowerX link comes from the leaf `video-powerx-href.ts` for the same reason.

Every route still carries the video entries in shared registries, counted in the
`check:route-budgets` limits:

- the `video-clip` scenario
- the per-clip metrics
- the video model names
- the `i_vx`/`i_vwork`/`i_vpoint`/`i_vat` URL keys

### Modeled power and energy per clip

- IT and facility power come from the server model token rows use (`modelVideoSystemPower` in
  `video-system-power.ts`, imported only by `video-powerx.ts`), fed each deployment's measured W
  per GPU.
- A deployment smaller than one chassis takes its GPUs' share, as AgentX does.
- Hardware the model does not cover (A100) shows the same unavailable reason.
- The model has no video operating state, so video assumes `fixed-seq-len` with the CPU modeled
  and scale-out off. The scatter tooltip's Operating state line marks it "(assumed)".
- `y_measuredKjPerClip` is History's GPU energy over valid clips.
- IT and facility per clip are that energy × modeled W ÷ measured W (`CLIP_BASIS_FIELDS` in
  `power-basis.ts`).
- The Boundary control (GPU, IT, Facility, All) and the provisioned bound work as for tokens.

### Axes and controls

- The x axis swaps as agentic's does (`i_vx`): time to generate one clip (P50 s, default), videos
  per GPU-hour, or GPUs.
- `i_vwork` picks the `/vgx` workload; its menu names workloads as `/vgx` does
  (`workloadMenuLabels`: by resolution unless two share one).
- The video scenario opens with every GPU. Energy per token opens without H200 because its joules
  per token flatten the other chips; per clip it sits beside them.
- Chart Config has no Energy Per toggle (a clip is the only unit), no Statistic (no P75/P90) and
  no GPU role; Provisioned sits under Advanced.
- Video Compare At (`i_vat`) reads on the X-Axis Metric's axis and step, has no presets, defaults
  to the geometric middle of the covered span and clears when the axis changes.
- Run date and Compare history pick benchmark runs and are hidden.
- A benchmark availability or workflow failure does not fail the video chart (`chartLoadState`).

### Views

- Power Draw plots W per participating GPU and % of TDP.
- Headroom (`PowerXVideoHeadroom`) is one row per deployment, because a video deployment has no
  interactivity axis to read the token grid at. It uses the token formulas with the observed peak
  History records in place of P90.
- Breakdown is the token Breakdown (`PowerChipCompare` → `PowerBreakdownPanel`): each GPU's bar is
  its deployment nearest Compare At, stacked as the modeled parts on the measured GPU watts.
- The GPU row of the parts list opens the deployment's per-GPU kJ per clip by role
  (`PowerXVideoGpuSplit`).
- Over Time (per-GPU traces) reads one deployment's artifact through `videoPowerTelemetry`,
  chosen in a deployment select (`i_vpoint`, registry GPU order).
- It opens on the point pinned on the chart, else the GPU count most GPUs ran on the first GPU in
  legend order (`videoPowerDeployments`), as token Over Time opens on its most covered load.

## Article figure → share link

Base: `/pwx?g_model=<model>&i_seq=8k/1k&i_prec=<precision>` plus the hardware legend
selection. Append per figure:

- 1, measured power over the benchmark job: `&i_metric=y_measuredPowerTimeline`
  (Display → Timeline, see below).
- 2, H200 W/GPU, GPU / IT / Facility + rated lines:
  `&i_metric=y_measuredAvgPower&i_pcompare=boundaries` draws GPU Level Measured and All in
  Measured; the rated lines are on the timeline (`&i_metric=y_measuredPowerTimeline`, all-in
  switch `&i_ptutility=1`).
- 3, H200 J/output token, all four boundaries:
  `&i_metric=y_measuredJPerOutputToken&i_pcompare=all` (single boundary: the matching
  `…JPerOutputToken` key).
- 3b, H200 J/total token, all four boundaries:
  `&i_metric=y_measuredJPerTotalToken&i_pcompare=all` (single boundary: the matching
  `…JPerTotalToken` key).
- 4 / 5, B200 vs B300, GB200 vs GB300 at fixed X: `&i_metric=<measured key>&i_rulers=<x>`
  (Perf Ruler, T1).
- 6, prefill vs decode W/GPU: `&i_metric=y_measuredAvgPower&i_role=split`.
- 7, reconstructed request energy, prefill share:
  `&i_metric=y_measuredJPerOutputToken&i_role=split` (prefill share in the clone's tooltip).

### Old `/infx/inference` links

Inference Performance no longer offers power metrics. `src/proxy.ts` redirects old
`/infx/inference` links to `/pwx` with the same query (`lib/routing/powerx-redirect.ts`) when they
carry:

- a measured `i_metric`;
- a power-tier filter (`i_power`) with no metric. These land on the Power Draw scatter
  (`i_metric=y_measuredAvgPower`), as such links used to chart power.

### View PowerX

Pinned official dashboard points offer **View PowerX** when the feature gate is unlocked or a
measured-metric share link is active. The dialog:

- loads lazily in-page and reads the existing `GET /api/v1/gpu-metrics-point?id=N` API,
  without entering a run ID or changing chart filters;
- also works in the hardware/date comparison view;
- spans the recorded job (including startup/warmup) in the per-chip chart and statistics, not
  just the audited serving window;
- does not request AgentX server-metric overlays for fixed-sequence points;
- shows missing telemetry as unavailable, not zero power.

Unofficial points have no database ID, so they retain **View power trace**, which resolves their
run/audit provenance automatically.

## Comparison series (`i_pcompare`)

`i_pcompare=boundaries|provisioned|all` overlays sibling series on the selected metric without
changing it:

- default `''`, "Off".
- `boundaries`: GPU Level Measured, All in Measured IT (no PUE) and All in Measured.
- `provisioned` (the PowerX Provisioned Bound toggle): GPU Level Measured and All in Provisioned
  only.
- `all` (share links only): the three boundaries plus both provisioned bounds.
- `i_pcompare=breakdown`: the PowerX Breakdown view (per-chip stacks at one interactivity);
  overlays nothing.
- legacy `roles`: rewritten to `i_role=split` (below).

`utils/power-compare.ts` is the single source:

- `useChartData` and the `?unofficialrun=` processor (`processOverlayChartDataWithClipping`)
  both call `expandPowerCompareSeries`.
- It appends one clone per sibling to every base point: same `x`, `y` taken from the sibling's
  field, `powerVariant` set.
- Base points stay untouched, so a chart without a comparison is byte-identical to before.
- A point lacking a sibling's value contributes nothing to that series (never a 0), so each
  boundary's and role's availability rules carry through unchanged.

## GPU Role (`i_role`)

`i_role=all|prefill|decode|split` (default `all`, omitted from the URL) is the one GPU Role
control on every PowerX view (All GPUs · Prefill · Decode · Prefill vs decode).

### What a role draws

1. `resolvePowerXRole({ metric, compare }, role)` (`powerx/powerx-role.ts`) pins the selection a
   role needs, with `compare: 'roles'`:
   - Energy becomes GPU-only J per output token (prefill may keep J per input token,
     role-local).
   - Power Draw becomes average W per GPU or % of TDP.
2. `expandPowerCompareSeries` clones each disaggregated point into its prefill and decode pools
   (GPU groups per phase).
3. The role keeps only its pools (`split` keeps both).

- Rows with no pool telemetry (aggregated serving: every GPU does both) are listed as aggregated
  chips (聚合), never drawn and never 0.
- A role hides the all-GPU line, so its first pool's line carries the GPU's label pill.
- The dashed and dotted line styles in the legend name the pools.

### When no row splits

When no row of the selection has pool telemetry (`powerRoleSplit` in `InferenceContext`,
`hasPowerRoleData` over the official and unofficial-run rows):

- the three role options are disabled;
- `PowerXRoleNoData` under the control says why and links the models with prefill/decode
  results;
- a role picked earlier or carried by a link stays in `i_role` (`storedPowerRole`) while every
  view draws All GPUs, and applies again on a selection that splits.

### Views API

The views API takes the same control as `role` on:

- `GET /api/v1/views/inference` (`lib/views-api/power-role.ts`);
- `GET /api/v1/gpu-metrics-point/stats` (`poolSubsetSeries`), for Over Time load swings.

The contract is in the
[dashboard views reference](../packages/skills/skills/inferencex-api/references/dashboard-views.md).

### Old role links

`rewriteLegacyPowerRoleParams` rewrites old role-specific links in the page state and in
the `/infx/inference` → `/pwx` redirect (`lib/routing/powerx-redirect.ts`). An explicit `i_role`
wins. The views API applies the same rewrite to old `metric` keys.

| Old link                                   | Rewritten to                                       |
| ------------------------------------------ | -------------------------------------------------- |
| `i_pcompare=roles`                         | `i_role=split` (Breakdown)                         |
| `i_metric=y_measuredPrefillAvgPower`       | `i_metric=y_measuredAvgPower&i_role=prefill`       |
| `i_metric=y_measuredDecodeAvgPower`        | `i_metric=y_measuredAvgPower&i_role=decode`        |
| `i_metric=y_measuredPrefillJPerInputToken` | `i_metric=y_measuredJPerInputToken&i_role=prefill` |
| `i_metric=y_measuredDecodeJPerOutputToken` | `i_metric=y_measuredJPerOutputToken&i_role=decode` |

## Power timeline (Display → Timeline)

`y_measuredPowerTimeline` is the third value of the Measured Power **Display** control
(`watts` / `tdp` / `timeline`, `MeasuredPowerDisplay` in `measured-metric-config.ts`).

- Its registry field aliases `measuredAvgPower`, so the point set, the Table view and the share
  link are those of the measured average.
- Only the chart body changes: `ChartDisplay` renders `ui/PowerTimeline.tsx` instead of
  `ScatterGraph` when the resolved config is `display: 'timeline'`.

### Join

Each validated row's `power_audit.source` is `power_validation_<name>.json`. Two collectors
publish the telemetry behind it (`utils/powerTimeline.ts`):

- Single-node runners upload one `gpu_metrics_<name>` CSV artifact per config
  (`benchmark-tmpl.yml`), so the source names the artifact exactly (`telemetryArtifactForPoint`).
- Slurm / Dynamo disaggregated runners upload one `power_audit_<RESULT_FILENAME>` bundle per
  concurrency sweep. The API cuts it into one series per `power_validation_*.json` the bundle
  contains (`components/gpu-power/power-audit-bundle.ts`) and labels each with that file name in
  `series.source`.

`joinPowerTimeline` matches `series.source` before falling back to the artifact name.

- Nothing is matched by hardware or concurrency.
- Rows whose telemetry is missing (expired artifact, bundle over the download cap, another
  collector) are not drawn, never estimated.
- Trace keys are `<runId>:<name>` (`traceKeyForPoint`), unique per point in both collectors.

### Fetch

One request goes per workflow run in the visible points (`planPowerTimelineRequests`, at most
`POWER_TIMELINE_MAX_RUNS`), narrowed with `prefix=` to the common RESULT_FILENAME prefix so a
nightly sweep's other models are not downloaded.

- `/api/gpu-metrics?series=power` first uses persisted telemetry and returns one-second per-GPU
  buckets (`components/gpu-power/power-series.ts`, ~1 MB for a 25-config run instead of ~27 MB of
  raw rows).
- Ingest precomputes those buckets per artifact (`gpu_power_series`), so stored runs skip reading
  samples.
- Missing stored telemetry falls back to artifacts; database failures are explicit errors. See
  [PowerX telemetry storage](./data-pipeline.md#powerx-telemetry-storage-gpu_metric_-migration-016)
  for cache freshness, coverage and targeted repair.
- Runner timestamps are UTC wall clock and are parsed as such (`parseTelemetryTimestampUtc`);
  `new Date('2026/09/12 20:19:57')` would read browser local time and misplace the audit window.

Runs go in this order (`prioritizeRun` / `prioritizeRuns`), so an overlay the user asked for, or a
pair left visible for comparison, is never the run that gets dropped:

1. a deep-linked trace's run;
2. runs holding a point the legend shows (`?unofficialrun=` overlay runs before official ones);
3. runs whose points are all hidden.

### Legend with overlays

Once `?unofficialrun=` data is in, the chart reads `localOfficialOverride`. So the timeline legend
writes the unified selection (`setUnifiedOverlaySelection`, `computeToggle` solo semantics)
exactly as `ScatterGraph` does; the context's `toggleHwType` alone would change nothing visible
there.

## Analysis panels

The role and system power breakdown panels on the PowerX tab's Breakdown view live in
`ui/PowerAnalysisPanels.tsx`. Their read-only API fields (`rolePoints`, `powerBreakdowns`), the
API-only power fit (`powerFits`) and the API-only equal-service comparisons are described in the
[dashboard views reference](../packages/skills/skills/inferencex-api/references/dashboard-views.md).

### Breakdown panel

The breakdown panel (`ui/PowerBreakdownPanel.tsx`) draws one hardware line at a time, grouped
like the scatter legend (`hwKey` + precision).

- Chart style: share parameter `i_pbview=area|bars`, stacked area by default, owned by
  `ui/ChartDisplay.tsx` and passed in.
- The vendor color marks the Hardware select dot, the area's top edge and its total dots.
- The x-axis is the chart's own interactivity axis (including the AgentX P90/P75 trace-derived
  axes), or median interactivity when the chart plots something else.
- Points sit in evenly spaced slots labelled with their interactivity, so a sweep's points
  bunched at low interactivity stay readable.
- Each point gets a stacked bar, or a point on a stacked area, of its All in Measured W/GPU split
  by `deploymentBreakdownWatts` (see [system power](./powerx-system-power.md#per-point-breakdown)).
- TDP and All in Provisioned are dashed reference lines, not stacked values.
- Bar width comes from the room to the neighboring points and carries no data.
- The concurrency label sits above each total; both are hidden when bars are too close to read.

### Layers

The plot draws six layers, not twelve parts (`POWER_BANDS` and `powerBandsOf` in
`utils/power-breakdown.ts`), in stack order with measured at the bottom:

1. Measured GPU (`gpu`)
2. Measured CPU (`measuredCpu`, NVL72 Grace sockets or x86 RAPL packages with socket telemetry
   only)
3. Server parts (`cpu`, `memory`, `nic`, `nvswitch`, `storage`, `other`)
4. Fans + PSU loss (`fans`, `psuLoss`)
5. Network share (`network`)
6. Facility overhead (`facility`, only when the facility is counted)

An empty layer is left out.

- Layers step down in opacity of the hardware color like the Profit Estimator's stacked bars
  (`POWER_BAND_OPACITY`: 0.9, 0.72, 0.5, 0.34, 0.2, hatch tint 0.18).
- Every modeled layer is hatched at its own stripe angle (`HATCH_ANGLE`: 45°, 135°, vertical,
  horizontal for the facility) like its loss segment; measured layers are solid.
- The chip comparison's legend repeats each layer's swatch with Measured or Modeled; its segments
  are the same six layers on each chip's colour (a folded layer's `title` lists its parts) and
  share the highlight.
- The per-column tooltip lists the layers top first with their subtotal in bold, and the parts of
  a layer that folds several (Server parts, Fans + PSU loss) under it.
- Unofficial-run series take the run colour (`overlayRunColor`) for the layers, the hatches, the
  list and the sparklines.

### Parts list

The parts list (`ui/PowerPartsList.tsx`) holds the per-component detail beside the plot (under it
below `lg`): one row per non-empty part of the chip at the compared point.

- Heaviest first, the facility overhead last under a rule.
- Each row:
  - a bar in its layer's tint (dashed left edge when modeled);
  - the watts;
  - the share of IT (the facility row: its share of the facility total);
  - a 72×18 sparkline of that part across the chip's points on its own 0..max scale, the
    compared point dotted.
- The row's `title` says Measured, Modeled · fixed or Modeled · moves with load
  (`POWER_PART_BEHAVIOUR`, pinned by `system-power-model.test.ts`).
- The list follows the slider and the Hardware select as the plot's dashed outline does.

### Highlight and pinning

- Hovering a layer, a legend row or a list row raises that layer (its step and hatch stay, its
  edge thickens) and fades the others to 0.25 (`usePowerLayerHighlight`, a layer target or a part
  target that carries its layer).
- A click pins; Escape or a click on the plot unpins.
- A column click pins that chip's compared point for the row, the outline and the list
  (`i_pbpoint`, see [PowerX layout](#powerx-layout)) without moving the slider.
