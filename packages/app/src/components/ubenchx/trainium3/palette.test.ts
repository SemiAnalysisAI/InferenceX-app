import { describe, expect, it } from 'bun:test';

import { TRAINIUM3_SERIES_SLOTS, trainium3SeriesColor } from './palette';

describe('trainium3SeriesColor', () => {
  it('gives every slot a distinct colour in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const colors = Array.from({ length: TRAINIUM3_SERIES_SLOTS }, (_, slot) =>
        trainium3SeriesColor(slot, theme),
      );
      expect(new Set(colors).size).toBe(TRAINIUM3_SERIES_SLOTS);
      for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/u);
    }
  });

  it('keeps a slot stable, so a series keeps its colour when others are hidden', () => {
    expect(trainium3SeriesColor(0, 'light')).toBe('#257de0');
    expect(trainium3SeriesColor(0, 'dark')).toBe('#338ced');
    expect(trainium3SeriesColor(2, 'light')).toBe('#00b894');
  });

  it.each([-1, 8, 1.5, Number.NaN])('rejects slot %p instead of cycling the palette', (slot) => {
    expect(() => trainium3SeriesColor(slot, 'light')).toThrow(RangeError);
  });
});
