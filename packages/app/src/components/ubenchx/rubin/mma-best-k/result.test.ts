import { describe, expect, it } from 'bun:test';

import { MMA_SHAPES_RESULT, mmaBestPerK } from '../mma-shapes/result';
import { MMA_BEST_K_RESULT } from './result';

describe('Rubin MMA best per K result', () => {
  it('carries one entry per format and K, taken from the MMA shapes result', () => {
    const entries = MMA_BEST_K_RESULT.mmaBestPerK;
    expect(entries.map((entry) => `${entry.format} K${entry.k}`)).toEqual([
      'bf16 K16',
      'fp8 K32',
      'fp8 K64',
      'mxfp8 K32',
      'mxfp8 K64',
      'nvfp4 K64',
      'nvfp4 K96',
      'nvfp4 K128',
      'nvfp4-sparse K128',
      'nvfp4-sparse K192',
    ]);
    expect(entries.map((entry) => entry.flopPerCycleSm)).toEqual(
      mmaBestPerK().map((entry) => entry.point.flopPerCycleSm),
    );
    for (const entry of entries) {
      expect(entry.isaPeakFlopPerCycleSm).toBe(512 * entry.k);
      expect(entry.flopPerCycleSm).toBeLessThanOrEqual(entry.isaPeakFlopPerCycleSm);
    }
  });

  it('states the run context of the MMA shapes result', () => {
    expect(MMA_BEST_K_RESULT.test).toBe('mma-best-k');
    expect(MMA_BEST_K_RESULT.smClockMhz).toBe(MMA_SHAPES_RESULT.smClockMhz);
    expect(MMA_BEST_K_RESULT.sms).toBe(212);
    expect(MMA_BEST_K_RESULT.date).toBe('2026-12-19');
  });

  it('gives each format its marketed rate per SM and cycle: 512 x its largest K', () => {
    expect(MMA_BEST_K_RESULT.marketedFlopPerCycleSm).toEqual({
      bf16: 8192,
      fp8: 32768,
      mxfp8: 32768,
      nvfp4: 65536,
      'nvfp4-sparse': 98304,
    });
    for (const entry of MMA_BEST_K_RESULT.mmaBestPerK)
      expect(entry.flopPerCycleSm).toBeLessThanOrEqual(
        MMA_BEST_K_RESULT.marketedFlopPerCycleSm[entry.format],
      );
  });
});
