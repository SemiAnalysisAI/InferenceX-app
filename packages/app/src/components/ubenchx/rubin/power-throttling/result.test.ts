import { describe, expect, it } from 'bun:test';

import {
  POWER_FORMATS,
  powerRooflinePct,
  powerSeries,
  RUBIN_POWER_THROTTLING_RESULT,
  type PowerFormat,
} from './result';

const { series, windows } = RUBIN_POWER_THROTTLING_RESULT.powerThrottling;
const { loadSeconds, sustainedSeconds } = RUBIN_POWER_THROTTLING_RESULT;

/** The run's table of sustained throughput: PFLOP/s per GPU and the share of the dense roofline. */
const SUSTAINED: Record<PowerFormat, { k: number; pflops: number; pct: number }> = {
  tf32: { k: 8, pflops: 1.87, pct: 88.7 },
  bf16: { k: 16, pflops: 3.56, pct: 84.5 },
  fp16: { k: 16, pflops: 3.33, pct: 79.2 },
  'fp8-k32': { k: 32, pflops: 7.01, pct: 83.2 },
  'fp6-k32': { k: 32, pflops: 7.25, pct: 86.1 },
  'fp8-k64': { k: 64, pflops: 9.59, pct: 57 },
  'mxfp8-k64': { k: 64, pflops: 9.43, pct: 56 },
  'nvfp4-k64': { k: 64, pflops: 14.68, pct: 87.2 },
  'nvfp4-k128': { k: 128, pflops: 20.68, pct: 61.4 },
  'mxfp4-k128': { k: 128, pflops: 22.66, pct: 67.3 },
};

/** The first window of a format, as a share of its dense roofline. */
const first = (format: PowerFormat) => {
  const entry = powerSeries(format);
  return powerRooflinePct(entry, entry.points[0].tflops);
};

