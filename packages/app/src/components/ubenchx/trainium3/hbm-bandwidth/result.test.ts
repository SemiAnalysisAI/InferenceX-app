import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../dataset';
import { HBM_BANDWIDTH_RESULT } from './result';

const KERNELS = [
  'load_static',
  'load_hwdge',
  'load_swdge',
  'store_static',
  'store_hwdge',
  'store_swdge',
];
const SIZES = [65536, 131072, 262144, 524288, 1048576, 2097152, 4194304];

const one = trainium3Chart(HBM_BANDWIDTH_RESULT, 'one-neuroncore');
const chip = trainium3Chart(HBM_BANDWIDTH_RESULT, 'full-chip');

const rowAt = (chart: typeof one, kernel: string, bytes: number): Trainium3Row => {
  const row = chart.series
    .find((series) => series.key === kernel)!
    .rows.find((candidate) => candidate.transfer_bytes === bytes);
  if (!row) throw new Error(`${chart.id} has no ${kernel} at ${bytes}`);
  return row;
};
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;

describe('Trainium3 HBM bandwidth result', () => {
  it('pins both upstream result files by commit and sha256', () => {
    expect(HBM_BANDWIDTH_RESULT.test).toBe('hbm-bandwidth');
    expect(HBM_BANDWIDTH_RESULT.metadata.sources).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX',
        commit: '4998be6aaa5d45258471178082ee7935ceb4fa60',
        path: 'ubenchX/trn3_dma_bw/results/trn3_48xlarge_rev2_2026-11-04_single_core.csv',
        sha256: '3bf450df6ca240270c71f8c8f1b3713614c4fe4af33b4d56817d28a8b9ca6773',
        url: 'https://github.com/SemiAnalysisAI/InferenceX/blob/4998be6aaa5d45258471178082ee7935ceb4fa60/ubenchX/trn3_dma_bw/results/trn3_48xlarge_rev2_2026-11-04_single_core.csv',
      },
      {
        repository: 'SemiAnalysisAI/InferenceX',
        commit: '4998be6aaa5d45258471178082ee7935ceb4fa60',
        path: 'ubenchX/trn3_dma_bw/results/trn3_48xlarge_rev2_2026-11-05_allcore.csv',
        sha256: 'f0b7ca18e3b8dd6ec279e5db3fcf639dd116a5d627aa850ffd35fc95b742f3cb',
        url: 'https://github.com/SemiAnalysisAI/InferenceX/blob/4998be6aaa5d45258471178082ee7935ceb4fa60/ubenchX/trn3_dma_bw/results/trn3_48xlarge_rev2_2026-11-05_allcore.csv',
      },
    ]);
  });

  it.each([one, chip])('holds six kernels at the seven message sizes in $id', (chart) => {
    expect(chart.series.map((series) => series.key)).toEqual(KERNELS);
    for (const series of chart.series) {
      expect(series.rows.map((row) => row.transfer_bytes)).toEqual(SIZES);
      expect(series.key).toBe(
        `${series.dimensions.direction}_${series.dimensions.descriptor_mode}`,
      );
    }
    expect(chart.x).toEqual({ key: 'transfer_bytes', unit: 'B', scale: 'log' });
    expect(chart.metrics).toEqual([
      { key: 'bandwidth_gbps', unit: 'GB/s' },
      { key: 'mbu_pct', unit: '%', derived: true },
    ]);
  });

  // Medians of the three profiled executions in the one-NeuronCore CSV (plot.py:26, 32).
  it.each([
    ['load_static', 65536, 492.22059718789194],
    ['store_static', 65536, 544.4982433934555],
    ['load_hwdge', 65536, 397.9934763785598],
    ['store_hwdge', 65536, 475.98652377135807],
    ['load_swdge', 65536, 94.75775576625742],
    ['store_swdge', 524288, 564.4083977250029],
    ['store_static', 4194304, 611.1820986459687],
  ])('reproduces the one-NeuronCore median of %s at %i bytes', (kernel, bytes, gbps) => {
    expect(rowAt(one, kernel, bytes).bandwidth_gbps).toBe(gbps);
  });

  it('measures one NeuronCore against one eighth of the 4.9 TB/s specification', () => {
    expect(one.references).toEqual([
      {
        key: 'neuroncore_share',
        metric: 'bandwidth_gbps',
        value: 612.5,
        source: 'Amazon Trainium3 HBM bandwidth of 4.9 TB/s per chip, divided by 8 NeuronCores',
      },
    ]);
    const row = rowAt(one, 'store_static', 65536);
    expect(value(row, 'mbu_pct')).toBeCloseTo(88.89767, 4);
    expect(value(rowAt(one, 'load_static', 65536), 'mbu_pct')).toBeCloseTo(80.36255, 4);
    expect(row).toMatchObject({
      fdim: 256,
      copies: 1024,
      total_bytes: 67108864,
      executions: 3,
      dma_engines: 16,
      burst_us: 123.249,
    });
    expect(value(row, 'bandwidth_min_gbps')).toBeLessThanOrEqual(value(row, 'bandwidth_gbps'));
    expect(value(row, 'bandwidth_max_gbps')).toBeGreaterThanOrEqual(value(row, 'bandwidth_gbps'));
  });

  it('adds the eight per-NeuronCore medians into the full-chip value', () => {
    for (const series of chip.series)
      for (const row of series.rows) {
        const cores = Array.from({ length: 8 }, (_, core) => value(row, `core_${core}_gbps`));
        expect(cores.reduce((sum, core) => sum + core, 0)).toBeCloseTo(
          value(row, 'bandwidth_gbps'),
          9,
        );
        expect(value(row, 'slowest_neuroncore_gbps')).toBe(Math.min(...cores));
        expect(value(row, 'fastest_neuroncore_gbps')).toBe(Math.max(...cores));
        expect(row).toMatchObject({ cores: 8, executions_per_core: 4 });
      }
    const row = rowAt(chip, 'load_static', 2097152);
    expect(value(row, 'bandwidth_gbps')).toBeCloseTo(4805.787685254275, 9);
    expect(value(row, 'mbu_pct')).toBeCloseTo(98.0773, 4);
    expect(value(row, 'per_neuroncore_gbps')).toBeCloseTo(600.7235, 4);
    expect(row.alone_gbps).toBe(608.2020689088528);
    expect(value(row, 'change_from_alone_pct')).toBeCloseTo(-1.2296, 4);
    expect(chip.references[0]).toMatchObject({
      key: 'chip_hbm',
      value: 4900,
      source: 'Amazon Trainium3 HBM bandwidth of 4.9 TB/s per chip',
    });
  });

  it('stays below its reference at every point', () => {
    for (const chart of [one, chip])
      for (const series of chart.series)
        for (const row of series.rows) {
          expect(value(row, 'bandwidth_gbps')).toBeLessThan(chart.references[0].value);
          expect(value(row, 'mbu_pct')).toBeLessThan(100);
        }
  });

  it('flags only the static store at 128 KiB as a half-captured burst', () => {
    for (const chart of [one, chip]) {
      const partial = chart.series.flatMap((series) =>
        series.rows
          .filter((row) => row.captured_fraction !== 1)
          .map((row) => [series.key, row.transfer_bytes, row.captured_fraction]),
      );
      expect(partial).toEqual([['store_static', 131072, 0.5]]);
    }
    expect(HBM_BANDWIDTH_RESULT.metadata.limitations[0]).toContain('store_static at 131072 bytes');
  });
});
