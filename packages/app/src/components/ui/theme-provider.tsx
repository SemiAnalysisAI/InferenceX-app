'use client';

import {
  ThemeProvider as NextThemesProvider,
  useTheme,
  type ThemeProviderProps,
} from 'next-themes';
import * as React from 'react';

import { isEmbedPathname } from '@/lib/embed/embed-route';
import { RETIRED_THEME_COLORS } from '@/lib/themes/themes';

const RETIRED_THEMES = Object.keys(RETIRED_THEME_COLORS);

function RetiredThemeMigration() {
  const { theme, setTheme } = useTheme();

  React.useEffect(() => {
    document.documentElement.classList.remove(...RETIRED_THEMES);
    // Another tab may still be running an older release.
    if (theme && RETIRED_THEMES.includes(theme) && !isEmbedPathname(window.location.pathname)) {
      setTheme(RETIRED_THEME_COLORS[theme]);
    }
  }, [theme, setTheme]);

  return null;
}

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider {...props}>
      <RetiredThemeMigration />
      {children}
    </NextThemesProvider>
  );
}
