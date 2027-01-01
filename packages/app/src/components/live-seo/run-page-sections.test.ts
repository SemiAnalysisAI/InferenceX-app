import { describe, expect, it } from 'bun:test';

import { latencyQuote } from './run-page-sections';

describe('latencyQuote', () => {
  it('shows benchmark seconds in milliseconds', () => {
    expect(latencyQuote({ bestMedianTtft: 0.070483604, bestMedianTpot: 0.003234467 })).toEqual({
      ttft: '70.5 ms',
      tpot: '3.2 ms',
    });
  });

  it('omits the quote if either median is missing', () => {
    expect(latencyQuote({ bestMedianTtft: null, bestMedianTpot: 0.003 })).toBeNull();
    expect(latencyQuote({ bestMedianTtft: 0.1, bestMedianTpot: null })).toBeNull();
  });
});
