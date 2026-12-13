import { describe, expect, it } from 'bun:test';

import { trainium3Table } from '../../trainium3/dataset';
import { HUAWEI_FIGURE_COMMIT, staleFigureSources } from '../figure-sources';
import { GEMM_PROVENANCE, GEMM_RESULT } from './result';

const rows = trainium3Table(GEMM_RESULT, 'accelerators').rows;
const row = (accelerator: string) => rows.find((entry) => entry.accelerator === accelerator)!;

describe('Huawei GEMM result', () => {
  it('pins the two figures it was transcribed from by commit and sha256', () => {
    expect(GEMM_RESULT.test).toBe('gemm');
    expect(
      GEMM_RESULT.metadata.sources.map(({ repository, commit, path, sha256 }) => ({
        repository,
        commit,
        path,
        sha256,
      })),
    ).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX-app',
        commit: HUAWEI_FIGURE_COMMIT,
        path: 'packages/app/public/images/huawei-deepseek/ascend-gemm-utilization.png',
        sha256: '013acf6f1a058f3ccf6bdcbcabd83454d892ac828897234a62de85c204741b49',
      },
      {
        repository: 'SemiAnalysisAI/InferenceX-app',
        commit: HUAWEI_FIGURE_COMMIT,
        path: 'packages/app/public/images/huawei-deepseek/ascend-gemm-absolute-performance.png',
        sha256: '81f01f5d57f0eaa37469befae6fbeecb2dba3339a49cae8ebc36e6978b301412',
      },
    ]);
    expect(staleFigureSources(GEMM_RESULT)).toEqual([]);
  });

  it('says that the values are transcribed, not digitized or measured anew', () => {
    expect(GEMM_PROVENANCE).toEqual({
      kind: 'transcribed',
      digitized: false,
      columns: [],
      precision: {},
    });
    expect(GEMM_RESULT.charts).toEqual([]);
    expect(GEMM_RESULT.metadata.limitations[0]).toContain('Transcribed from two published figures');
    expect(GEMM_RESULT.metadata.method).toContain('1,055 BF16 GEMM shapes');
  });

  // The 32 values the two figures print on their bars, typed here a second time from the figures.
  it('has the median and the best GEMM MFU the first figure prints, top to bottom', () => {
    expect(
      rows
        .toSorted((a, b) => (a.utilization_rank as number) - (b.utilization_rank as number))
        .map((entry) => [
          entry.label,
          entry.median_flop_utilization_pct,
          entry.best_flop_utilization_pct,
        ]),
    ).toEqual([
      ['Ascend 950PR', 86, 99.7],
      ['H100', 75.5, 84.8],
      ['H200', 74.3, 82.7],
      ['B300', 68.3, 83.4],
      ['B200', 65.4, 74.4],
      ['MI355X', 51.9, 61.7],
      ['MI325X', 45.3, 58.9],
      ['MI300X', 39.7, 48.8],
    ]);
  });

  it('has the median and the best achieved TFLOPS the second figure prints, top to bottom', () => {
    expect(
      rows
        .toSorted((a, b) => (a.throughput_rank as number) - (b.throughput_rank as number))
        .map((entry) => [entry.label, entry.median_tflops, entry.best_tflops]),
    ).toEqual([
      ['B300', 1539, 1876],
      ['B200', 1472, 1674],
      ['MI355X', 1307, 1552],
      ['H100', 747, 839],
      ['H200', 735, 818],
      ['MI325X', 592, 770],
      ['MI300X', 519, 638],
      ['Ascend 950PR', 325, 377],
    ]);
  });

  it('names each accelerator by its dashboard key and its vendor', () => {
    expect(rows.map((entry) => [entry.accelerator, entry.vendor])).toEqual([
      ['ascend950pr', 'huawei'],
      ['h100', 'nvidia'],
      ['h200', 'nvidia'],
      ['b300', 'nvidia'],
      ['b200', 'nvidia'],
      ['mi355x', 'amd'],
      ['mi325x', 'amd'],
      ['mi300x', 'amd'],
    ]);
    for (const entry of rows) {
      expect(entry.best_tflops as number).toBeGreaterThan(entry.median_tflops as number);
      expect(entry.best_flop_utilization_pct as number).toBeGreaterThan(
        entry.median_flop_utilization_pct as number,
      );
    }
  });

  it('agrees with each accelerator’s BF16 peak, and reports the one printed pair that does not', () => {
    const peaks = GEMM_RESULT.extras!.peak_bf16_tflops as Record<string, number>;
    expect(peaks).toEqual({
      ascend950pr: 378,
      h100: 989,
      h200: 989,
      b300: 2250,
      b200: 2250,
      mi355x: 2516,
      mi325x: 1307,
      mi300x: 1307,
    });
    const apart: string[] = [];
    for (const entry of rows)
      for (const kind of ['median', 'best'] as const) {
        const pct = entry[`${kind}_flop_utilization_pct`] as number;
        const tflops = entry[`${kind}_tflops`] as number;
        const peak = peaks[entry.accelerator as string];
        // Half a TFLOPS and half a tenth of a percent of rounding in the two printed numbers.
        const slack = (0.5 / peak) * 100 + 0.05;
        if (Math.abs(pct - (tflops / peak) * 100) > slack)
          apart.push(`${entry.accelerator}/${kind}`);
      }
    expect(apart).toEqual(['b300/median']);
    expect(row('b300').median_flop_utilization_pct).toBe(68.3);
    expect(
      GEMM_RESULT.metadata.limitations.some((note) =>
        note.startsWith("B300's median is printed as 68.3% and as 1,539 TFLOPS"),
      ),
    ).toBe(true);
  });
});
