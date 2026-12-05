import { describe, expect, it } from 'bun:test';
import { scalingLine } from './scaling';

/** A cell of 20 valid clips: its GPU count, median seconds, wall seconds and modelled $ per clip. */
const cell = (
  participating: number,
  p50: number | null,
  wallSeconds: number | null,
  perVideo: number | null,
) => ({
  point: { participating, p50, wallSeconds, valid: 20 },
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

  it('lets the faster layout stand for a GPU count two layouts share, at the baseline and above it', () => {
    const slow = cell(2, 220, 4400, 0.14),
      fast = cell(2, 200, 4000, 0.13),
      four = cell(4, 110, 2200, 0.143);
    const line = scalingLine([slow, fast, cell(4, 120, 2400, 0.15), four], 'participating')!;
    expect(line.baseline).toBe(fast);
    expect(line.steps.map((step) => step.cell)).toEqual([four]);
  });

  it('leaves a relative cost null when either cost could not be modelled', () => {
    const unpriced = scalingLine(
      [cell(2, 200, 4000, 0.13), cell(4, 110, 2200, null)],
      'participating',
    )!;
    expect(unpriced.steps[0].relativeCost).toBeNull();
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
    const { steps } = scalingLine(
      [cell(2, 200, 4000, 0.13), cell(4, null, 2200, 0.143), cell(8, 60, null, 0.156)],
      'participating',
    )!;
    expect(steps[0].speedup).toBeNull();
    expect(steps[0].efficiency).toBeCloseTo(0.909, 3);
    expect(steps[1].speedup).toBeCloseTo(3.333, 3);
    expect(steps[1].efficiency).toBeNull();
  });
});
