import { describe, expect, it } from 'bun:test';

import { computeHiddenToggle, computeLegendSelection } from './toggle-set';

it('isolates from a partial selection and keeps visible and hidden representations in sync', () => {
  const keys = ['a', 'b', 'c'];
  const all = new Set(keys);
  let active = all;
  let hidden = new Set<string>();
  for (const [id, hide, expected] of [
    ['c', true, ['a', 'b']],
    ['a', false, ['a']],
    ['a', true, ['a']],
    ['overlay-run-1', false, ['a']],
    ['b', false, ['a', 'b']],
    ['b', false, ['b']],
    ['b', false, keys],
  ] as const) {
    active = computeLegendSelection(active, id, all, hide);
    hidden = computeHiddenToggle(keys, hidden, id, hide);
    expect([...active]).toEqual([...expected]);
    expect(all.difference(hidden)).toEqual(active);
  }
  expect([...all]).toEqual(keys);
});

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
