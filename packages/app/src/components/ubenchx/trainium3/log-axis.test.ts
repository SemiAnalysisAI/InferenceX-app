import { describe, expect, it } from 'bun:test';

import { trainium3LogAxis } from './log-axis';

describe('trainium3LogAxis', () => {
  it('labels 1, 2 and 5 per decade on a short range and keeps a small margin', () => {
    const { domain, ticks } = trainium3LogAxis(14, 900);
    expect(domain[0]).toBeCloseTo(14 / 1.3, 12);
    expect(domain[1]).toBeCloseTo(900 * 1.3, 12);
    expect(ticks).toEqual([20, 50, 100, 200, 500, 1000]);
  });

  it('widens a long range to whole decades so the labels enclose every value', () => {
    const { domain, ticks } = trainium3LogAxis(4.2, 3_100_000);
    expect(domain).toEqual([1, 10_000_000]);
    expect(ticks).toEqual([1, 10, 100, 1000, 10_000, 100_000, 1_000_000, 10_000_000]);
    expect(ticks![0]).toBeLessThanOrEqual(4.2);
    expect(ticks!.at(-1)!).toBeGreaterThanOrEqual(3_100_000);
  });

  it('keeps the margin for a value on an outermost decade of a long range', () => {
    const { domain, ticks } = trainium3LogAxis(1, 10_000_000);
    // The labels stay on decades; the domain reaches past them so the two markers are not cut.
    expect(domain[0]).toBeCloseTo(1 / 1.3, 12);
    expect(domain[1]).toBeCloseTo(10_000_000 * 1.3, 12);
    expect(ticks).toEqual([1, 10, 100, 1000, 10_000, 100_000, 1_000_000, 10_000_000]);
  });

  it('keeps exact tick values below one', () => {
    expect(trainium3LogAxis(0.03, 0.4).ticks).toEqual([0.05, 0.1, 0.2, 0.5]);
  });

  it('gives a single value room on both sides', () => {
    const { domain, ticks } = trainium3LogAxis(50, 50);
    expect(domain).toEqual([25, 100]);
    expect(ticks).toEqual([50, 100]);
  });

  it('falls back to a unit decade without positive values', () => {
    expect(trainium3LogAxis(0, 10)).toEqual({ domain: [1, 10], ticks: undefined });
    expect(trainium3LogAxis(Number.NaN, 10)).toEqual({ domain: [1, 10], ticks: undefined });
  });
});
