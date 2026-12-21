'use client';

import { createContext, useContext } from 'react';

/** Set by the "One Screen, One Question" redesign: one series keeps its colour, the rest go grey. */
export interface ChartFocus {
  featured: string;
  muted: string;
}

export const ChartFocusContext = createContext<ChartFocus | null>(null);

export function useChartFocus(): ChartFocus | null {
  return useContext(ChartFocusContext);
}

/**
 * Set by the redesign: preview notices leave the plot. Each preview series carries a short
 * "Preview" mark on its line label and the chart's provenance row prints the notice once.
 */
export const CompactPreviewContext = createContext(false);

export function useCompactPreview(): boolean {
  return useContext(CompactPreviewContext);
}
