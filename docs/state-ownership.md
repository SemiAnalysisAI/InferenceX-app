# State Ownership

Reference for agents modifying filter behavior. Explains which context to touch for a given change and how URL params are kept in sync.

## Provider State Map

The bare `/infx/inference` and `/zh/infx/inference` routes use a temporary redirect to
DeepSeek V4.1 Flash in `next.config.ts`. Explicit `g_model` share links bypass that redirect,
and all other query parameters are carried forward. The evaluation, historical, calculator,
fleet, first-token and cache-reuse pages open on the same model (`DEFAULT_ROUTE_MODEL`). The
profit estimators and PowerX have their own. The read-only inference API still requires an
explicit `model`.
Share links leave out options at their default, so changing a default changes what older links
open. `past-defaults-redirect.ts` lists the former defaults with the date each one changed, and
the proxy writes them out for links on the bare Inference and calculator routes whose run date is
older. Add a row there when a default changes. The model is the exception: links from the pages in
`FEATURED_MODEL_PAGES` always name it, and `unnamed-model-redirects.ts` opens older links that do
not on DeepSeek V4 Pro.
Tab navigation includes the retained model when returning to inference, so the
entry redirect does not reset a user's selection.
`GlobalFilterProvider` publishes the selected model to the client-only
`inference-navigation-state.ts` store. Tab navigation subscribes to that value,
including selections omitted from share URLs because they match an older default.
The store survives provider remounts but resets on a full page load.

Inference and the two profit estimators mount separate filter providers, so a tab
switch between them would otherwise rebuild the destination from route defaults.
`cross-tab-selection.ts` carries selections across that switch, and `TabNav`
builds the destination at click time because filter edits do not update the
rendered tab hrefs. Inference is the source of truth: leaving it records its full
share state and hands its model (when the profit estimator offers it), explicit
precision, explicit run date and explicit `i_active` hardware to the profit
estimator. The profit estimator may correct its model or precision to one with
agentic data, so leaving it restores the recorded inference view and applies only
the model, precision and legend picks the reader made there. Profit legend
visibility has no URL parameter, so the hardware travels as a client-only seed
that applies only to the same model. This is navigation state only: no URL
parameter, API contract or `inferencex-skills` behavior changes.

### GlobalFilterProvider

File: `packages/app/src/providers/GlobalFilterContext.tsx`

`GlobalFilterProvider` owns the state, but it does not publish one response-shaped
context value. Consumers subscribe through five independently memoized domains:
`useGlobalFilterSelection`, `useGlobalFilterActions`, `useGlobalFilterRun`,
`useGlobalFilterAvailability`, and `useGlobalFilterWorkflow`.

A model registered with `featureGated: true` uses the existing Konami UI feature
gate; no model is gated today. The provider retains a
requested model but publishes a safe effective selection while locked, including
on first render and after relock. It waits for gate hydration before synchronizing
the URL, so an unlocked deep link survives reload. Unofficial availability cannot
unlock a model. The root model boundary also blocks direct gated routes; public
discovery excludes them and client overview/search surfaces respect the gate.
Saved gated `g_model` selections on inference routes are canonicalized by the frontend
proxy before rendering, preserving locale and query parameters. This gives SSR and
the fresh client provider the same requested model without delaying public-model SSR.
Overview UI requests retain the complete matrix, then apply model visibility before
row scopes and toggle counts; the read-only API retains its original scoped responses.

While a requested gated model awaits hydration, its consumers, navigation-model
write and date-scoped workflow query wait too. Locked routes redirect directly
to the localized canonical Kimi K3 route, avoiding a transient bare-route default.
This is UI-only visibility, not authorization. Following PowerX, the read-only
API parameters, raw model registry and response data remain unchanged; the API
and packaged skills document this presentation-only parity exception.

Workflow query updates therefore do not notify selection or action consumers. Selection
updates do not notify workflow-only consumers. Components should subscribe only to the
domains they read.

