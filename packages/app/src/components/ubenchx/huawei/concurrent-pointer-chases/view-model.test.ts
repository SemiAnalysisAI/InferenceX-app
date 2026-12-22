import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { CONCURRENT_POINTER_CHASES_RESULT } from './result';
import {
  POINTER_CHASE_CHART,
  POINTER_CHASE_METRICS,
  pointerChaseAxis,
  pointerChaseCsvTable,
  pointerChaseSeries,
} from './view-model';

const chart = trainium3Chart(CONCURRENT_POINTER_CHASES_RESULT, POINTER_CHASE_CHART);

describe('concurrent pointer chases view model', () => {
  it('offers the two quantities of the figure, the stored one first', () => {
    expect(POINTER_CHASE_METRICS).toEqual(['whole_launch_ns_per_step', 'aggregate_mloads_per_s']);
    expect(chart.metrics.map((metric) => metric.key)).toEqual([...POINTER_CHASE_METRICS]);
  });

  it('draws every API row of the one series, with the chosen column as y', () => {
    for (const metric of POINTER_CHASE_METRICS) {
      const [series, ...rest] = pointerChaseSeries(CONCURRENT_POINTER_CHASES_RESULT, metric);
      expect(rest).toEqual([]);
      expect(series.key).toBe('whole-launch/ascend950pr');
      expect(series.points).toHaveLength(chart.series[0].rows.length);
      for (const [index, point] of series.points.entries()) {
        const row = chart.series[0].rows[index];
        expect(point).toEqual({
          x: row.launched_blocks as number,
          y: row[metric] as number,
          seriesKey: 'whole-launch/ascend950pr',
          row,
        });
      }
    }
  });

  it('spans the axis from zero to past the last launch, with a tick every ten blocks', () => {
    expect(pointerChaseAxis(CONCURRENT_POINTER_CHASES_RESULT)).toEqual({
      domain: [0, 66],
      ticks: [0, 10, 20, 30, 40, 50, 60],
    });
  });

  it('exports every row with the stored and the derived column', () => {
    const table = pointerChaseCsvTable(CONCURRENT_POINTER_CHASES_RESULT);
    expect(table.headers).toEqual([
      'series',
      'launched_blocks',
      'whole_launch_ns_per_step',
      'aggregate_mloads_per_s',
    ]);
    expect(table.rows).toHaveLength(24);
    const [series, blocks, ns, throughput] = table.rows.at(-1)!;
    expect([series, blocks]).toEqual(['ascend950pr', 64]);
    expect(throughput).toBe((64 / (ns as number)) * 1000);
  });
});
