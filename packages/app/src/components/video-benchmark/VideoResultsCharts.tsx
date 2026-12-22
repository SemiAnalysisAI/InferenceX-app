'use client';

export const VIDEO_RESULTS_CHART_ID = 'video-results-chart';
export const PLOT_HEIGHT = 440;

export const resultsNumber = (value: number | null | undefined, digits = 2): string =>
  value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : value.toLocaleString('en-US', { maximumFractionDigits: digits });
