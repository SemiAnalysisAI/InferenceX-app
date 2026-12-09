# PowerX Permanent View

## Not yet enforced

- A point missing a boundary, role or sibling value is omitted, never drawn as 0.
- Parse runner timestamps (naive UTC) with `parseTelemetryTimestampUtc`, never `new Date(string)`; `components/gpu-power/chart-data.ts` still does.
