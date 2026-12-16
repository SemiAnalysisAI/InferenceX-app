'use client';

import { useEffect, useMemo, useState } from 'react';

import type { generateHighContrastColors } from '@/lib/charts/high-contrast-colors';

/**
 * The dashboard's high-contrast colour of each key, or `null` while the switch is off. The
 * palette generator is fetched when the switch first turns on, so a chart's first load does not
 * carry it; until it arrives the chart keeps its usual colours.
 */
export function useHighContrastColors(
  enabled: boolean,
  keys: readonly string[],
  theme: string,
  vendorKeyFor?: (key: string) => string,
): Record<string, string> | null {
  const [generate, setGenerate] = useState<typeof generateHighContrastColors | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void import('@/lib/charts/high-contrast-colors').then((module) => {
      if (current) setGenerate(() => module.generateHighContrastColors);
    });
    return () => {
      current = false;
    };
  }, [enabled]);
  return useMemo(
    () => (enabled && generate ? generate([...keys], theme, vendorKeyFor) : null),
    [enabled, generate, keys, theme, vendorKeyFor],
  );
}
