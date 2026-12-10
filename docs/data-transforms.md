# Data Transformation Pipeline

## Derived fields and allocation

- A derived chart field is written only when finite and positive; otherwise its key is omitted, never `{ y: 0 }`. Metric filters drop points by `metricKey in point`, and `remapInferencePoint` falls back to raw throughput when a key exists with an unusable value.
- `createChartDataPoint` writes the derived fields in place, in a fixed order, into the one literal that holds the entry. Spreading a separately built object made V8 copy about 40 keys per point through its slow path.
- The trend pipeline builds its long-lived objects without object or array literals: `chartMetric` spreads a template, `TrendBucket` and `MeasuredTrendPoint` are classes, and arrays spread from `[...NO_POINTS]` or come from `map`. V8 pretenures a literal's allocation site into the old generation, which raised repeated metric changes to 429 MB of RSS against 254 MB.

## Not yet enforced

- Arrays ranked by `bestSeriesPerSku` are cached by identity and must not be mutated; nothing freezes them.
- The power bases of one point are expected to order as B3 ≥ B4 ≥ B1 and B2 ≥ B1, for W/GPU and J/out. `power-basis.test.ts` asserts only B4 > B1, so a change that breaks the rest passes.
- A new metric's disaggregation caveat and its cost or power source notes come from literal sets in `packages/app/src/components/ui/chart-display-helpers.tsx` (`POWER_SOURCE_METRICS`, `OUTPUT_COST_METRICS`, `INPUT_COST_METRICS` and the per-GPU comparisons), not from `METRIC_REGISTRY`. A metric added only to the registry renders without them.
