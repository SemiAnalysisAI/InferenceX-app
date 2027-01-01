/** Keep the three parts of a request consistent from the replay to the source trace. */
export const SEG = {
  cached: 'var(--ix-series-a)',
  uncached: 'var(--ix-series-b)',
  output: 'var(--ix-series-c)',
} as const;
