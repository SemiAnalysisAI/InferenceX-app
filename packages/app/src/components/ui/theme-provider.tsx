'use client';

import { usePathname } from 'next/navigation';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';

import { isEmbedPathname } from '@/lib/embed/embed-route';
import { APP_THEMES, RETIRED_THEME_COLORS } from '@/lib/themes/themes';

// A saved class applied during hydration must be removed when EmbedFrame sets its own palette.
const EMBED_THEME_CLASSES = [...APP_THEMES, 'system', ...Object.keys(RETIRED_THEME_COLORS)];

export function ThemeProvider({ children }: { children: ReactNode }) {
  const embed = isEmbedPathname(usePathname());
  // forcedTheme fixes the DOM, but useTheme().resolvedTheme still reads storage.
  // Isolate the site from the legacy key and reset that state when leaving an embed.
  const storageKey = embed ? 'theme' : 'inferencex-site-light';
  return (
    <NextThemesProvider
      key={storageKey}
      attribute="class"
      defaultTheme="light"
      forcedTheme={embed ? undefined : 'light'}
      storageKey={storageKey}
      themes={embed ? EMBED_THEME_CLASSES : APP_THEMES}
      enableSystem={false}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
