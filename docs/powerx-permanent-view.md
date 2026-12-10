# PowerX Permanent View

## Matching and exports

- The power timeline joins telemetry to a row only by the exact `power_validation_<name>.json` source or `gpu_metrics_<name>` artifact name (`joinPowerTimeline`). Nothing is matched by hardware or concurrency, and a row whose telemetry is missing is not drawn, never estimated.
- `packages/app/scripts/export-modeled-system-power.ts` takes complete raw API responses. Retain every scoped row, including unsupported hardware and missing or invalid power, and never mix a current snapshot into the frozen article campaign.
- When a revised power model needs inputs that were never recorded, those rows stay unavailable until the gap is resolved. Never attach a new benchmark's power to an older benchmark's throughput.

## Not yet enforced

- A point missing a boundary, role or sibling value is omitted, never drawn as 0.
- Parse runner timestamps (naive UTC) with `parseTelemetryTimestampUtc`, never `new Date(string)`; `components/gpu-power/chart-data.ts` still does.
