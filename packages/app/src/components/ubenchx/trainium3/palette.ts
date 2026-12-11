/**
 * Categorical series colours for the Trainium3 charts, in a fixed order. Each mode was checked
 * against its card surface (#ffffff and #18191c) for colour-vision separation of adjacent slots;
 * four light-mode slots sit under 3:1 contrast, so every chart keeps a labelled legend, tooltips
 * and a CSV export beside the marks.
 */
const SERIES_COLORS = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
} as const;

export type Trainium3Theme = keyof typeof SERIES_COLORS;

export const TRAINIUM3_SERIES_SLOTS = SERIES_COLORS.light.length;

/** The colour of a fixed palette slot. A colour follows its entity, so callers pass a stable slot. */
export function trainium3SeriesColor(slot: number, theme: Trainium3Theme): string {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TRAINIUM3_SERIES_SLOTS)
    throw new RangeError(`Trainium3 palette has ${TRAINIUM3_SERIES_SLOTS} slots, got ${slot}`);
  return SERIES_COLORS[theme][slot];
}
