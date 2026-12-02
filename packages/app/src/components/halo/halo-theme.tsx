'use client';

import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { HaloDecorations, HaloThemeBanner } from './halo-decorations';
import { HaloMusic } from './halo-music';
import { HaloInterfaceSound } from './halo-sound';
import { HaloCharts } from './halo-charts';
import { HaloLost } from './halo-lost';
import { armHaloFace } from './halo-face';
import './halo-theme.css';

/** What the page column holds, read from its structure: a chart surface (dashboard tab strip
 *  or uBenchX control panel), a vista page (home or compare hero), a Chinese page. */
const routeKeys: [string, string][] = [
  [
    'chart',
    ":scope > main > div > div > [data-slot='dashboard-navigation'], :scope > .contents > main > div > div > [data-slot='dashboard-navigation'], :scope > main > div > div > section > * > div > div > [data-slot='control-panel'], :scope > .contents > main > div > div > section > * > div > div > [data-slot='control-panel']",
  ],
  [
    'vista',
    ":scope > main > div > [data-analytics-placement='landing_hero'], :scope > main > div > [data-testid='compare-agentx-primary'], :scope > .contents > main > div > [data-analytics-placement='landing_hero'], :scope > .contents > main > div > [data-testid='compare-agentx-primary']",
  ],
  ['zh', ':scope > .contents:lang(zh)'],
];
/** Writes the answer on the root as data-halo-route. The first-paint rules in globals.css read
 *  the page's canonical link until this is present and the attribute afterwards, so no rule
 *  has to look into the page; the answer is refreshed in the same turn as any change to the
 *  page, before the next frame. */
function markRoute(column: HTMLElement) {
  const value = routeKeys
    .filter(([, selector]) => column.querySelector(selector))
    .map(([key]) => key)
    .join(' ');
  const root = document.documentElement;
  if (root.dataset.haloRoute !== value) root.dataset.haloRoute = value;
}

/** Docks the banner as the first child of the page column, exactly where the pre-mount plate
 *  was painted, so swapping the plate for the banner moves neither the column nor its content. */
function HaloBannerDock() {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const column = document.querySelector<HTMLElement>('body > div.grow');
    if (!column) return;
    const host = document.createElement('div');
    host.className = 'halo-banner-dock';
    column.prepend(host);
    setDock(host);
    markRoute(column);
    const pages = new MutationObserver(() => markRoute(column));
    pages.observe(column, { childList: true, subtree: true });
    return () => {
      pages.disconnect();
      delete document.documentElement.dataset.haloRoute;
      host.remove();
      setDock(null);
    };
  }, []);
  return dock ? createPortal(<HaloThemeBanner />, dock) : null;
}

/** Marks the root once the theme's face is in (see halo-face.ts). */
function HaloFace() {
  useLayoutEffect(() => armHaloFace(), []);
  return null;
}

export default function HaloTheme() {
  return (
    <>
      <HaloFace />
      <HaloDecorations />
      <HaloBannerDock />
      <HaloMusic />
      <HaloInterfaceSound />
      <HaloCharts />
      <HaloLost />
    </>
  );
}
