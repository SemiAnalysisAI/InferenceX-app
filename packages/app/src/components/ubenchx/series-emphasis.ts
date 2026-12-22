import { emphasizeSeries } from '@/lib/d3-chart/series-emphasis';

interface SeriesReference {
  series?: readonly string[];
  seriesKeys?: readonly string[];
}

export function applySeriesEmphasis(svg: SVGSVGElement, hovered: string | null): void {
  emphasizeSeries(svg, hovered);
  emphasizeSeries(
    svg,
    hovered,
    '.trn3-band, .huawei-gemm-row, .huawei-aicpu-point',
    (_, { dataset }, key) => (dataset.band ?? dataset.accelerator ?? dataset.origin) === key,
  );
  emphasizeSeries<{ seriesKey?: string; gpuKey?: string }>(
    svg,
    hovered,
    '.point, .trn3-scatter, .trn3-spread, .trn3-open-marker, .trn3-flag',
    (point, _, key) => (point.seriesKey ?? point.gpuKey) === key,
  );
  emphasizeSeries<SeriesReference>(
    svg,
    hovered,
    '.trn3-reference',
    (ref, _, key) => (ref.series ?? ref.seriesKeys)?.includes(key) ?? true,
  );
}
