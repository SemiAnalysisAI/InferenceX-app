import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { AICPU_OFFLOAD_RESULT } from './result';
import { AICPU_CHART, AICPU_METRIC, AICPU_ORIGINS, aicpuCsvTable, aicpuModel } from './view-model';

const chart = trainium3Chart(AICPU_OFFLOAD_RESULT, AICPU_CHART);
const model = aicpuModel(AICPU_OFFLOAD_RESULT);

describe('AICPU vs host CPU view model', () => {
  it('lists the configurations top to bottom as the figure does', () => {
    expect(model.configurations).toEqual([
      'B1 | 4K capacity',
      'B1 | 32K capacity',
      'B1 | 128K capacity',
      'B4 | 4K capacity',
      'B4 | 32K capacity',
      'B4 | 128K capacity',
    ]);
  });

  it('draws one point per API row, keyed by chart and series, with its whisker ends', () => {
    expect(model.points).toHaveLength(12);
    expect(AICPU_ORIGINS).toEqual(['npu', 'host']);
    for (const entry of chart.series)
      for (const row of entry.rows) {
        const point = model.points.find(
          (candidate) =>
            candidate.seriesKey === `${AICPU_CHART}/${entry.key}` &&
            candidate.configuration === row.configuration,
        )!;
        expect(point).toEqual({
          seriesKey: `pipeline-time-difference/${entry.key}`,
          origin: entry.key as 'npu' | 'host',
          configuration: row.configuration as string,
          value: row[AICPU_METRIC] as number,
          low: row.whisker_low_us as number | null,
          high: row.whisker_high_us as number | null,
          row,
        });
      }
    // The end the figure hides stays missing in the drawn model.
    expect(
      model.points.find(
        (point) => point.origin === 'host' && point.configuration === 'B4 | 32K capacity',
      )!.high,
    ).toBeNull();
  });

  it('spans the value axis of the figure, with zero as the line of no difference', () => {
    expect(model.domain).toEqual([-30, 15]);
    expect(model.zero).toBe(0);
  });

  it('exports both series with every column', () => {
    const table = aicpuCsvTable(AICPU_OFFLOAD_RESULT);
    expect(table.headers).toEqual([
      'series',
      'lengths_origin',
      'configuration_index',
      'configuration',
      'batch',
      'capacity',
      'host_minus_aicpu_us',
      'whisker_low_us',
      'whisker_high_us',
    ]);
    expect(table.rows).toHaveLength(12);
    expect(table.rows[0].slice(0, 6)).toEqual(['npu', 'npu', 0, 'B1 | 4K capacity', 1, '4K']);
    expect(table.rows[10].slice(0, 4)).toEqual(['host', 'host', 4, 'B4 | 32K capacity']);
    expect(table.rows[10].at(-1)).toBeNull();
  });
});
