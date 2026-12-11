import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, type Trainium3Row } from '../dataset';
import { INTRA_LNC_COMMUNICATION_RESULT, INTRA_LNC_COMMUNICATION_SUMMARY } from './result';

const RESULT = INTRA_LNC_COMMUNICATION_RESULT;
const SUMMARY = INTRA_LNC_COMMUNICATION_SUMMARY;
const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';
const PREFIX = 'trn3_48xlarge_rev2_';
const KIB = 1024;
const MIB = 1024 * 1024;

const rowsOf = (chart: string, series: string): readonly Trainium3Row[] => {
  const entry = trainium3Chart(RESULT, chart).series.find((candidate) => candidate.key === series);
  if (!entry) throw new Error(`${chart} has no series ${series}`);
  return entry.rows;
};
const rowAt = (chart: string, series: string, x: number): Trainium3Row => {
  const { key } = trainium3Chart(RESULT, chart).x;
  const row = rowsOf(chart, series).find((candidate) => candidate[key] === x);
  if (!row) throw new Error(`${chart}/${series} has no point at ${x}`);
  return row;
};
const xsOf = (chart: string, series: string) =>
  rowsOf(chart, series).map((row) => row[trainium3Chart(RESULT, chart).x.key]);
const value = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
/** Main-DMA over GpSimd-DMA latency at a message size. */
const ratio = (series: string, x: number) =>
  rowAt('sendrecv', series, x).main_dma_over_gpsimd_latency_ratio;
/** How far each tile-shape point of `flaggedX` sits above each of `neighbourX`, in percent. */
const above = (series: string, flaggedX: number[], neighbourX: number[]) =>
  flaggedX.flatMap((x) =>
    neighbourX.map(
      (neighbour) =>
        (value(rowAt('tile-shape', series, x), 'latency_cycles') /
          value(rowAt('tile-shape', series, neighbour), 'latency_cycles') -
          1) *
        100,
    ),
  );
/** Whether two series ran on the same chip, at each x value both have. */
const sharedChip = (chart: string, first: string, second: string) =>
  (xsOf(chart, first) as number[])
    .filter((x) => xsOf(chart, second).includes(x))
    .map((x) => rowAt(chart, first, x).chips === rowAt(chart, second, x).chips);
const everyRow = () =>
  RESULT.charts.flatMap((chart) =>
    chart.series.flatMap((series) =>
      series.rows.map((row) => ({ chart: chart.id, series: series.key, row })),
    ),
  );

