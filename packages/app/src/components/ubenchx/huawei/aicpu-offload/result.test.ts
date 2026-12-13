import { describe, expect, it } from 'bun:test';

import { trainium3Chart, trainium3Number } from '../../trainium3/dataset';
import { HUAWEI_FIGURE_COMMIT, staleFigureSources } from '../figure-sources';
import { AICPU_OFFLOAD_PROVENANCE, AICPU_OFFLOAD_RESULT } from './result';

const chart = trainium3Chart(AICPU_OFFLOAD_RESULT, 'pipeline-time-difference');
const series = (key: string) => chart.series.find((entry) => entry.key === key)!;
const PIXEL = AICPU_OFFLOAD_PROVENANCE.precision.host_minus_aicpu_us;

/** The digitized differences of one series, top to bottom. */
const differences = (key: string) =>
  series(key).rows.map((row) => trainium3Number(row, 'host_minus_aicpu_us')!);

describe('Huawei AICPU vs host CPU result', () => {
  it('pins the figure it was digitized from by commit and sha256', () => {
    expect(AICPU_OFFLOAD_RESULT.test).toBe('aicpu-offload');
    expect(AICPU_OFFLOAD_RESULT.metadata.sources).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX-app',
        commit: HUAWEI_FIGURE_COMMIT,
        path: 'packages/app/public/images/huawei-deepseek/aicpu-host-comparison.png',
        sha256: '6c477f9e093dac3c2a69b73c40359835cfea2826a78b025511cb7db32d87d966',
        url: `https://github.com/SemiAnalysisAI/InferenceX-app/blob/${HUAWEI_FIGURE_COMMIT}/packages/app/public/images/huawei-deepseek/aicpu-host-comparison.png`,
      },
    ]);
    expect(staleFigureSources(AICPU_OFFLOAD_RESULT)).toEqual([]);
  });

  it('says that the values are digitized, to what precision, and that the whiskers are unnamed', () => {
    expect(AICPU_OFFLOAD_PROVENANCE.kind).toBe('digitized');
    expect(AICPU_OFFLOAD_PROVENANCE.digitized).toBe(true);
    expect(AICPU_OFFLOAD_PROVENANCE.columns).toEqual([
      'host_minus_aicpu_us',
      'whisker_low_us',
      'whisker_high_us',
    ]);
    expect(PIXEL).toBeCloseTo(0.02611, 4);
    const { limitations } = AICPU_OFFLOAD_RESULT.metadata;
    expect(limitations[0]).toContain('Digitized from a published figure, not raw measurements');
    expect(limitations[1]).toContain('does not say what the whiskers are');
    expect(limitations.at(-1)).toContain('Provisional');
  });

  it('has the six configurations of the figure in both series, with batch and capacity apart', () => {
    expect(chart.dimensions).toEqual([{ key: 'lengths_origin', values: ['npu', 'host'] }]);
    expect(chart.series.map((entry) => [entry.key, entry.dimensions.lengths_origin])).toEqual([
      ['npu', 'npu'],
      ['host', 'host'],
    ]);
    for (const entry of chart.series)
      expect(
        entry.rows.map((row) => [
          row.configuration_index,
          row.configuration,
          row.batch,
          row.capacity,
        ]),
      ).toEqual([
        [0, 'B1 | 4K capacity', 1, '4K'],
        [1, 'B1 | 32K capacity', 1, '32K'],
        [2, 'B1 | 128K capacity', 1, '128K'],
        [3, 'B4 | 4K capacity', 4, '4K'],
        [4, 'B4 | 32K capacity', 4, '32K'],
        [5, 'B4 | 128K capacity', 4, '128K'],
      ]);
    expect(chart.metrics).toEqual([{ key: 'host_minus_aicpu_us', unit: 'µs' }]);
    expect(chart.references.map(({ key, value }) => [key, value])).toEqual([['no_difference', 0]]);
  });

  it('reads the figure: the AICPU wins with lengths on the NPU except at B4 | 128K, the host with lengths on the host', () => {
    // The digitized values, to a tenth of a pixel, so a change of the digitizer shows.
    const expected = {
      npu: [7.939, 7.62, 5.638, 2.684, 3.056, -2.903],
      host: [-21.625, -22.017, -22.722, -19.667, -21.077, -24.615],
    };
    for (const key of ['npu', 'host'] as const)
      for (const [index, digitized] of differences(key).entries())
        expect(Math.abs(digitized - expected[key][index])).toBeLessThan(0.001);
    expect(differences('npu').map((entry) => entry > 0)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(differences('host').every((entry) => entry < -18)).toBe(true);
  });

  it('keeps a whisker end the figure hides missing, and every other end on its side of the marker', () => {
    const hidden: string[] = [];
    for (const entry of chart.series)
      for (const row of entry.rows) {
        const centre = trainium3Number(row, 'host_minus_aicpu_us')!;
        const low = trainium3Number(row, 'whisker_low_us');
        const high = trainium3Number(row, 'whisker_high_us');
        if (low === null) hidden.push(`${entry.key}/${row.configuration}/low`);
        else expect(low).toBeLessThan(centre);
        if (high === null) hidden.push(`${entry.key}/${row.configuration}/high`);
        else expect(high).toBeGreaterThan(centre);
      }
    expect(hidden).toEqual(['host/B4 | 32K capacity/high']);
    expect(series('host').rows[4].whisker_high_us).toBeNull();
    expect(
      AICPU_OFFLOAD_RESULT.metadata.limitations.some(
        (note) =>
          note.startsWith('B4 | 32K capacity, lengths on the host: the upper whisker end') &&
          note.includes('left missing'),
      ),
    ).toBe(true);
  });
});
