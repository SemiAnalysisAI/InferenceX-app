import { describe, expect, it } from 'bun:test';
import fixture from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { videoPoints } from './points';
import { raceRows, resultsRaceBoard, type RaceBoard, type RaceRow } from './race-board';
import { DEFAULT_RESULTS_STATE, resultProjection, type ResultsState } from './results';
import type { ResultsYMetric } from './results-chart';
import type { ResultsEvidence } from './results-evidence';

const eligible = videoPoints([fixture as unknown as VideoHistoryPage]).find(
  (p) => p.hardwareKey === 'b200' && p.concurrency === 1 && p.scheduled === 20,
)!;
/** The published MiniMax-H3 workload: 124 frames at 24 fps and 49 steps. */
const h3 = JSON.parse(eligible.workloadKey!);
h3.plan.generation.num_inference_steps = 49;
const CLIP_SECONDS = 124 / 24;
const fp8 = { results: { precision: 'fp8' } as ResultsEvidence };
type Change = Partial<ResultsState>;

/** 20 valid clips of 124 decoded frames each, served one at a time in `p50` seconds. */
const deployment = (
  name: string,
  hardwareKey: string,
  gpus: number,
  p50: number,
  energyKj: number | null,
  change: Partial<VideoPoint> = {},
): VideoPoint => ({
  ...eligible,
  id: `${name}:c1`,
  runId: '100',
  hardwareKey,
  participating: gpus,
  p50,
  wallSeconds: 20 * p50,
  videoSecondsPerHour: (CLIP_SECONDS * 3600) / p50,
  energyKj,
  workloadKey: JSON.stringify(h3),
  frameCount: 124,
  ...change,
});
/** A deployment of the named run 200 on 8 GPUs. */
const named = (hardwareKey: string, p50: number, change: Partial<VideoPoint> = {}) =>
  deployment(`named-${hardwareKey}`, hardwareKey, 8, p50, 230, { runId: '200', ...change });

const board = (points: VideoPoint[], change: Change = {}, run: VideoPoint[] = []) => {
  const state = { ...DEFAULT_RESULTS_STATE, unofficialRun: run[0]?.runId ?? null, ...change };
  return resultsRaceBoard(resultProjection(points, state, run), state);
};
const at = (yMetric: ResultsYMetric, raceGpus: number | null = null) => ({ yMetric, raceGpus });
/** A row's key and rank, or `→` the rank a named run's row would take. */
const place = ({ key, rank, wouldPlace }: RaceRow) => `${key} ${rank ?? `→${wouldPlace}`}`;
/** Each tier on one line: its precision, then its rows in order. */
const ranking = (result: RaceBoard) =>
  result.tiers.map(({ precision, rows }) => `${precision}: ${rows.map(place).join(', ')}`);
const unranked = (result: RaceBoard) =>
  result.unranked.map(({ key, reason }) => `${key} ${reason}`).join(', ');

