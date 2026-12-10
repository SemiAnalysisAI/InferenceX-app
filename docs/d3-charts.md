# D3 Charts

## Rendering rules

- One animation system per property. Opacity animates only through inline CSS `transition: opacity 150ms ease`; d3 `.transition()` is for what CSS cannot animate (dot `transform`, roofline `d`). A d3 transition on a CSS-transitioned property restarts the CSS transition on every frame.
- A zoom handler dismisses a pinned tooltip with `dismissTooltip(true)`. The flag defers the state update by one animation frame, because a synchronous `setState` inside the handler re-renders mid-zoom.
- `dataIdentity` is built from point join keys only, so a metric change moves the bound points without an enter/update/exit join. Other changes go through `metricIdentity` or `displayIdentity`.
- Hot re-sync paths (data, metric and display phases, zoom frames, label placement) write through `setAttrIfChanged`, `setStyleIfChanged`, `setTextIfChanged` and `raiseInOrder` in `packages/app/src/lib/d3-chart/chart-update.ts`. An unchanged write still emits a `MutationObserver` record, which PostHog session replay serializes.
- Label loops write all text, then read every `getBBox()`, then write the rects. A read after a write forces a layout, so interleaving them costs one reflow per label.

## Not yet enforced

- Charts with the sticky top axis reserve `TOP_AXIS_BAND_PX + 4 + HINT_MIN_TOP_MARGIN_PX` as top margin; it is summed by hand at each call site instead of exported once.
