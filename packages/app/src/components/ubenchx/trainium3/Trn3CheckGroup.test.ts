import { describe, expect, it } from 'bun:test';

import { toggledTrainium3Values } from './Trn3CheckGroup';

const OPTIONS = ['a', 'b', 'c'] as const;

describe('toggledTrainium3Values', () => {
  it('checks and unchecks one option and keeps the option order', () => {
    expect(toggledTrainium3Values(OPTIONS, ['a'], 'c')).toEqual(['a', 'c']);
    expect(toggledTrainium3Values(OPTIONS, ['c', 'a'], 'b')).toEqual(['a', 'b', 'c']);
    expect(toggledTrainium3Values(OPTIONS, ['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });

  it('refuses to uncheck the last option', () => {
    expect(toggledTrainium3Values(OPTIONS, ['b'], 'b')).toBeNull();
    expect(toggledTrainium3Values(OPTIONS, ['b'], 'a')).toEqual(['a', 'b']);
  });

  it('keeps as many options checked as the caller asks for', () => {
    expect(toggledTrainium3Values(OPTIONS, ['b'], 'b', 0)).toEqual([]);
    expect(toggledTrainium3Values(OPTIONS, ['a', 'b'], 'a', 2)).toBeNull();
    expect(toggledTrainium3Values(OPTIONS, ['a', 'b'], 'c', 2)).toEqual(['a', 'b', 'c']);
  });
});
