import { describe, expect, it } from 'bun:test';

import {
  isaPeakFlopPerCycleSm,
  mmaBest,
  mmaBestPerK,
  mmaKsOf,
  mmaShapesOf,
  mmaSmemBoundSomewhere,
  mmaSolBound,
  MMA_FORMATS,
  MMA_SHAPES_RESULT,
  neededFlopPerCycleSm,
} from './result';

const { series } = MMA_SHAPES_RESULT.mmaShapes;

const shapeOf = (format: string, k: number, ctaGroup: number, m: number, source: string) =>
  series.find(
    (entry) =>
      entry.format === format &&
      entry.k === k &&
      entry.ctaGroup === ctaGroup &&
      entry.m === m &&
      entry.source === source,
  )!;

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

  it('never measures a shape above its SOL bound', () => {
    let smemBound = 0;
    for (const entry of series)
      for (const point of entry.points) {
        const bound = mmaSolBound(entry, point.n);
        if (bound.limit === 'smem') smemBound += 1;
        expect(
          point.flopPerCycleSm,
          `${entry.format} K${entry.k} cg${entry.ctaGroup} M${entry.m} ${entry.source} N${point.n}`,
        ).toBeLessThanOrEqual(bound.flopPerCycleSm * 1.0005);
        expect(bound.flopPerCycleSm).toBeLessThanOrEqual(isaPeakFlopPerCycleSm(entry.k));
      }
    expect(smemBound).toBe(371);
  });

  it('works out the SOL bound from the math and the shared-memory bytes', () => {
    // BF16 M128 N64, A and B from SMEM: (128 + 64) rows x 16 x 2 B = 6,144 B, 48 cycles,
    // against 2 x 128 x 64 x 16 / 8,192 = 32 cycles of math. Shared memory sets it.
    const ss = mmaSolBound(shapeOf('bf16', 16, 1, 128, 'smem'), 64);
    expect(ss).toEqual({
      flopPerCycleSm: 262144 / 48,
      limit: 'smem',
      mathCycles: 32,
      smemCycles: 48,
    });
    // The same shape with A in TMEM reads only B: 2,048 B, 16 cycles. The math sets it.
    expect(mmaSolBound(shapeOf('bf16', 16, 1, 128, 'tmem'), 64).limit).toBe('math');
    // A sparse A stores half its logical K: cg1 M128 K192 TMEM reads only B, 64 x 192 x 0.5 B.
    const sparse = mmaSolBound(shapeOf('nvfp4-sparse', 192, 1, 128, 'tmem'), 64);
    expect(sparse.smemCycles).toBe(48);
    expect(sparse.mathCycles).toBe(32);
  });

  it('draws a SOL line for every A-from-SMEM shape, and one TMEM shape', () => {
    const bound = series.filter(mmaSmemBoundSomewhere);
    for (const entry of series.filter((candidate) => candidate.source === 'smem'))
      expect(bound).toContain(entry);
    expect(
      bound
        .filter((entry) => entry.source === 'tmem')
        .map((entry) => `${entry.format} K${entry.k} cg${entry.ctaGroup} M${entry.m}`),
    ).toEqual(['nvfp4-sparse K192 cg1 M128']);
  });

  it('finds the best rate of each format at each K, all within 0.2% of 512 x K', () => {
    const best = mmaBestPerK().map(({ format, k, series: shape, point }) => [
      format,
      k,
      point.flopPerCycleSm,
      `cg${shape.ctaGroup} M${shape.m} N${point.n} ${shape.source}`,
    ]);
    expect(best).toEqual([
      ['bf16', 16, 8182.7, 'cg1 M128 N256 tmem'],
      ['fp8', 32, 16365.3, 'cg1 M128 N256 tmem'],
      ['fp8', 64, 32730.1, 'cg1 M128 N256 tmem'],
      ['mxfp8', 32, 16364.4, 'cg1 M128 N256 tmem'],
      ['mxfp8', 64, 32727.9, 'cg1 M128 N256 tmem'],
      ['nvfp4', 64, 32728.9, 'cg1 M128 N256 tmem'],
      ['nvfp4', 96, 49090.3, 'cg1 M128 N256 tmem'],
      ['nvfp4', 128, 65452.7, 'cg1 M128 N256 tmem'],
      ['nvfp4-sparse', 128, 65425.5, 'cg1 M128 N256 tmem'],
      ['nvfp4-sparse', 192, 98109.9, 'cg2 M256 N256 tmem'],
    ]);
    for (const { format, k, point } of mmaBestPerK())
      expect(point.flopPerCycleSm / isaPeakFlopPerCycleSm(k), `${format} K${k}`).toBeGreaterThan(
        0.998,
      );
  });
});
