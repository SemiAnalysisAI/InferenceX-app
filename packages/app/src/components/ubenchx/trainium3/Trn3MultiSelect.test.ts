import { describe, expect, it } from 'bun:test';

import { trainium3ValuesInOptionOrder } from './Trn3MultiSelect';

const OPTIONS = ['a', 'b', 'c'] as const;

describe('trainium3ValuesInOptionOrder', () => {
  it('returns the picked values in option order, whatever order they were picked in', () => {
    expect(trainium3ValuesInOptionOrder(OPTIONS, ['c', 'a'])).toEqual(['a', 'c']);
    expect(trainium3ValuesInOptionOrder(OPTIONS, ['b', 'c', 'a'])).toEqual(['a', 'b', 'c']);
    expect(trainium3ValuesInOptionOrder(OPTIONS, ['b'])).toEqual(['b']);
  });

  it('drops a value that is not an option, and keeps an empty selection empty', () => {
    expect(trainium3ValuesInOptionOrder(OPTIONS, ['z', 'b'])).toEqual(['b']);
    expect(trainium3ValuesInOptionOrder(OPTIONS, [])).toEqual([]);
  });
});
