'use client';

import {
  ThemeProvider as NextThemesProvider,
  useTheme,
  type ThemeProviderProps,
} from 'next-themes';
import * as React from 'react';

const RETIRED_THEMES = ['kart', 'doom', 'halo'];

function RetiredThemeMigration() {
  const { theme, setTheme } = useTheme();

  React.useEffect(() => {
    document.documentElement.classList.remove(...RETIRED_THEMES);
    if (theme && RETIRED_THEMES.includes(theme)) setTheme('dark');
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
