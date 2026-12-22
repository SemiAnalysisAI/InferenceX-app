import { describe, expect, it } from 'bun:test';

import { signedPercent } from './format';

describe('signedPercent', () => {
  it('signs the rounded change, so one that rounds away carries no sign', () => {
    expect(signedPercent(-0.0004, 1)).toBe('0%');
    expect(signedPercent(-0.042, 1)).toBe('−4.2%');
    expect(signedPercent(0.15)).toBe('+15%');
  });
});
