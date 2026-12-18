import { describe, expect, it } from 'bun:test';

import { parseRunStats } from './run-stats';

describe('parseRunStats', () => {
  it('matches legacy counts for retries, unfinished jobs, skips and unused hardware', () => {
    const raw = {
      version: 2,
      hardware: {
        h100: ['failure', 'success', 'skipped', null, 'cancelled', 'success'],
        h200: ['skipped'],
        b200: [],
        unknown: ['success'],
      },
    };
    const legacy = {
      h100: { n_success: 2, total: 5 },
      h200: { n_success: 0, total: 0 },
      b200: { n_success: 0, total: 0 },
      unknown: { n_success: 1, total: 1 },
    };
    const expected = [
      { hardware: 'h100', nSuccess: 2, total: 5 },
      { hardware: 'h200', nSuccess: 0, total: 0 },
      { hardware: 'b200', nSuccess: 0, total: 0 },
    ];
    expect(parseRunStats(raw)).toEqual(expected);
    expect(parseRunStats(legacy)).toEqual(expected);
  });

  it('skips malformed buckets without discarding valid hardware', () => {
    const hardware = { h100: ['success', 1], h200: {}, b200: ['timed_out'] };
    expect(parseRunStats({ version: 2, hardware })).toEqual([
      { hardware: 'b200', nSuccess: 0, total: 1 },
    ]);
    expect(parseRunStats({ version: 3, hardware })).toEqual([]);
    expect(parseRunStats({ version: 2, hardware: null })).toEqual([]);
    expect(parseRunStats({ h100: { n_success: '1', total: 1 } })).toEqual([]);
    expect(parseRunStats(null)).toEqual([]);
  });
});
