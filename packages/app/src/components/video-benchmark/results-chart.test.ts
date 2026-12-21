import { describe, expect, it } from 'bun:test';
import { withoutMapGroupBy } from '@/test/helpers';
import fixture from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { videoPoints } from './points';
import { DEFAULT_RESULTS_STATE, resultProjection, type ResultsState } from './results';
import type { ResultsEvidence } from './results-evidence';
import { leadCell } from './deployment';
import {
  chartedCells,
  RESULTS_X_METRICS,
  resultsChartSeries,
  resultsClip,
  resultsMetricLabel,
  resultsUnplotted,
  type ResultsChartSelection,
} from './results-chart';

const eligible = videoPoints([fixture as unknown as VideoHistoryPage]).find(
  (p) => p.hardwareKey === 'h200' && p.concurrency === 1 && p.scheduled === 20,
)!;

/** One H200 deployment: `gpus` boards, P50 seconds, decoded video-s per hour and kJ per clip. */
const deployment = (
  name: string,
  gpus: number,
  p50: number,
  videoSecondsPerHour: number,
  energyKj: number,
  change: Partial<VideoPoint> = {},
): VideoPoint => ({
  ...eligible,
  id: `${name}:c1`,
  runId: '100',
  participating: gpus,
  allocated: gpus,
  p50,
  p90: p50 + 1,
  videoSecondsPerHour,
  energyKj,
  ...change,
});

// Video-s per $ is videoSecondsPerHour / (gpus × $/GPU-hr): fast 100/h, mid 200/h, slow 150/h.
const fast = deployment('fast', 4, 30, 400, 200);
const mid = deployment('mid', 1, 60, 200, 100);
const slow = deployment('slow', 2, 70, 300, 50);

const cells = (
  points: VideoPoint[],
  state: Partial<ResultsState> = {},
  named: VideoPoint[] = [],
) => {
  const projection = resultProjection(points, { ...DEFAULT_RESULTS_STATE, ...state }, named);
  return [...projection.cells, ...projection.overlayCells];
};
const withState = (change: Partial<ResultsState>) => ({ ...DEFAULT_RESULTS_STATE, ...change });
const selection = (change: Partial<ResultsChartSelection> = {}): ResultsChartSelection => ({
  x: 'p50',
  y: 'videoSecondsPerDollar',
  basis: 'participating',
  optimal: false,
  hidden: [],
  lossy: false,
  ...change,
});
const ids = (points: { cell: { point: VideoPoint } }[]) => points.map((p) => p.cell.point.id);

const layout = (name: string, gpus: number, p50: number, kj: number, tp: number) =>
  deployment(name, gpus, p50, 400, kj, {
    server: { ...eligible.server!, tp, ulysses: gpus / tp },
  });

/** A twin needs a recorded layout to match on. */
const laidOutRun = (name: string, engine: string, p50: number, optimizations: string[]) =>
  deployment(name, 4, p50, 400 - p50, 200, {
    hardwareKey: 'b200',
    server: { tp: 2, ulysses: 2, attention: null },
    results: { engine, optimizations } as ResultsEvidence,
  });

const b200Point = (name: string, engine: string, p50: number, change: Partial<VideoPoint> = {}) =>
  deployment(name, 4, p50, 400 - p50, 200, {
    hardwareKey: 'b200',
    results: { engine } as ResultsEvidence,
    ...change,
  });