`InferencePageIntro` reads the selected model and the live client pathname on the English
and Chinese inference pages. Model switches use shallow history updates, so the intro also
synchronizes the browser title, descriptions, social metadata, canonical URL, and language
alternates without remounting the chart. Server metadata remains defined by each route.
This is presentation-only: the read-only API and `inferencex-skills` model/filter contracts
and returned benchmark data are unchanged.

Availability owns explicit settled and error states. Consumers must distinguish an
unresolved request from a settled empty result. Inference fetches are gated on
`scenarioResolved` and render `availabilityError` rather than an indefinite skeleton.

The availability domain publishes the decoded `AvailabilityIndex` (`availability`), not
raw rows. Consumers filter its lines with `linesForModels` and read dates with
`datesOfLines`, which returns the sorted distinct dates of the given lines.

**Why here, not InferenceProvider**: Model, sequence, and precision are cross-tab. EvaluationContext consumes `selectedModel` and `availableModels` directly. If these lived in InferenceProvider, EvaluationProvider would need an indirect coupling or duplicate state.

**"Effective" values and auto-correction**: When a previously valid user selection becomes invalid after a model or scenario change, `effectiveScenario` / `effectivePrecisions` silently switch to the nearest valid option. Components always consume `effectiveScenario` / `effectivePrecisions`, never `selectedScenario` / `selectedPrecisions` directly. This prevents empty-chart states on filter transitions.

---

### InferenceProvider

File: `packages/app/src/components/inference/InferenceContext.tsx`

Depends on `GlobalFilterProvider` through its narrow selection, run, availability,
workflow, and action hooks.

The provider owns inference-specific effects and URL synchronization, then exposes
four independently memoized domains: `useInferenceData`, `useInferenceFilters`,
`useInferenceDisplay`, and `useInferenceActions`. Consumers must subscribe only to the
domains they read. Display changes stay in `useInferenceDisplay`, so a contrast or label
toggle does not notify filter-only or data-only consumers.

A model, sequence or precision pick gives the legend the new scope's default hardware
once it lands. The selectors show the pick at once and render the chart for it as a
transition, so until then the legend still shows the old scope. A click there would
commit first, and the reset would then undo it. So while a pick is pending,
`scopePickPending` (in `useInferenceFilters`) is true. Hardware actions (legend toggle,
remove, select all, best per SKU) do nothing, a `?preset=` link waits for the pick to
land, and the legends render `aria-busy` and `inert` with no layout change. The flag is
`useOptimistic` state, so React clears it when the pick's transition ends, including a
pick that lands on the scope already shown. The trade-off is that a click in that brief
window does nothing, instead of being applied and then undone. Tests that act on the
chart after a model pick wait for `inference-page-heading`, which renders from the
committed model, rather than for the selector label.

GPU-count (`i_label`), parallelism (`i_advlabel`), and concurrency (`i_conclabel`)
annotations are independent. Agentic and fixed-sequence charts default to curve
labels on and point annotations off. Parallelism is available outside Advanced.
The default-off Offloading Label control in Advanced uses `i_offloadlabel=1` to show
both the dotted-circle “KV offload ON” footer key and the dotted halos around
offloaded points, without hiding the points or filtering results. It applies to
official and unofficial data, GPU-history comparisons, and chart exports.
These are presentation-only controls: the read-only API and skills data contracts
keep every benchmark row and offload field unchanged.

Advanced also has a default-on Framework Line Label control (`i_frameworklabel=0`
to hide). It hides the framework suffix inside existing line labels, retaining
hardware names, precision, comparison dates and overlay run tags. It shares state
across the main chart, GPU-history comparisons, replay and exports, independently
of Line Labels. It does not filter frameworks or change read-only API data.

`useInferenceFilters` owns inference-only selection state. GPU selections and comparison
dates do not belong in global filter state because evaluation and reliability do not use
them.

**`usePerfRulerStore`** (perf rulers, `i_rulers`)

