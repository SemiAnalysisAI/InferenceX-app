'use client';

import { lazy } from 'react';
import { useEasterEggTheme } from '@/lib/themes/use-easter-egg-theme';
import { OptionalThemeBoundary } from './optional-theme-boundary';

const themes = {
  minecraft: lazy(() => import('../minecraft/minecraft-theme')),
  csgo: lazy(() => import('../csgo/csgo-theme')),
  gta: lazy(() => import('../gta/gta-theme')),
  doom: lazy(() => import('../doom/doom-theme')),
  halo: lazy(() => import('../halo/halo-theme')),
  'orange-chicken': lazy(() => import('../orange-chicken/orange-chicken-theme')),
  excalidraw: lazy(() => import('../excalidraw/excalidraw-theme')),
  lego: lazy(() => import('../lego/lego-theme')),
  ghibli: lazy(() => import('../ghibli/ghibli-theme')),
  simpsons: lazy(() => import('../simpsons/simpsons-theme')),
  'south-park': lazy(() => import('../south-park/south-park-theme')),
};

export function EasterEggThemeLazy() {
  const theme = useEasterEggTheme();
  if (!theme) return null;
  const Theme = themes[theme];
  return (
    <OptionalThemeBoundary key={theme}>
      <Theme />
    </OptionalThemeBoundary>
  );
}