describe('resultsChartSeries', () => {
  it('excludes hidden hardware and keeps a named run as its own series', () => {
    const b200 = deployment('b200', 4, 40, 300, 150, { hardwareKey: 'b200' });
    const named = deployment('named', 2, 20, 50, 400, { runId: '200', approved: false });
    const deployments = cells([fast, mid, b200], { unofficialRun: '200' }, [named]);
    const series = resultsChartSeries(deployments, selection({ optimal: true }));
    expect(series.map((s) => s.key)).toEqual(['b200:na', 'h200:na', 'h200:na-overlay']);
    const [, official, overlay] = series;
    expect(overlay.hardwareKey).toBe('h200');
    expect(ids(overlay.points)).toEqual(['named:c1']);
    expect(ids(official.points)).toEqual(['fast:c1', 'mid:c1']);
    expect(overlay.points[0].key).toBe('200:named:c1');
    const hidden = resultsChartSeries(deployments, selection({ hidden: ['h200'] }));
    expect(hidden.map((s) => s.key)).toEqual(['b200:na']);
  });

  it('draws the same series in browsers without Map.groupBy', () => {
    const b200 = deployment('b200', 4, 40, 300, 150, { hardwareKey: 'b200' });
    const deployments = cells([fast, mid, slow, b200]);
    expect(withoutMapGroupBy(() => resultsChartSeries(deployments, selection()))).toEqual(
      resultsChartSeries(deployments, selection()),
    );
  });

  it('never draws two engines on one GPU: BF16 picks the engine and FP8 follows it', () => {
    // vLLM-Omni's FP8 point is the fastest, yet SGLang wins BF16, so B200 draws only SGLang.
    const points = [
      b200Point('sglang', 'sglang', 30),
      b200Point('vllm', 'vllm-omni', 40),
      b200Point('vllm-fp8', 'vllm-omni', 10, {
        results: { engine: 'vllm-omni', precision: 'fp8' } as ResultsEvidence,
      }),
    ];
    const state = { ...DEFAULT_RESULTS_STATE, precisions: ['bf16', 'fp8'] };
    const drawn = (input: VideoPoint[]) =>
      resultsChartSeries(cells(input, state), selection()).map((s) => [
        s.engine,
        s.precision,
        ids(s.points),
      ]);
    expect(drawn(points)).toEqual([['sglang', 'bf16', ['sglang:c1']]]);
    // SGLang's own FP8 line is drawn, though vLLM-Omni's FP8 is faster.
    const sglangFp8 = b200Point('sglang-fp8', 'sglang', 20, {
      results: { engine: 'sglang', precision: 'fp8' } as ResultsEvidence,
    });
    expect(drawn([...points, sglangFp8])).toEqual([
      ['sglang', 'fp8', ['sglang-fp8:c1']],
      ['sglang', 'bf16', ['sglang:c1']],
    ]);
    // A GPU with only FP8 still ranks its engines in FP8.
    expect(drawn([points[2], { ...sglangFp8, id: 'sglang-fp8-only' }])).toEqual([
      ['vllm-omni', 'fp8', ['vllm-fp8:c1']],
    ]);
    const charted = chartedCells(resultProjection(points, state), state).map((c) => c.point);
    expect(leadCell(charted, 'b200')?.id).toBe('sglang:c1');
    expect(leadCell([points[2]], 'b200')?.id).toBe('vllm-fp8:c1');
  });

  it('joins deployments that share a GPU count in latency order, whatever the row order', () => {
    const rows = [
      layout('two', 2, 100, 50, 2),
      layout('tp4', 4, 40, 120, 4),
      layout('u4', 4, 60, 80, 1),
      layout('eight', 8, 20, 200, 8),
    ];
    for (const order of [rows, rows.toReversed()]) {
      const [gpus] = resultsChartSeries(cells(order), selection({ x: 'gpus', y: 'kjPerClip' }));
      expect(ids(gpus.frontier)).toEqual(['two:c1', 'u4:c1', 'tp4:c1', 'eight:c1']);
    }
  });

  it('ranks the GPU axis only among deployments with a recorded GPU count', () => {
    const unplaced = deployment('unplaced', 1, 30, 400, 50, { participating: null });
    const deployments = cells([unplaced, fast, mid]);
    const [gpus] = resultsChartSeries(
      deployments,
      selection({ x: 'gpus', y: 'kjPerClip', optimal: true }),
    );
    expect(ids(gpus.points)).toEqual(['mid:c1', 'fast:c1']);
  });

  it('shows lossy lines only for the engine a GPU draws, with their lossless twin', () => {
    const points = [
      laidOutRun('stock', 'sglang', 20, []),
      laidOutRun('fused', 'sol-engine', 30, ['cuda-graph']),
      laidOutRun('cached', 'sol-engine', 10, ['cuda-graph', 'first-block-cache']),
    ];
    const state = { ...DEFAULT_RESULTS_STATE, lossy: true };
    const drawn = (input: VideoPoint[]) =>
      resultsChartSeries(cells(input, state), selection({ lossy: true })).map((s) => [
        s.engine,
        s.lossy,
        Boolean(s.twin),
      ]);
    // SGLang wins B200, so the Sol Engine's lossy line would put a second engine there.
    expect(drawn(points)).toEqual([['sglang', false, false]]);
    const charted = chartedCells(resultProjection(points, state), state);
    expect(charted.map((c) => c.point.id).toSorted()).toEqual(['stock:c1']);
    // Where the Sol Engine wins, its lossy line shows; SGLang never joins it.
    const solFirst = [laidOutRun('stock', 'sglang', 50, []), points[1], points[2]];
    expect(drawn(solFirst)).toEqual([
      ['sol-engine', false, false],
      ['sol-engine', true, false],
    ]);
  });
});

