# State Ownership

## URL and chart state

- The address bar of `/infx/inference` keeps only the parameters the page loaded with, so it does not describe the current chart. A full-document link out of the chart goes through `rememberChartStateInUrl()` and `withChartState()` in `packages/app/src/lib/routing/url-state.ts`, or Back returns to the old selection.
- `useUrlState` calls `refreshUrlParamsOnNavigation()` during render on purpose: providers read `getUrlParam` in `useState` initialisers and mount effects, which run before any parent's layout effect.
- `effectiveSelectedRunId` is validated against the runs of the effective model and precisions and never written back as the global run, so a precision-specific fallback cannot replace the run the user picked.
- The perf-ruler store persists only `chart-0`. The replay chart draws the same curve classes under the same provider, so a shared store would draw every ruler twice and let the replay's prune pass delete rulers the main chart still shows.

## Not yet enforced

- Components should read `effectiveScenario` and `effectivePrecisions`, which auto-correct invalid picks; the context still exposes the requested values.
- Live address-bar reads should go through `useClientSearch`; the overview and video dashboards add their own `popstate` listeners.
