import { describe, expect, it } from 'bun:test';

import type { GPUDataPoint, InterpolatedResult } from './types';
import {
  buildFleetSchedule,
  computeFleetStats,
  deploymentSpecsFor,
  formatCompact,
  HOURS_PER_MONTH,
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

  it('blocks discounted schedules when a rung has incomplete cache measurement', () => {
    const steps = [{ date: progression[0].date, result: { ...result, cacheIncomplete: true } }];
    expect(buildFleetSchedule(steps, options)).toBeNull();
    expect(buildFleetSchedule(steps, { ...options, cacheReadRatio: 1 })).not.toBeNull();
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
