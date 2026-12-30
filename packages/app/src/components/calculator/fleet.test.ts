import { describe, expect, it } from 'bun:test';

import type { GPUDataPoint, InterpolatedResult } from './types';
import {
  buildFleetSchedule,
  computeFleetStats,
  deploymentSpecsFor,
  fleetTokPerChip,
  formatCompact,
  HOURS_PER_MONTH,
  sameDeployment,
  sizeFleetForResult,
} from './fleet';

describe('computeFleetStats', () => {
  const base = {
    mw: 10,
    powerKwPerGpu: 2,
    costPerGpuHour: 2.5,
    tputPerGpu: 500,
    outputTputPerGpu: 450,
    interactivity: 50,
  };

  it('sizes the fleet by facility power and scales throughput/cost', () => {
    const stats = computeFleetStats(base);
    expect(stats).not.toBeNull();
    expect(stats!.gpus).toBe(5000);
    expect(stats!.fleetTokPerSec).toBe(5000 * 500);
    expect(stats!.concurrentUsers).toBe(45_000);
    expect(stats!.costPerHour).toBe(5000 * 2.5);
    expect(stats!.costPerMonth).toBe(5000 * 2.5 * HOURS_PER_MONTH);
  });

  it('floors partial GPUs', () => {
    const stats = computeFleetStats({ ...base, powerKwPerGpu: 2.17 });
    expect(stats!.gpus).toBe(4608);
  });

  it('returns null when the power budget or per-GPU power is missing', () => {
    expect(computeFleetStats({ ...base, mw: 0 })).toBeNull();
    expect(computeFleetStats({ ...base, mw: -5 })).toBeNull();
    expect(computeFleetStats({ ...base, powerKwPerGpu: 0 })).toBeNull();
    expect(computeFleetStats({ ...base, mw: NaN })).toBeNull();
  });

  it('returns null instead of a free fleet when the rate is unpublished (0)', () => {
    expect(computeFleetStats({ ...base, costPerGpuHour: 0 })).toBeNull();
    expect(computeFleetStats({ ...base, costPerGpuHour: NaN })).toBeNull();
  });

  it('returns null when the budget cannot power a single GPU', () => {
    expect(computeFleetStats({ ...base, mw: 0.001 })).toBeNull();
  });

  it('reports zero users when interactivity is zero', () => {
    const stats = computeFleetStats({ ...base, interactivity: 0 });
    expect(stats!.concurrentUsers).toBe(0);
  });
});

describe('formatCompact', () => {
  it('formats billions, millions and thousands', () => {
    expect(formatCompact(2_500_000_000)).toBe('2.5B');
    expect(formatCompact(1_240_000)).toBe('1.2M');
    expect(formatCompact(48_300)).toBe('48.3k');
  });

  it('formats small numbers without a suffix', () => {
    expect(formatCompact(950)).toBe('950');
    expect(formatCompact(12.34)).toBe('12.3');
    expect(formatCompact(5)).toBe('5');
  });

  it('returns a dash for non-finite values', () => {
    expect(formatCompact(NaN)).toBe('—');
    expect(formatCompact(Infinity)).toBe('—');
  });
});

describe('sizeFleetForResult', () => {
  const specs = { tdp: 1.2, power: 2, costh: 2.5, costr: 3 };
  const result = {
    hwKey: 'b200',
    resultKey: 'b200',
    value: 500,
    outputTputValue: 300,
    inputTputValue: 900,
    inputTokenShare: 0.1,
  } as InterpolatedResult;

  it('bills total throughput and derives user streams from the output share', () => {
    const stats = sizeFleetForResult(result, {
      mw: 10,
      specs,
      costProvider: 'costh',
      costType: 'total',
      interactivity: 50,
    });
    expect(stats).toEqual(
      computeFleetStats({
        mw: 10,
        powerKwPerGpu: 2,
        costPerGpuHour: 2.5,
        tputPerGpu: 500,
        outputTputPerGpu: 450,
        interactivity: 50,
      }),
    );
  });

  it('switches billable throughput and hourly cost with the cost type and provider', () => {
    const stats = sizeFleetForResult(result, {
      mw: 10,
      specs,
      costProvider: 'costr',
      costType: 'output',
      interactivity: 50,
    });
    expect(stats!.fleetTokPerSec).toBe(5000 * 300);
    expect(stats!.costPerHour).toBe(5000 * 3);
  });

  it('lets a lifecycle step override the total throughput while keeping the token mix', () => {
    const stats = sizeFleetForResult(result, {
      mw: 10,
      specs,
      costProvider: 'costh',
      costType: 'total',
      interactivity: 50,
      totalThroughput: 1000,
    });
    expect(stats!.fleetTokPerSec).toBe(5000 * 1000);
    expect(stats!.concurrentUsers).toBe(Math.floor((5000 * 900) / 50));
  });
});

