import { describe, expect, it } from 'bun:test';

import { signed } from './PowerXVideoHeadroom';

describe('signed', () => {
  it('reads a gain that rounds to zero as 0%, without a sign', () => {
    expect([-0.45, 0, 0.4].map(signed)).toEqual(['0%', '0%', '0%']);
  });

  it('signs a whole-percent gain or loss', () => {
    expect([1.2, -3.6].map(signed)).toEqual(['+1%', '−4%']);
  });
});
