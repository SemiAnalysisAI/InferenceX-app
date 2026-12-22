import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { isDarkTheme } from '@/lib/themes/themes';
import { generateHighContrastColors } from '@/lib/charts/high-contrast-colors';
import { getChartThemeColors } from '@/lib/charts/chart-rendering';
import { generateVendorColors } from '@/lib/charts/dynamic-colors';
import {
  isSeriesMuted,
  mutedSeriesColor,
  useCuratedSeries,
} from '@/components/redesign/r2/curated-store';

export interface UseThemeColorsOptions {
  highContrast: boolean;

  identifiers?: string[];

  activeKeys?: string[];

  hcKeys?: string[];

  hcVendorKeyFor?: (hcKey: string) => string;
}

export interface ThemeColors {
  rootStyles: CSSStyleDeclaration;
}

export interface UseThemeColorsResult {
  themeColors: ThemeColors;

  colorMap: Record<string, string> | null;

  vendorColorMap: Record<string, string> | null;

  resolveColor: (identifier: string, hardwareKey?: string) => string;

  getCssColor: (color: string) => string;
}

export function useThemeColors(options: UseThemeColorsOptions): UseThemeColorsResult {
  const { highContrast, identifiers = [], activeKeys, hcKeys, hcVendorKeyFor } = options;
  const { resolvedTheme } = useTheme();
  // Curated mode mutes every series that is not the featured one; the store re-renders this hook.
  const curated = useCuratedSeries();
  const curatorActive = curated.curated && curated.muted.length > 0;

  const [themeColors, setThemeColors] = useState<ThemeColors>(() => getChartThemeColors());

  const appliedThemeRef = useRef<string | null>(null);
  useEffect(() => {
    if (!resolvedTheme) return;
    if (appliedThemeRef.current === null) {
      appliedThemeRef.current = resolvedTheme;
      return;
    }
    if (appliedThemeRef.current === resolvedTheme) return;
    appliedThemeRef.current = resolvedTheme;
    const timeoutId = setTimeout(() => {
      setThemeColors(getChartThemeColors());
    }, 0);
    return () => clearTimeout(timeoutId);
  }, [resolvedTheme]);

  const colorMap = useMemo(() => {
    if (!highContrast) return null;
    const usingHcKeys = hcKeys && hcKeys.length > 0;
    const keysForHc = usingHcKeys
      ? hcKeys
      : activeKeys && activeKeys.length > 0
        ? activeKeys
        : identifiers;
    if (keysForHc.length === 0) return null;
    return generateHighContrastColors(
      keysForHc,
      resolvedTheme || 'light',
      usingHcKeys ? hcVendorKeyFor : undefined,
    );
  }, [highContrast, hcKeys, hcVendorKeyFor, activeKeys, identifiers, resolvedTheme]);

  const vendorColorMap = useMemo(() => {
    if (!activeKeys || activeKeys.length === 0) return null;
    const theme = isDarkTheme(resolvedTheme) ? 'dark' : 'light';
    return generateVendorColors(activeKeys, theme);
  }, [activeKeys, resolvedTheme]);

  // Mute every non-featured series in the color maps themselves, so line, point, label and legend
  // all read from the same rule. The featured series keeps its vendor color.
  const muteMap = useCallback(
    (map: Record<string, string> | null): Record<string, string> | null => {
      if (!map || !curatorActive) return map;
      const muted = mutedSeriesColor();
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(map)) {
        next[key] = key !== curated.featured && isSeriesMuted(key) ? muted : value;
      }
      return next;
    },
    [curatorActive, curated.featured],
  );
  const mutedColorMap = useMemo(() => muteMap(colorMap), [muteMap, colorMap]);
  const mutedVendorColorMap = useMemo(() => muteMap(vendorColorMap), [muteMap, vendorColorMap]);

  const resolveColor = useCallback(
    (identifier: string, hardwareKey?: string): string => {
      if (mutedColorMap && identifier in mutedColorMap) {
        return mutedColorMap[identifier];
      }

      const lookupKey = hardwareKey || identifier;
      if (curatorActive && lookupKey !== curated.featured && isSeriesMuted(lookupKey)) {
        return mutedSeriesColor();
      }
      if (mutedVendorColorMap && lookupKey in mutedVendorColorMap) {
        return mutedVendorColorMap[lookupKey];
      }

      return mutedVendorColorMap ? 'var(--muted-foreground)' : 'var(--foreground)';
    },
    [mutedColorMap, mutedVendorColorMap, curatorActive, curated.featured],
  );

  const getCssColor = useCallback(
    (color: string): string => {
      if (color.startsWith('oklch(') || color.startsWith('hsl(') || color.startsWith('#')) {
        return color;
      }
      return themeColors.rootStyles.getPropertyValue(color).trim() || color;
    },
    [themeColors],
  );

  return {
    themeColors,
    colorMap: mutedColorMap,
    vendorColorMap: mutedVendorColorMap,
    resolveColor,
    getCssColor,
  };
}
