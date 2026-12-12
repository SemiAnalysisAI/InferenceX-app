import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number, trainium3Table, type Trainium3Row } from '../dataset';
import { INTRA_LNC_COMMUNICATION_RESULT } from '../intra-lnc-communication/result';
import {
  COLLECTIVES,
  COLLECTIVES_INTRA_LNC,
  COLLECTIVES_RESULT,
  COLLECTIVES_SCALE_SIZES,
  COLLECTIVES_SOFTWARE,
  type CollectiveRun,
} from './result';

const KIB = 1024;
const MIB = 1024 * KIB;
const GIB = 1024 * MIB;
const COMMIT = '4998be6aaa5d45258471178082ee7935ceb4fa60';

const rowAt = (collective: string, series: string, bytes: number): Trainium3Row => {
  const row = trainium3Chart(COLLECTIVES_RESULT, collective)
    .series.find((candidate) => candidate.key === series)
    ?.rows.find((candidate) => candidate.message_bytes === bytes);
  if (!row) throw new Error(`${collective} has no ${series} at ${bytes}`);
  return row;
};
const runs = trainium3Table(COLLECTIVES_RESULT, 'runs').rows as unknown as CollectiveRun[];
const run = (collective: string, series: string) => {
  const found = runs.find((entry) => entry.collective === collective && entry.series === series);
  if (!found) throw new Error(`no run ${collective}/${series}`);
  return found;
};

