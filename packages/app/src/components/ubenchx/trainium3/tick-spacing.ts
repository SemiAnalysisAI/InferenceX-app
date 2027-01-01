/**
 * The ticks of an axis that fit side by side. When two neighbouring ticks are drawn closer than
 * `spacing` pixels, every second (third, …) tick is kept, counted from the first, so the labels do
 * not run together on a narrow plot. The step follows the tightest pair, not the number of ticks
 * in view, so panning a zoomed chart does not change which ticks are kept.
 */
export function spacedTrainium3Ticks(
  ticks: readonly number[],
  position: (value: number) => number,
  spacing: number,
  stride: 'nth' | 'power-of-two' = 'nth',
): number[] {
  const gaps = ticks
    .slice(1)
    .map((tick, index) => Math.abs(position(tick) - position(ticks[index])));
  const tightest = Math.min(...gaps.filter((gap) => gap > 0));
  const minimum = Number.isFinite(tightest) ? Math.max(1, Math.ceil(spacing / tightest)) : 1;
  // With 2^n intervals, doubling the stride keeps both ends labeled as the plot narrows.
  const step = stride === 'power-of-two' ? 2 ** Math.ceil(Math.log2(minimum)) : minimum;
  return ticks.filter((_, index) => index % step === 0);
}

/**
 * The same for ticks that are not evenly spaced, such as the measured sizes of a sweep: a tick is
 * kept when it is drawn at least `spacing` pixels after the last one kept, counted from the first.
 * Where the ticks crowd only in one stretch of the axis, only that stretch is thinned.
 */
export function gapSpacedTrainium3Ticks(
  ticks: readonly number[],
  position: (value: number) => number,
  spacing: number,
): number[] {
  const kept: number[] = [];
  let last = Number.NaN;
  for (const tick of ticks) {
    const at = position(tick);
    if (kept.length > 0 && Math.abs(at - last) < spacing) continue;
    kept.push(tick);
    last = at;
  }
  return kept;
}
