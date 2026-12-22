'use client';

import { useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';

import { isDarkTheme } from '@/lib/themes/themes';

import type { Trainium3Theme } from './palette';

const subscribeNoop = () => () => {};

/** `light` until hydrated, then the resolved theme; picks the palette column. */
export function useTrainium3Theme(): Trainium3Theme {
  const { resolvedTheme } = useTheme();
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  return hydrated && isDarkTheme(resolvedTheme) ? 'dark' : 'light';
}