describe('Trainium3 collectives result', () => {
  it('pins the eight upstream result files by commit and sha256', () => {
    expect(COLLECTIVES_RESULT.test).toBe('collectives');
    expect(
      COLLECTIVES_RESULT.metadata.sources.map(({ commit, path, sha256 }) => [commit, path, sha256]),
    ).toEqual([
      [
        COMMIT,
        'ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv',
        '0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860',
      ],
      [
        COMMIT,
        'ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv',
        'd50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e',
      ],
      [
        COMMIT,
        'ubenchX/trn3_intrachip_cc/results/trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv',
        '3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e',
      ],
      [
        COMMIT,
        'ubenchX/trn3_internode_cc/results/trn3_48xlarge_rev2_2026-11-19_prerelease_internode_cc.csv',
        '3e826431fc0c46eb06b157133900c01230d8de0e0b1b160de23c1be45c03bec4',
      ],
      [
        COMMIT,
        'ubenchX/trn3_internode_cc/results/trn3_48xlarge_rev2_2026-11-20_prerelease_internode_cc_rgnode.csv',
        'bf1b607307d3bba57269c4b1e00f18330cbc28ece749f266998293875018aeb7',
      ],
      [
        COMMIT,
        'ubenchX/trn3_internode_cc/results/trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv',
        'ca0b3e68af881a8b797978bf8eac7485c2f4d382e48ac4e465fc33769b6eb05b',
      ],
      [
        COMMIT,
        'ubenchX/trn3_lnc_comm/results/trn3_48xlarge_rev2_2026-11-11_lnc2_comm.csv',
        '5f4d93eca6f81e6e214fb327ab504f205486ea3d763c937b713a2b043672989a',
      ],
      [
        COMMIT,
        'ubenchX/trn3_lnc_comm/results/trn3_48xlarge_rev2_2026-11-11_lnc2_comm_8_14MiB.csv',
        '31572155f8b0185af08fea54426e9975f8a88ef737271420afd348d1653c0141',
      ],
    ]);
    for (const source of COLLECTIVES_RESULT.metadata.sources)
      expect(source.url).toBe(
        `https://github.com/SemiAnalysisAI/InferenceX/blob/${COMMIT}/${source.path}`,
      );
  });

  it('has one chart per collective with every measured sweep as a series', () => {
    expect(COLLECTIVES_RESULT.charts.map((chart) => chart.id)).toEqual([...COLLECTIVES]);
    const counts = Object.fromEntries(
      COLLECTIVES_RESULT.charts.map((chart) => [
        chart.id,
        chart.series.map((series) => [series.key, series.rows.length]),
      ]),
    );
    expect(counts).toEqual({
      'all-gather': [
        ['trainium3_lnc_sbuf', 11],
        ['trainium3_chip', 32],
        ['trainium3_chip_sbuf', 17],
        ['trainium3_1n', 26],
        ['trainium3n_1n', 26],
        ['trainium3_1n_sbuf', 8],
        ['trainium3n_1n_sbuf', 8],
        ['trainium3_2n_rack', 25],
        ['trainium3n_2n_rack', 25],
        ['trainium3_2n_cable', 25],
        ['trainium3_2n_efa', 25],
        ['trainium3_4n', 24],
        ['trainium3n_4n', 24],
      ],
      'all-reduce': [
        ['trainium3_chip', 32],
        ['trainium3_chip_sbuf', 18],
        ['trainium3_1n', 30],
        ['trainium3n_1n', 30],
        ['trainium3_1n_sbuf', 14],
        ['trainium3n_1n_sbuf', 14],
        ['trainium3_2n_rack', 30],
        ['trainium3n_2n_rack', 30],
        ['trainium3_2n_cable', 30],
        ['trainium3_2n_efa', 30],
        ['trainium3_4n', 30],
        ['trainium3n_4n', 30],
      ],
      'reduce-scatter': [
        ['trainium3_chip', 32],
        ['trainium3_chip_sbuf', 18],
        ['trainium3_1n', 26],
        ['trainium3n_1n', 26],
        ['trainium3_1n_sbuf', 14],
        ['trainium3n_1n_sbuf', 14],
        ['trainium3_2n_rack', 25],
        ['trainium3n_2n_rack', 25],
        ['trainium3_2n_cable', 25],
        ['trainium3_2n_efa', 25],
        ['trainium3_4n', 24],
        ['trainium3n_4n', 24],
      ],
      'all-to-all': [
        ['trainium3_chip', 32],
        ['trainium3_chip_sbuf', 18],
        ['trainium3_1n', 26],
        ['trainium3n_1n', 26],
        ['trainium3_2n_rack', 25],
        ['trainium3n_2n_rack', 25],
        ['trainium3_2n_rack_g2', 30],
        ['trainium3_2n_efa_g2', 29],
      ],
    });
    const points = COLLECTIVES_RESULT.charts.flatMap((chart) =>
      chart.series.flatMap((series) => series.rows),
    );
    expect(points).toHaveLength(1083);
    for (const chart of COLLECTIVES_RESULT.charts) {
      expect(chart.x).toEqual({ key: 'message_bytes', unit: 'B', scale: 'log' });
      expect(chart.metrics).toEqual([
        { key: 'bus_bandwidth_gbps', unit: 'GB/s' },
        { key: 'algorithm_bandwidth_gbps', unit: 'GB/s' },
        { key: 'time_us', unit: 'µs' },
        { key: 'trainium3n_vs_trainium3_bus_bandwidth_ratio', unit: '×', derived: true },
        { key: 'trainium3n_vs_trainium3_time_ratio', unit: '×', derived: true },
      ]);
      expect(chart.references).toEqual([]);
      for (const series of chart.series) {
        expect(series.dimensions.collective).toBe(chart.id);
        // Sizes ascend and never repeat, so a line never doubles back.
        const sizes = series.rows.map((row) => row.message_bytes as number);
        expect(sizes).toEqual([...new Set(sizes)].toSorted((a, b) => a - b));
      }
    }
  });

  // Values read from the upstream CSV rows with a separate script, not from the data file.
  it.each([
    ['all-reduce', 'trainium3_chip', 64 * MIB, 505.17903722180904, 336.78602481453936, 199.26],
    ['all-reduce', 'trainium3_chip', 384 * MIB, 319.2240346770727, 212.81602311804846, 1892.02],
    ['all-reduce', 'trainium3_chip_sbuf', 6 * MIB, 221.6275060745583, 147.75167071637222, 42.58],
    ['all-reduce', 'trainium3_1n', 4 * GIB, 446.47687649601204, 226.7819055217839, 18938.76],
    ['all-reduce', 'trainium3n_1n', 512 * MIB, 556.4496387329722, 282.6410863405573, 1899.48],
    ['all-reduce', 'trainium3_2n_rack', 16 * MIB, 76.00204824883886, 38.300244786816435, 438.04],
    ['all-reduce', 'trainium3_2n_cable', 512 * MIB, 401.88734250399955, 202.5259048839053, 2650.88],
    ['all-reduce', 'trainium3_2n_efa', 2 * GIB, 267.34227875256266, 134.7236680327875, 15939.91],
    ['all-reduce', 'trainium3_4n', GIB, 423.9704242904581, 212.81652670266132, 5045.39],
    ['all-reduce', 'trainium3n_4n', GIB, 525.1380943697051, 263.59872972283233, 4073.4],
    ['all-reduce', 'trainium3n_1n_sbuf', 4 * MIB, 160.9447929789931, 81.74973611631395, 51.31],
    ['all-gather', 'trainium3_chip_sbuf', 24 * MIB, 260.64993286399584, 347.5332438186611, 72.41],
    ['all-gather', 'trainium3n_2n_rack', GIB, 631.1343567715348, 636.1039186358777, 1688],
    ['reduce-scatter', 'trainium3_chip', 256 * MIB, 530.0844248709776, 706.7792331613035, 379.8],
    [
      'reduce-scatter',
      'trainium3_2n_efa',
      32 * MIB,
      20.11760016564382,
      20.276006466160702,
      1654.88,
    ],
    ['all-to-all', 'trainium3_chip', 2 * GIB, 293.6254178827413, 391.5005571769884, 5485.26],
    ['all-to-all', 'trainium3_2n_rack_g2', 4 * MIB, 78.71490343490747, 157.42980686981494, 26.64],
    ['all-to-all', 'trainium3_2n_efa_g2', 4 * MIB, 7.234172058891259, 14.468344117782518, 289.9],
    ['all-to-all', 'trainium3n_1n', 8 * MIB, 93.75948042543244, 95.24772614647105, 88.07],
    ['all-to-all', 'trainium3_1n', 2 * GIB, 32.55447193888986, 33.07120958871351, 64935.14],
    // The intra-LNC exchange: medians of six profiled rows, at twice the bytes one core sends.
    ['all-gather', 'trainium3_lnc_sbuf', KIB, 0.27863947641367776, 0.5572789528273555, 1.8375],
    ['all-gather', 'trainium3_lnc_sbuf', 4 * MIB, 407.9271094271575, 815.854218854315, 5.141],
    ['all-gather', 'trainium3_lnc_sbuf', 28 * MIB, 572.400306160944, 1144.800612321888, 25.6465],
  ] as const)('%s %s at %d B is the upstream row', (collective, series, bytes, bus, alg, time) => {
    const row = rowAt(collective, series, bytes);
    expect(row.bus_bandwidth_gbps).toBe(bus);
    expect(row.algorithm_bandwidth_gbps).toBe(alg);
    expect(row.time_us).toBe(time);
  });

  it('names the algorithm, source file and run date of a point', () => {
    expect(rowAt('all-reduce', 'trainium3_chip', 64 * MIB)).toMatchObject({
      algorithm: 'Mesh',
      source_index: 0,
      source_file: 'trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv',
      run_date: '2026-11-19',
    });
    // The extension run supplies the sizes from 384 MiB, where the library is on Ring.
    expect(rowAt('all-reduce', 'trainium3_chip', 384 * MIB)).toMatchObject({
      algorithm: 'Ring',
      source_index: 1,
      source_file: 'trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv',
    });
    expect(rowAt('all-to-all', 'trainium3_chip_sbuf', 16 * MIB)).toMatchObject({
      algorithm: 'Mesh',
      source_index: 2,
      run_date: '2026-11-20',
    });
    expect(rowAt('all-reduce', 'trainium3_1n', 4 * GIB).algorithm).toBe('Kangaring');
    expect(rowAt('all-reduce', 'trainium3_4n', GIB).algorithm).toBe('Hier');
    expect(rowAt('all-gather', 'trainium3_chip', 512 * MIB).algorithm).toBe('RDH');
    expect(rowAt('all-to-all', 'trainium3_2n_efa_g2', 4 * MIB)).toMatchObject({
      source_index: 4,
      source_file: 'trn3_48xlarge_rev2_2026-11-20_prerelease_internode_cc_rgnode.csv',
      run_date: '2026-11-20',
    });
    expect(rowAt('all-reduce', 'trainium3n_1n', 512 * MIB)).toMatchObject({
      source_index: 5,
      source_file: 'trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv',
      run_date: '2026-11-24',
    });
    const algorithms = new Set(
      COLLECTIVES_RESULT.charts.flatMap((chart) =>
        chart.series.flatMap((series) => series.rows.map((row) => row.algorithm)),
      ),
    );
    // The five algorithms of the collectives library, and the kernel of the intra-LNC exchange.
    expect([...algorithms].toSorted()).toEqual([
      'Hier',
      'Kangaring',
      'Mesh',
      'RDH',
      'Ring',
      'sendrecv',
    ]);
    expect(rowAt('all-gather', 'trainium3_lnc_sbuf', 28 * MIB)).toMatchObject({
      algorithm: 'sendrecv',
      source_index: 7,
      source_file: 'trn3_48xlarge_rev2_2026-11-11_lnc2_comm_8_14MiB.csv',
      run_date: '2026-11-11',
    });
    expect(rowAt('all-gather', 'trainium3_lnc_sbuf', 8 * MIB)).toMatchObject({
      source_index: 6,
      source_file: 'trn3_48xlarge_rev2_2026-11-11_lnc2_comm.csv',
    });
  });

  it('reads the intra-LNC exchange as a 2-rank all-gather, with the medians of its own view', () => {
    const lnc = trainium3Chart(COLLECTIVES_RESULT, 'all-gather').series.find(
      (series) => series.key === 'trainium3_lnc_sbuf',
    )!;
    expect(lnc.dimensions).toMatchObject({
      scale: 'lnc',
      buffer: 'sbuf',
      benchmark: 'nki-sendrecv',
    });
    const sendrecv = trainium3Chart(INTRA_LNC_COMMUNICATION_RESULT, 'sendrecv').series.find(
      (series) => series.key === 'sr_dma_bf16',
    )!;
    expect(lnc.rows).toHaveLength(sendrecv.rows.length);
    for (const [index, row] of lnc.rows.entries()) {
      const measured = sendrecv.rows[index];
      const sent = trainium3Number(measured, 'message_bytes')!;
      // Two ranks each send `sent` bytes, so the output of the all-gather is twice that.
      expect(row.message_bytes).toBe(2 * sent);
      expect(row.bus_bandwidth_gbps).toBe(measured.bandwidth_gbps);
      expect(row.algorithm_bandwidth_gbps).toBe(2 * trainium3Number(measured, 'bandwidth_gbps')!);
      expect(row.time_us).toBe(trainium3Number(measured, 'latency_ns')! / 1000);
      // The all-gather formula with n = 2: output ÷ time × (n−1)/n, to within the six samples.
      const formula =
        ((trainium3Number(row, 'message_bytes')! / (trainium3Number(row, 'time_us')! * 1e3)) * 1) /
        2;
      expect(formula / trainium3Number(row, 'bus_bandwidth_gbps')!).toBeCloseTo(1, 2);
    }
    // The other three collectives have no intra-LNC series.
    for (const collective of ['all-reduce', 'reduce-scatter', 'all-to-all'])
      expect(
        trainium3Chart(COLLECTIVES_RESULT, collective).series.some(
          (series) => series.dimensions.scale === 'lnc',
        ),
      ).toBe(false);
    // Only this series was not measured with nccom-test.
    const benchmarks = COLLECTIVES_RESULT.charts.flatMap((chart) =>
      chart.series.map((series) => [series.key, series.dimensions.benchmark]),
    );
    expect(benchmarks.filter(([, benchmark]) => benchmark !== 'nccom-test')).toEqual([
      ['trainium3_lnc_sbuf', 'nki-sendrecv'],
    ]);
  });

  it('flags one peak and one lowest time per series', () => {
    for (const chart of COLLECTIVES_RESULT.charts)
      for (const series of chart.series) {
        const peaks = series.rows.filter((row) => row.peak_bus_bandwidth === true);
        const lowest = series.rows.filter((row) => row.lowest_time === true);
        expect(peaks).toHaveLength(1);
        expect(lowest).toHaveLength(1);
        expect(peaks[0].bus_bandwidth_gbps).toBe(
          Math.max(...series.rows.map((row) => row.bus_bandwidth_gbps as number)),
        );
        expect(lowest[0].time_us).toBe(
          Math.min(...series.rows.map((row) => row.time_us as number)),
        );
      }
    expect(rowAt('all-reduce', 'trainium3_chip', 64 * MIB).peak_bus_bandwidth).toBe(true);
    expect(rowAt('all-reduce', 'trainium3_chip', 16).lowest_time).toBe(true);
    expect(rowAt('all-to-all', 'trainium3_2n_efa_g2', 4 * MIB).peak_bus_bandwidth).toBe(true);
    expect(rowAt('reduce-scatter', 'trainium3_2n_efa', 32 * MIB).lowest_time).toBe(true);
  });

  it('derives the Trainium3n to Trainium3 ratios only where both measured the same run and size', () => {
    const trainium3 = rowAt('all-reduce', 'trainium3_1n', 512 * MIB);
    const trainium3n = rowAt('all-reduce', 'trainium3n_1n', 512 * MIB);
    const ratio =
      trainium3Number(trainium3n, 'bus_bandwidth_gbps')! /
      trainium3Number(trainium3, 'bus_bandwidth_gbps')!;
    expect(trainium3n.trainium3n_vs_trainium3_bus_bandwidth_ratio).toBe(ratio);
    expect(trainium3.trainium3n_vs_trainium3_bus_bandwidth_ratio).toBe(ratio);
    // Upstream rows: 556.4496387329722 GB/s on Trainium3n, 442.8693180242056 GB/s on Trainium3.
    expect(ratio).toBe(556.4496387329722 / 442.8693180242056);
    expect(ratio).toBeCloseTo(1.2565, 4);
    expect(trainium3n.trainium3n_vs_trainium3_time_ratio).toBe(1899.48 / 2386.63);
    expect(trainium3n.trainium3n_vs_trainium3_time_ratio).toBe(
      trainium3Number(trainium3n, 'time_us')! / trainium3Number(trainium3, 'time_us')!,
    );
    // No Trainium3n run inside one logical NeuronCore, on one chip, across racks or with one rank
    // per node.
    for (const [collective, series, bytes] of [
      ['all-gather', 'trainium3_lnc_sbuf', 28 * MIB],
      ['all-reduce', 'trainium3_chip', 64 * MIB],
      ['all-reduce', 'trainium3_2n_cable', 512 * MIB],
      ['all-reduce', 'trainium3_2n_efa', 2 * GIB],
      ['all-to-all', 'trainium3_2n_rack_g2', 4 * MIB],
    ] as const) {
      const row = rowAt(collective, series, bytes);
      expect(row.trainium3n_vs_trainium3_bus_bandwidth_ratio).toBeNull();
      expect(row.trainium3n_vs_trainium3_time_ratio).toBeNull();
    }
    // One-node SBUF exists on both generations.
    expect(
      rowAt('all-reduce', 'trainium3n_1n_sbuf', 4 * MIB)
        .trainium3n_vs_trainium3_bus_bandwidth_ratio,
    ).toBeCloseTo(160.9447929789931 / 85.58152305563597, 12);
  });

  it('records every sweep, including those that failed or were not run', () => {
    expect(runs).toHaveLength(74);
    const byStatus = Object.groupBy(runs, (entry) => entry.status);
    expect(byStatus.ok).toHaveLength(41);
    expect(byStatus.partial).toHaveLength(4);
    expect(byStatus.failed).toHaveLength(5);
    expect(byStatus.not_run).toHaveLength(24);
    // A sweep has a series exactly when at least one size passed.
    for (const entry of runs) {
      const series = trainium3Chart(COLLECTIVES_RESULT, entry.collective).series.find(
        (candidate) => candidate.key === entry.series,
      );
      expect(series?.rows.length ?? 0).toBe(entry.sizes_passed);
      if (series) {
        expect(series.dimensions).toEqual({
          collective: entry.collective,
          generation: entry.generation,
          scale: entry.scale,
          configuration: entry.configuration,
          buffer: entry.buffer,
          replica_groups: entry.replica_groups,
          benchmark: entry.benchmark,
        });
        expect(series.rows[0].message_bytes).toBe(entry.first_message_bytes);
        expect(series.rows.at(-1)!.message_bytes).toBe(entry.last_message_bytes);
      }
    }
    expect(byStatus.failed!.map((entry) => [entry.series, entry.sizes_without_result])).toEqual([
      ['trainium3_2n_cable', 25],
      ['trainium3_2n_cable_g2', 30],
      ['trainium3_2n_efa', 25],
      ['trainium3_4n', 24],
      ['trainium3_4n_g4', 30],
    ]);
    expect(byStatus.failed!.every((entry) => entry.collective === 'all-to-all')).toBe(true);
    expect(
      byStatus.partial!.map((entry) => [
        entry.collective,
        entry.series,
        entry.sizes_passed,
        entry.sizes_without_result,
        entry.last_message_bytes,
      ]),
    ).toEqual([
      ['all-reduce', 'trainium3_chip_sbuf', 18, 1, 16 * MIB],
      ['reduce-scatter', 'trainium3_chip_sbuf', 18, 1, 16 * MIB],
      ['all-to-all', 'trainium3_chip_sbuf', 18, 1, 16 * MIB],
      ['all-to-all', 'trainium3_2n_efa_g2', 29, 1, 2 * GIB],
    ]);
    // Trainium3n has no intra-LNC, one-chip, cross-rack or one-rank-per-node sweep.
    expect(
      byStatus.not_run!.every(
        (entry) =>
          entry.generation === 'trainium3n' ||
          (entry.collective === 'all-to-all' && entry.series === 'trainium3_1n_sbuf'),
      ),
    ).toBe(true);
    expect(run('all-reduce', 'trainium3n_chip')).toMatchObject({
      status: 'not_run',
      sizes_passed: 0,
      run_date: null,
      source_index: null,
    });
    expect(run('all-reduce', 'trainium3_chip')).toMatchObject({
      scale: 'chip',
      nodes: 1,
      ranks: 4,
      group_ranks: 4,
      groups: 1,
      timed_iterations: 50,
      warmup_iterations: 10,
      efa_tx_gb: null,
      benchmark: 'nccom-test',
      world_size_comparison: true,
      two_node_comparison: false,
    });
    // The intra-LNC exchange is not an nccom-test run and has no iteration counts.
    expect(run('all-gather', 'trainium3_lnc_sbuf')).toMatchObject({
      scale: 'lnc',
      configuration: 'lnc',
      buffer: 'sbuf',
      nodes: 1,
      ranks: 2,
      group_ranks: 2,
      groups: 1,
      status: 'ok',
      sizes_passed: 11,
      sizes_without_result: 0,
      first_message_bytes: KIB,
      last_message_bytes: 28 * MIB,
      timed_iterations: null,
      warmup_iterations: null,
      run_date: '2026-11-11',
      source_index: 6,
      benchmark: 'nki-sendrecv',
      world_size_comparison: true,
      two_node_comparison: false,
    });
    expect(run('all-gather', 'trainium3n_lnc_sbuf')).toMatchObject({
      status: 'not_run',
      benchmark: 'nki-sendrecv',
      world_size_comparison: true,
    });
    expect(runs.filter((entry) => entry.scale === 'lnc')).toHaveLength(2);
    expect(run('all-to-all', 'trainium3_2n_efa_g2')).toMatchObject({
      world_size_comparison: false,
      two_node_comparison: true,
    });
    expect(run('all-reduce', 'trainium3_chip_sbuf')).toMatchObject({
      world_size_comparison: false,
      two_node_comparison: false,
    });
    expect(run('all-reduce', 'trainium3_2n_efa')).toMatchObject({
      scale: 'rack',
      nodes: 2,
      ranks: 128,
      status: 'ok',
    });
    expect(run('all-reduce', 'trainium3_2n_efa').efa_tx_gb).toBeGreaterThan(257);
    expect(run('all-reduce', 'trainium3_2n_cable').efa_tx_gb).toBeLessThanOrEqual(0.002);
    expect(run('all-to-all', 'trainium3_2n_efa_g2')).toMatchObject({
      replica_groups: 'one_rank_per_node',
      ranks: 128,
      group_ranks: 2,
      groups: 64,
    });
    expect(run('all-reduce', 'trainium3n_4n')).toMatchObject({
      scale: 'server',
      nodes: 4,
      ranks: 256,
      run_date: '2026-11-24',
    });
  });

  it('lists the requested sizes without a result and the replaced one-chip values', () => {
    const without = trainium3Table(COLLECTIVES_RESULT, 'sizes-without-result').rows;
    expect(without).toHaveLength(138);
    expect(without.filter((row) => row.record === 'failed_row')).toHaveLength(135);
    expect(
      without
        .filter((row) => row.record === 'no_row')
        .map((row) => [row.collective, row.series, row.message_bytes]),
    ).toEqual([
      ['all-reduce', 'trainium3_chip_sbuf', 24 * MIB],
      ['reduce-scatter', 'trainium3_chip_sbuf', 24 * MIB],
      ['all-to-all', 'trainium3_chip_sbuf', 24 * MIB],
    ]);
    expect(
      without.filter((row) => row.series === 'trainium3_2n_efa_g2').map((row) => row.message_bytes),
    ).toEqual([4 * GIB]);
    // The sizes without a result of a run add up to its count in the runs table.
    for (const entry of runs)
      expect(
        without.filter((row) => row.collective === entry.collective && row.series === entry.series),
      ).toHaveLength(entry.sizes_without_result);

    const replaced = trainium3Table(COLLECTIVES_RESULT, 'replaced-points').rows;
    expect(replaced).toHaveLength(22);
    for (const row of replaced) {
      const shown = rowAt(
        String(row.collective),
        String(row.series),
        trainium3Number(row, 'message_bytes')!,
      );
      expect(shown.bus_bandwidth_gbps).toBe(row.bus_bandwidth_gbps);
      expect(shown.source_index).toBe(row.source_index);
      const change =
        trainium3Number(row, 'replaced_bus_bandwidth_gbps')! /
          trainium3Number(row, 'bus_bandwidth_gbps')! -
        1;
      expect(Math.abs(change)).toBeLessThan(0.003);
    }
    // The chip line the page draws: 16 replaced HBM points, within 0.17% (the page's wording).
    const drawn = replaced.filter((row) => row.series === 'trainium3_chip');
    expect(drawn).toHaveLength(16);
    const largest = Math.max(
      ...drawn.map((row) =>
        Math.abs(
          trainium3Number(row, 'replaced_bus_bandwidth_gbps')! /
            trainium3Number(row, 'bus_bandwidth_gbps')! -
            1,
        ),
      ),
    );
    expect(largest).toBeGreaterThan(0.0016);
    expect(largest).toBeLessThan(0.0017);
    expect(
      trainium3Table(COLLECTIVES_RESULT, 'source-files').rows.map((row) => [
        row.source_index,
        row.generation,
        row.run_date,
      ]),
    ).toEqual([
      [0, 'trainium3', '2026-11-19'],
      [1, 'trainium3', '2026-11-19'],
      [2, 'trainium3', '2026-11-20'],
      [3, 'trainium3', '2026-11-19'],
      [4, 'trainium3', '2026-11-20'],
      [5, 'trainium3n', '2026-11-24'],
      [6, 'trainium3', '2026-11-11'],
      [7, 'trainium3', '2026-11-11'],
    ]);
  });

  it('carries the world sizes, both software stacks and the intra-LNC setup', () => {
    expect(COLLECTIVES_SCALE_SIZES).toEqual([
      { scale: 'lnc', ranks: 2, nodes: 1 },
      { scale: 'chip', ranks: 4, nodes: 1 },
      { scale: 'node', ranks: 64, nodes: 1 },
      { scale: 'rack', ranks: 128, nodes: 2 },
      { scale: 'server', ranks: 256, nodes: 4 },
    ]);
    expect(COLLECTIVES_SOFTWARE).toEqual({
      trainium3: {
        instance_type: 'trn3.48xlarge',
        driver: '2.x.13366.0',
        runtime_lib: '2.x.96811.0',
        collectives: '2.x.95106.0',
        tools: '2.0.32995.0',
      },
      trainium3n: {
        instance_type: 'trn3n.48xlarge',
        driver: '2.x.13454.0',
        runtime_lib: '2.x.x.x-0e2bc2e43',
        collectives: '2.x.x.x-5444a3e6f',
        tools: '2.0.32995.0',
      },
    });
    expect(COLLECTIVES_INTRA_LNC).toEqual({
      kernel: 'nisa.sendrecv',
      software: 'Neuron SDK 2.33 container, NKI 0.7',
      observations: 6,
      operations: 64,
      operations_discarded: 8,
    });
    expect(COLLECTIVES_RESULT.metadata.limitations.length).toBeGreaterThan(0);
  });
});
