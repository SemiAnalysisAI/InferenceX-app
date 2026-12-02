import { describe, expect, it } from 'bun:test';
import type { VideoPoint } from './metrics';
import type { ResultCell } from './results';
import { gpuSecondsPerClip, scalingLine, unrecordedParallelism } from './scaling';

const base: VideoPoint = {
  id: 'a',
  runId: '1',
  artifactId: 1,
  cell: 'c1',
  hardwareKey: 'h100',
  hardwareName: 'NVIDIA H100',
  runtime: 'r',
  model: 'm',
  workload: 'w',
  concurrency: 1,
  participating: 1,
  allocated: 8,
  replicas: null,
  valid: 20,
  completed: 20,
  scheduled: 20,
  failed: 0,
  samples: 20,
  p50: null,
  p90: null,
  wallSeconds: null,
  durationSeconds: 5,
  frameCount: 120,
  energyKj: null,
  avgPowerW: null,
  enforcedLimitW: null,
  server: null,
  status: 'complete',
  observedAt: null,
};

/** A cell of 20 valid clips: its GPU count, median seconds, wall seconds and modelled $ per clip. */
const cell = (
  participating: number,
  p50: number,
  wallSeconds: number,
  perVideo: number | null,
): Pick<ResultCell, 'point' | 'cost'> => ({
  point: { ...base, id: `${participating}g-${p50}`, participating, p50, wallSeconds },
  cost: {
    participating: perVideo === null ? null : { perVideo, perVideoSecond: null, perHour: 1 },
    allocated: null,
  },
});

describe('scalingLine', () => {
  it('reads speedup from medians and efficiency from GPU-seconds, against a baseline that is not 1 GPU', () => {
    // 2 GPUs: 200 s per clip (4,000 s wall over 20 clips). 4 GPUs: 110 s per clip (2,200 s wall).
    const two = cell(2, 200, 4000, 0.13),
      four = cell(4, 110, 2200, 0.143);
    const line = scalingLine([four, two], 'participating')!;
    expect(line.baseline).toBe(two);
    expect(line.steps).toHaveLength(1);
    const [step] = line.steps;
    expect(step.cell).toBe(four);
    expect(step.ideal).toBe(2);
    expect(step.speedup).toBeCloseTo(1.818, 3);
    expect(step.efficiency).toBeCloseTo(0.909, 3);
    expect(step.relativeCost).toBeCloseTo(1.1, 6);
    expect(gpuSecondsPerClip(two.point)).toBe(400);
    expect(gpuSecondsPerClip(four.point)).toBe(440);
  });

  it('measures every larger count against the smallest one', () => {
    const line = scalingLine(
      [cell(8, 20, 400, 0.08), cell(1, 136, 2720, 0.068), cell(4, 40, 800, 0.08)],
      'participating',
    )!;
    expect(line.baseline.point.participating).toBe(1);
    expect(line.steps.map((step) => [step.cell.point.participating, step.ideal])).toEqual([
      [4, 4],
      [8, 8],
    ]);
    expect(line.steps[1].speedup).toBeCloseTo(6.8, 6);
    expect(line.steps[1].efficiency).toBeCloseTo(0.85, 6);
  });

  it('has no scaling to show for a single GPU count', () => {
    expect(scalingLine([cell(4, 110, 2200, 0.1)], 'participating')).toBeNull();
    expect(scalingLine([], 'participating')).toBeNull();
    // Two layouts of one GPU count are not a scaling step.
    expect(
      scalingLine([cell(4, 110, 2200, 0.1), cell(4, 120, 2400, 0.11)], 'participating'),
    ).toBeNull();
  });

  it('takes the faster layout as the baseline when two share the smallest count', () => {
    const slow = cell(2, 220, 4400, 0.14),
      fast = cell(2, 200, 4000, 0.13);
    const line = scalingLine([slow, fast, cell(4, 110, 2200, 0.143)], 'participating')!;
    expect(line.baseline).toBe(fast);
    expect(line.steps).toHaveLength(1);
  });

  it('leaves a relative cost null when either cost could not be modelled', () => {
    const unpriced = scalingLine(
      [cell(2, 200, 4000, 0.13), cell(4, 110, 2200, null)],
      'participating',
    )!;
    expect(unpriced.steps[0].relativeCost).toBeNull();
    expect(unpriced.steps[0].speedup).toBeCloseTo(1.818, 3);
    const unpricedBaseline = scalingLine(
      [cell(2, 200, 4000, null), cell(4, 110, 2200, 0.143)],
      'participating',
    )!;
    expect(unpricedBaseline.steps[0].relativeCost).toBeNull();
    // The allocated basis was not modelled for either cell.
    const line = scalingLine([cell(2, 200, 4000, 0.13), cell(4, 110, 2200, 0.143)], 'allocated')!;
    expect(line.steps[0].relativeCost).toBeNull();
  });

  it('leaves a speedup or an efficiency null when its measurement is missing', () => {
    const noMedian = cell(4, 110, 2200, 0.143);
    noMedian.point.p50 = null;
    const noWall = cell(8, 60, 1200, 0.156);
    noWall.point.wallSeconds = null;
    const { steps } = scalingLine([cell(2, 200, 4000, 0.13), noMedian, noWall], 'participating')!;
    expect(steps[0].speedup).toBeNull();
    expect(steps[0].efficiency).toBeCloseTo(0.909, 3);
    expect(steps[1].speedup).toBeCloseTo(3.333, 3);
    expect(steps[1].efficiency).toBeNull();
  });
});

const split = (participating: number, tp: number | null, ulysses: number | null) =>
  unrecordedParallelism({ participating, server: { tp, ulysses, attention: null } });

describe('unrecordedParallelism', () => {
  it('is 1 when TP × Ulysses accounts for every GPU', () => {
    expect(split(8, 1, 8)).toBe(1);
    expect(split(8, 2, 4)).toBe(1);
    expect(split(1, 1, 1)).toBe(1);
  });

  it('is the missing factor when the recorded split is smaller than the GPU count', () => {
    expect(split(2, 1, 1)).toBe(2);
    expect(split(8, 1, 4)).toBe(2);
  });

  it('is null when the split was not recorded', () => {
    expect(split(4, null, 4)).toBeNull();
    expect(unrecordedParallelism({ participating: 4, server: null })).toBeNull();
  });
});