Completed Perf Rulers on the primary inference chart (`chart-0`) are provider state,
exposed through a dedicated `PerfRulerStoreContext`
(`packages/app/src/components/inference/perf-ruler-store.ts`) rather than the display domain: a
ruler commit would otherwise rerender every display consumer, and harnesses that mount
`InferenceContextsProvider` with static mock values would silently lose ruler
interactivity. The store is scoped to one chart id on purpose. The replay chart
(`replay-chart-0`) draws the same curve classes under the same provider, so a shared
store would render every ruler twice and let the replay's prune pass delete rulers the
main chart still shows. `ScatterGraph` binds when its `chartId` is `chart-0` (ChartDisplay
mounts it as the primary chart) and falls back to component-local state when no matching
store is present; the date-comparison `GPUGraph` keeps its rulers in component-local
state and never reads or writes `i_rulers`.

`ScatterGraph` reads `state`/`setState` from the store, so the existing reducers, refs,
and draw passes are unchanged. The one thing that moved is the axis reset:
`usePerfRulerAxisReset` adjusts state during the chart's render, which is only legal for
the chart's own state, so for persisted rulers the same reset (either axis metric changes
→ rulers, draft, and pending share-link rulers are cleared) runs inside the provider. Its
key, `persistedPerfRulerAxisKey`, describes the graph `ChartDisplay` renders as `chart-0`,
not `graphs[0]`: `graphs` is always `[interactivity, e2e]` and ChartDisplay shows the e2e
graph for every non-interactivity x mode, so the key picks the graph by `selectedXAxisMode`
(as `bestHwTypes` does), uses its `x_scale_field` (which carries the percentile), and folds
the mode itself in because the derived agentic modes override the e2e graph's x field inside
ChartDisplay only. The first chart definition (null → key) and a reload of the same axes
(key → null → key) are not axis changes, so share-link rulers survive the load.

Restoring from a link is a two-phase commit because of a load race. Rulers parsed from
`i_rulers` start as `pending`; data, `i_gpus`, and `?unofficialrun=`
overlays all arrive after the chart's first draw, and the chart prunes any committed
ruler whose curve path is absent from the DOM. The chart therefore commits a pending
ruler only once BOTH of its curve paths exist (hidden-at-opacity-0 counts as present, as
for prune), clamping the iso-x to the pair's overlap through the drawn paths. The commit
runs inside the perf-ruler D3 layer's draw pass (`drawPerfRuler`), not in a React effect:
the chart's first draw happens in a `D3Chart`-local re-render after its container is
measured, which re-renders nothing in `ScatterGraph`, so an effect keyed on the chart's
props could miss the first draw and leave resolvable rulers pending for the session. No
commit happens while the ruler mode is off (the power envelope forces it off on
non-measured axes; the mode-off effect discards pending rulers instead). Rulers whose
curves never appear stay pending — invisible and unserialized — until an axis change,
toggle-off, or clear discards them; this is a deliberate choice over a "data settled"
readiness predicate (fragile across the async order of availability, benchmark, overlay,
and derived-metric fetches). The visible cost is that a link whose curves the recipient's
view lacks lands with the ruler switch on and nothing drawn, and a later legend change on
the same axes can surface the ruler. A non-empty restore switches the ruler mode on for
that chart instance (rulers only render in mode) and fires
`interactivity_perf_ruler_shared_load` once per opened link, with `count` = the number of
rulers the link carried, the first time any of them renders — never per commit batch, so
the event counts links, not curve arrivals. Because the URL is read in a `useState`
initialiser, a retained-provider tab switch onto `/infx/inference?i_rulers=…` does not
re-import the param — the same limitation as the other `i_*` toggles.

**`useInferenceActions`**

All inference commands and setters. The context value and every exposed action keep
stable identities. The provider routes each stable action to the latest implementation,
so new availability or chart data cannot invalidate action-only consumers.

Run filtering remains inference-local. `filteredAvailableRuns` narrows global run
availability to the effective model and precisions. `effectiveSelectedRunId` is
validated within that set but is not written back through the global run action, so a
precision-specific fallback cannot replace the user's global run intent.

---

### EvaluationProvider

File: `packages/app/src/components/evaluation/EvaluationContext.tsx`

Depends on `GlobalFilterProvider` for model and global date intent.

