import type { ScaleContinuousNumeric } from 'd3';

const LABEL_GAP = 10;

export function hbmSizeTicks(
  sizes: readonly number[],
  scale: ScaleContinuousNumeric<number, number>,
  labelWidth: (size: number) => number,
) {
  const [min, max] = scale.domain();
  const visible = sizes.filter((size) => size >= min && size <= max);
  if (visible.length <= 2) return visible;

  // The shared axis shifts the last label left if it would overhang the plot.
  const last = visible.at(-1)!;
  const lastWidth = labelWidth(last);
  const lastLeft = Math.min(scale(last) + lastWidth / 2, scale.range().at(-1)!) - lastWidth;
  let previousRight = scale(visible[0]) + labelWidth(visible[0]) / 2;
  return visible.filter((size, index) => {
    if (index === 0 || index === visible.length - 1) return true;
    const x = scale(size);
    const half = labelWidth(size) / 2;
    if (x - half - previousRight < LABEL_GAP || lastLeft - (x + half) < LABEL_GAP) return false;
    previousRight = x + half;
    return true;
  });
}
