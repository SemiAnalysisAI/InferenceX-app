import { describe, expect, it } from 'bun:test';
import fixture from '../../../cypress/fixtures/api/video-history.json';
import { deadlineChoices } from './deadline-choices';
import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { qualifies, videoPoints } from './points';
import { DEFAULT_RESULTS_STATE, resultProjection } from './results';
import { resultsChartSeries, resultsPointKey, resultsSelection } from './results-chart';
import type { ResultsEvidence } from './results-evidence';

const state = DEFAULT_RESULTS_STATE;
const base = videoPoints([fixture as unknown as VideoHistoryPage]).find(
  (point) => point.hardwareKey === 'b200' && qualifies(point),
)!;
const deployment = (id: string, gpus: number, median: number, max = median): VideoPoint => ({
  ...base,
  id,
  participating: gpus,
  allocated: 8,
  p50: median,
  wallSeconds: median * 19 + max,
  results: {
    verified: true,
    engine: 'sglang',
    clientP50: median,
    latencies: [...Array.from({ length: 19 }, () => median), max],
    workloadHash: null,
    manifestHash: id,
    mode: null,
    attempted: 20,
    notStarted: 0,
    powerValid: true,
    peakPowerW: null,
    gpuMemoryMiB: null,
    warmupSeconds: null,
    failures: null,
  },
});
const key = (point: VideoPoint) => resultsPointKey({ point });
const fast = deployment('fast', 8, 20, 21);
const cheap = deployment('cheap', 1, 72, 72.001);
const none = { measured: 0, quickestMax: null, byTime: [], participating: [], allocated: [] };

describe('deadlineChoices', () => {
  it('requires the slowest delivery to meet the exact limit and ranks each GPU basis separately', () => {
    const { cells } = resultProjection([fast, cheap], state);
    const at = (seconds: number) => deadlineChoices(cells, seconds, 'h');
    expect(at(20)).toEqual({ ...none, measured: 2, quickestMax: 21 });
    expect(at(72).byTime).toEqual([key(fast)]);
    expect(at(72.001)).toEqual({
      measured: 2,
      quickestMax: 21,
      byTime: [key(fast), key(cheap)],
      participating: [key(cheap), key(fast)],
      allocated: [key(fast), key(cheap)],
    });
  });

  it('includes undrawn engines and orders equal prices by median, then point key', () => {
    const a = deployment('a', 2, 30);
    const b = { ...a, id: 'b', results: { ...a.results!, engine: 'vllm-omni' } };
    const slow = deployment('0', 1, 60);
    const { cells } = resultProjection([slow, b, a], state);
    const series = resultsChartSeries(cells, resultsSelection(state));
    expect(series.flatMap((item) => item.points)).toHaveLength(1);
    const ranked = [key(a), key(b), key(slow)];
    for (const order of [cells, cells.toReversed()]) {
      const choices = deadlineChoices(order, 60, 'h');
      expect(choices.byTime).toEqual(ranked);
      expect(choices.participating).toEqual(ranked);
    }
  });

  it('keeps unpriced deliveries without filling in a missing allocation or cost', () => {
    const { cells } = resultProjection(
      [
        { ...fast, allocated: null },
        { ...cheap, wallSeconds: null },
      ],
      state,
    );
    expect(deadlineChoices(cells, 90, 'h')).toMatchObject({
      byTime: [key(fast), key(cheap)],
      participating: [key(fast)],
      allocated: [],
    });
    const electricity = resultProjection([fast], { ...state, costTier: 'e' });
    expect(electricity.cells[0].cost.allocated).not.toBeNull();
    expect(deadlineChoices(electricity.cells, 90, 'e')).toMatchObject({
      participating: [key(fast)],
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
      key(fast),
    ]);
  });
});
