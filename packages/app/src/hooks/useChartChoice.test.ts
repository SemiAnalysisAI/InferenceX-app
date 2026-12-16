import { describe, expect, it } from 'bun:test';

import { parseChartChoices } from './useChartChoice';

const OPTIONS = ['ss', 'ts', 'sm-2'] as const;
const DEFAULTS = ['ss'] as const;

describe('parseChartChoices', () => {
  it('returns the defaults without a param', () => {
    expect(parseChartChoices(null, OPTIONS, DEFAULTS)).toBe(DEFAULTS);
  });

  it('keeps known values in option order and drops unknown ones', () => {
    expect(parseChartChoices('sm-2.bogus.ss', OPTIONS, DEFAULTS)).toEqual(['ss', 'sm-2']);
  });

  it('falls back to the defaults when nothing in the param is a known option', () => {
    expect(parseChartChoices('bogus', OPTIONS, DEFAULTS)).toBe(DEFAULTS);
    expect(parseChartChoices('', OPTIONS, DEFAULTS)).toBe(DEFAULTS);
  });
});
