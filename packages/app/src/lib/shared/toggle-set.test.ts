import { describe, expect, it } from 'bun:test';

import { computeHiddenToggle } from './toggle-set';

describe('computeHiddenToggle', () => {
  const keys = ['a', 'b', 'c'];
  it('isolates a visible key, adds a hidden key and restores all from a sole selection', () => {
    const hidden = computeHiddenToggle(keys, new Set(), 'b');
    expect(hidden).toEqual(new Set(['a', 'c']));
    expect(computeHiddenToggle(keys, hidden, 'a')).toEqual(new Set(['c']));
    expect(computeHiddenToggle(keys, hidden, 'b')).toEqual(new Set());
    expect(hidden).toEqual(new Set(['a', 'c']));
  });

  it('hides just one, never hides the last visible key, and ignores stale keys', () => {
    const hidden = computeHiddenToggle(keys, new Set(), 'b', true);
    expect(hidden).toEqual(new Set(['b']));
    expect(computeHiddenToggle(keys, hidden, 'b', true)).toEqual(hidden);
    expect(computeHiddenToggle(keys, hidden, 'd')).toEqual(hidden);
    expect(computeHiddenToggle(['a', 'b'], hidden, 'a', true)).toEqual(hidden);
    expect(computeHiddenToggle(['b'], hidden, 'b')).toEqual(new Set());
  });
});
