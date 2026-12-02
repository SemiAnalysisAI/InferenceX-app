'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { track } from '@/lib/analytics/analytics';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { useLocale } from '@/lib/i18n/use-locale';
import { GhibliAudio } from './ghibli-audio';
import { GhibliBanner } from './ghibli-banner';
import { mountGhibliCharts } from './ghibli-charts';
import {
  prefersReducedMotion,
  useGhibliFilm,
  useGhibliLantern,
  writeGhibliFilm,
  type GhibliFilm,
} from './ghibli-prefs';
import { GhibliStage } from './ghibli-stage';
import { STRINGS } from './ghibli-strings';
import GhibliToggles from './ghibli-toggles';
import './ghibli-theme.css';

// The game, its canvas painter, audio and CSS load only when the player opens it.
const GhibliBoiler = dynamic(() => import('./ghibli-boiler'), { ssr: false });

/** Watercolour sky, clouds and meadow behind the page. Clouds drift with scroll for parallax. */
function GhibliSky() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sky = ref.current;
    if (!sky || prefersReducedMotion()) return;
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      sky.style.setProperty('--ghibli-scroll', String(Math.round(window.scrollY)));
    };
    const onScroll = () => {
      if (frame === undefined) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame !== undefined) cancelAnimationFrame(frame);
      sky.style.removeProperty('--ghibli-scroll');
    };
  }, []);

  return (
    <div ref={ref} className="ghibli-sky no-export" aria-hidden="true">
      <div className="ghibli-sun" />
      <div className="ghibli-clouds ghibli-clouds-far" />
      <div className="ghibli-clouds ghibli-clouds-near" />
      <div className="ghibli-hills ghibli-hills-far" />
      <div className="ghibli-hills ghibli-hills-near" />
      <div className="ghibli-grass" />
      <div className="ghibli-paper" />
    </div>
  );
}

export default function GhibliTheme() {
  const locale = useLocale();
  const film = useGhibliFilm();
  const layerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<GhibliStage | null>(null);
  const filmRef = useRef(film);
  filmRef.current = film;
  const strings = STRINGS[locale];
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  const audioRef = useRef<GhibliAudio | null>(null);
  const launchRef = useRef<HTMLButtonElement>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const pathname = usePathname();
  const chartRoute = /^\/(?:zh\/)?infx\/inference(?:\/|$)/.test(pathname ?? '');
  const [bannerHost, setBannerHost] = useState<HTMLElement | null | undefined>(undefined);
  const [menuSlot, setMenuSlot] = useState<Element | null>(null);
  useEffect(() => {
    const header = document.querySelector('header[data-testid="header"]');
    if (!header) return;
    const sync = () =>
      setMenuSlot(header.querySelector('[data-testid="mobile-menu"] [data-theme-toggles]'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(header, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const narrow = matchMedia('(max-width: 639px)');
    const anchor = document.createElement('div');
    anchor.className = 'ghibli-banner-stop';
    const choose = () => {
      const footer = document.querySelector('body > footer');
      if (chartRoute && narrow.matches && footer) {
        footer.before(anchor);
        setBannerHost(anchor);
      } else {
        anchor.remove();
        setBannerHost(null);
      }
    };
    choose();
    narrow.addEventListener('change', choose);
    return () => {
      narrow.removeEventListener('change', choose);
      anchor.remove();
    };
  }, [chartRoute]);
  // Any route change, browser Back included, closes the game: it unmounts, which stops its
  // loop, releases its audio and lets the dialog restore scroll and focus.
  useEffect(() => {
    setGameOpen(false);
  }, [pathname]);
  useEffect(() => {
    const close = () => setGameOpen(false);
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, []);
  const lantern = useGhibliLantern();
  const [header, setHeader] = useState<HTMLElement | null>(null);
  useEffect(
    () => setHeader(document.querySelector<HTMLElement>('header[data-testid="header"]')),
    [],
  );

  useEffect(() => {
    const root = document.documentElement;
    if (lantern) root.dataset.ghibliLantern = 'true';
    else delete root.dataset.ghibliLantern;
    return () => {
      delete root.dataset.ghibliLantern;
    };
  }, [lantern]);

  useEffect(() => {
    const layer = layerRef.current;
    const root = document.documentElement;
    if (!layer || Object.hasOwn(root.dataset, 'inferencexEmbed')) return;
    if (isEmbedPathname(window.location.pathname)) return;
    let mounted = true;
    void document.fonts.load('600 48px GhibliDisplay', 'Inference').then((faces) => {
      if (mounted && faces.length > 0) root.dataset.ghibliLettering = 'ready';
    });
    const audio = new GhibliAudio();
    audioRef.current = audio;
    const stage = new GhibliStage(layer, {
      strings: stringsRef.current,
      film: filmRef.current,
      audio,
      reduced: prefersReducedMotion(),
    });
    stageRef.current = stage;
    const unmountCharts = mountGhibliCharts();
    return () => {
      unmountCharts();
      mounted = false;
      delete root.dataset.ghibliLettering;
      stage.destroy();
      audio.dispose();
      audioRef.current = null;
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.setStrings(strings);
  }, [strings]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.ghibliFilm = film;
    stageRef.current?.setFilm(film);
    return () => {
      delete root.dataset.ghibliFilm;
    };
  }, [film]);

  const chooseFilm = (next: GhibliFilm) => {
    writeGhibliFilm(next);
    stageRef.current?.greet(next);
  };
  const banner = (
    <GhibliBanner
      film={film}
      onFilm={chooseFilm}
      launchRef={launchRef}
      onPlay={() => {
        setGameOpen(true);
        track('ghibli_boiler_opened');
      }}
    />
  );

  return (
    <>
      {menuSlot && createPortal(<GhibliToggles />, menuSlot)}
      {header &&
        createPortal(
          <div className="ghibli-horizon-controls no-export">
            <GhibliToggles />
          </div>,
          header,
        )}
      <GhibliSky />
      {header &&
        createPortal(
          <div className="ghibli-sky-controls no-export">
            <GhibliToggles variant="chart" />
          </div>,
          header,
        )}
      <div ref={layerRef} className="ghibli-scene no-export" />
      {bannerHost
        ? createPortal(banner, bannerHost)
        : !chartRoute || bannerHost === null
          ? banner
          : null}
      {gameOpen && (
        <GhibliBoiler
          open
          onOpenChange={setGameOpen}
          audio={audioRef.current}
          returnFocus={() => launchRef.current?.focus({ preventScroll: true })}
        />
      )}
    </>
  );
}
