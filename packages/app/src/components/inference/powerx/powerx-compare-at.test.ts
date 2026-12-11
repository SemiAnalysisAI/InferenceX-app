import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import {
  parsePowerXCompareAt,
  powerXCompareAtBounds,
  powerXCoveredRange,
  powerXCoveredRangeOfRows,
  roundVideoCompareAt,
  videoCompareAtBounds,
  videoCompareAtDefault,
} from './powerx-compare-at';

const row = (hwKey: string, x: number, median_intvty: number) =>
  ({ hwKey, x, median_intvty }) as InferenceData;

describe('i_at', () => {
  it('reads a rounded, capped positive value, and anything else as the default 80', () => {
    for (const raw of [null, undefined, '', 'abc', '0', '-5', 'Infinity']) {
      expect(parsePowerXCompareAt(raw)).toBe(80);
    }
    expect(parsePowerXCompareAt('130')).toBe(130);
    expect(parsePowerXCompareAt('42.6')).toBe(43);
    expect(parsePowerXCompareAt('9000')).toBe(400);
  });
});

describe('Compare at range', () => {
  it('uses the overlap of the per-GPU ranges, or the full span when they do not overlap', () => {
    expect(
      powerXCoveredRange([
        [10, 50, 120],
        [20, 90],
      ]),
    ).toEqual([20, 90]);
    expect(
      powerXCoveredRange([
        [1, 4],
        [10, 30],
      ]),
    ).toEqual([1, 30]);
    expect(powerXCoveredRange([[], [0, -1]])).toBeNull();
  });

  it('covers the interactivity the Breakdown reads, also on a TTFT x-axis', () => {
    const rows = [
      row('h200', 2.5, 12),
      row('h200', 0.4, 45),
      row('b300', 1.8, 30),
      row('b300', 0.3, 60),
    ];
    expect(powerXCoveredRangeOfRows(rows, 'median_ttft')).toEqual([30, 45]);
  });

  it('bounds the slider by the covered range in whole tok/s/user, inside the i_at limits', () => {
    expect(powerXCompareAtBounds([2.06, 5.16])).toEqual([2, 5]);
    expect(powerXCompareAtBounds([20, 900])).toEqual([20, 400]);
    expect(powerXCompareAtBounds(null)).toEqual([1, 400]);
  });
});

describe('video Compare at', () => {
  it('spans the covered range on the axis step, widened so both ends stay inside', () => {
    expect(videoCompareAtBounds([27.4, 404.3], 'p50')).toEqual([27, 405]);
    expect(videoCompareAtBounds([1.26, 9.81], 'videosPerGpuHour')).toEqual([1.2, 9.9]);
    expect(videoCompareAtBounds(null, 'gpus')).toBeNull();
  });

  it('opens at the geometric middle of the span, on the step', () => {
    expect(videoCompareAtDefault([1, 8], 'gpus')).toBe(3);
    expect(videoCompareAtDefault([1.2, 9.9], 'videosPerGpuHour')).toBe(3.4);
  });

  it('rounds a typed value to the step and rejects non-positive input', () => {
    expect(roundVideoCompareAt(3.46, 'videosPerGpuHour')).toBe(3.5);
    expect(roundVideoCompareAt(109.6, 'p50')).toBe(110);
    expect(roundVideoCompareAt(0.01, 'videosPerGpuHour')).toBe(0.1);
    for (const bad of [0, -2, Number.NaN]) expect(roundVideoCompareAt(bad, 'p50')).toBeNull();
  });
});
