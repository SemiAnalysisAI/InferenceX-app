import { describe, expect, it } from 'bun:test';

import { trainium3Table } from '../../trainium3/dataset';
import { GEMM_RESULT } from './result';
import { GEMM_METRICS, GEMM_TABLE, GEMM_VENDORS, gemmBars, gemmCsvTable } from './view-model';

const rows = trainium3Table(GEMM_RESULT, GEMM_TABLE).rows;

describe('GEMM view model', () => {
  it('offers FLOP utilization first, then throughput', () => {
    expect(GEMM_METRICS).toEqual(['flop_utilization_pct', 'tflops']);
    expect(GEMM_VENDORS).toEqual(['huawei', 'nvidia', 'amd']);
  });

  it('orders the bars of each metric as its figure does', () => {
    expect(gemmBars(GEMM_RESULT, 'flop_utilization_pct').map((bar) => bar.accelerator)).toEqual([
      'ascend950pr',
      'h100',
      'h200',
      'b300',
      'b200',
      'mi355x',
      'mi325x',
      'mi300x',
    ]);
    expect(gemmBars(GEMM_RESULT, 'tflops').map((bar) => bar.accelerator)).toEqual([
      'b300',
      'b200',
      'mi355x',
      'h100',
      'h200',
      'mi325x',
      'mi300x',
      'ascend950pr',
    ]);
  });

  it('draws the API columns of the metric as the median and the best of a bar', () => {
    for (const metric of GEMM_METRICS)
      for (const bar of gemmBars(GEMM_RESULT, metric)) {
        const row = rows.find((entry) => entry.accelerator === bar.accelerator)!;
        expect(bar).toEqual({
          accelerator: row.accelerator as string,
          label: row.label as string,
          vendor: row.vendor as 'huawei' | 'nvidia' | 'amd',
          median: row[`median_${metric}`] as number,
          best: row[`best_${metric}`] as number,
          row,
        });
      }
    const [ascend] = gemmBars(GEMM_RESULT, 'flop_utilization_pct');
    expect([ascend.label, ascend.median, ascend.best]).toEqual(['Ascend 950PR', 86, 99.7]);
  });

  it('exports every accelerator with its four printed values and two ranks', () => {
    const table = gemmCsvTable(GEMM_RESULT);
    expect(table.headers).toEqual([
      'accelerator',
      'label',
      'vendor',
      'median_flop_utilization_pct',
      'best_flop_utilization_pct',
      'median_tflops',
      'best_tflops',
      'utilization_rank',
      'throughput_rank',
    ]);
    expect(table.rows).toHaveLength(8);
    expect(table.rows[0]).toEqual([
      'ascend950pr',
      'Ascend 950PR',
      'huawei',
      86,
      99.7,
      325,
      377,
      1,
      8,
    ]);
  });
});
