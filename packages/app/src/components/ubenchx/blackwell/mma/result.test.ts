import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number } from '../../trainium3/dataset';
import { MMA_RESULT } from './result';

const chart = trainium3Chart(MMA_RESULT, 'n-sweep');
const rowsOf = (key: string) => chart.series.find((entry) => entry.key === key)!.rows;
const rowAt = (key: string, n: number) => rowsOf(key).find((row) => row.n === n)!;

/** The FLOP utilization of every row with M = 64 (`half`), or of every other row. */
const sharesOf = (half: boolean) =>
  chart.series
    .filter((entry) => (entry.dimensions.m === '64') === half)
    .flatMap((entry) => entry.rows.map((row) => trainium3Number(row, 'flop_utilization_pct')!));

describe('Blackwell tensor core MMA result', () => {
  it('reads the two result files of the pinned microbench-blackwell commit', () => {
    expect(MMA_RESULT.test).toBe('mma');
    expect(MMA_RESULT.metadata.sources.map((source) => source.path)).toEqual([
      'umma_throughput/tput_results_max.csv',
      'umma_latency/lat_results_full.csv',
    ]);
    for (const source of MMA_RESULT.metadata.sources) {
      expect(source.repository).toBe('SemiAnalysisAI/microbench-blackwell');
      expect(source.commit).toBe('9a068d853d5c3676939eb46fe21ff6d6a2a4133b');
    }
  });

  it('has one series of six N values per precision for each measured combination', () => {
    expect(chart.x).toEqual({ key: 'n', unit: 'columns', scale: 'linear' });
    expect(chart.metrics).toEqual([
      { key: 'throughput_flops_per_cycle', unit: 'FLOP/cycle' },
      { key: 'latency_cycles', unit: 'cycles' },
      { key: 'flop_utilization_pct', unit: '%', derived: true },
    ]);
    expect(chart.dimensions).toEqual([
      { key: 'format', values: ['BF16', 'E4M3', 'S8', 'F4', 'MXF8', 'MXF4'] },
      { key: 'mma_mode', values: ['1SM', '2SM'] },
      { key: 'ab_layout', values: ['SS', 'TS'] },
      { key: 'm', values: ['64', '128', '256'] },
    ]);
    // Six combinations of six precisions, and 1SM with M = 64 in both layouts for four formats.
    expect(chart.series).toHaveLength(44);
    expect(chart.series.flatMap((entry) => entry.rows)).toHaveLength(264);
    for (const entry of chart.series) {
      expect(entry.rows.map((row) => row.n)).toEqual([64, 80, 96, 112, 128, 256]);
      const { format, mma_mode: mode, ab_layout: layout, m } = entry.dimensions;
      expect(entry.key).toBe(`${format}_${mode}_${layout}_m${m}`.toLowerCase());
      // M = 64 exists for 1SM only and M = 256 for 2SM only.
      expect(mode === '1SM' && m === '256').toBe(false);
      expect(mode === '2SM' && m === '64').toBe(false);
    }
    for (const layout of ['ss', 'ts'])
      expect(
        chart.series
          .filter((entry) => entry.key.endsWith(`_1sm_${layout}_m64`))
          .map((entry) => entry.dimensions.format),
      ).toEqual(['BF16', 'E4M3', 'S8', 'F4']);
    expect(MMA_RESULT.extras!.combinations).toEqual([
      { mma_mode: '1SM', ab_layout: 'SS', m: '64' },
      { mma_mode: '1SM', ab_layout: 'SS', m: '128' },
      { mma_mode: '1SM', ab_layout: 'TS', m: '64' },
      { mma_mode: '1SM', ab_layout: 'TS', m: '128' },
      { mma_mode: '2SM', ab_layout: 'SS', m: '128' },
      { mma_mode: '2SM', ab_layout: 'SS', m: '256' },
      { mma_mode: '2SM', ab_layout: 'TS', m: '128' },
      { mma_mode: '2SM', ab_layout: 'TS', m: '256' },
    ]);
    expect(MMA_RESULT.extras!.n_values).toEqual([64, 80, 96, 112, 128, 256]);
  });

  it('keeps the throughput and the latency of the upstream rows', () => {
    // umma_throughput/tput_results_max.csv: E4M3,SS,1,128,64,32,512,...,48.2773,10859.927957860113
    expect(rowAt('e4m3_1sm_ss_m128', 64)).toMatchObject({
      throughput_flops_per_cycle: 10859.927957860113,
      cycles_per_mma: 48.2773,
      pipeline_depth: 512,
      k: 32,
      peak_flops_per_cycle: 16384,
      // umma_latency/lat_results_full.csv: E4M3,SS,1,128,64,32,168
      latency_cycles: 168,
    });
    expect(rowAt('bf16_1sm_ss_m128', 64)).toMatchObject({
      throughput_flops_per_cycle: 5398.808383739154,
      cycles: 12430310,
      pipeline_depth: 256,
      latency_cycles: 168,
    });
    expect(rowAt('e4m3_2sm_ts_m128', 64).throughput_flops_per_cycle).toBe(28618.028187465203);
    // umma_throughput/tput_results_max.csv: BF16,TS,1,64,64,16,256,8317969,32.4921,4033.9651792281816
    expect(rowAt('bf16_1sm_ts_m64', 64)).toMatchObject({
      throughput_flops_per_cycle: 4033.9651792281816,
      cycles: 8317969,
      cycles_per_mma: 32.4921,
      pipeline_depth: 256,
      peak_flops_per_cycle: 8192,
      latency_cycles: 136,
    });
    // The highest throughput of the sweep.
    const highest = chart.series
      .flatMap((entry) => entry.rows.map((row) => ({ key: entry.key, row })))
      .toSorted(
        (a, b) =>
          (b.row.throughput_flops_per_cycle as number) -
          (a.row.throughput_flops_per_cycle as number),
      )[0];
    expect(highest.key).toBe('f4_2sm_ts_m256');
    expect(highest.row).toMatchObject({ n: 256, throughput_flops_per_cycle: 65444.37787098062 });
    const latencies = chart.series.flatMap((entry) =>
      entry.rows.map((row) => trainium3Number(row, 'latency_cycles')!),
    );
    expect([Math.min(...latencies), Math.max(...latencies)]).toEqual([135, 301]);
  });

  it('takes the peak of a row from its K and its MMA mode: 512 x K for 1SM, 1,024 x K for 2SM', () => {
    for (const entry of chart.series) {
      const perK = entry.dimensions.mma_mode === '1SM' ? 512 : 1024;
      for (const row of entry.rows) expect(row.peak_flops_per_cycle).toBe(perK * (row.k as number));
    }
    const formats = MMA_RESULT.extras!.formats as {
      format: string;
      precision: string;
      k: number;
    }[];
    expect(formats).toEqual([
      { format: 'BF16', precision: '16-bit', k: 16 },
      { format: 'E4M3', precision: '8-bit', k: 32 },
      { format: 'S8', precision: '8-bit', k: 32 },
      { format: 'F4', precision: '4-bit', k: 64 },
      { format: 'MXF8', precision: '8-bit', k: 32 },
      { format: 'MXF4', precision: '4-bit', k: 64 },
    ]);
    const k = Object.fromEntries(formats.map((entry) => [entry.format, entry.k]));
    for (const entry of chart.series)
      for (const row of entry.rows) expect(row.k).toBe(k[entry.dimensions.format]);
  });

  it('derives FLOP utilization as the share of that peak', () => {
    for (const entry of chart.series)
      for (const row of entry.rows)
        expect(row.flop_utilization_pct).toBe(
          ((row.throughput_flops_per_cycle as number) / (row.peak_flops_per_cycle as number)) * 100,
        );
    // SS pays for reading A from shared memory at small N; TS does not.
    expect(rowAt('e4m3_1sm_ss_m128', 64).flop_utilization_pct).toBeCloseTo(66.28, 2);
    expect(rowAt('e4m3_1sm_ss_m128', 128).flop_utilization_pct).toBeCloseTo(99.52, 2);
    expect(rowAt('e4m3_1sm_ts_m128', 64).flop_utilization_pct).toBeCloseTo(99.24, 2);
    // 2SM with M = 128 starts lower at N = 64 and M = 256 is at the peak in TS.
    expect(rowAt('e4m3_2sm_ts_m128', 64).flop_utilization_pct).toBeCloseTo(87.34, 2);
    expect(rowAt('mxf4_2sm_ts_m256', 64).flop_utilization_pct).toBeCloseTo(99.43, 2);
    // M = 64 uses half of the tensor core of one SM: every such row is just under half of the peak.
    expect(Math.min(...sharesOf(true))).toBeCloseTo(49.15, 2);
    expect(Math.max(...sharesOf(true))).toBeCloseTo(49.94, 2);
    expect(Math.min(...sharesOf(false))).toBeCloseTo(62.33, 2);
    expect(Math.max(...sharesOf(false))).toBeLessThan(100);
  });

  it('carries the benchmark configuration every point shares', () => {
    expect(MMA_RESULT.extras!.configuration).toEqual({
      threads_per_cta: 128,
      clusters: 1,
      cluster_ctas: { '1SM': 1, '2SM': 2 },
      bursts_per_run: 1000,
      pipeline_depths: { BF16: 256, E4M3: 512, S8: 512, F4: 1024, MXF8: 512, MXF4: 1024 },
      latency_samples: 100,
      kernels: ['umma_throughput/umma_tput.cu', 'umma_latency/umma_lat.cu'],
    });
    // The pipeline depth of every row is the one its precision is listed with.
    const depths = (MMA_RESULT.extras!.configuration as { pipeline_depths: Record<string, number> })
      .pipeline_depths;
    for (const entry of chart.series)
      for (const row of entry.rows)
        expect(row.pipeline_depth).toBe(depths[entry.dimensions.format]);
  });
});
