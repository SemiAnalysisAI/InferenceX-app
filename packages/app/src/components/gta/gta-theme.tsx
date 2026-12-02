'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

import { ThemeHeaderToggles } from '@/components/effects/theme-header-toggles';
import { track } from '@/lib/analytics/analytics';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { useLocale } from '@/lib/i18n/use-locale';
import { GtaDecorations, GtaThemeBanner } from './gta-decorations';
import { mountGtaStreetScenes } from './gta-street-scenes';
import { GtaRadioWheel } from './gta-radio-wheel';
import { mountGtaRuntime, type GtaRuntime } from './gta-runtime';
import { GtaSiteHud } from './gta-site-hud';
import { onGtaEffect } from './gta-store';
import { STRINGS } from './gta-strings';
import GtaToggles from './gta-toggles';
import './gta-theme.css';

/** Paragraphs at the top of a page whose box the first-paint stylesheet reserves around them. */
const HELD_TEXT = [
  "[data-testid='inference-chart-display'] > section > [data-slot='card'] > div > div:has(> h2[data-slot='heading']) > p",
  "main:has([data-testid='agentx-faq-section']) > div > section:first-child p",
].join(', ');

/**
 * A paragraph in a reserved box that takes fewer lines in the theme's face would leave room in
 * the box, and the text after it (or the paragraph itself, where the box shares the room out)
 * would move when the faces come in: each keeps the height it has now, the room left under its
 * last line. Undone when the page's width changes and it is laid out anew, and when the theme
 * goes.
 */
function holdText(): () => void {
  const held = [...document.querySelectorAll<HTMLElement>(HELD_TEXT)];
  // A row of buttons beside the heading (the Share row) narrows in the theme's face, and the
  // column the paragraph shares with the heading would widen with it: the row keeps its width.
  const rows = held.flatMap((text) =>
    [...(text.parentElement?.children ?? [])].filter(
      (node): node is HTMLElement => node instanceof HTMLDivElement && node !== text,
    ),
  );
  // Every box is read before any is set, so one hold does not change the next.
  const heights = held.map((text) => text.getBoundingClientRect().height);
  const widths = rows.map((row) => row.getBoundingClientRect().width);
  for (const [index, text] of held.entries())
    if (heights[index] > 0) text.style.minHeight = `${heights[index].toFixed(2)}px`;
  for (const [index, row] of rows.entries())
    if (widths[index] > 0) row.style.minWidth = `${widths[index].toFixed(2)}px`;
  const width = window.innerWidth;
  const release = () => {
    window.removeEventListener('resize', resized);
    for (const text of held) text.style.removeProperty('min-height');
    for (const row of rows) row.style.removeProperty('min-width');
  };
  const resized = () => {
    if (window.innerWidth !== width) release();
  };
  if (held.length > 0) window.addEventListener('resize', resized);
  return release;
}

const FACES = ['400 1em ChaletComprime', '700 1em ChaletComprime', '700 1em Pricedown'];
let facesRelease: (() => void) | null = null;

/** Holds the page's text boxes and marks <html> data-gta-faces; once per theme visit. */
function markFaces(): boolean {
  const root = document.documentElement;
  if (root.dataset.gtaFaces) return false;
  if (!root.classList.contains('gta')) return false;
  facesRelease = holdText();
  root.dataset.gtaFaces = 'ready';
  return true;
}

// The faces are asked for as soon as this chunk runs, ahead of the components mounting, so a
// chart that draws its labels early measures them in the faces they are set in.
if (typeof document !== 'undefined' && document.fonts)
  void Promise.all(FACES.map((face) => document.fonts.load(face)))
    .then((faces) => {
      if (faces.every((list) => list.length > 0)) markFaces();
    })
    .catch(() => {});

// The phone is a separate chunk that loads the first time it is opened.
const GtaPhoneDialog = dynamic(() => import('./gta-phone'), { ssr: false });

/**
 * Entry of the GTA theme. It is reached only through the lazy theme map, so nothing here loads
 * until the theme is selected. Mounts the runtime (sounds, radio, cheats, chart blips), the
 * scene, the banner, the header toggles, the notification feed and, on demand, the phone.
 */
