import { describe, expect, it } from 'bun:test';

import { getUiVariantMeta, isResetUiVariant, parseUiVariant, UI_VARIANTS } from './variants';

describe('redesign variants registry', () => {
  it('defines 8 unique variants with English and Chinese labels', () => {
    expect(UI_VARIANTS).toHaveLength(8);
    const ids = new Set(UI_VARIANTS.map((v) => v.id));
    expect(ids.size).toBe(8);
    for (const variant of UI_VARIANTS) {
      expect(variant.name.length).toBeGreaterThan(0);
      expect(variant.nameZh.length).toBeGreaterThan(0);
    }
  });

  it('parses valid variant ids 1..8 and rejects others', () => {
    for (const id of ['1', '2', '3', '4', '5', '6', '7', '8'] as const) {
      expect(parseUiVariant(id)).toBe(id);
      expect(getUiVariantMeta(id).id).toBe(id);
    }
    expect(parseUiVariant('0')).toBeNull();
    expect(parseUiVariant('9')).toBeNull();
    expect(parseUiVariant('abc')).toBeNull();
    expect(parseUiVariant(null)).toBeNull();
  });

  it('recognizes uiv=0 as reset', () => {
    expect(isResetUiVariant('0')).toBe(true);
    expect(isResetUiVariant(' 0 ')).toBe(true);
    expect(isResetUiVariant('1')).toBe(false);
    expect(isResetUiVariant(null)).toBe(false);
  });
});
