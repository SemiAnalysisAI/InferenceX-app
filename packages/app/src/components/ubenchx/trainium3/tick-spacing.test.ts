import { describe, expect, it } from 'bun:test';

import { spacedTrainium3Ticks } from './tick-spacing';

/** A log axis of `width` pixels over 256 B to 64 KiB, as the Blackwell memory views draw. */
const log = (width: number) => (value: number) => (Math.log2(value / 256) / 8) * width;
const SIZES = [256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const linear = (value: number) => value;

describe('spacedTrainium3Ticks', () => {
  it('keeps every tick when the labels have room', () => {
    expect(spacedTrainium3Ticks(SIZES, log(1000), 44)).toEqual(SIZES);
    // Exactly the spacing asked for is enough.
    expect(spacedTrainium3Ticks(SIZES, log(8 * 44), 44)).toEqual(SIZES);
  });

  it('keeps every second, then every third tick as the plot narrows, from the first one', () => {
    expect(spacedTrainium3Ticks(SIZES, log(212), 44)).toEqual([256, 1024, 4096, 16384, 65536]);
    expect(spacedTrainium3Ticks(SIZES, log(150), 44)).toEqual([256, 2048, 16384]);
  });

  it('follows the tightest pair of unevenly placed ticks', () => {
    expect(spacedTrainium3Ticks([0, 100, 110, 300], linear, 20)).toEqual([0, 110]);
    expect(spacedTrainium3Ticks([0, 100, 110, 300], linear, 10)).toEqual([0, 100, 110, 300]);
  });

  it('leaves a single tick, no ticks and coincident ticks alone', () => {
    expect(spacedTrainium3Ticks([8], log(100), 44)).toEqual([8]);
    expect(spacedTrainium3Ticks([], log(100), 44)).toEqual([]);
    expect(spacedTrainium3Ticks([4, 4], log(100), 44)).toEqual([4, 4]);
  });
});