export default function GtaTheme() {
  const locale = useLocale();
  const pathname = usePathname();
  const strings = STRINGS[locale];
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  const [runtime, setRuntime] = useState<GtaRuntime | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  // The lane (district, feed, titles, lines) is drawn inside the banner's bottom bar.
  const [laneSlot, setLaneSlot] = useState<HTMLElement | null>(null);
  const embed = isEmbedPathname(pathname);
  // The banner is drawn at the top of the page's main column, in the room the first-paint
  // stylesheet keeps there (the loading screen), so it takes that room without moving the page.
  const [bandSlot, setBandSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (embed) return;
    const column = document.querySelector<HTMLElement>('body > div.grow');
    if (!column) return;
    const slot = document.createElement('div');
    slot.className = 'gta-band-slot';
    const mount = () => {
      column.prepend(slot);
      setBandSlot(slot);
    };
    // `?gta_hold=plate` on the address the visit starts at keeps the loading plate on screen
    // for 8 s before the banner takes its room, so the plate can be photographed.
    const hold = new URLSearchParams(window.location.search).get('gta_hold') === 'plate';
    const timer = hold ? window.setTimeout(mount, 8000) : undefined;
    if (!hold) mount();
    return () => {
      window.clearTimeout(timer);
      slot.remove();
      setBandSlot(null);
    };
  }, [embed]);

  useEffect(() => {
    if (!embed) return mountGtaStreetScenes(locale);
  }, [embed, locale, pathname]);

  useEffect(() => {
    if (embed) return;
    const mounted = mountGtaRuntime(() => stringsRef.current);
    setRuntime(mounted);
    return () => {
      setRuntime(null);
      mounted.dispose();
    };
  }, [embed]);

  // The banner and the header toggles are drawn once the faces are in (or after 3 s without
  // them), so their text is set in its final face from the first frame they show; until then
  // the loading plate and the toggles' reserved room hold their places.
  const [facesIn, setFacesIn] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setFacesIn(true), 3000);
    return () => window.clearTimeout(timer);
  }, []);

  // Once the theme's faces are in, <html> says so: until then the first-paint stylesheet sets the
  // chart tabs and the About heading small enough for the wider stand-in face to fit their boxes.
  useEffect(() => {
    const root = document.documentElement;
    let live = true;
    const mark = () => {
      if (!live) return;
      markFaces();
      if (root.dataset.gtaFaces) setFacesIn(true);
    };
    if (root.dataset.gtaFaces) setFacesIn(true);
    // Charts measure their labels again when a face finishes loading, in the same event. Marking
    // <html> from that event too, before the charts redraw, means they measure in the faces the
    // labels are set in, not in the first-paint face the stylesheet keeps until the mark.
    const loaded = (family: string, weight: string) =>
      [...document.fonts].some(
        (face) =>
          face.family.replaceAll(/["']/gu, '') === family &&
          face.weight === weight &&
          face.status === 'loaded',
      );
    const onLoaded = () => {
      if (
        loaded('ChaletComprime', '400') &&
        loaded('ChaletComprime', '700') &&
        loaded('Pricedown', '700')
      )
        mark();
    };
    document.fonts.addEventListener('loadingdone', onLoaded);
    Promise.all(FACES.map((face) => document.fonts.load(face)))
      .then((faces) => {
        if (faces.every((list) => list.length > 0)) mark();
      })
      .catch(() => {});
    return () => {
      live = false;
      document.fonts.removeEventListener('loadingdone', onLoaded);
      facesRelease?.();
      facesRelease = null;
      delete root.dataset.gtaFaces;
    };
  }, []);

  useEffect(() => {
    runtime?.route(pathname);
  }, [runtime, pathname]);

  useEffect(
    () =>
      onGtaEffect((effect) => {
        if (effect.type !== 'phone') return;
        setPhoneOpen(true);
        track('gta_phone_opened');
      }),
    [],
  );

  if (embed) return null;
  const home = pathname === '/' || pathname === '/zh' || pathname === '/zh/';

  return (
    <>
      <GtaDecorations />
      {facesIn ? (
        <ThemeHeaderToggles>
          <GtaToggles />
        </ThemeHeaderToggles>
      ) : null}
      {bandSlot && facesIn
        ? createPortal(
            <GtaThemeBanner
              strings={strings}
              runtime={runtime}
              compact={!home}
              laneRef={setLaneSlot}
            />,
            bandSlot,
          )
        : null}
      <GtaSiteHud strings={strings} slot={laneSlot} />
      <GtaRadioWheel strings={strings} runtime={runtime} />
      {phoneOpen && (
        <GtaPhoneDialog strings={strings} runtime={runtime} onClose={() => setPhoneOpen(false)} />
      )}
    </>
  );
}
