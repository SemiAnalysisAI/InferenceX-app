import { select } from 'd3';

import { setStyleIfChanged } from '@/lib/d3-chart/chart-update';

interface SeriesReference {
  series?: readonly string[];
  seriesKeys?: readonly string[];
}

/** Fade the whole mark, keeping its fill, stroke and hit area intact. No data join or zoom reset. */
export function applySeriesEmphasis(svg: SVGSVGElement, hovered: string | null): void {
  const chart = select(svg);
  const dim = (mark: SVGElement, matches: boolean) =>
    setStyleIfChanged(mark, 'opacity', hovered !== null && !matches ? '0.15' : '');

  // Lines, filled bands, and Huawei's GEMM and AICPU rows already carry their legend keys.
  chart
    .selectAll<SVGElement, unknown>(
      '[data-line-key], .trn3-band, .huawei-gemm-row, .huawei-aicpu-point',
    )
    .each(function () {
      const { lineKey, band, accelerator, origin } = this.dataset;
      dim(this, (lineKey ?? band ?? accelerator ?? origin) === hovered);
    });
  chart
    .selectAll<SVGElement, { seriesKey?: string; gpuKey?: string }>(
      '.point, .trn3-scatter, .trn3-spread, .trn3-open-marker, .trn3-flag',
    )
    .each(function (point) {
      dim(this, (point.seriesKey ?? point.gpuKey) === hovered);
    });
  chart.selectAll<SVGGElement, SeriesReference>('.trn3-reference').each(function (reference) {
    const owners = reference.series ?? reference.seriesKeys;
    dim(this, !owners || hovered === null || owners.includes(hovered));
  });
}
