import type { ScaleContinuousNumeric } from 'd3';

// Leave room for a three-digit KiB label at the chart's 12px tick size.
const MIN_SPACING = 54;

export function hbmSizeTicks(
  sizes: readonly number[],
  scale: ScaleContinuousNumeric<number, number>,
) {
  const [min, max] = scale.domain();
  const visible = sizes.filter((size) => size >= min && size <= max);
  if (visible.length <= 2) return visible;

  // Reserve the last visible size before admitting intermediate labels.
  const last = scale(visible.at(-1)!);
  let previous = scale(visible[0]);
  return visible.filter((size, index) => {
    if (index === 0 || index === visible.length - 1) return true;
    const x = scale(size);
    if (x - previous < MIN_SPACING || last - x < MIN_SPACING) return false;
    previous = x;
    return true;
  });
}
