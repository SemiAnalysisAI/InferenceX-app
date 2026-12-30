import { afterEach, describe, expect, it } from 'bun:test';
import type { ScaleTime } from 'd3';

import { buildScale, isBandScale, isContinuousScale } from './scale-builders';

const originalTimeZone = process.env.TZ;

afterEach(() => {
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
});

describe('buildScale', () => {
  it('builds a band scale with domain and padding', () => {
    const scale = buildScale({ type: 'band', domain: ['a', 'b', 'c'], padding: 0.2 }, [0, 300]);
    expect(isBandScale(scale)).toBe(true);
    if (isBandScale(scale)) {
      expect(scale.domain()).toEqual(['a', 'b', 'c']);
      expect(scale.range()).toEqual([0, 300]);
      expect(scale.padding()).toBeCloseTo(0.2);
    }
  });

  it('defaults band padding to 0.1', () => {
    const scale = buildScale({ type: 'band', domain: ['x'] }, [0, 100]);
    if (isBandScale(scale)) {
      expect(scale.padding()).toBeCloseTo(0.1);
    }
  });

  it('applies optional outer padding and alignment to a band scale', () => {
    const scale = buildScale(
      { type: 'band', domain: ['a', 'b'], padding: 0.75, paddingOuter: 0.5, align: 1 },
      [0, 100],
    );
    if (!isBandScale(scale)) throw new Error('expected a band scale');
    expect(scale.paddingInner()).toBeCloseTo(0.75);
    expect(scale.paddingOuter()).toBeCloseTo(0.5);
    // align 1 puts all the outer padding before the first band.
    expect(scale.align()).toBe(1);
    expect(scale('b')! + scale.bandwidth()).toBeCloseTo(100);
  });

  it('builds a linear scale with nice by default', () => {
    const scale = buildScale({ type: 'linear', domain: [0, 97] }, [500, 0]);
    expect(isContinuousScale(scale)).toBe(true);
    if (isContinuousScale(scale)) {
      expect(scale.domain()[1]).toBeGreaterThanOrEqual(97);
      expect(scale.range()).toEqual([500, 0]);
    }
  });

  it('builds a linear scale without nice when nice=false', () => {
    const scale = buildScale({ type: 'linear', domain: [0, 97], nice: false }, [500, 0]);
    if (isContinuousScale(scale)) {
      expect(scale.domain()).toEqual([0, 97]);
    }
  });

  it('builds a log scale', () => {
    const scale = buildScale({ type: 'log', domain: [1, 1000] }, [400, 0]);
    expect(isContinuousScale(scale)).toBe(true);
    if (isContinuousScale(scale)) {
      expect(scale.domain()[0]).toBeLessThanOrEqual(1);
      expect(scale.domain()[1]).toBeGreaterThanOrEqual(1000);
    }
  });

  it('builds a time scale', () => {
    const d1 = new Date('2025-01-01');
    const d2 = new Date('2025-12-31');
    const scale = buildScale({ type: 'time', domain: [d1, d2] }, [0, 800]);
    expect('invert' in scale).toBe(true);
    expect('bandwidth' in scale).toBe(false);
  });

  it.each(['America/Los_Angeles', 'Asia/Shanghai'])(
    'starts months at midnight UTC in %s',
    (zone) => {
      process.env.TZ = zone;
      const domain: [Date, Date] = [
        new Date('2025-10-14T00:00:00Z'),
        new Date('2026-12-28T00:00:00Z'),
      ];
      const scale = buildScale({ type: 'time', domain, nice: false }, [0, 800]) as ScaleTime<
        number,
        number
      >;

      expect(scale.ticks(6).map((tick) => tick.toISOString().slice(0, 16))).toEqual([
        '2026-01-01T00:00',
        '2026-04-01T00:00',
        '2026-07-01T00:00',
        '2026-10-01T00:00',
      ]);
    },
  );
});

describe('type guards', () => {
  it('isBandScale returns true for band, false for linear', () => {
    expect(isBandScale(buildScale({ type: 'band', domain: ['a'] }, [0, 100]))).toBe(true);
    expect(isBandScale(buildScale({ type: 'linear', domain: [0, 1] }, [0, 100]))).toBe(false);
  });

  it('isContinuousScale returns true for linear/log, false for band/time', () => {
    expect(isContinuousScale(buildScale({ type: 'linear', domain: [0, 1] }, [0, 100]))).toBe(true);
    expect(isContinuousScale(buildScale({ type: 'log', domain: [1, 100] }, [0, 100]))).toBe(true);
    expect(isContinuousScale(buildScale({ type: 'band', domain: ['a'] }, [0, 100]))).toBe(false);
  });
});

it.each([150, 240, 1000])('preserves log endpoint clearance in a %spx plot', (width) => {
  const scale = buildScale({ type: 'log', domain: [1024, 2 ** 30], nice: false, paddingPx: 8 }, [
    0,
    width,
  ]);
  if (!isContinuousScale(scale)) throw new Error('expected a continuous scale');
  expect(scale(1024)).toBeCloseTo(8);
  expect(scale(2 ** 30)).toBeCloseTo(width - 8);
});
