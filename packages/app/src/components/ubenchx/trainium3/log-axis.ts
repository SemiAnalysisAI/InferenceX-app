/** The most tick labels a log axis carries before it falls back to whole decades. */
const MAX_FINE_TICKS = 10;

/**
 * Domain and tick values of a log axis that holds every value from `min` to `max`.
 *
 * A short range keeps a small margin and labels 1, 2 and 5 times each power of ten. A long range
 * would crowd that way, so it is widened to whole decades and labelled at each power of ten; the
 * lowest and the highest label then enclose every point, instead of the first label sitting above
 * the smallest values. A point within the margin of an outermost decade pushes the domain past
 * that label by the margin.
 */
export function trainium3LogAxis(
  min: number,
  max: number,
): { domain: [number, number]; ticks: number[] | undefined } {
  if (!(min > 0) || !(max >= min)) return { domain: [1, 10], ticks: undefined };
  const domain: [number, number] = min === max ? [min / 2, max * 2] : [min / 1.3, max * 1.3];
  const fine: number[] = [];
  for (let e = Math.floor(Math.log10(domain[0])); e <= Math.ceil(Math.log10(domain[1])); e++)
    for (const step of [1, 2, 5]) {
      const value = Number((step * 10 ** e).toPrecision(1));
      if (value >= domain[0] && value <= domain[1]) fine.push(value);
    }
  if (fine.length <= MAX_FINE_TICKS) return { domain, ticks: fine.length >= 2 ? fine : undefined };
  const low = Math.floor(Math.log10(min));
  const high = Math.ceil(Math.log10(max));
  // The labels sit on whole decades. A point on or near the outermost decade still gets the
  // short range's margin, so its marker is not cut by the plot's edge.
  return {
    domain: [Math.min(10 ** low, domain[0]), Math.max(10 ** high, domain[1])],
    ticks: Array.from({ length: high - low + 1 }, (_, index) => 10 ** (low + index)),
  };
}