describe('resultsMetricLabel', () => {
  it('names the delivered clip a latency measures only when every plotted cell generates it', () => {
    // The plan requests 8 s; 124 frames at 24 fps deliver 5.17 s.
    const plotted = cells([fast, mid, slow].map((point) => ({ ...point, frameCount: 124 })));
    const p50 = RESULTS_X_METRICS.p50;
    expect(resultsMetricLabel(p50, 'en', resultsClip(plotted))).toBe(
      'Median time to generate one 5.17 s clip at 24 fps (s)',
    );
    expect(resultsMetricLabel(p50, 'zh', resultsClip(plotted))).toBe(
      '生成一段 5.17 秒、24 fps 视频的中位耗时 (s)',
    );
    const mixed = plotted.map((cell, i) =>
      i === 0 ? { ...cell, metadata: { ...cell.metadata, fps: 30 } } : cell,
    );
    expect(resultsMetricLabel(p50, 'en', resultsClip(mixed))).toBe(
      'Median time to generate one clip (s)',
    );
    const unrecorded = plotted.map((cell) => ({
      ...cell,
      point: { ...cell.point, frameCount: null },
    }));
    expect(resultsClip(unrecorded)).toBeNull();
  });

  it('names the shown cells a missing rate or power measurement leaves off the chart', () => {
    const a100 = deployment('a100', 2, 60, 200, 100, { hardwareKey: 'a100' });
    const a100Wide = deployment('a100-wide', 4, 40, 300, 100, { hardwareKey: 'a100' });
    const rented = withState({ costTier: 'r', yMetric: 'videoSecondsPerDollar' });
    expect(resultsUnplotted(cells([a100, a100Wide, mid], rented), rented)).toEqual([
      { reason: 'rate', chips: [{ hardwareKey: 'a100', overlay: false, points: 2 }] },
    ]);
    // Owning has an A100 rate, a non-cost metric needs none, and hidden hardware is not drawn anyway.
    const owned = withState({ costTier: 'h', yMetric: 'videoSecondsPerDollar' });
    expect(resultsUnplotted(cells([a100, mid], owned), owned)).toEqual([]);
    const perHour = withState({ costTier: 'r', yMetric: 'videosPerGpuHour' });
    expect(resultsUnplotted(cells([a100, mid], perHour), perHour)).toEqual([]);
    const hidden = { ...rented, hidden: ['a100'] };
    expect(resultsUnplotted(cells([a100, mid], hidden), hidden)).toEqual([]);
    // A priced or metered GPU left off for another reason (no throughput) is not filed under either.
    const stalled = deployment('stalled', 1, 60, 200, 100, { valid: 0, wallSeconds: null });
    const stalledCells = cells([stalled], rented);
    expect(stalledCells.map((cell) => cell.cost.participating)).toEqual([null]);
    expect(resultsUnplotted(stalledCells, rented)).toEqual([]);
    const electric = withState({ costTier: 'e', yMetric: 'videoSecondsPerDollar' });
    expect(resultsUnplotted(cells([stalled], electric), electric)).toEqual([]);
    // Electricity and energy both need a power measurement; only the unmetered cell drops.
    const unmetered = deployment('unmetered', 1, 60, 200, 100, { energyKj: null });
    for (const change of [
      { costTier: 'e', yMetric: 'videoSecondsPerDollar' },
      { yMetric: 'kjPerClip' },
    ] as const) {
      const current = withState(change);
      expect(resultsUnplotted(cells([a100, unmetered, fast], current), current)).toEqual([
        { reason: 'power', chips: [{ hardwareKey: 'h200', overlay: false, points: 1 }] },
      ]);
    }
  });
});