describe('Rubin power throttling result', () => {
  it('has one series per element format and K, in the order of the run', () => {
    expect(series.map((entry) => entry.format)).toEqual([...POWER_FORMATS]);
    for (const entry of series) expect(entry.k, entry.format).toBe(SUSTAINED[entry.format].k);
  });

  it('reproduces the sustained throughput the run reports for every format', () => {
    for (const entry of series) {
      const { pflops, pct } = SUSTAINED[entry.format];
      expect(entry.sustained.tflops / 1000, entry.format).toBeCloseTo(pflops, 2);
      expect(powerRooflinePct(entry, entry.sustained.tflops), entry.format).toBeCloseTo(pct, 1);
      // The mean of four GPUs lies between the lowest and the highest of them.
      expect(entry.sustained.min).toBeLessThan(entry.sustained.tflops);
      expect(entry.sustained.max).toBeGreaterThan(entry.sustained.tflops);
    }
    // The spread the run reports for its three headline formats.
    expect(powerSeries('bf16').sustained).toMatchObject({ min: 3466.2, max: 3674.9 });
    expect(powerSeries('fp8-k64').sustained).toMatchObject({ min: 9260.5, max: 10354.4 });
    expect(powerSeries('nvfp4-k128').sustained).toMatchObject({ min: 19627, max: 22424.9 });
  });

  it('draws the last 60 s at the sustained level', () => {
    // `sustained` is the run's own number over each GPU's last 60 s; the plotted windows end at
    // 180 s and leave out relaunch windows, so the two agree closely without being the same sum.
    for (const entry of series) {
      const tail = entry.points.filter((point) => point.t > loadSeconds - sustainedSeconds);
      expect(tail.length, entry.format).toBeGreaterThanOrEqual(55);
      const mean = tail.reduce((sum, point) => sum + point.tflops, 0) / tail.length;
      expect(Math.abs(mean / entry.sustained.tflops - 1), entry.format).toBeLessThan(0.001);
    }
  });

  it('puts every point at the end of its window, on a time above zero', () => {
    expect(windows).toEqual([
      { untilSeconds: 1, widthSeconds: 0.01 },
      { untilSeconds: 10, widthSeconds: 0.1 },
      { untilSeconds: 180, widthSeconds: 1 },
    ]);
    for (const { format, points } of series) {
      // The first point is the first 10 ms of the load and the last one ends with it.
      expect(points[0].t, format).toBe(0.01);
      expect(points.at(-1)!.t, format).toBe(loadSeconds);
      const times = points.map((point) => point.t);
      expect(times, format).toEqual([...new Set(times)].toSorted((a, b) => a - b));
      for (const point of points) {
        expect(point.t).toBeGreaterThan(0);
        const expected = point.t <= 1 ? 0.01 : point.t <= 10 ? 0.1 : 1;
        expect(point.windowSeconds, `${format} at ${point.t}`).toBe(expected);
        // The window starts at or after the start of the load.
        expect(point.t - point.windowSeconds).toBeGreaterThanOrEqual(-1e-9);
      }
    }
  });

  it('leaves out only the few windows a GPU does not cover', () => {
    // 100 windows of 10 ms, 90 of 100 ms and 170 of 1 s; a window a kernel relaunch falls in
    // is dropped, so a series has a few less.
    const full = 100 + 90 + 170;
    for (const { format, points } of series) {
      expect(points.length, format).toBeLessThanOrEqual(full);
      expect(points.length, format).toBeGreaterThanOrEqual(full - 14);
      // No window of 1 s is dropped: each still has 100 ms windows every GPU covers.
      expect(points.filter((point) => point.windowSeconds === 1).length, format).toBe(170);
    }
    expect(series.map((entry) => entry.points.length)).toEqual([
      357, 355, 355, 346, 354, 353, 352, 357, 357, 357,
    ]);
  });

  it('keeps the mean of the four GPUs between the lowest and the highest, under the roofline', () => {
    for (const entry of series)
      for (const point of entry.points) {
        expect(point.min, `${entry.format} at ${point.t}`).toBeLessThanOrEqual(point.tflops);
        expect(point.max, `${entry.format} at ${point.t}`).toBeGreaterThanOrEqual(point.tflops);
        expect(point.max, `${entry.format} at ${point.t}`).toBeLessThan(entry.rooflineTflops);
      }
  });

  it('quotes the dense roofline at 212 SMs x 512 x K x 2,424 MHz', () => {
    expect(powerSeries('tf32').rooflineTflops).toBe(2104.9);
    expect(powerSeries('bf16').rooflineTflops).toBe(4209.8);
    expect(powerSeries('fp8-k32').rooflineTflops).toBe(8419.5);
    expect(powerSeries('fp8-k64').rooflineTflops).toBe(16839.1);
    expect(powerSeries('nvfp4-k128').rooflineTflops).toBe(33678.2);
    for (const entry of series)
      expect(entry.rooflineTflops, entry.format).toBeCloseTo((212 * 512 * entry.k * 2424) / 1e6, 1);
  });

  it('starts near the roofline, except the three formats already cut in the first 10 ms', () => {
    // The f8f6f4 kinds run at 2,371 MHz even unthrottled, so they start at 97.6%, not 99.6%.
    for (const format of ['tf32', 'bf16', 'fp16', 'nvfp4-k64'] as const) {
      expect(first(format), format).toBeGreaterThan(99.5);
      expect(first(format), format).toBeLessThan(99.7);
    }
    for (const format of ['fp8-k32', 'fp6-k32'] as const) {
      expect(first(format), format).toBeGreaterThan(97.5);
      expect(first(format), format).toBeLessThan(97.7);
    }
    // FP8 K=64, MXFP8 K=64 and NVFP4 K=128 are slowed inside their first window.
    expect(powerSeries('fp8-k64').points[0].tflops / 1000).toBeCloseTo(14.8, 2);
    expect(powerSeries('mxfp8-k64').points[0].tflops / 1000).toBeCloseTo(14.6, 2);
    expect(powerSeries('nvfp4-k128').points[0].tflops / 1000).toBeCloseTo(31.55, 2);
    for (const format of ['fp8-k64', 'mxfp8-k64', 'nvfp4-k128'] as const)
      expect(first(format), format).toBeLessThan(95);
    // MXFP4 K=128 sits between: only some of the four GPUs are cut in their first window.
    expect(first('mxfp4-k128')).toBeGreaterThan(98);
    expect(first('mxfp4-k128')).toBeLessThan(99);
  });

  it('ends every format below where it started: all ten are throttled', () => {
    for (const entry of series) {
      expect(entry.sustained.tflops, entry.format).toBeLessThan(entry.points[0].tflops * 0.92);
      // The cap lowers the SM clock, and holds the board at its power limit.
      expect(entry.sustained.smClockMhz).toBeLessThan(RUBIN_POWER_THROTTLING_RESULT.smClockMhz);
      expect(entry.sustained.boardPowerW).toBeGreaterThanOrEqual(2285);
      expect(entry.sustained.boardPowerW).toBeLessThanOrEqual(
        RUBIN_POWER_THROTTLING_RESULT.boardPowerLimitW,
      );
    }
    // The heaviest formats lose the most: K=64 FP8 and MXFP8 and K=128 NVFP4 keep under 62%.
    expect(powerSeries('fp8-k64').sustained.smClockMhz).toBe(1385);
    expect(powerSeries('nvfp4-k128').sustained.smClockMhz).toBe(1493);
    expect(powerSeries('bf16').sustained.smClockMhz).toBe(2053);
  });

  it('carries the run context the chart and the API state', () => {
    expect(RUBIN_POWER_THROTTLING_RESULT).toMatchObject({
      test: 'power-throttling',
      smClockMhz: 2424,
      sms: 212,
      gpus: 4,
      date: '2026-12-18',
      boardPowerLimitW: 2300,
      loadSeconds: 180,
      sustainedSeconds: 60,
    });
  });
});
