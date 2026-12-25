import { describe, expect, it } from 'bun:test';

import { parseUiVariant, VARIANTS, variantName } from './registry';

describe('redesign variant registry', () => {
  it('accepts only the available numbered variants', () => {
    for (const variant of VARIANTS) {
      expect(parseUiVariant(String(variant.id))).toBe(variant.id);
    }
    expect(parseUiVariant('0')).toBeNull();
    expect(parseUiVariant('8')).toBeNull();
    expect(parseUiVariant('-1')).toBeNull();
    expect(parseUiVariant('1.5')).toBeNull();
    expect(parseUiVariant('invalid')).toBeNull();
    expect(parseUiVariant(null)).toBeNull();
  });

  it('has localized names for every variant', () => {
    for (const variant of VARIANTS) {
      expect(variantName(variant.id, 'en').length).toBeGreaterThan(0);
      expect(variantName(variant.id, 'zh').length).toBeGreaterThan(0);
      expect(variantName(variant.id, 'zh')).not.toBe(variantName(variant.id, 'en'));
    }
  });
});