describe('buildFleetSchedule', () => {
  const result = {
    value: 500,
    outputTputValue: 300,
    inputTokenShare: 0.8,
    cacheHitRate: 0.5,
    nearestPoints: [] as GPUDataPoint[],
  } as InterpolatedResult;
  const progression = [
    { date: '2026-06-01', result },
    {
      date: '2026-07-01',
      result: { ...result, value: 1000, inputTokenShare: 0.5, cacheHitRate: 0.8 },
    },
  ];
  const options = {
    mw: 10.001,
    specs: { power: 2, costh: 2.5, costr: 3 },
    costProvider: 'costh' as const,
    costType: 'output' as const,
    interactivity: 50,
    anchorMs: Date.parse('2026-06-01T00:00:00Z'),
    cacheReadRatio: 0.1,
  };

  it('skips an earlier rung without a cache rate and needs one for the newest', () => {
    const [opening, latest] = progression;
    const unknown = { date: '2026-06-15', result: { ...result, cacheHitRate: undefined } };
    expect(buildFleetSchedule([opening, unknown, latest], options)).toEqual(
      buildFleetSchedule(progression, options),
    );
    expect(buildFleetSchedule([opening, latest, unknown], options)).toBeNull();
    expect(buildFleetSchedule([unknown], { ...options, cacheReadRatio: 1 })).not.toBeNull();
  });

  it('keeps whole-chip sizing and cost fixed while using each dated rung’s total token mix', () => {
    const schedule = buildFleetSchedule(progression, options)!;
    expect(schedule).toMatchObject({
      gpus: 5000,
      costPerHour: 12500,
      provisionedMw: 10,
      concurrentUsersNow: 50000,
    });
    expect(schedule.steps).toHaveLength(2);
    expect(schedule.steps[0]!.month).toBe(0);
    expect(schedule.steps[1]!.month).toBeCloseTo(30 / (365.25 / 12), 12);
    expect(schedule.steps[0]!.billableInputTokPerSec).toBeCloseTo(1100000, 6);
    expect(schedule.steps[0]!.outputTokPerSec).toBeCloseTo(500000, 6);
    expect(schedule.steps[1]!.billableInputTokPerSec).toBeCloseTo(700000, 6);
    expect(schedule.steps[1]!.outputTokPerSec).toBe(2500000);
  });

  it('counts users at the speed of the run that serves them, not at a slower target', () => {
    const nearestPoints = [{ interactivity: 100, throughput: 1000 } as GPUDataPoint];
    const steps = [{ ...progression[1], result: { ...progression[1].result, nearestPoints } }];
    expect(buildFleetSchedule(steps, options)!.concurrentUsersNow).toBe(25000);
  });

  it('leaves unsizeable or unanchored progressions unplottable', () => {
    expect(
      buildFleetSchedule(progression, { ...options, specs: { ...options.specs, power: 0 } }),
    ).toBeNull();
    expect(buildFleetSchedule(progression, { ...options, mw: 0.001 })).toBeNull();
    // An unpublished rental rate reads as 0: unplottable on that tier, still sized when owned.
    const unpriced = { ...options.specs, costr: 0 };
    expect(
      buildFleetSchedule(progression, { ...options, specs: unpriced, costProvider: 'costr' }),
    ).toBeNull();
    expect(
      buildFleetSchedule(progression, { ...options, specs: unpriced, costProvider: 'costh' }),
    ).not.toBeNull();
    expect(buildFleetSchedule(progression, { ...options, anchorMs: NaN })).toBeNull();
    expect(buildFleetSchedule([], options)).toBeNull();
  });
});

function point(deploymentSpecs?: { power: number; costh: number; costr: number }) {
  return { deploymentSpecs } as GPUDataPoint;
}

