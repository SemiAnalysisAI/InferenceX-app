# State Ownership

## Not yet enforced

- Components should read `effectiveScenario` and `effectivePrecisions`, which auto-correct invalid picks; the context still exposes the requested values.
- Live address-bar reads should go through `useClientSearch`; the overview and video dashboards add their own `popstate` listeners.
