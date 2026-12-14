// @test-environment jsdom
import { describe, expect, it } from 'bun:test';
import { create } from 'd3';

import { applySeriesEmphasis } from './series-emphasis';

describe('applySeriesEmphasis', () => {
  it('keeps lines, points, bands and their custom marks together without changing their paint', () => {
    const chart = create<SVGSVGElement>('svg:svg');
    const svg = chart.node()!;
    const line = chart.append('path').attr('data-line-key', 'b').attr('stroke-dasharray', '4 2');
    const band = chart.append('g').attr('class', 'trn3-band').attr('data-band', 'b');
    const fill = band.append('path').attr('fill-opacity', 0.26);
    const point = chart.append('circle').attr('class', 'point').datum({ gpuKey: 'a' });
    const marks = ['point', 'trn3-flag', 'trn3-open-marker', 'trn3-spread', 'trn3-scatter'].map(
      (name) => chart.append('circle').attr('class', name).datum({ seriesKey: 'b' }).node()!,
    );
    const rows = [line.node()!, band.node()!, ...marks];
    applySeriesEmphasis(svg, 'a');
    expect(point.node()!.style.opacity).toBe('');
    for (const row of rows) expect(row.style.opacity).toBe('0.15');
    expect(fill.attr('fill-opacity')).toBe('0.26');
    expect(line.attr('stroke-dasharray')).toBe('4 2');
    const mutations = new MutationObserver(() => {});
    mutations.observe(svg, { attributes: true, subtree: true });
    applySeriesEmphasis(svg, 'a');
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();
    applySeriesEmphasis(svg, 'b');
    for (const row of rows) expect(row.style.opacity).toBe('');
    expect(point.node()!.style.opacity).toBe('0.15');
    applySeriesEmphasis(svg, null);
    expect(point.node()!.style.opacity).toBe('');
  });

  it('dims complete Huawei rows and unrelated references but leaves shared guides alone', () => {
    const chart = create<SVGSVGElement>('svg:svg');
    const svg = chart.node()!;
    const gemm = chart
      .append('g')
      .attr('class', 'huawei-gemm-row')
      .attr('data-accelerator', 'B200');
    const origin = chart
      .append('g')
      .attr('class', 'huawei-aicpu-point')
      .attr('data-origin', 'host');
    const refs = [{}, { series: ['host', 'npu'] }, { seriesKeys: ['npu'] }].map((datum) =>
      chart.append('g').attr('class', 'trn3-reference').datum(datum).node()!,
    );
    applySeriesEmphasis(svg, 'host');
    expect(gemm.node()!.style.opacity).toBe('0.15');
    expect(origin.node()!.style.opacity).toBe('');
    expect(refs.map((row) => row.style.opacity)).toEqual(['', '', '0.15']);
    applySeriesEmphasis(svg, null);
    expect(svg.querySelectorAll('[style*="opacity"]')).toHaveLength(0);
  });
});
