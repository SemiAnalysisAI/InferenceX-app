import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number } from '../../trainium3/dataset';
import { HUAWEI_FIGURE_COMMIT, staleFigureSources } from '../figure-sources';
import {
  CONCURRENT_POINTER_CHASES_PROVENANCE,
  CONCURRENT_POINTER_CHASES_RESULT,
  POINTER_CHASE_VECTOR_CORES,
} from './result';

const chart = trainium3Chart(CONCURRENT_POINTER_CHASES_RESULT, 'whole-launch');
const rows = chart.series[0].rows;
const ns = new Map(
  rows.map((row) => [
    trainium3Number(row, 'launched_blocks')!,
    trainium3Number(row, 'whole_launch_ns_per_step')!,
  ]),
);
/** One pixel of the figure, in ns per step: the stated precision of a digitized value. */
const PIXEL = CONCURRENT_POINTER_CHASES_PROVENANCE.precision.whole_launch_ns_per_step;

describe('Huawei concurrent pointer chases result', () => {
  it('pins the figure it was digitized from by commit and sha256', () => {
    expect(CONCURRENT_POINTER_CHASES_RESULT.test).toBe('concurrent-pointer-chases');
    expect(CONCURRENT_POINTER_CHASES_RESULT.metadata.sources).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX-app',
        commit: HUAWEI_FIGURE_COMMIT,
        path: 'packages/app/public/images/huawei-deepseek/ascend-vector-pointer-chase.png',
        sha256: '3b4e512caf670e059ef59a4ab5badf8d0fc21205b18e646271e4ce2cc906be22',
        url: `https://github.com/SemiAnalysisAI/InferenceX-app/blob/${HUAWEI_FIGURE_COMMIT}/packages/app/public/images/huawei-deepseek/ascend-vector-pointer-chase.png`,
      },
    ]);
    // The figure in the tree is still the one the values were read from.
    expect(staleFigureSources(CONCURRENT_POINTER_CHASES_RESULT)).toEqual([]);
  });

  it('says that the values are digitized, and to what precision', () => {
    expect(CONCURRENT_POINTER_CHASES_PROVENANCE).toEqual({
      kind: 'digitized',
      digitized: true,
      columns: ['whole_launch_ns_per_step'],
      precision: { whole_launch_ns_per_step: PIXEL },
    });
    expect(PIXEL).toBeCloseTo(0.5576, 4);
    const { limitations, method, run } = CONCURRENT_POINTER_CHASES_RESULT.metadata;
    expect(limitations[0]).toContain('Digitized from a published figure, not raw measurements');
    expect(limitations.at(-1)).toContain('Provisional');
    expect(method).toContain('read back from the left panel of the figure');
    expect(run.provenance).toContain('digitized');
  });

  it('has one row per marker of the figure, at whole block counts', () => {
    expect(chart.series.map((series) => series.key)).toEqual(['ascend950pr']);
    expect([...ns.keys()]).toEqual([
      1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 44, 48, 52, 56, 64,
    ]);
    expect(chart.x).toEqual({ key: 'launched_blocks', unit: 'blocks', scale: 'linear' });
    expect(POINTER_CHASE_VECTOR_CORES).toBe(56);
  });

  it('agrees with the three values the article text gives, within one pixel', () => {
    // "stays near 134ns through 18 blocks, rises to 182ns at 56, then jumps to 391ns at 64"
    for (const [blocks, value] of ns)
      if (blocks <= 18) expect(Math.abs(value - 134)).toBeLessThan(PIXEL + 0.1);
    expect(Math.abs(ns.get(56)! - 182)).toBeLessThan(PIXEL);
    expect(Math.abs(ns.get(64)! - 391)).toBeLessThan(PIXEL);
    // The digitized values themselves, so a change of the digitizer shows.
    expect(ns.get(1)).toBe(133.6);
    expect(ns.get(18)).toBe(134.1);
    expect(ns.get(56)).toBe(181.6);
    expect(ns.get(64)).toBe(390.5);
  });

  it('stores a value no finer than a tenth of a nanosecond, which one pixel cannot resolve', () => {
    for (const value of ns.values()) expect(Number(value.toFixed(1))).toBe(value);
    expect(PIXEL).toBeGreaterThan(0.1);
  });

  it('rises with the block count from 20 blocks on', () => {
    const late = [...ns].filter(([blocks]) => blocks >= 18).map(([, value]) => value);
    for (let index = 1; index < late.length; index += 1)
      expect(late[index]).toBeGreaterThan(late[index - 1]);
  });

  it('derives aggregate throughput from the one digitized quantity', () => {
    expect(chart.metrics).toEqual([
      { key: 'whole_launch_ns_per_step', unit: 'ns/step' },
      { key: 'aggregate_mloads_per_s', unit: 'M loads/s', derived: true },
    ]);
    for (const row of rows) {
      const blocks = trainium3Number(row, 'launched_blocks')!;
      expect(trainium3Number(row, 'aggregate_mloads_per_s')).toBe(
        (blocks / trainium3Number(row, 'whole_launch_ns_per_step')!) * 1000,
      );
    }
    const throughput = (blocks: number) =>
      trainium3Number(
        rows.find((row) => row.launched_blocks === blocks)!,
        'aggregate_mloads_per_s',
      )!;
    // The peak of the figure's right panel is at 56 blocks, a little over 300 M loads/s.
    expect(throughput(56)).toBeCloseTo(308.37, 2);
    expect(throughput(64)).toBeCloseTo(163.89, 2);
    expect(Math.max(...rows.map((row) => trainium3Number(row, 'aggregate_mloads_per_s')!))).toBe(
      throughput(56),
    );
  });
});
