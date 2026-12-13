import { describe, expect, it } from 'bun:test';

import {
  BLACKWELL_CLOCK_MHZ,
  blackwellCount,
  blackwellCyclesToNs,
  blackwellPercent,
  blackwellPowerOfTwoTicks,
  blackwellTbps,
} from './units';

describe('Blackwell units', () => {
  it('converts SM cycles to nanoseconds at the 1,965 MHz of the source plots', () => {
    expect(BLACKWELL_CLOCK_MHZ).toBe(1965);
    expect(blackwellCyclesToNs(1965)).toBe(1000);
    expect(blackwellCyclesToNs(1200)).toBeCloseTo(610.687, 3);
  });

  it('ticks an axis of bytes at the powers of two inside its range', () => {
    expect(blackwellPowerOfTwoTicks(256, 65536)).toEqual([
      256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536,
    ]);
    // A bound that is not a power of two is left outside.
    expect(blackwellPowerOfTwoTicks(384, 49152)).toEqual([
      512, 1024, 2048, 4096, 8192, 16384, 32768,
    ]);
    expect(blackwellPowerOfTwoTicks(4096, 4096)).toEqual([4096]);
  });

  it('formats rates, shares and counts', () => {
    expect(blackwellTbps(6.5534)).toBe('6.55');
    expect(blackwellPercent(81.917)).toBe('81.9%');
    expect(blackwellCount(1085)).toBe('1,085');
    expect(blackwellCount(1127.5)).toBe('1,128');
  });
});
