/**
 * A time axis that is log base 10 in two pieces, joined at a breakpoint.
 *
 * The first piece (`from` to `breakpoint`) takes the share `split` of the axis and the second
 * (`breakpoint` to `to`) the rest, so a short onset can take as much room as the long tail after
 * it. `position` is 0 at `from`, `split` at `breakpoint` and 1 at `to`; a value outside the axis
 * continues the piece it lies beyond.
 *
 * The page gives the chart these positions on a linear axis and labels the ticks with the times,
 * so zoom, pan, hover and export work as on any linear axis.
 */
export interface PiecewiseLogAxis {
  /** Where a time sits on the axis: 0 at its start, 1 at its end. */
  position: (value: number) => number;
  /** The time at a position. The inverse of `position`. */
  invert: (position: number) => number;
}

export function piecewiseLogAxis({
  from,
  breakpoint,
  to,
  split,
}: {
  from: number;
  breakpoint: number;
  to: number;
  split: number;
}): PiecewiseLogAxis {
  if (!(from > 0 && from < breakpoint && breakpoint < to))
    throw new RangeError('piecewiseLogAxis: expected 0 < from < breakpoint < to');
  if (!(split > 0 && split < 1)) throw new RangeError('piecewiseLogAxis: expected 0 < split < 1');
  const joint = Math.log10(breakpoint);
  // Axis share per decade, before and after the breakpoint.
  const before = split / (joint - Math.log10(from));
  const after = (1 - split) / (Math.log10(to) - joint);
  return {
    position: (value) => {
      const decades = Math.log10(value) - joint;
      return split + decades * (decades <= 0 ? before : after);
    },
    invert: (position) => {
      const share = position - split;
      return 10 ** (joint + share / (share <= 0 ? before : after));
    },
  };
}