Explicit evaluation date actions synchronize the global requested date only when that
date exists in inference availability. Global changes are reducer inputs rather than a
pair of bidirectional mirroring effects.

**Why a separate `selectedRunDate`**: Eval dates can differ from benchmark dates. EvaluationProvider maintains its own date and syncs it with `GlobalFilterContext` only when the date is present in inference availability, preventing a mismatch from breaking the inference chart.

---

## Comparison Date Mechanics

**Date stamping**: `useChartData` overwrites each row from a comparison query with `{ date: comparisonDates[i], actualDate: r.date }`. The `actualDate` field preserves the real DB date. Without this stamp, `activeDates` (keyed by user-selected date strings like `2025-01-15_h100-sxm`) would never match the rows' `date` field, so the toggle set would have no effect. `?unofficialrun=` rows are not date series, so `activeDates` never hides them; they follow `activeOverlayHwTypes`.

---

## URL State Synchronization

Source files: `packages/app/src/lib/routing/url-state.ts`, `packages/app/src/hooks/useUrlState.ts`, `packages/app/src/hooks/useChartContext.ts` (`useUrlStateSync`).

### Prefix convention

Prefixes name share scopes (see [Architecture](./architecture.md#url-state-persistence)), not owners. `i_seq` and `i_prec` are written by `GlobalFilterProvider` because selection state is owned by `useGlobalFilterSelection`, not InferenceProvider.

### Snapshot, external subscriptions, and writes

`url-state.ts` snapshots known share parameters at module load and leaves the address bar
as it loaded, so reloading a share link reopens the same view. Route-owned entry points pass
typed seeds where they render URL-controlled state on the server.

Live address-bar consumers use the shared `useClientSearch` external store. It subscribes
once to `popstate`, `CLIENT_SEARCH_CHANGE_EVENT`, and `CLIENT_PATHNAME_CHANGE_EVENT` through `useSyncExternalStore`;
components do not mirror search strings through independent effects.

`writeUrlParams` batches state serialization for 150 ms. `useUrlStateSync` and explicit
state actions write requested/user state, not derived fallbacks. A page that calls
`setLiveAddressBar(true)` (PowerX, from `ChartDisplay` while its layout is mounted) also gets
every flush written to the location through `rememberChartStateInUrl()` (`replaceState`, no
history entry), so its tab and options survive a reload or a copied address.

The mutable remount snapshot and explicit URL intent are separate. Debounced
filter writes update the remount snapshot so providers preserve current state,
but they do not become explicit share-link choices that block automatic
unofficial-run model selection. A real navigation rebuilds the explicit-intent
set from the destination URL.

### Carrying state across a full-document navigation

The two effects above combine into a trap: filter changes reach only the
in-memory `currentState`, and the address bar keeps only the parameters the page
loaded with, so **the URL of the `/infx/inference` history entry does not describe the
current chart**. Any full-document navigation away from the chart therefore loses
every change made since load. The module is torn down, and Back returns to the
loaded URL, which rebuilds from those parameters and the defaults.

The agentic point-detail links (`/infx/inference/agentic/<id>`, rendered by
`tooltipUtils.viewActionsHTML` and `legend-points-table.pointDetailHref`)
are exactly that: plain `<a href>`, deliberately, so browsers can offer
open-in-new-tab. Three helpers in `url-state.ts` bridge the gap:

| Helper                      | Used by                                                      | Why                                                                           |
| --------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `rememberChartStateInUrl()` | the point-click handlers (Scatter / GPU graph, legend table) | `history.replaceState`s the chart state onto the entry Back will return to    |
| `withChartState(href)`      | `agenticDetailHref()`                                        | appends it to the outbound link so the detail page can link back to that view |
| `currentChartSearch()`      | `withChartState()`                                           | resolves the tab through the `/zh` prefix, flushes pending writes, filters    |

The detail page reads the state back through `withChartState` (its own URL was
snapshotted into `currentState` at load), which is what
makes its "Inference chart" link land on the chart the reader left rather than
on defaults.

### Re-hydration on client-side navigation

`useUrlState` calls `refreshUrlParamsOnNavigation(pathname, search)` **during render**.
It runs at most once per navigation. `search` is the query the router opens the page
with, because a link renders its page before the address bar shows it.
The refresh first flushes pending debounced writes, then applies explicit
destination parameters over that current state. This prevents a rapid filter
change followed by a retained-provider tab switch from replaying the previous
selection.

That ordering also matters because providers read `getUrlParam` in `useState`
initialisers and mount effects, both of which run before any parent's layout
effect. With the hook-level refresh, every provider sees the params of the page
it actually landed on. A component that mounts late on the page on screen does not
replay a stale URL over subsequent filter changes. `GlobalFilterProvider` starts on
these values when a client navigation mounts it. Hydration has to match the server
HTML, so a document load applies them in the provider's layout effect.

A router push renders the destination before it writes the new URL. When the destination
renders a `useUrlState` component, a write still waiting for its debounce settles on the page
being left, whose URL is still in the address bar, so Back returns to that page with the pick.
The address-bar stores hear of that rewrite after the render, and not at all if the router has
committed by then. Two cases keep the old behavior. On Back or Forward the address bar has
already moved, so the write settles later on the page arrived at. A link to a page without a
`useUrlState` component, outside the dashboard shell, still loses a pick made in the last
150 ms.

Until the router commits, the page being left stays on screen. `showUrlStatePage` tracks the
page on screen. If a component of that page renders again, it gets its own state back, and the
destination applies its state again on its next render. Code that runs in an event handler on
the page being left in this window reads the destination's state. When `TabNav`'s switch stops
pending without committing, `dropPreparedNavigation` gives the page on screen its state back.

A profit estimator route's URL is its whole state, so opening one drops what the other pages
remember. `url-state.ts` sets those values aside and brings back the ones the next page does
not set itself. After a tab switch to inference only the other tabs' options come back, because
that href names every chart option it keeps. Back to a page the reader left for a profit route
shows it as it was left. Its values count as explicit there, so the filter provider that mounts
applies the run date and precisions too.

Comparisons, model pages and articles are about a model and chips of their own. They open on
those and their address, without what the dashboards remember. `url-state.ts` sets that aside and
the next dashboard gets it back, without what the reader changed on such a page. Only the language
switch, which opens the same page again, keeps those changes.

The lines a chart shows belong to its model: the legend selection, "Best per SKU" and a comparison
opened from the overview. When the reader leaves a chart, `url-state.ts` puts them away under that
model. The next chart opens on the lines its URL names, else on those the reader left its own model
with. Chips, dates, metric and quick filters stay, as after a pick in the model menu.

`TabNav` ignores a second click on the tab that is still loading, and a tab click that a later
click superseded. A click it ignores sends no `tab_changed` event.

### Share URL construction

`buildShareUrl()` preserves the exact current pathname, locale prefix, dynamic slug, and
hash. It filters parameters using `shareParamScopes` from the canonical dashboard route
registry and carries the canonical `unofficialruns` value from the live URL.

### Parameter registry

`UrlStateKey`, `URL_STATE_KEYS`, and `PARAM_DEFAULTS` in
`packages/app/src/lib/routing/url-state.ts` are the exhaustive parameter source of truth.
Dashboard scope membership is declared by `shareParamScopes` in
`packages/app/src/lib/routing/dashboard-routes.ts`. Tests enforce completeness and route-specific
share behavior, so this document deliberately does not duplicate a manually maintained
parameter table.

One entry needs a note on its encoding: `i_rulers` (inference scope, default `''`) is
`serializePerfRulers` output — `isoX|curveA|curveB` per ruler joined by `;`, where the
curve ids are the rendered roofline path identity classes (`roofline-<hwKey>_<precision>`,
`overlay-roofline-<hwKey>_<precision>_run<N>`, optionally `__<encoded date>`) and the
iso-x is in DATA space rounded to four significant digits. `parsePerfRulers` only accepts
curve ids of that identity-class shape — the shared `roofline-path` marker class or any
other zoom-group node would match many paths and draw a ruler between arbitrary curves.
Only committed rulers are serialized (never the draft or still-pending link rulers), and
the chart prunes them against the rendered curves, so a link written from one data set
degrades to fewer rulers, never to an error. Overlay ids depend on the run order in `unofficialruns`, which the share
link already carries.

`i_pcompare` (inference scope, default `''`) is the power comparison mode, `boundaries`,
`provisioned`, `all` (share links only) or `roles`, owned by `InferenceProvider` as `powerCompare` (display context) with
`setPowerCompare` (actions). It is written as `''` for `none`. It is deliberately NOT cleared
when the metric changes to one without a common axis for the siblings: the chart then draws
the metric alone and the Measured controls show a hint, so the link's intent survives a
detour through another setting. Which comparison rows a reader hid from the legend is
`ScatterGraph` component state (`hiddenPowerVariants`), never shared — see
[PowerX Permanent View](./powerx-permanent-view.md#comparison-series-i_pcompare).

`i_pbpoint` (inference scope, default `''`) is the set of per-chip compared points on the
Breakdown view: `seriesKey:concurrency` pairs joined by commas, one per chip
pinned by a column click in its drill-down, owned by `PowerAnalysisPanels` component state
(`comparedPoints`) and written through `useUrlState` whenever it changes (`''` when no chip
is pinned, so the parameter leaves the link). It is read once on mount; a pair naming a chip
or a concurrency the current view lacks is carried but applies to nothing. The comparison
interactivity itself (Compare At) is `i_at` (inference scope, default `''` for 80
tok/s/user), owned by `PowerXSurfaceProvider` context: read once on mount, written through
`writeUrlParams` on an explicit pick, and moving it clears every pin. See
[PowerX Permanent View](./powerx-permanent-view.md#powerx-layout).

`i_szat`, `i_szhr` and `i_szgpu` (inference scope, default `''`: 150 tok/s/user, 10 %
headroom, GB300 NVL72 or the top row) are the Sizing to measured power panel's Read at,
headroom and picked line, owned by `PowerXGwSizing` component state: read once on mount and
written through `writeUrlParams` on each change.

`i_costs` (inference scope, default `''`) is the custom chip prices, `chip:price` pairs joined by
commas (`b200:,gb300:3.25`), owned by `InferenceProvider` as `userCosts` (filters context) with
`setUserCosts` (actions). A pair without a number leaves that chip unpriced. Only prices that
differ from the published owning cost on the link's TCO basis are named, or from the rental price
if the value starts with `rental` (`rental,gb300:4.5`), so every other chip follows later price
updates. It is read once on mount, written on each edit, and leaves the link when another metric
than the two custom cost metrics is selected.

`i_putil` (inference scope, default `'100'`) is the Utilization input under Advanced on the
PowerX Energy tab, owned by `InferenceProvider` as `utilization` (display context) with
`setUtilization` (actions):

- Read once on mount by `parseUtilization`, which the views API shares: a whole percent from 10
  to 100; of a repeated key the first counts, and a malformed or out-of-range value reads as 100.
- Written on each change, so 100 leaves the link.
- `useChartData` and the unofficial-run overlay apply it only to energy-per-work metrics
  (`utilizationAppliesTo`).
- Off PowerX and under a GPU role it reads as 100, so the next URL-state write drops it from the
  Share link, as with `i_role`.

### Staged-result chart links

The staging workflow reads the successfully ingested run's model, workload,
precision and hardware scopes and reports one `chart-links` entry (`label`, `url`)
per visible Pareto line to InferenceX. The links use the same model and hardware
identity helpers as the chart, and combine `i_gpus` with the exact-run
`i_dates=YYYY-MM-DD~rRUN_ID` selection. A date entry alone does not enable GPU
comparison, so it cannot select the staged line.

Run-qualified entries always fetch their exact logical snapshot, even when the
main run picker selected that run. The base query can carry other runs forward
and stamps its points with a plain date; reusing it would lose the run-qualified
series key. This leaves ordinary date comparisons and unofficial-run overlays
unchanged.
