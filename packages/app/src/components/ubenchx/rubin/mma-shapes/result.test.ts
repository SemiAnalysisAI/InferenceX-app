import { describe, expect, it } from 'bun:test';

import {
  isaPeakFlopPerCycleSm,
  mmaBest,
  mmaKsOf,
  mmaShapesOf,
  MMA_FORMATS,
  MMA_SHAPES_RESULT,
  neededFlopPerCycleSm,
} from './result';

const { series } = MMA_SHAPES_RESULT.mmaShapes;

describe('Rubin MMA shapes result', () => {
  it('holds every measured shape of the five formats', () => {
    expect(series).toHaveLength(52);
    expect(MMA_FORMATS.flatMap((format) => mmaShapesOf(format))).toHaveLength(series.length);
    expect(MMA_FORMATS.map((format) => mmaShapesOf(format).length)).toEqual([8, 12, 10, 14, 8]);
    expect(MMA_FORMATS.map((format) => mmaKsOf(format))).toEqual([
      [16],
      [32, 64],
      [32, 64],
      [64, 96, 128],
      [128, 192],
    ]);
    // Both A sources, every shape, N rising: the sweep the figures draw. The dense sweep ran 16
    // to 32 values of N; the sparse run, a separate experiment, ran the four of its own sweep.
    for (const entry of series) {
      const label = `${entry.format} K${entry.k} cg${entry.ctaGroup} M${entry.m} ${entry.source}`;
      if (entry.format === 'nvfp4-sparse')
        expect(
          entry.points.map((point) => point.n),
          label,
        ).toEqual([64, 128, 192, 256]);
      else expect(entry.points.length, label).toBeGreaterThanOrEqual(16);
      expect(
        entry.points.map((point) => point.n),
        label,
      ).toEqual(entry.points.map((point) => point.n).toSorted((a, b) => a - b));
      expect(['tmem', 'smem'], label).toContain(entry.source);
      expect([1, 2], label).toContain(entry.ctaGroup);
    }
  });

  it('keeps every shape under the ISA peak of its K', () => {
    for (const entry of series)
      for (const point of entry.points)
        expect(
          point.flopPerCycleSm,
          `${entry.format} K${entry.k} cg${entry.ctaGroup} M${entry.m} N${point.n}`,
        ).toBeLessThanOrEqual(isaPeakFlopPerCycleSm(entry.k));
  });

  it('reproduces the rate each format reaches, and the shape that reaches it', () => {
    const best = Object.fromEntries(
      MMA_FORMATS.map((format) => {
        const { series: shape, point } = mmaBest(format);
        return [
          format,
          [point.flopPerCycleSm, shape.k, shape.ctaGroup, shape.m, shape.source, point.n],
        ];
      }),
    );
    expect(best).toEqual({
      bf16: [8182.7, 16, 1, 128, 'tmem', 256],
      fp8: [32730.1, 64, 1, 128, 'tmem', 256],
      mxfp8: [32727.9, 64, 1, 128, 'tmem', 256],
      nvfp4: [65452.7, 128, 1, 128, 'tmem', 256],
      'nvfp4-sparse': [98109.9, 192, 2, 256, 'tmem', 256],
    });
    // Each sits within half a percent of the peak of its own K: the shapes are not the limit.
    for (const format of MMA_FORMATS) {
      const { series: shape, point } = mmaBest(format);
      expect(point.flopPerCycleSm / isaPeakFlopPerCycleSm(shape.k), format).toBeGreaterThan(0.995);
    }
  });

  it('turns each marketed rate into what one SM would have to reach every cycle', () => {
    const needed = Object.fromEntries(
      MMA_FORMATS.map((format) => [format, Math.round(neededFlopPerCycleSm(format))]),
    );
    expect(needed).toEqual({
      bf16: 7784,
      fp8: 34054,
      mxfp8: 34054,
      nvfp4: 68108,
      'nvfp4-sparse': 97297,
    });
    // The sparse instruction clears its 50 PFLOP/s line at this clock, and BF16 clears its own.
    expect(mmaBest('nvfp4-sparse').point.flopPerCycleSm).toBeGreaterThan(needed['nvfp4-sparse']);
    expect(mmaBest('bf16').point.flopPerCycleSm).toBeGreaterThan(needed.bf16);
    // The FP8 and dense NVFP4 figures sit above the ISA peak itself at 2,424 MHz: they need a
    // faster clock, not a better shape. 17.5 PFLOP/s / (212 x 32,768) is 2,519 MHz.
    expect(needed.fp8).toBeGreaterThan(isaPeakFlopPerCycleSm(64));
    expect(needed.nvfp4).toBeGreaterThan(isaPeakFlopPerCycleSm(128));
    expect(needed.mxfp8).toBe(needed.fp8);
  });

  it('carries the run context the chart and the API state', () => {
    expect(MMA_SHAPES_RESULT.smClockMhz).toBe(2424);
    expect(MMA_SHAPES_RESULT.sms).toBe(212);
    expect(MMA_SHAPES_RESULT.depth).toBe(1024);
    expect(MMA_SHAPES_RESULT.date).toBe('2026-12-19');
    expect(MMA_SHAPES_RESULT.marketedPflops).toEqual({
      bf16: 4,
      fp8: 17.5,
      mxfp8: 17.5,
      nvfp4: 35,
      'nvfp4-sparse': 50,
    });
  });

  it('counts a sparse MMA dense-equivalent, at 1.5x the dense shape it costs the same as', () => {
    // Sparse logical K = 192 stores 96, and costs what dense K = 128 costs on the same shape.
    const sparse = mmaBest('nvfp4-sparse');
    const dense = mmaShapesOf('nvfp4')
      .find(
        (entry) =>
          entry.k === 128 && entry.ctaGroup === 2 && entry.m === 256 && entry.source === 'tmem',
      )!
      .points.at(-1)!;
    // The two values come from different runs, so they agree to a twentieth of a cycle, not
    // exactly: 128.2532 sparse against 128.1901 dense, 0.05% apart.
    expect(sparse.point.cycPerMma / dense.cycPerMma).toBeCloseTo(1, 3);
    expect(sparse.point.flopPerCycleSm / dense.flopPerCycleSm).toBeCloseTo(1.5, 2);
  });
});
