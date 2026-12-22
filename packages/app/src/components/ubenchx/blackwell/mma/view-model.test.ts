import { describe, expect, it } from 'bun:test';

import { trainium3Chart } from '../../trainium3/dataset';
import { MMA_RESULT } from './result';
import {
  MMA_CHART,
  MMA_DEFAULT_SELECTION,
  MMA_METRICS,
  MMA_PRECISIONS,
  mmaCombinations,
  mmaCsvTable,
  mmaDrawnSizes,
  mmaModesWithoutData,
  mmaNValues,
  mmaPeaks,
  mmaPreferredSizes,
  mmaSeries,
  mmaSizes,
  mmaStyleRanks,
  type MmaSelection,
} from './view-model';

const chart = trainium3Chart(MMA_RESULT, MMA_CHART);
const keys = (selection: MmaSelection) =>
  mmaCombinations(MMA_RESULT, selection).map((combination) => combination.key);
const EVERYTHING: MmaSelection = {
  modes: ['1SM', '2SM'],
  layouts: ['SS', 'TS'],
  sizes: ['64', '128', '256'],
};
const ranks = (selection: MmaSelection) =>
  [...mmaStyleRanks(mmaCombinations(MMA_RESULT, selection))]
    .toSorted((a, b) => a[1] - b[1])
    .map(([key]) => key);

