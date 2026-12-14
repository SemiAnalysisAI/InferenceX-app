/**
 * Constants and number formats the Blackwell views share. The measurements are in SM clock cycles
 * and in TB/s; nanoseconds and percentages are computed from them here, once, for the page and
 * the read-only API alike.
 */

/** The SM clock the repository's plots convert cycles to nanoseconds with (`GPU_CLOCK_MHZ`). */
export const BLACKWELL_CLOCK_MHZ = 1965;

export function blackwellCyclesToNs(cycles: number): number {
  return (cycles * 1000) / BLACKWELL_CLOCK_MHZ;
}

/** The powers of two from the first at or above `min` to the last at or below `max`. */
export function blackwellPowerOfTwoTicks(min: number, max: number): number[] {
  const ticks: number[] = [];
  for (let value = 2 ** Math.ceil(Math.log2(min)); value <= max; value *= 2) ticks.push(value);
  return ticks;
}

/**
 * A bytes-in-flight tick as a bare number of KiB ("0.375", "64"), as in the repository's figures:
 * the axis label carries the unit once.
 */
export const blackwellKibTick = (bytes: number) => `${bytes / 1024}`;

/** Pixels such a tick label needs before the next one starts. */
export const BLACKWELL_BYTES_TICK_SPACING = 32;

export const blackwellTbps = (value: number) => value.toFixed(2);
export const blackwellPercent = (value: number) => `${value.toFixed(1)}%`;
export const blackwellCount = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 0 });
