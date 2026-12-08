import type { InferenceData } from '@/components/inference/types';
import { powerBreakdownInteractivity } from '@/components/inference/utils/power-breakdown';
import { isPositive } from '@/lib/power/power-basis';

/**
 * Compare at: the interactivity (tok/s/user) the Breakdown bars read at. It lives in the
 * URL as `i_at`; the parameter stays out until a value is picked.
 */
export const POWERX_COMPARE_AT_DEFAULT = 80;
export const POWERX_COMPARE_AT_PRESETS = [50, 80, 130, 200] as const;
/** The `i_at` limits; the slider and number field span them while no covered range is known. */
export const POWERX_COMPARE_AT_MIN = 1;
export const POWERX_COMPARE_AT_MAX = 400;

/** `i_at` → tok/s/user. Missing, malformed or non-positive values read as the default. */
export function parsePowerXCompareAt(raw: string | null | undefined): number {
  if (!raw) return POWERX_COMPARE_AT_DEFAULT;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return POWERX_COMPARE_AT_DEFAULT;
  return clampPowerXCompareAt(value);
}

/** Whole tok/s/user inside the limits. */
export function clampPowerXCompareAt(value: number): number {
  return Math.min(POWERX_COMPARE_AT_MAX, Math.max(POWERX_COMPARE_AT_MIN, Math.round(value)));
}

/**
 * The interactivity range every GPU can be read at: the overlap of the per-GPU ranges, or
 * the full span when they do not overlap. Null when no GPU has a positive value.
 */
export function powerXCoveredRange(
  perGpu: readonly (readonly (number | null | undefined)[])[],
): readonly [number, number] | null {
  const ranges = perGpu
    .map((values) => values.filter(isPositive))
    .filter((values) => values.length > 0)
    .map((values) => [Math.min(...values), Math.max(...values)] as const);
  if (ranges.length === 0) return null;
  const lo = Math.max(...ranges.map(([min]) => min));
  const hi = Math.min(...ranges.map(([, max]) => max));
  if (lo <= hi) return [lo, hi];
  return [Math.min(...ranges.map(([min]) => min)), Math.max(...ranges.map(([, max]) => max))];
}

/** The covered range of the plotted rows, at the interactivity the Breakdown reads them at. */
export function powerXCoveredRangeOfRows(
  rows: readonly InferenceData[],
  xField: string | undefined,
): readonly [number, number] | null {
  const { value } = powerBreakdownInteractivity(xField);
  return powerXCoveredRange(
    [...Map.groupBy(rows, (row) => row.hwKey).values()].map((gpuRows) => gpuRows.map(value)),
  );
}

/**
 * The whole tok/s/user span of the Compare at slider and number field: the covered range, or
 * the `i_at` limits while none is known. It depends on the data alone, never on the value
 * held, and Compare at is always read inside it, so no pick leaves every GPU without a bar.
 */
export function powerXCompareAtBounds(
  range: readonly [number, number] | null,
): readonly [number, number] {
  if (!range) return [POWERX_COMPARE_AT_MIN, POWERX_COMPARE_AT_MAX];
  return [clampPowerXCompareAt(range[0]), clampPowerXCompareAt(range[1])];
}