describe('Blackwell tensor core MMA view-model', () => {
  it('offers throughput first, then FLOP utilization and latency', () => {
    expect(MMA_METRICS).toEqual([
      'throughput_flops_per_cycle',
      'flop_utilization_pct',
      'latency_cycles',
    ]);
  });

  it('lists the precisions in the order of the result', () => {
    expect([...MMA_PRECISIONS]).toEqual([
      ...chart.dimensions.find((dimension) => dimension.key === 'format')!.values,
    ]);
  });

  it('spaces the six N values evenly, as the figures do', () => {
    expect(mmaNValues(MMA_RESULT)).toEqual([64, 80, 96, 112, 128, 256]);
    const [first] = mmaSeries(MMA_RESULT, 'throughput_flops_per_cycle', MMA_DEFAULT_SELECTION);
    expect(first.points.map((point) => point.x)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(first.points.map((point) => point.row.n)).toEqual([64, 80, 96, 112, 128, 256]);
  });

  it('opens on one tensor core with both AB layouts at M = 128', () => {
    expect(MMA_DEFAULT_SELECTION).toEqual({
      modes: ['1SM'],
      layouts: ['SS', 'TS'],
      sizes: ['128'],
    });
    expect(keys(MMA_DEFAULT_SELECTION)).toEqual(['1sm-ss-128', '1sm-ts-128']);
  });

  it('offers M = 64 only when 1SM is selected and M = 256 only when 2SM is', () => {
    expect(mmaSizes(MMA_RESULT, ['1SM'])).toEqual(['64', '128']);
    expect(mmaSizes(MMA_RESULT, ['2SM'])).toEqual(['128', '256']);
    expect(mmaSizes(MMA_RESULT, ['1SM', '2SM'])).toEqual(['64', '128', '256']);
  });

  it('draws the sizes the reader chose where the modes have them, and never none', () => {
    expect(mmaDrawnSizes(MMA_RESULT, ['2SM'], ['256'])).toEqual(['256']);
    expect(mmaDrawnSizes(MMA_RESULT, ['2SM'], ['256', '128'])).toEqual(['128', '256']);
    expect(mmaDrawnSizes(MMA_RESULT, ['1SM'], ['128', '64'])).toEqual(['64', '128']);
    // 1SM has no M = 256 and 2SM no M = 64: the choice falls back to the size both were measured at.
    expect(mmaDrawnSizes(MMA_RESULT, ['1SM'], ['256'])).toEqual(['128']);
    expect(mmaDrawnSizes(MMA_RESULT, ['2SM'], ['64'])).toEqual(['128']);
    expect(keys({ modes: ['1SM'], layouts: ['TS'], sizes: ['256'] })).toEqual(['1sm-ts-128']);
    expect(keys({ modes: ['2SM'], layouts: ['TS'], sizes: ['64'] })).toEqual(['2sm-ts-128']);
  });

  it('keeps a chosen size its mode hides when the reader edits the sizes shown', () => {
    // 2SM with M = 128 and 256, then 1SM alone: 256 is not offered, and adding 64 keeps it.
    const after = mmaPreferredSizes(MMA_RESULT, ['1SM'], ['128', '256'], ['64', '128']);
    expect(after).toEqual(['64', '128', '256']);
    // Back on 2SM the earlier choice is drawn again; 64 waits for 1SM in the same way.
    expect(mmaDrawnSizes(MMA_RESULT, ['2SM'], after)).toEqual(['128', '256']);
    expect(mmaPreferredSizes(MMA_RESULT, ['2SM'], after, ['128'])).toEqual(['64', '128']);
    // A size the control shows follows the control: removing it removes it.
    expect(mmaPreferredSizes(MMA_RESULT, ['1SM', '2SM'], after, ['256'])).toEqual(['256']);
    expect(mmaPreferredSizes(MMA_RESULT, ['1SM'], ['64', '128'], ['64'])).toEqual(['64']);
  });

  it('draws every selected combination that was measured, in the order of the controls', () => {
    expect(keys(EVERYTHING)).toEqual([
      '1sm-ss-64',
      '1sm-ss-128',
      '1sm-ts-64',
      '1sm-ts-128',
      '2sm-ss-128',
      '2sm-ss-256',
      '2sm-ts-128',
      '2sm-ts-256',
    ]);
    // The order the options were picked in does not matter.
    expect(
      keys({ modes: ['2SM', '1SM'], layouts: ['TS', 'SS'], sizes: ['256', '64', '128'] }),
    ).toEqual(keys(EVERYTHING));
    expect(keys({ modes: ['2SM'], layouts: ['TS'], sizes: ['256'] })).toEqual(['2sm-ts-256']);
    // Every combination of the result can be drawn, and no other.
    expect(keys(EVERYTHING)).toEqual(
      (MMA_RESULT.extras!.combinations as Record<string, string>[]).map(
        ({ mma_mode: mode, ab_layout: layout, m }) => `${mode}-${layout}-${m}`.toLowerCase(),
      ),
    );
  });

  it('names a selected mode that has no line at the drawn sizes', () => {
    expect(mmaModesWithoutData(MMA_RESULT, EVERYTHING)).toEqual([]);
    const only256: MmaSelection = { modes: ['1SM', '2SM'], layouts: ['SS'], sizes: ['256'] };
    expect(keys(only256)).toEqual(['2sm-ss-256']);
    expect(mmaModesWithoutData(MMA_RESULT, only256)).toEqual(['1SM']);
    const only64: MmaSelection = { modes: ['1SM', '2SM'], layouts: ['TS'], sizes: ['64'] };
    expect(keys(only64)).toEqual(['1sm-ts-64']);
    expect(mmaModesWithoutData(MMA_RESULT, only64)).toEqual(['2SM']);
  });

  it('orders the line styles as the article does: TS and the larger M are the solid lines', () => {
    // "SS vs TS Throughput (M=128)": TS solid, SS dashed, in either mode.
    expect(ranks(MMA_DEFAULT_SELECTION)).toEqual(['1sm-ts-128', '1sm-ss-128']);
    expect(ranks({ modes: ['2SM'], layouts: ['SS', 'TS'], sizes: ['128'] })).toEqual([
      '2sm-ts-128',
      '2sm-ss-128',
    ]);
    // "MMA Latency vs N": the larger M solid, the smaller dashed.
    expect(ranks({ modes: ['1SM'], layouts: ['TS'], sizes: ['64', '128'] })).toEqual([
      '1sm-ts-128',
      '1sm-ts-64',
    ]);
    expect(ranks({ modes: ['2SM'], layouts: ['TS'], sizes: ['128', '256'] })).toEqual([
      '2sm-ts-256',
      '2sm-ts-128',
    ]);
    // "1SM vs 2SM Scaling (SS Mode)": the 2SM instructions before the 1SM one.
    expect(ranks({ modes: ['1SM', '2SM'], layouts: ['SS'], sizes: ['128', '256'] })).toEqual([
      '2sm-ss-256',
      '2sm-ss-128',
      '1sm-ss-128',
    ]);
    expect(ranks(EVERYTHING)).toHaveLength(8);
  });

  it('lists the hardware peaks of the drawn series, each with the series it bounds', () => {
    const drawn = mmaSeries(MMA_RESULT, 'throughput_flops_per_cycle', MMA_DEFAULT_SELECTION);
    const peaks = mmaPeaks(drawn);
    // 1SM: 512 x K for K = 16, 32 and 64.
    expect(peaks.map((peak) => peak.value)).toEqual([8192, 16384, 32768]);
    expect(peaks[0].series).toEqual(['n-sweep/bf16_1sm_ss_m128', 'n-sweep/bf16_1sm_ts_m128']);
    expect(peaks[1].series).toHaveLength(6);
    expect(peaks.flatMap((peak) => peak.series).toSorted()).toEqual(
      drawn.map((entry) => entry.key).toSorted(),
    );
    // Both modes: the 2SM peak of a bit width is the 1SM peak of the next.
    expect(
      mmaPeaks(mmaSeries(MMA_RESULT, 'throughput_flops_per_cycle', EVERYTHING)).map(
        (peak) => peak.value,
      ),
    ).toEqual([8192, 16384, 32768, 65536]);
  });

  it('draws one series per precision for each combination, from the columns of the result', () => {
    for (const metric of MMA_METRICS) {
      const series = mmaSeries(MMA_RESULT, metric, EVERYTHING);
      expect(series).toHaveLength(44);
      for (const combination of mmaCombinations(MMA_RESULT, EVERYTHING)) {
        // M = 64 was not measured for the MX block-scaled formats.
        expect(
          series
            .filter((entry) => entry.combination.key === combination.key)
            .map((entry) => entry.precision),
        ).toEqual(combination.size === '64' ? ['BF16', 'E4M3', 'S8', 'F4'] : [...MMA_PRECISIONS]);
      }
      expect(series.slice(0, 4).map((entry) => entry.combination.key)).toEqual(
        Array.from({ length: 4 }, () => '1sm-ss-64'),
      );
      for (const entry of series) {
        const source = chart.series.find(
          (candidate) => `${chart.id}/${candidate.key}` === entry.key,
        )!;
        expect(source.dimensions).toEqual({
          format: entry.precision,
          mma_mode: entry.combination.mode,
          ab_layout: entry.combination.layout,
          m: entry.combination.size,
        });
        expect(entry.points.map((point) => point.y)).toEqual(
          source.rows.map((row) => row[metric] as number),
        );
        for (const point of entry.points) expect(point.seriesKey).toBe(entry.key);
      }
    }
    const [bf16] = mmaSeries(MMA_RESULT, 'latency_cycles', MMA_DEFAULT_SELECTION);
    expect(bf16.key).toBe('n-sweep/bf16_1sm_ss_m128');
    expect(bf16.points.map((point) => point.y)).toEqual([168, 176, 184, 192, 200, 264]);
  });

  it('exports every row of the drawn series, with their dimensions', () => {
    const table = mmaCsvTable(MMA_RESULT, MMA_DEFAULT_SELECTION);
    expect(table.headers).toEqual([
      'series',
      'format',
      'mma_mode',
      'ab_layout',
      'm',
      'n',
      'throughput_flops_per_cycle',
      'latency_cycles',
      'peak_flops_per_cycle',
      'k',
      'pipeline_depth',
      'cycles',
      'cycles_per_mma',
      'flop_utilization_pct',
    ]);
    // Two combinations x six precisions x six N values.
    expect(table.rows).toHaveLength(72);
    expect(new Set(table.rows.map((row) => row[2]))).toEqual(new Set(['1SM']));
    expect(table.rows[0].slice(0, 8)).toEqual([
      'bf16_1sm_ss_m128',
      'BF16',
      '1SM',
      'SS',
      '128',
      64,
      5398.808383739154,
      168,
    ]);
    expect(mmaCsvTable(MMA_RESULT, EVERYTHING).rows).toHaveLength(264);
  });
});
