import { describe, expect, it } from 'bun:test';

import {
  LATENCY_SWEEP_PLACEMENTS,
  LATENCY_SWEEP_RESULT,
  latencySweepAt,
  latencySweepPlateau,
} from './result';

const { series, remoteL2 } = LATENCY_SWEEP_RESULT.latencySweep;

describe('Rubin latency sweep result', () => {
  it('sweeps 4 KiB to 64 GiB for all three placements, in order', () => {
    expect(series.map((entry) => entry.placement)).toEqual([...LATENCY_SWEEP_PLACEMENTS]);
    for (const { placement, points } of series) {
      expect(points.length, placement).toBe(97);
      expect(points[0].bytes).toBe(4096);
      expect(points.at(-1)!.bytes).toBe(64 * 1024 ** 3);
      expect(points.map((point) => point.bytes)).toEqual(
        points.map((point) => point.bytes).toSorted((a, b) => a - b),
      );
      // p25 and p75 are a range. `median` is not bounded by it: the quartiles are the median
      // over the runs of each run's p25 and p75, while `median` is the mean over the runs of
      // each run's median, so where the runs disagree the two aggregations part.
      for (const point of points)
        expect(point.p25, `${placement} at ${point.bytes}`).toBeLessThanOrEqual(point.p75);
    }
  });

  it('leaves L1 at the 256 KiB the chart marks', () => {
    // The list fits in L1 up to 192 KiB and has left it by 320 KiB, so the mark stands where
    // the measured step is: it is not fitted to the curve.
    expect(latencySweepAt('own', 192 * 1024).mean).toBeLessThan(40);
    expect(latencySweepAt('own', 320 * 1024).mean).toBeGreaterThan(300);
    expect(192 * 1024).toBeLessThan(LATENCY_SWEEP_RESULT.l1Bytes);
    expect(320 * 1024).toBeGreaterThan(LATENCY_SWEEP_RESULT.l1Bytes);
  });

  it('reproduces the levels the figure labels', () => {
    expect(latencySweepAt('own', 64 * 1024).mean).toBeCloseTo(37, 0);
    expect(latencySweepAt('own', 8 * 1024 ** 2).mean).toBeCloseTo(313, 0);
    expect(latencySweepPlateau('own').mean).toBeCloseTo(720, 0);
    expect(latencySweepPlateau('own').median).toBe(683.5);
    expect(latencySweepPlateau('other').mean).toBeCloseTo(1123, 0);
    expect(latencySweepPlateau('other').median).toBe(1088.3);
    expect(latencySweepPlateau('default').mean).toBeCloseTo(921, 0);
    expect(remoteL2.cycles).toBeCloseTo(715, 0);
  });

  it('puts the cross-die penalty at the +402 cycles exp 042 measured another way', () => {
    const crossDie = latencySweepPlateau('other').mean - latencySweepPlateau('own').mean;
    expect(crossDie).toBeCloseTo(402, 0);
    // The chart's second cross-die mark: an L2 hit on the SM's own die against a line held
    // only in the other die's L2. The same penalty, one level up the hierarchy.
    const inL2 = remoteL2.cycles - latencySweepAt('own', remoteL2.toBytes).mean;
    expect(inL2).toBeCloseTo(402, 0);
    // The default list is a 50/50 mix, so its mean falls between the two plateaus.
    expect(latencySweepPlateau('default').mean).toBeGreaterThan(latencySweepPlateau('own').mean);
    expect(latencySweepPlateau('default').mean).toBeLessThan(latencySweepPlateau('other').mean);
  });

  it('carries the run context the chart and the API state', () => {
    expect(LATENCY_SWEEP_RESULT.smClockMhz).toBe(2420);
    expect(LATENCY_SWEEP_RESULT.timerOverheadCycles).toBe(3);
    expect(LATENCY_SWEEP_RESULT.gpus).toBe(3);
    expect(LATENCY_SWEEP_RESULT.l1Bytes).toBe(256 * 1024);
    expect(LATENCY_SWEEP_RESULT.l2DieBytes).toBe(64 * 1024 ** 2);
    expect(LATENCY_SWEEP_RESULT.l2Bytes).toBe(128 * 1024 ** 2);
    expect(LATENCY_SWEEP_RESULT.l2Bytes).toBe(LATENCY_SWEEP_RESULT.l2DieBytes * 2);
    // cudaDevAttrL2CacheSize reports less than the array the part carries.
    expect(LATENCY_SWEEP_RESULT.l2AttrBytes).toBe(126 * 1024 ** 2);
    expect(LATENCY_SWEEP_RESULT.date).toBe('2026-12-18');
    // The remote-L2 value comes from its own test over lists that fit in one die's L2 share.
    expect(remoteL2.fromBytes).toBe(1024 ** 2);
    expect(remoteL2.toBytes).toBe(8 * 1024 ** 2);
    expect(remoteL2.toBytes).toBeLessThan(LATENCY_SWEEP_RESULT.l2DieBytes);
  });
});