describe('deploymentSpecsFor', () => {
  const own = { power: 1.3, costh: 3, costr: 0 };

  it("returns the hardware's own specs when no point mixes chip types", () => {
    expect(deploymentSpecsFor({}, own)).toBe(own);
    expect(deploymentSpecsFor({ nearestPoints: [] }, own)).toBe(own);
    expect(deploymentSpecsFor({ nearestPoints: [point(), point()] }, own)).toBe(own);
  });

  it('follows the result between the two points it sits between', () => {
    const lower = { ...point({ power: 1.5, costh: 2, costr: 0 }), outputThroughput: 100 };
    const upper = { ...point({ power: 1.7, costh: 4, costr: 0 }), outputThroughput: 200 };
    const nearestPoints = [lower, upper];

    // On a measured point: that point's own figures, not a blend with its neighbour.
    expect(deploymentSpecsFor({ outputTputValue: 100, nearestPoints }, own).costh).toBe(2);
    expect(deploymentSpecsFor({ outputTputValue: 200, nearestPoints }, own).costh).toBe(4);
    const between = deploymentSpecsFor({ outputTputValue: 125, nearestPoints }, own);
    expect(between.costh).toBeCloseTo(2.5, 10);
    expect(between.power).toBeCloseTo(1.55, 10);
    // Neither point has a rental rate, so the deployment has none.
    expect(between.costr).toBe(0);
  });

  it('keeps a priced point priced when only its neighbour lacks a rate', () => {
    const lower = { ...point({ power: 1.5, costh: 2, costr: 5 }), outputThroughput: 100 };
    const upper = { ...point({ power: 1.7, costh: 4, costr: 0 }), outputThroughput: 200 };
    const nearestPoints = [lower, upper];
    expect(deploymentSpecsFor({ outputTputValue: 100, nearestPoints }, own).costr).toBe(5);
    expect(deploymentSpecsFor({ outputTputValue: 150, nearestPoints }, own).costr).toBe(0);
  });

  it('follows the interpolation position when the two points have equal output throughput', () => {
    // Same output per decode chip, different pool ratios: output throughput cannot place
    // the result between them, the axis it was interpolated on can.
    const lower = { ...point({ power: 1.5, costh: 2, costr: 0 }), outputThroughput: 100 };
    const upper = { ...point({ power: 1.7, costh: 4, costr: 0 }), outputThroughput: 100 };
    const nearestPoints = [lower, upper];
    const at = (nearestShare: number) =>
      deploymentSpecsFor({ outputTputValue: 100, nearestPoints, nearestShare }, own);
    expect(at(0).costh).toBe(2);
    expect(at(0.75).costh).toBeCloseTo(3.5, 10);
    expect(at(0.75).power).toBeCloseTo(1.65, 10);
    expect(at(1).costh).toBe(4);
  });

  it("uses the hardware's own figures for a neighbour on one chip type", () => {
    const lower = { ...point(), outputThroughput: 100 };
    const upper = { ...point({ power: 1.7, costh: 4, costr: 0 }), outputThroughput: 200 };
    const specs = deploymentSpecsFor({ outputTputValue: 100, nearestPoints: [lower, upper] }, own);
    expect(specs.costh).toBe(own.costh);
    expect(specs.power).toBe(own.power);
  });

  it('sizes a fleet on the average chip, not the decode chip alone', () => {
    const result = {
      value: 1000,
      outputTputValue: 100,
      inputTputValue: 900,
      nearestPoints: [point({ power: 1.6, costh: 2, costr: 0 })],
    } as unknown as InterpolatedResult;
    const stats = sizeFleetForResult(result, {
      mw: 1,
      specs: { ...own, costr: 0 },
      costProvider: 'costh',
      costType: 'total',
      interactivity: 10,
    });
    expect(stats?.gpus).toBe(625);
    expect(stats?.costPerHour).toBe(1250);
  });
});