describe('Trainium3 intra-LNC communication result', () => {
  it('pins the five upstream result files by commit and sha256', () => {
    expect(RESULT.test).toBe('intra-lnc-communication');
    expect(
      RESULT.metadata.sources.map(({ repository, commit, path, sha256 }) => [
        repository,
        commit,
        path,
        sha256,
      ]),
    ).toEqual(
      [
        [
          '2026-11-11_lnc2_comm.csv',
          '5f4d93eca6f81e6e214fb327ab504f205486ea3d763c937b713a2b043672989a',
        ],
        [
          '2026-11-11_lnc2_comm_8_14MiB.csv',
          '31572155f8b0185af08fea54426e9975f8a88ef737271420afd348d1653c0141',
        ],
        [
          '2026-11-12_lnc2_tile_shape.csv',
          '51bd7fa2e983e23484aad971185d069bc09e7e1d32be05007e77d9c763e9bfbc',
        ],
        [
          '2026-11-12_lnc2_tile_shape_r1.csv',
          '9cf83729130f8074da8088a2884c5f668cb82882850467d5d572d477a9d3e728',
        ],
        [
          '2026-11-12_lnc2_fine128.csv',
          'f837cb847acf97c32ac8f68848ce898558f6fdecfa967c79247ada96f58c8fb5',
        ],
      ].map(([file, sha256]) => [
        'SemiAnalysisAI/InferenceX',
        COMMIT,
        `ubenchX/trn3_lnc_comm/results/${PREFIX}${file}`,
        sha256,
      ]),
    );
    expect(RESULT.metadata.sources[0].url).toBe(
      `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/ubenchX/trn3_lnc_comm/results/${PREFIX}2026-11-11_lnc2_comm.csv`,
    );
  });

  it('holds one chart per article figure with every measured point', () => {
    expect(
      RESULT.charts.map((chart) => [
        chart.id,
        chart.x,
        chart.series.map((series) => [series.key, series.rows.length]),
      ]),
    ).toEqual([
      [
        'sendrecv',
        { key: 'message_bytes', unit: 'B', scale: 'log' },
        [
          ['sr_dma_bf16', 11],
          ['sr_gpsimd_bf16', 5],
        ],
      ],
      [
        'all-reduce',
        { key: 'message_bytes', unit: 'B', scale: 'log' },
        [
          ['sr_add_bf16', 9],
          ['src_add_bf16', 11],
          ['sr_add_fp32', 8],
          ['src_add_fp32', 8],
        ],
      ],
      [
        'shared-hbm',
        { key: 'message_bytes', unit: 'B', scale: 'log' },
        [
          ['shm_barrier_bf16', 11],
          ['local_copy_bf16', 11],
        ],
      ],
      [
        'tile-shape',
        { key: 'partition_bytes', unit: 'B', scale: 'log' },
        [
          ['local_copy_bf16_512', 8],
          ['local_copy_bf16_2048', 8],
          ['shm_barrier_bf16_512', 4],
          ['shm_barrier_bf16_2048', 3],
        ],
      ],
      [
        'partition-bytes',
        { key: 'partition_bytes', unit: 'B', scale: 'linear' },
        [
          ['local_copy_bf16_p128_multiple_of_32_bytes', 5],
          ['local_copy_bf16_p128_other', 8],
        ],
      ],
    ]);
    expect(everyRow()).toHaveLength(110);
    for (const chart of RESULT.charts) {
      expect(chart.metrics.slice(0, 2)).toEqual([
        { key: 'latency_cycles', unit: 'cycles' },
        { key: 'bandwidth_gbps', unit: 'GB/s' },
      ]);
      expect(chart.references).toEqual([]);
      for (const series of chart.series)
        for (const dimension of chart.dimensions)
          expect(dimension.values).toContain(series.dimensions[dimension.key]);
    }
    expect(trainium3Chart(RESULT, 'all-reduce').dimensions).toEqual([
      { key: 'method', values: ['sr_add', 'src_add'] },
      { key: 'dtype', values: ['bf16', 'fp32'] },
    ]);
    expect(trainium3Chart(RESULT, 'partition-bytes').dimensions[2]).toEqual({
      key: 'alignment',
      values: ['multiple_of_32_bytes', 'other'],
    });
  });

  it('declares the derived comparison metrics of each chart', () => {
    expect(RESULT.charts.map((chart) => chart.metrics.filter((metric) => metric.derived))).toEqual([
      [{ key: 'main_dma_over_gpsimd_latency_ratio', unit: 'x', derived: true }],
      [
        { key: 'fused_vs_unfused_latency_pct', unit: '%', derived: true },
        { key: 'fp32_vs_bf16_latency_pct', unit: '%', derived: true },
      ],
      [{ key: 'shared_hbm_vs_local_copy_latency_pct', unit: '%', derived: true }],
      [
        { key: 'latency_over_32_byte_partition_ratio', unit: 'x', derived: true },
        { key: 'shared_hbm_vs_local_copy_latency_pct', unit: '%', derived: true },
      ],
      [],
    ]);
  });

  // Medians recomputed from the upstream CSVs with a separate script (pandas-style medians of
  // op_cycles, bw_GBps, op_ns and xfer_cycles over the rows of each group).
  it.each([
    ['sendrecv', 'sr_dma_bf16', 512, 2205.000087618828, 0.27863947641367776, 1837.5],
    ['sendrecv', 'sr_dma_bf16', 14 * MIB, 30775.801222920418, 572.400306160944, 25646.5],
    ['sendrecv', 'sr_gpsimd_bf16', 512, 848.4000337123871, 0.7241867043847242, 707],
    ['sendrecv', 'sr_gpsimd_bf16', 64 * KIB, 3732.000148296356, 21.14995544143693, 3110],
    ['all-reduce', 'sr_add_bf16', 8 * MIB, 35089.801394343376, 286.8733820923216, 29241.5],
    ['all-reduce', 'src_add_bf16', 14 * MIB, 82594.20328199863, 213.2846762844021, 68828.5],
    ['all-reduce', 'sr_add_fp32', 4 * MIB, 18712.200743556023, 268.9777219872659, 15593.5],
    ['all-reduce', 'src_add_fp32', 4 * MIB, 25210.201001763344, 199.647992844033, 21008.5],
    ['shared-hbm', 'shm_barrier_bf16', 2 * KIB, 6056.400240659714, 0.40578567893906314, 5047],
    ['shared-hbm', 'shm_barrier_bf16', 8 * KIB, 2006.4000797271729, 4.899521531100478, 1672],
    ['shared-hbm', 'local_copy_bf16', 8 * MIB, 50694.002014398575, 198.57082168995413, 42245],
    ['tile-shape', 'local_copy_bf16_512', 4, 9637.200382947922, 0.06376132475222675, 8031],
    ['tile-shape', 'local_copy_bf16_512', 32, 1247.4000495672226, 0.49255372313843077, 1039.5],
    ['tile-shape', 'local_copy_bf16_2048', 1024, 1365.0000542402267, 1.8005929837470513, 1137.5],
    ['tile-shape', 'local_copy_bf16_2048', 2048, 1200.0000476837158, 2.0480327685242963, 1000],
    ['tile-shape', 'shm_barrier_bf16_512', 256, 1680.0000667572021, 0.3657142857142857, 1400],
    ['tile-shape', 'shm_barrier_bf16_2048', 16, 6068.400241136551, 0.4049832074517871, 5057],
    [
      'partition-bytes',
      'local_copy_bf16_p128_other',
      24,
      3694.800146818161,
      1.0144218023263296,
      3079,
    ],
    [
      'partition-bytes',
      'local_copy_bf16_p128_other',
      80,
      2443.2000970840454,
      5.029474401320824,
      2036,
    ],
    [
      'partition-bytes',
      'local_copy_bf16_p128_multiple_of_32_bytes',
      96,
      1654.8000657558441,
      8.9108096169622,
      1379,
    ],
    [
      'partition-bytes',
      'local_copy_bf16_p128_multiple_of_32_bytes',
      256,
      1674.6000665426254,
      23.481192552197264,
      1395.5,
    ],
  ])('reproduces the upstream medians of %s/%s at %i', (chart, series, x, cycles, gbps, ns) => {
    const row = rowAt(chart, series, x);
    expect(row.latency_cycles).toBe(cycles);
    expect(row.bandwidth_gbps).toBe(gbps);
    expect(row.latency_ns).toBe(ns);
  });

  it('carries the shape, spread and provenance behind a point', () => {
    expect(rowAt('sendrecv', 'sr_dma_bf16', 512)).toMatchObject({
      message_bytes: 512,
      partitions: 128,
      elements_per_partition: 2,
      partition_bytes: 4,
      latency_min_cycles: 2182.800086736679,
      latency_max_cycles: 2239.2000889778137,
      transfer_cycles: 261.900010406971,
      observations: 6,
      runs: 1,
      chips: '0',
      dma_queue_family: 'qSyncSpillReload0-Q1',
      source_files: `${PREFIX}2026-11-11_lnc2_comm.csv`,
    });
    // fp32 halves the element count of a tile for the same message.
    expect(rowAt('all-reduce', 'sr_add_fp32', 4 * MIB).elements_per_partition).toBe(8192);
    expect(rowAt('all-reduce', 'sr_add_bf16', 4 * MIB).elements_per_partition).toBe(16384);
    expect(rowAt('sendrecv', 'sr_dma_bf16', 8 * MIB).source_files).toBe(
      `${PREFIX}2026-11-11_lnc2_comm_8_14MiB.csv`,
    );
    expect(rowAt('tile-shape', 'local_copy_bf16_2048', 2048)).toMatchObject({
      partitions: 1,
      elements_per_partition: 1024,
      chips: '8',
      source_files: `${PREFIX}2026-11-12_lnc2_tile_shape_r1.csv`,
    });
    expect(rowAt('sendrecv', 'sr_gpsimd_bf16', 512).dma_queue_family).toBe('gpsimd');
  });

  it('keeps every median inside its spread and on the 1.2 GHz clock', () => {
    for (const { row } of everyRow()) {
      expect(value(row, 'latency_min_cycles')).toBeLessThanOrEqual(value(row, 'latency_cycles'));
      expect(value(row, 'latency_max_cycles')).toBeGreaterThanOrEqual(value(row, 'latency_cycles'));
      expect(value(row, 'bandwidth_min_gbps')).toBeLessThanOrEqual(value(row, 'bandwidth_gbps'));
      expect(value(row, 'bandwidth_max_gbps')).toBeGreaterThanOrEqual(value(row, 'bandwidth_gbps'));
      expect(value(row, 'latency_cycles') / value(row, 'latency_ns')).toBeCloseTo(1.2, 6);
      expect(value(row, 'partitions') * value(row, 'partition_bytes')).toBe(
        value(row, 'message_bytes'),
      );
    }
    expect(RESULT.extras).toMatchObject({
      clock_ghz: 1.2,
      operations_per_execution: 64,
      operations_discarded: 8,
    });
  });

  it('takes bandwidth as the median of the per-execution bandwidths', () => {
    // With six observations the two middle rows differ, so this is not bytes over median latency.
    const row = rowAt('partition-bytes', 'local_copy_bf16_p128_other', 24);
    expect(row.bandwidth_gbps).toBe(1.0144218023263296);
    expect(value(row, 'message_bytes') / value(row, 'latency_ns')).toBeCloseTo(0.99772653, 8);
  });

  it('pools two runs only where the 128-partition figure does', () => {
    const pooled = everyRow().filter(({ row }) => row.runs !== 1);
    expect(
      pooled.map(({ chart, row }) => [chart, row.partition_bytes, row.observations, row.chips]),
    ).toEqual([
      ['partition-bytes', 64, 12, '2, 5'],
      ['partition-bytes', 4, 12, '6, 7'],
      ['partition-bytes', 16, 12, '0, 3'],
    ]);
    expect(pooled[0].row.source_files).toBe(
      `${PREFIX}2026-11-11_lnc2_comm.csv, ${PREFIX}2026-11-12_lnc2_fine128.csv`,
    );
    expect(pooled[1].row.source_files).toBe(
      `${PREFIX}2026-11-11_lnc2_comm.csv, ${PREFIX}2026-11-12_lnc2_tile_shape.csv`,
    );
    for (const { row } of everyRow().filter(({ row: other }) => other.runs === 1))
      expect(row.observations).toBe(6);
  });

  it('spreads the runs over chips 0 to 9, with only the sendrecv pair sharing a chip per size', () => {
    const chipsUsed = new Set(everyRow().flatMap(({ row }) => String(row.chips).split(', ')));
    expect([...chipsUsed].map(Number).toSorted((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(sharedChip('sendrecv', 'sr_dma_bf16', 'sr_gpsimd_bf16')).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(sharedChip('all-reduce', 'sr_add_bf16', 'src_add_bf16')).toEqual(
      Array.from({ length: 9 }, () => false),
    );
    expect(sharedChip('shared-hbm', 'shm_barrier_bf16', 'local_copy_bf16')).toEqual(
      Array.from({ length: 11 }, () => false),
    );
    expect(sharedChip('tile-shape', 'local_copy_bf16_512', 'local_copy_bf16_2048')).toEqual(
      Array.from({ length: 6 }, () => false),
    );
    expect(RESULT.metadata.limitations[1]).toContain(
      'except the sendrecv pair, which shares a chip at each size',
    );
  });

  it('reads one configuration differently in the three charts that pool different runs', () => {
    // Local copy, bf16, 512 B at 128 partitions: the article's figures 3, 4 and 5.
    expect(value(rowAt('shared-hbm', 'local_copy_bf16', 512), 'latency_cycles')).toBeCloseTo(
      9491.4,
      1,
    );
    expect(value(rowAt('tile-shape', 'local_copy_bf16_512', 4), 'latency_cycles')).toBeCloseTo(
      9637.2,
      1,
    );
    expect(
      value(rowAt('partition-bytes', 'local_copy_bf16_p128_other', 4), 'latency_cycles'),
    ).toBeCloseTo(9591.6, 1);
  });

  it('ends each series where its method stops, without failed points', () => {
    const sweep = [512, 2 * KIB, 8 * KIB, 32 * KIB, 128 * KIB, 512 * KIB, 2 * MIB, 4 * MIB];
    const large = [8 * MIB, 12 * MIB, 14 * MIB];
    expect(xsOf('sendrecv', 'sr_dma_bf16')).toEqual([...sweep, ...large]);
    // gpsimd_dma takes at most 512 B per partition of bf16: 64 KiB at 128 partitions.
    expect(xsOf('sendrecv', 'sr_gpsimd_bf16')).toEqual([512, 2 * KIB, 8 * KIB, 32 * KIB, 64 * KIB]);
    // sendrecv + add keeps three tiles in SBUF and stops at 8 MiB.
    expect(xsOf('all-reduce', 'sr_add_bf16')).toEqual([...sweep, 8 * MIB]);
    expect(xsOf('all-reduce', 'src_add_bf16')).toEqual([...sweep, ...large]);
    expect(xsOf('all-reduce', 'sr_add_fp32')).toEqual(sweep);
    expect(xsOf('all-reduce', 'src_add_fp32')).toEqual(sweep);
    expect(xsOf('shared-hbm', 'shm_barrier_bf16')).toEqual([...sweep, ...large]);
    expect(xsOf('shared-hbm', 'local_copy_bf16')).toEqual([...sweep, ...large]);
    expect(xsOf('tile-shape', 'local_copy_bf16_512')).toEqual([4, 8, 16, 32, 64, 128, 256, 512]);
    expect(xsOf('tile-shape', 'local_copy_bf16_2048')).toEqual([
      16, 32, 64, 128, 256, 512, 1024, 2048,
    ]);
    expect(xsOf('tile-shape', 'shm_barrier_bf16_512')).toEqual([4, 16, 64, 256]);
    expect(xsOf('tile-shape', 'shm_barrier_bf16_2048')).toEqual([16, 64, 256]);
    expect(xsOf('partition-bytes', 'local_copy_bf16_p128_multiple_of_32_bytes')).toEqual([
      32, 64, 96, 128, 256,
    ]);
    expect(xsOf('partition-bytes', 'local_copy_bf16_p128_other')).toEqual([
      4, 16, 24, 40, 48, 56, 72, 80,
    ]);
    for (const { row } of everyRow())
      for (const column of ['latency_cycles', 'bandwidth_gbps', 'latency_ns', 'transfer_cycles'])
        expect(trainium3Number(row, column)).not.toBeNull();
  });

  it('compares the main DMA with the GpSimd DMA only where both were measured', () => {
    // 1,837.5 ns over the main DMA against 707 ns over the GpSimd DMA at 512 B.
    expect(ratio('sr_dma_bf16', 512)).toBeCloseTo(1837.5 / 707, 6);
    expect(ratio('sr_gpsimd_bf16', 512)).toBe(ratio('sr_dma_bf16', 512));
    expect(ratio('sr_dma_bf16', 2 * KIB)).toBeCloseTo(2.5812, 4);
    expect(ratio('sr_dma_bf16', 8 * KIB)).toBeCloseTo(1.9268, 4);
    expect(ratio('sr_dma_bf16', 32 * KIB)).toBeCloseTo(1.0105, 4);
    // No main-DMA point at 64 KiB, and no GpSimd point above it.
    expect(ratio('sr_gpsimd_bf16', 64 * KIB)).toBeNull();
    for (const x of [128 * KIB, 512 * KIB, 2 * MIB, 4 * MIB, 8 * MIB, 12 * MIB, 14 * MIB])
      expect(ratio('sr_dma_bf16', x)).toBeNull();
  });

  it('compares the fused all-reduce with the unfused one, and fp32 with bf16', () => {
    const fused = (series: string, x: number) =>
      rowAt('all-reduce', series, x).fused_vs_unfused_latency_pct;
    expect(fused('src_add_bf16', 512)).toBeCloseTo(
      (value(rowAt('all-reduce', 'src_add_bf16', 512), 'latency_cycles') /
        value(rowAt('all-reduce', 'sr_add_bf16', 512), 'latency_cycles') -
        1) *
        100,
      12,
    );
    // 1,845 ns against 2,050.5 ns in the upstream rows.
    expect(fused('src_add_bf16', 512)).toBeCloseTo((1845 / 2050.5 - 1) * 100, 6);
    expect(fused('sr_add_bf16', 512)).toBe(fused('src_add_bf16', 512));
    expect(
      [512, 2 * KIB, 8 * KIB, 32 * KIB, 128 * KIB, 512 * KIB, 2 * MIB, 4 * MIB, 8 * MIB].map((x) =>
        Number((fused('src_add_bf16', x) as number).toFixed(1)),
      ),
    ).toEqual([-10, -8.6, -8.6, -8, -1.2, 12.8, 21.3, 31, 36.3]);
    // sendrecv + add has no 12 or 14 MiB point.
    expect(fused('src_add_bf16', 12 * MIB)).toBeNull();
    expect(fused('src_add_bf16', 14 * MIB)).toBeNull();
    // The fp32 pair is compared with itself, not with bf16.
    expect(fused('src_add_fp32', 4 * MIB)).toBeCloseTo(34.726, 3);

    const bf16 = rowAt('all-reduce', 'src_add_bf16', 4 * MIB);
    const fp32 = rowAt('all-reduce', 'src_add_fp32', 4 * MIB);
    expect(bf16.other_dtype_latency_cycles).toBe(fp32.latency_cycles);
    expect(fp32.other_dtype_latency_cycles).toBe(bf16.latency_cycles);
    expect(value(bf16, 'fp32_vs_bf16_latency_pct')).toBeCloseTo(2.8643, 4);
    expect(fp32.fp32_vs_bf16_latency_pct).toBe(bf16.fp32_vs_bf16_latency_pct);
    // fp32 stops at 4 MiB.
    const beyond = rowAt('all-reduce', 'src_add_bf16', 8 * MIB);
    expect(beyond.fp32_vs_bf16_latency_pct).toBeNull();
    expect(beyond.other_dtype_latency_cycles).toBeNull();
  });

  it('measures the core barrier against the local copy at every size', () => {
    const sizes = xsOf('shared-hbm', 'shm_barrier_bf16') as number[];
    expect(
      sizes.map((x) =>
        Number(
          value(
            rowAt('shared-hbm', 'shm_barrier_bf16', x),
            'shared_hbm_vs_local_copy_latency_pct',
          ).toFixed(1),
        ),
      ),
    ).toEqual([7.2, 60.4, 19, 19.4, 15.6, 4, -4.4, -5.9, -14.7, -10.1, -10.6]);
    for (const x of sizes)
      expect(rowAt('shared-hbm', 'local_copy_bf16', x).shared_hbm_vs_local_copy_latency_pct).toBe(
        rowAt('shared-hbm', 'shm_barrier_bf16', x).shared_hbm_vs_local_copy_latency_pct,
      );
    // 1,672 ns through shared HBM against 1,405.5 ns for the local copy at 8 KiB.
    expect(
      value(
        rowAt('shared-hbm', 'shm_barrier_bf16', 8 * KIB),
        'shared_hbm_vs_local_copy_latency_pct',
      ),
    ).toBeCloseTo((1672 / 1405.5 - 1) * 100, 6);
  });

  it('joins the shared-HBM tile shapes to their local-copy twins', () => {
    const twin = rowAt('tile-shape', 'local_copy_bf16_512', 4);
    const shared = rowAt('tile-shape', 'shm_barrier_bf16_512', 4);
    expect(twin.other_method_latency_cycles).toBe(shared.latency_cycles);
    expect(shared.other_method_latency_cycles).toBe(twin.latency_cycles);
    expect(value(twin, 'shared_hbm_vs_local_copy_latency_pct')).toBeCloseTo(4.1962, 4);
    expect(
      value(
        rowAt('tile-shape', 'local_copy_bf16_2048', 16),
        'shared_hbm_vs_local_copy_latency_pct',
      ),
    ).toBeCloseTo(61.0766, 4);
    // Seven shapes have a shared-HBM run; the other nine local-copy points have no twin.
    const local = [
      ...rowsOf('tile-shape', 'local_copy_bf16_512'),
      ...rowsOf('tile-shape', 'local_copy_bf16_2048'),
    ];
    expect(local.filter((row) => row.other_method_latency_cycles !== null)).toHaveLength(7);
    expect(local.filter((row) => row.shared_hbm_vs_local_copy_latency_pct === null)).toHaveLength(
      9,
    );
    // Latency against the same message at 32 B per partition.
    expect(
      rowsOf('tile-shape', 'local_copy_bf16_512').map((row) =>
        Number(value(row, 'latency_over_32_byte_partition_ratio').toFixed(2)),
      ),
    ).toEqual([7.73, 5.01, 2.71, 1, 0.89, 1.04, 1.03, 0.89]);
    // 3,139.5 ns at 16 B per partition against 1,363 ns at 32 B.
    expect(
      value(
        rowAt('tile-shape', 'local_copy_bf16_2048', 16),
        'latency_over_32_byte_partition_ratio',
      ),
    ).toBeCloseTo(3139.5 / 1363, 6);
    // The shared-HBM series have no 32 B point to compare with.
    expect(shared.latency_over_32_byte_partition_ratio).toBeNull();
  });

  it('flags only the tile shapes timed from another DMA queue family', () => {
    const flagged = everyRow().filter(({ row }) => row.queue_family_differs !== false);
    expect(
      flagged.map(({ chart, series, row }) => [
        chart,
        series,
        row.partition_bytes,
        row.partitions,
        row.dma_queue_family,
        row.queue_family_differs,
      ]),
    ).toEqual([
      ['tile-shape', 'local_copy_bf16_512', 128, 4, 'qSyncSpillReload0-Q0', true],
      ['tile-shape', 'local_copy_bf16_512', 256, 2, 'qSyncSpillReload0-Q0', true],
      ['tile-shape', 'local_copy_bf16_2048', 512, 4, 'qSyncSpillReload0-Q0', true],
      ['tile-shape', 'local_copy_bf16_2048', 1024, 2, 'qSyncSpillReload0-Q0', true],
      ['tile-shape', 'shm_barrier_bf16_512', 256, 2, 'qSyncSpillReload0-Q0', true],
    ]);
    // The limitation text says these read 13% to 19% above their 1- and 8-partition neighbours.
    const excess = [
      ...above('local_copy_bf16_512', [128, 256], [64, 512]),
      ...above('local_copy_bf16_2048', [512, 1024], [256, 2048]),
    ];
    expect(Math.round(Math.min(...excess))).toBe(13);
    expect(Math.round(Math.max(...excess))).toBe(19);
    expect(RESULT.metadata.limitations[4]).toContain('sit 13% to 19% above their neighbours');
  });

  it('marks the highest bandwidth of every series for the legend', () => {
    for (const chart of RESULT.charts)
      for (const series of chart.series) {
        const peaks = series.rows.filter((row) => row.peak_bandwidth === true);
        expect(peaks).toHaveLength(1);
        expect(peaks[0].bandwidth_gbps).toBe(
          Math.max(...series.rows.map((row) => value(row, 'bandwidth_gbps'))),
        );
      }
    expect(rowAt('sendrecv', 'sr_dma_bf16', 14 * MIB).peak_bandwidth).toBe(true);
    expect(rowAt('sendrecv', 'sr_gpsimd_bf16', 64 * KIB).peak_bandwidth).toBe(true);
    // The shared-HBM peak is at 12 MiB, not at the largest message.
    expect(rowAt('shared-hbm', 'shm_barrier_bf16', 12 * MIB).peak_bandwidth).toBe(true);
    expect(rowAt('shared-hbm', 'shm_barrier_bf16', 14 * MIB).peak_bandwidth).toBe(false);
  });

  it('computes the figures the notes quote', () => {
    const rounded = Object.fromEntries(
      Object.entries(SUMMARY).map(([key, entry]) => [
        key,
        [entry.from, entry.to, Number(entry.min.toFixed(2)), Number(entry.max.toFixed(2))],
      ]),
    );
    expect(rounded).toEqual({
      gpsimd_speedup_at_512_bytes: [512, 512, 2.6, 2.6],
      gpsimd_speedup_at_32_kib: [32 * KIB, 32 * KIB, 1.01, 1.01],
      main_dma_transfer_up_to_32_kib: [512, 32 * KIB, 261.9, 354.9],
      main_dma_latency_up_to_32_kib: [512, 32 * KIB, 2131.8, 2205],
      fused_up_to_32_kib: [512, 32 * KIB, -10.02, -8.03],
      fused_from_512_kib: [512 * KIB, 8 * MIB, 12.79, 36.28],
      fp32_vs_bf16_unfused: [512, 4 * MIB, -0.88, 0.75],
      fp32_vs_bf16_fused: [512, 4 * MIB, -0.42, 2.86],
      barrier_8_kib_to_128_kib: [8 * KIB, 128 * KIB, 15.61, 19.42],
      barrier_at_512_bytes: [512, 512, 7.21, 7.21],
      barrier_at_2_kib: [2 * KIB, 2 * KIB, 60.37, 60.37],
      barrier_at_512_kib: [512 * KIB, 512 * KIB, 4.05, 4.05],
      barrier_from_2_mib: [2 * MIB, 14 * MIB, -14.74, -4.4],
      tile_shape_drop_512_bytes: [16, 16, 2.71, 2.71],
      tile_shape_drop_2_kib: [16, 16, 2.3, 2.3],
      aligned_partition_latency: [32, 256, 1654.8, 1684.8],
      other_partition_latency: [4, 80, 2443.2, 9591.6],
    });
    expect(SUMMARY.barrier_8_kib_to_128_kib).toMatchObject({
      chart: 'shared-hbm',
      series: 'shm_barrier_bf16',
      column: 'shared_hbm_vs_local_copy_latency_pct',
    });
    // The API reads the same summary from the result.
    expect((RESULT.extras as { summary: unknown }).summary).toBe(SUMMARY);
    // The limitation text of the data file states the same barrier figures.
    expect(RESULT.metadata.limitations[2]).toContain(
      '+15.6% to +19.4% from 8 KiB to 128 KiB, +60.4% at 2 KiB, and -4.4% to -14.7% from 2 MiB to 14 MiB',
    );
  });

  it('keeps the upstream figure marks as annotations, not references', () => {
    expect((RESULT.extras as { annotations: unknown }).annotations).toEqual([
      {
        chart: 'tile-shape',
        key: 'slowdown_ends',
        axis: 'x',
        from: 16,
        to: 32,
        unit: 'B',
        source: 'plot_shape.py:35 shades 16 to 32 bytes per partition, where the slowdown ends',
      },
      {
        chart: 'partition-bytes',
        key: 'alignment_grid',
        axis: 'x',
        step: 32,
        from: 32,
        to: 256,
        unit: 'B',
        source: 'plot_fine128.py:40-41 draws a line at every multiple of 32 bytes per partition',
      },
    ]);
  });
});
