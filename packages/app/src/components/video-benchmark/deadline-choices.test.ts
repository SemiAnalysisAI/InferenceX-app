import { describe, expect, it } from 'bun:test';
import { deadlineChoices } from './deadline-choices';
import { videoHistoryEntry } from './history';
import type { VideoPoint } from './metrics';
import { videoPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';
import { DEFAULT_RESULTS_STATE, resultProjection } from './results';
import { resultsChartSeries, resultsSelection } from './results-chart';
import type { ResultsEvidence } from './results-evidence';

const state = DEFAULT_RESULTS_STATE;
const entry = videoHistoryEntry(referenceQualityFixture(20).stored, null);
const [base] = videoPoints([
  { schemaVersion: 1, nextPage: null, entries: [{ ...entry, approved: true }] },
]);
const deployment = (id: string, gpus: number, median: number): VideoPoint => ({
  ...base,
  id,
  participating: gpus,
  allocated: gpus,
  p50: median,
  wallSeconds: median * 20,
  results: {
    ...base.results!,
    engine: 'sglang',
    clientP50: median,
    latencies: Array.from({ length: 20 }, () => median),
  },
});
const fast = deployment('a', 2, 30);
const slow = deployment('0', 1, 60);
const none = { measured: 0, quickestMax: null, byTime: [], participating: [], allocated: [] };

describe('deadlineChoices', () => {
  it('includes undrawn engines and orders equal prices by median, then point key', () => {
    const b = { ...fast, id: 'b', results: { ...fast.results!, engine: 'vllm-omni' } };
    const { cells } = resultProjection([slow, b, fast], state);
    const series = resultsChartSeries(cells, resultsSelection(state));
    expect(series.flatMap((item) => item.points)).toHaveLength(1);
    const ranked = ['123:a', '123:b', '123:0'];
    for (const order of [cells, cells.toReversed()]) {
      expect(deadlineChoices(order, 60, 'h')).toMatchObject({
        byTime: ranked,
        participating: ranked,
      });
    }
  });

  it('keeps unpriced deliveries without filling in a missing allocation or cost', () => {
    const { cells } = resultProjection(
      [
        { ...fast, allocated: null },
        { ...slow, wallSeconds: null },
      ],
      state,
    );
    expect(deadlineChoices(cells, 90, 'h')).toMatchObject({
      byTime: ['123:a', '123:0'],
      participating: ['123:a'],
      allocated: [],
    });
    const electricity = resultProjection([fast], { ...state, costTier: 'e' });
    expect(electricity.cells[0].cost.allocated).not.toBeNull();
    expect(deadlineChoices(electricity.cells, 90, 'e')).toMatchObject({
      participating: ['123:a'],
      allocated: [],
    });
  });

  it('requires a complete, approved, lossless C1 measurement with all 20 client timings', () => {
    const [cell] = resultProjection([fast], state).cells;
    const point = (change: Partial<VideoPoint>) => ({ ...cell, point: { ...fast, ...change } });
    const evidence = (change: Partial<ResultsEvidence>) => {
      const results = { ...fast.results!, ...change };
      return { ...point({ results }), evidence: results };
    };
    const partial = fast.results!.latencies!.slice(1);
    const invalid = [
      point({ approved: false }),
      point({ approved: undefined }),
      point({ preview: true }),
      point({ concurrency: 2 }),
      point({ status: 'partial' }),
      point({ scheduled: 21 }),
      point({ valid: 19 }),
      { ...cell, overlay: true },
      { ...cell, evidence: null },
      evidence({ verified: false }),
      evidence({ optimizations: ['cache-dit'] }),
      evidence({ latencies: null }),
      evidence({ latencies: partial }),
      ...[0, -1, NaN, Infinity, 91].map((t) => evidence({ latencies: [t, ...partial] })),
      ...[null, 0, NaN, Infinity].map((deliveryP50) => ({ ...cell, deliveryP50 })),
    ];
    expect(deadlineChoices(invalid, 90, 'h')).toEqual(none);
    expect(deadlineChoices([evidence({ optimizations: ['cuda-graph'] })], 90, 'h').byTime).toEqual([
      '123:a',
    ]);
  });
});
