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
): number[] {
  const gaps = ticks
    .slice(1)
    .map((tick, index) => Math.abs(position(tick) - position(ticks[index])));
  const tightest = Math.min(...gaps.filter((gap) => gap > 0));
  const step = Number.isFinite(tightest) ? Math.max(1, Math.ceil(spacing / tightest)) : 1;
  return ticks.filter((_, index) => index % step === 0);
}