describe('resultsRaceBoard', () => {
  it('races each entry’s best deployment in the metric’s direction, at one GPU count or at its own best', () => {
    const points = [
      deployment('eight', 'b200', 8, 19.5, 151),
      deployment('one', 'b200', 1, 135, 133),
      // H100 is as fast on 4 GPUs as on 8, so the 4-GPU run ranks.
      deployment('h100-4', 'h100', 4, 40, 210),
      deployment('h100-8', 'h100', 8, 40, 217),
    ];
    const rows = (metric: ResultsYMetric, gpus: number | null = null) =>
      raceRows(board(points, at(metric, gpus)));
    expect(rows('interactivity').map((row) => row.gpus)).toEqual([8, 4]);
    expect(rows('kjPerVideoSecond')[0].gpus).toBe(1);
    // 5.17 s × 8 GPUs × 2,250 TFLOP/s ÷ 172.5 PFLOP, and an eighth of it on one GPU.
    expect(rows('interactivity', 8)[0].limit).toBeCloseTo(0.539, 3);
    expect(rows('interactivity', 1)[0].limit).toBeCloseTo(0.539 / 8, 3);
    // Eight B200s cost 8 × the $1.73 hyperscaler rate an hour.
    expect(rows('centsPerVideoSecond', 8)[0].dollarsPerGpuHour).toBeCloseTo(1.73, 10);
    // Lower is better: B200's 133 kJ per clip leads H100's 210 kJ by 37%.
    expect(board(points, at('kjPerVideoSecond')).tiers[0].margin).toBeCloseTo(1 - 133 / 210, 10);
    // The fixture's own 50-step workload has no FLOPs entry, so it gets no limit.
    const unlisted = { ...points[0], workloadKey: eligible.workloadKey };
    expect(raceRows(board([unlisted]))[0].limit).toBeNull();
  });

  it('says why an entry has no row: no price, no run at the count, no valid value or no run', () => {
    const points = [
      deployment('b200', 'b200', 8, 19.5, 151),
      // B200 ranks in BF16, and its FP8 deployment has no valid power.
      deployment('b200-fp8', 'b200', 8, 10, null, fp8),
      // H100 has valid power on 4 GPUs only.
      deployment('h100-4', 'h100', 4, 60, 210),
      deployment('h100-8', 'h100', 8, 39.3, null),
      deployment('a100', 'a100', 8, 107, 400),
    ];
    const energy = board(points, { precisions: ['bf16', 'fp8'], ...at('kjPerVideoSecond', 8) });
    expect(ranking(energy)).toEqual(['bf16: b200:na 1, a100:na 2']);
    // MI355X is listed before its first matched run.
    expect(unranked(energy)).toBe('b200@fp8 no-value, mi355x no-run, h100:na no-value');
    const cost = board(points, { costTier: 'r', ...at('centsPerVideoSecond', 4) });
    expect(unranked(cost)).toBe('b200:na no-run-at-count, mi355x no-run, a100 no-price');
    // Neither a missing price nor invalid power keeps a chip off the speed board.
    const speed = board(points, { costTier: 'r', ...at('interactivity') });
    expect(ranking(speed)).toEqual(['bf16: b200:na 1, h100:na 2, a100:na 3']);
    // Requested duration is never a fallback, so cells without decoded durations rank nothing.
    const blind = board(points.map((point) => ({ ...point, videoSecondsPerHour: null })));
    expect(ranking(blind)).toEqual([]);
    expect(unranked(blind)).toBe('b200 no-value, mi355x no-run, h100 no-value, a100 no-value');
  });

  it('shows where a named run would place without moving an official rank, even ahead of #1', () => {
    const official = [
      deployment('b200', 'b200', 8, 19.5, 151),
      deployment('mi355x', 'mi355x', 8, 27.8, 244),
    ];
    const second = board(official, {}, [named('mi355x', 22)]);
    expect(ranking(second)).toEqual(['bf16: b200:na 1, mi355x:na-overlay →2, mi355x:na 2']);
    // A compute limit is an official row's alone.
    expect(raceRows(second).map((row) => row.limit === null)).toEqual([false, true, false]);
    const first = board(official, {}, [named('mi355x', 15)]);
    expect(ranking(first)).toEqual(['bf16: mi355x:na-overlay →1, b200:na 1, mi355x:na 2']);
    // The margin stays B200 over the official MI355X.
    expect(first.tiers[0].margin).toBeCloseTo(27.8 / 19.5 - 1, 10);
    // Two named rows that would take the same place read best first.
    expect(ranking(board(official, {}, [named('mi355x', 25), named('h100', 21)]))).toEqual([
      'bf16: b200:na 1, h100:na-overlay →2, mi355x:na-overlay →2, mi355x:na 2',
    ]);
    // A GPU count only the named run measured is not offered, so the board ranks at Best.
    const twoGpus = named('b200', 40, { participating: 2 });
    const solo = board([official[0]], at('interactivity', 2), [twoGpus]);
    expect([solo.gpuCounts, solo.gpus]).toEqual([[8], null]);
    expect(ranking(solo)).toEqual(['bf16: b200:na 1, b200:na-overlay →2']);
  });

  it('ranks each precision on its own, so a faster FP8 row never takes a BF16 rank', () => {
    const official = [
      deployment('b200', 'b200', 8, 19.5, 151),
      deployment('b200-fp8', 'b200', 8, 10, 120, fp8),
      deployment('h100', 'h100', 8, 39.3, 217),
      deployment('h100-fp8', 'h100', 8, 20, 180, fp8),
    ];
    const [bf16, officialFp8] = ['bf16: b200:na 1, h100:na 2', 'fp8: b200:na@fp8 1, h100:na@fp8 2'];
    // B200 FP8 beats every BF16 row, yet BF16 keeps its own #1 and comes first.
    const both = board(official, { precisions: ['bf16', 'fp8'] });
    expect(ranking(both)).toEqual([bf16, officialFp8]);
    // Each #1 leads its own tier's #2, and chip limits are BF16 peaks.
    expect(both.tiers[0].margin).toBeCloseTo(39.3 / 19.5 - 1, 10);
    expect(both.tiers[1].margin).toBeCloseTo(20 / 10 - 1, 10);
    expect(raceRows(both).map((row) => row.limit === null)).toEqual([false, false, true, true]);
    // BF16 shows alone by default. An FP8 named run brings in the official FP8 tier and would
    // place behind both FP8 rows: the BF16 B200 it also trails is not counted, and BF16 is unmoved.
    expect(ranking(board(official))).toEqual([bf16]);
    const run = [named('mi355x', 22, fp8)];
    const joined = ranking(board(official, {}, run));
    expect(joined).toEqual([bf16, `${officialFp8}, mi355x:na@fp8-overlay →3`]);
    // With no official FP8 row, the named run's precision still gets its tier, where it would be #1.
    const alone = ranking(board([official[0], official[2]], {}, run));
    expect(alone).toEqual([bf16, 'fp8: mi355x:na@fp8-overlay →1']);
  });

  it('ties values apart only by float noise, so the deployment on fewer GPUs ranks', () => {
    // 3 × 808 s and 4 × 606 s are the same GPU time per clip, yet at B200's rent rate the 4-GPU
    // cost per video-second computes a few ulps lower.
    const points = [deployment('3', 'b200', 3, 808, 151), deployment('4', 'b200', 4, 606, 151)];
    const rent = { costTier: 'r' as const, ...at('centsPerVideoSecond') };
    expect(raceRows(board(points, rent))[0].gpus).toBe(3);
    // A named run that ties #1 on fewer GPUs would take its place.
    const tie = board([points[1]], rent, [{ ...points[0], runId: '200' }]);
    expect(ranking(tie)).toEqual(['bf16: b200:na-overlay →1, b200:na 1']);
    // Named rows that tie an official row place as official runs would: ahead of it on fewer GPUs,
    // behind it on more, and behind it when nothing separates them.
    const level = [
      named('h100', 40, { participating: 2 }),
      named('a100', 40, { participating: 4 }),
      named('mi355x', 40),
    ];
    expect(ranking(board([deployment('b200', 'b200', 4, 40, 151)], {}, level))).toEqual([
      'bf16: h100:na-overlay →1, b200:na 1, a100:na-overlay →2, mi355x:na-overlay →2',
    ]);
  });
});