describe('fleetTokPerChip', () => {
  // 800 total tok/s per chip with 7/8 of the tokens input: 1400 input tok/s per prefill
  // chip and 200 output tok/s per decode chip are 700 and 100 per chip of the deployment.
  const disagg = {
    value: 800,
    inputTputValue: 1400,
    outputTputValue: 200,
    inputTokenShare: 0.875,
    nearestPoints: [{ disagg: true } as GPUDataPoint],
  } as unknown as InterpolatedResult;

  it('rebases a disaggregated pool rate to every chip of the deployment', () => {
    expect(fleetTokPerChip(disagg, 'total', 800)).toBe(800);
    expect(fleetTokPerChip(disagg, 'output', 800)).toBe(100);
    expect(fleetTokPerChip(disagg, 'input', 800)).toBe(700);
  });

  it('gives a fleet only the output its decode chips can serve', () => {
    const stats = sizeFleetForResult(disagg, {
      mw: 0.2,
      specs: { power: 2, costh: 2.5, costr: 3 },
      costProvider: 'costh',
      costType: 'output',
      interactivity: 50,
    })!;
    expect(stats.gpus).toBe(100);
    // 50 decode chips at 200 tok/s, not 100 chips at 200 tok/s.
    expect(stats.fleetTokPerSec).toBe(10_000);
    expect(stats.concurrentUsers).toBe(200);
  });

  it('keeps the reported rate for aggregated results and for an unknown token mix', () => {
    const aggregated = { ...disagg, nearestPoints: [{ disagg: false } as GPUDataPoint] };
    expect(fleetTokPerChip(aggregated, 'output', 800)).toBe(200);
    expect(fleetTokPerChip(aggregated, 'input', 800)).toBe(1400);
    const unknownMix = { ...disagg, inputTokenShare: undefined };
    expect(fleetTokPerChip(unknownMix, 'output', 800)).toBe(200);
    const noPoints = { ...disagg, nearestPoints: undefined } as unknown as InterpolatedResult;
    expect(fleetTokPerChip(noPoints, 'output', 800)).toBe(200);
  });
});

const step = (
  date: string,
  value: number,
  deploymentSpecs: { power: number; costh: number; costr: number },
) => ({
  date,
  result: {
    value,
    outputTputValue: value / 8,
    inputTokenShare: 0.875,
    cacheHitRate: 0,
    nearestPoints: [{ deploymentSpecs, outputThroughput: value / 8 } as GPUDataPoint],
  } as unknown as InterpolatedResult,
});

describe('buildFleetSchedule over mixed-hardware steps with different pool ratios', () => {
  // 1:1 B200:SN50, then 1:3: a different average chip.
  const even = { power: 1.52, costh: 2.255, costr: 0 };
  const decodeHeavy = { power: 1.425, costh: 2.5175, costr: 0 };
  const options = {
    mw: 1,
    specs: { power: 1.33, costh: 2.78, costr: 0 },
    costProvider: 'costh' as const,
    costType: 'total' as const,
    interactivity: 50,
    anchorMs: Date.parse('2026-06-01T00:00:00Z'),
    cacheReadRatio: 1,
  };

  it('keeps every figure on the opening deployment', () => {
    const schedule = buildFleetSchedule(
      [
        step('2026-06-01', 1000, even),
        step('2026-07-01', 1200, even),
        step('2026-08-01', 1500, decodeHeavy),
      ],
      options,
    )!;
    expect(schedule.gpus).toBe(657);
    expect(schedule.costPerHour).toBeCloseTo(657 * 2.255, 6);
    expect(schedule.provisionedMw).toBeCloseTo((657 * 1.52) / 1000, 9);
    // The 1:3 step is another set of chips: the fleet stays on its last 1:1 step.
    expect(schedule.steps).toHaveLength(2);
    expect(schedule.steps.at(-1)!.outputTokPerSec).toBe(657 * 150);
    expect(schedule.concurrentUsersNow).toBe(1971);
  });

  it('tells one chip mix from another, and treats results on one chip type as the same', () => {
    const at = (specs?: typeof even) => step('2026-06-01', 1000, specs ?? even).result;
    expect(sameDeployment(at(even), at(even))).toBe(true);
    expect(sameDeployment(at(even), at(decodeHeavy))).toBe(false);
    const singleChip = {} as InterpolatedResult;
    expect(sameDeployment(singleChip, { nearestPoints: [] })).toBe(true);
    expect(sameDeployment(singleChip, at(even))).toBe(false);
  });

  it('uses every step when the pool ratio never changes', () => {
    const schedule = buildFleetSchedule(
      [step('2026-06-01', 1000, even), step('2026-08-01', 1500, even)],
      options,
    )!;
    expect(schedule.steps).toHaveLength(2);
    expect(schedule.concurrentUsersNow).toBe(2463);
  });
});
