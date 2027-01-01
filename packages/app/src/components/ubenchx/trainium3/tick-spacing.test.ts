import { describe, expect, it } from 'bun:test';

import { gapSpacedTrainium3Ticks, spacedTrainium3Ticks } from './tick-spacing';

/** A log axis of `width` pixels over 256 B to 64 KiB, as the Blackwell memory views draw. */
const log = (width: number) => (value: number) => (Math.log2(value / 256) / 8) * width;
const SIZES = [256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const linear = (value: number) => value;
/** A linear axis at `scale` pixels per unit. */
const at = (scale: number) => (value: number) => value * scale;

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

  it('keeps both endpoints of a log sweep when every third label would drop the last', () => {
    expect(spacedTrainium3Ticks(SIZES, log(150), 44, 'power-of-two')).toEqual([256, 4096, 65536]);
    expect(spacedTrainium3Ticks(SIZES, log(1000), 44, 'power-of-two')).toEqual(SIZES);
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

describe('gapSpacedTrainium3Ticks', () => {
  // The sizes of a sweep in KiB: two close ones, then steps of 8, then wider ones.
  const SWEEP = [4, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 128, 160, 192, 224];

  it('keeps every tick when the labels have room', () => {
    expect(gapSpacedTrainium3Ticks(SWEEP, at(8), 26)).toEqual(SWEEP);
    // Exactly the spacing asked for is enough.
    expect(gapSpacedTrainium3Ticks([0, 26, 52], at(1), 26)).toEqual([0, 26, 52]);
  });

  it('thins only where the ticks crowd, and keeps the wide ones', () => {
    // 4 pixels per KiB: 8 KiB stands 16 pixels after 4 KiB, every other pair 32 or more.
    expect(gapSpacedTrainium3Ticks(SWEEP, at(4), 26)).toEqual(SWEEP.filter((size) => size !== 8));
    // 1 pixel per KiB: a tick about every 32 KiB, through the last size.
    expect(gapSpacedTrainium3Ticks(SWEEP, at(1), 26)).toEqual([4, 32, 64, 96, 128, 160, 192, 224]);
  });

  it('keeps the ticks every nth keeps when they are evenly spaced', () => {
    for (const width of [1000, 212, 150])
      expect(gapSpacedTrainium3Ticks(SIZES, log(width), 44)).toEqual(
        spacedTrainium3Ticks(SIZES, log(width), 44),
      );
  });

  it('leaves a single tick and no ticks alone, and keeps one of coincident ticks', () => {
    expect(gapSpacedTrainium3Ticks([8], at(1), 44)).toEqual([8]);
    expect(gapSpacedTrainium3Ticks([], at(1), 44)).toEqual([]);
    expect(gapSpacedTrainium3Ticks([4, 4], at(1), 44)).toEqual([4]);
  });
});
