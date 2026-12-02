'use client';

import {
  minecraftAudioActivated,
  onMinecraftActivation,
  untilMinecraftExit,
} from './minecraft-activation';
import { markViewportArt } from './minecraft-art-paint';
import { watchFlightLabels } from './minecraft-flight-labels';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const DECORATIONS = [
  {
    anchor: 'piglin',
    src: '/decorative/minecraft/zombified-piglin.png',
    alt: 'Zombified Piglin',
    style: {
      left: '0.5rem',
      width: 'min(110px, 9vw)',
      transform: 'scaleX(-1) rotate(-6deg)',
    },
  },
  {
    src: '/decorative/minecraft/diamond-pickaxe.png',
    alt: 'Diamond pickaxe',
    style: {
      top: '5rem',
      right: '0.5rem',
      width: 'min(110px, 9vw)',
      transform: 'rotate(35deg)',
    },
  },
  {
    src: '/decorative/minecraft/grass-block.png',
    alt: 'Grass block',
    style: {
      bottom: '4rem',
      left: '0.5rem',
      width: 'min(110px, 9vw)',
      transform: 'rotate(-4deg)',
    },
  },
  {
    src: '/decorative/minecraft/tnt.png',
    alt: 'TNT',
    style: {
      bottom: '4rem',
      left: '20%',
      width: 'min(95px, 8vw)',
      transform: 'rotate(6deg)',
    },
  },
  {
    src: '/decorative/minecraft/diamond.png',
    alt: 'Diamond',
    style: {
      bottom: '4rem',
      right: '0.5rem',
      width: 'min(95px, 8vw)',
      transform: 'rotate(-6deg)',
    },
  },
] as const;

interface DragonPass {
  share: number;
  model?: string;
  peak?: string;
  unit?: string;
  zh?: boolean;
  isCurrent?: () => boolean;
  captionRetired?: boolean;
}

function entryOverNotice(height: number, phone: boolean) {
  const notice =
    phone &&
    Object.hasOwn(document.documentElement.dataset, 'unofficialDomain') &&
    document
      .querySelector('[data-testid="unofficial-domain-notice"] > [role="note"]')
      ?.getBoundingClientRect();
  if (!notice || notice.height === 0 || notice.bottom <= 0 || notice.top >= innerHeight) {
    return undefined;
  }

  const header = document.querySelector('header.vt-site-header')?.getBoundingClientRect();
  // The dragon crosses the panel in front, but its upswing must stay
  // outside the fixed header. Notice content and controls retain foreground.
  const rise = Math.ceil(innerHeight * 0.02 + height * 0.025);
  return Math.ceil(Math.max(notice.top, (header?.bottom ?? 0) + rise + 4));
}

const flightLabels =
  'main h1, [data-testid="chart-section-tabs"], [data-testid="mobile-chart-select"]';
const deploymentNote = '[data-testid="unofficial-domain-notice"] > [role="note"]';

function flightAltitude(
  preferred: number,
  height: number,
  obstacles: { el: HTMLElement; rect: DOMRect }[],
  entry: boolean,
  laneFloor?: number,
) {
  // Reserve the full entry upswing, growth and downswing without changing the
  // keyframes. Only choose a different lane if the original one is occupied.
  const rise = entry ? Math.ceil(innerHeight * 0.02 + height * 0.025) : 0;
  const extent = Math.ceil(entry ? height * 1.025 + innerHeight * 0.03 : height);
  const crossing = (y: number) =>
    obstacles.filter(({ rect: r }) => y + extent + 4 > r.top && y - rise < r.bottom + 4);
  const preferredCrossing = crossing(preferred);
  if (preferredCrossing.length === 0) return { altitude: preferred, foreground: [] };

  const min = Math.max(rise, laneFloor ?? 0);
  const max = innerHeight - extent;
  const positions = obstacles.flatMap(({ rect: r }) => [
    Math.floor(r.top - extent - 4),
    Math.ceil(r.bottom + rise + 4),
  ]);
  const altitude = [min, max, ...positions]
    .filter((y) => y >= min && y <= max && crossing(y).length === 0)
    .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0];
  return altitude === undefined
    ? { altitude: preferred, foreground: preferredCrossing.map(({ el }) => el) }
    : { altitude, foreground: [] };
}

export function MinecraftDecorations() {
  const [active, setActive] = useState(false);
  const [dragonNonce, setDragonNonce] = useState(0);
  const [entryDone, setEntryDone] = useState(0);
  const [pass, setPass] = useState<(DragonPass & { nonce: number; top: number }) | null>(null);
  const entrySprite = useRef<HTMLImageElement>(null);
  const passingSprite = useRef<HTMLImageElement>(null);
  const entryArt = useCallback((image: HTMLImageElement | null) => {
    entrySprite.current = image;
    if (!image) return;
    const stop = markViewportArt(image, 'entrance-dragon');
    return () => {
      stop();
      entrySprite.current = null;
    };
  }, []);

  useEffect(() => {
    if (!active || (!pass && dragonNonce <= entryDone)) return;
    const phone = window.matchMedia('(width < 640px)');
    let labels = [...document.querySelectorAll<HTMLElement>(flightLabels)];
    let routeFrame = 0;
    let foreground = new Set<HTMLElement>();
    let entryNotice: HTMLElement | null = null;
    const route = () => {
      routeFrame = 0;
      const obstacles = labels
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect: r }) => r.height && r.bottom > 0 && r.top < innerHeight);
      const nextForeground = new Set<HTMLElement>();
      const note = document.querySelector<HTMLElement>(deploymentNote);
      // The desktop lane may pass through the notice's rectangle. Keep the
      // stock text and link in front without changing its layout or the flight.
      if (!phone.matches && note?.getClientRects().length) nextForeground.add(note);
      const entry = entrySprite.current;
      const nextEntryNotice = phone.matches && entry && dragonNonce > entryDone ? note : null;
      if (entry && dragonNonce > entryDone) {
        const height = entry.offsetWidth * (408 / 400);
        const overNotice = entryOverNotice(height, phone.matches);
        const preferred = overNotice ?? innerHeight * 0.15;
        const lane = flightAltitude(preferred, height, obstacles, true, overNotice);
        lane.foreground.forEach((el) => nextForeground.add(el));
        const { altitude } = lane;
        const top = overNotice === undefined && altitude === preferred ? '' : `${altitude}px`;
        if (entry.style.top !== top) entry.style.top = top;
      }
      const passing = passingSprite.current;
      if (passing && pass) {
        const preferred = (innerHeight * pass.top) / 100;
        const lane = flightAltitude(preferred, passing.offsetWidth * (408 / 400), obstacles, false);
        lane.foreground.forEach((el) => nextForeground.add(el));
        const { altitude } = lane;
        const top = altitude === preferred ? `${pass.top}%` : `${altitude}px`;
        if (passing.style.top !== top) passing.style.top = top;
      }
      // Scope the paint-order change to the notice itself. An ancestor :has()
      // would watch unrelated chart nodes inserted during native point clicks.
      if (entryNotice !== nextEntryNotice) {
        if (entryNotice) delete entryNotice.dataset.mcNoticeEntry;
        if (nextEntryNotice) nextEntryNotice.dataset.mcNoticeEntry = '';
        entryNotice = nextEntryNotice;
      }
      // On a fresh phone the notice and dialog can leave less than a sprite's
      // height before the heading. Fly behind the stock labels in that case,
      // without cropping the dragon or moving/restyling the label text.
      for (const el of foreground) {
        if (!nextForeground.has(el)) delete el.dataset.mcFlightForeground;
      }
      for (const el of nextForeground) {
        if (!foreground.has(el)) el.dataset.mcFlightForeground = '';
      }
      foreground = nextForeground;
    };
    const scheduleRoute = () => {
      if (!routeFrame) routeFrame = requestAnimationFrame(route);
    };
    const observer = new ResizeObserver(scheduleRoute);
    const watch = () => {
      labels = [...document.querySelectorAll<HTMLElement>(flightLabels)];
      observer.disconnect();
      for (const el of [
        ...labels,
        document.querySelector('main'),
        document.querySelector('[data-testid="unofficial-domain-notice"]'),
        document.querySelector('[data-testid="launch-modal"]'),
      ]) {
        if (el) observer.observe(el);
      }
      scheduleRoute();
    };
    const layout = new MutationObserver((records) => {
      if (
        records.some(({ addedNodes, removedNodes }) =>
          [...addedNodes, ...removedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches(
                `${flightLabels}, [data-testid="unofficial-domain-notice"], [data-testid="launch-modal"]`,
              ) ||
                node.querySelector(
                  `${flightLabels}, [data-testid="unofficial-domain-notice"], [data-testid="launch-modal"]`,
                )),
          ),
        )
      )
        watch();
    });
    layout.observe(document.body, { childList: true, subtree: true });
    watch();
    cancelAnimationFrame(routeFrame);
    route();
    window.addEventListener('scroll', scheduleRoute, { passive: true });
    window.addEventListener('resize', scheduleRoute);
    // The CSS flight does not need a frame callback on desktop. Only the
    // moving phone sprites need per-frame geometry to yield to stock labels.
    let stopLabelWatch: (() => void) | undefined;
    const syncLabelWatch = () => {
      if (phone.matches) {
        stopLabelWatch ??= watchFlightLabels(() => [entrySprite.current, passingSprite.current]);
      } else {
        stopLabelWatch?.();
        stopLabelWatch = undefined;
        if (entrySprite.current) delete entrySprite.current.dataset.mcYieldLabels;
        if (passingSprite.current) delete passingSprite.current.dataset.mcYieldLabels;
      }
    };
    phone.addEventListener('change', syncLabelWatch);
    syncLabelWatch();

    let readingTimer = 0;
    const isCurrent = pass?.model && !pass.captionRetired ? pass.isCurrent : undefined;
    if (pass && isCurrent) {
      const checkReading = () => {
        if (isCurrent()) {
          readingTimer = window.setTimeout(checkReading, 80);
        } else {
          setPass((current) =>
            current?.nonce === pass.nonce ? { ...current, captionRetired: true } : current,
          );
        }
      };
      checkReading();
    }
    return () => {
      observer.disconnect();
      layout.disconnect();
      window.removeEventListener('scroll', scheduleRoute);
      window.removeEventListener('resize', scheduleRoute);
      cancelAnimationFrame(routeFrame);
      phone.removeEventListener('change', syncLabelWatch);
      stopLabelWatch?.();
      window.clearTimeout(readingTimer);
      if (entryNotice) delete entryNotice.dataset.mcNoticeEntry;
      for (const el of foreground) delete el.dataset.mcFlightForeground;
    };
  }, [active, dragonNonce, entryDone, pass]);

  useEffect(() => {
    if (!active) return;
    const onPass = (e: Event) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const detail = (e as CustomEvent<DragonPass>).detail;
      const share = Math.max(0, Math.min(1, detail?.share ?? 0.5));
      const modelBox = detail?.model
        ? document.querySelector('[data-testid="model-selector"]')?.getBoundingClientRect()
        : undefined;
      let top = 8 + (1 - share) * 52;
      if (modelBox && modelBox.top >= 64 && modelBox.bottom <= window.innerHeight) {
        const halfDragon = Math.min(180, Math.max(80, window.innerWidth * 0.13));
        const y = modelBox.top + modelBox.height / 2 - halfDragon + (0.5 - share) * 64;
        top = Math.max(12, Math.min(68, (100 * y) / window.innerHeight));
      }
      setPass((p) => ({ ...detail, share, nonce: (p?.nonce ?? 0) + 1, top }));
    };
    window.addEventListener('minecraft-dragon-pass', onPass);
    return () => window.removeEventListener('minecraft-dragon-pass', onPass);
  }, [active]);
  const [footer, setFooter] = useState<Element | null>(null);

  // The art credit sits in the stock footer, in the page flow, so no card can cover it.
  useEffect(() => {
    if (!active) return;
    const find = () => setFooter(document.querySelector('footer[data-testid="footer"]'));
    find();
    const timer = window.setInterval(find, 1500);
    return () => window.clearInterval(timer);
  }, [active]);

  useEffect(() => {
    let wasMinecraft = document.documentElement.classList.contains('minecraft');
    setActive(wasMinecraft);
    if (wasMinecraft) setDragonNonce((n) => n + 1);

    const check = () => {
      const isMinecraft = document.documentElement.classList.contains('minecraft');
      setActive(isMinecraft);
      if (isMinecraft && !wasMinecraft) setDragonNonce((n) => n + 1);
      wasMinecraft = isMinecraft;
    };

    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!active || dragonNonce === 0) return;
    if (localStorage.getItem('minecraft-sound') === 'false') return;
    // No sound before a user gesture.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let audio: HTMLAudioElement | undefined;
    let timeout: number | undefined;
    const roar = () => {
      if (timeout !== undefined) return;
      timeout = window.setTimeout(() => {
        if (!minecraftAudioActivated() || localStorage.getItem('minecraft-sound') === 'false')
          return;
        audio = new Audio('/decorative/minecraft/ender-dragon.mp3');
        audio.volume = 0.25;
        audio.play().catch(() => {});
      }, 4200);
    };
    const stopActivation = onMinecraftActivation(roar);
    return untilMinecraftExit(() => {
      window.clearTimeout(timeout);
      stopActivation();
      audio?.pause();
      audio?.removeAttribute('src');
    });
  }, [active, dragonNonce]);

  if (!active) return null;

  return (
    <>
      <div
        aria-hidden="true"
        data-mc-props=""
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      >
        {DECORATIONS.map((d) => (
          <img
            key={d.src}
            src={d.src}
            alt={d.alt}
            data-mc-prop={'anchor' in d ? d.anchor : undefined}
            className="absolute opacity-70 [image-rendering:pixelated] drop-shadow-[0_0_14px_rgba(0,0,0,0.45)]"
            style={d.style}
          />
        ))}
      </div>

      {createPortal(
        <>
          {dragonNonce > entryDone && (
            <div aria-hidden="true" data-mc-flyover="" className="mc-page-flight no-export">
              <img
                ref={entryArt}
                key={dragonNonce}
                src="/decorative/minecraft/ender-dragon.gif"
                alt=""
                className="absolute top-[15%] [image-rendering:pixelated] drop-shadow-[0_0_24px_rgba(160,80,200,0.55)] mc-dragon-flyacross"
                style={{ width: 'clamp(150px, 22vw, 280px)' }}
                onAnimationEnd={() => setEntryDone(dragonNonce)}
              />
            </div>
          )}
          {pass && (
            <div
              key={pass.nonce}
              aria-hidden="true"
              data-mc-dragon-pass=""
              className="mc-page-flight no-export"
            >
              {pass.model && <i className="mc-page-wing-shadow" style={{ top: `${pass.top}%` }} />}
              <img
                ref={passingSprite}
                src="/decorative/minecraft/ender-dragon.gif"
                alt=""
                className="absolute [image-rendering:pixelated] drop-shadow-[0_0_18px_rgba(176,77,255,0.7)] mc-dragon-pass"
                style={{
                  top: `${pass.top}%`,
                  width: 'clamp(160px, 26vw, 360px)',
                }}
                onAnimationEnd={() => setPass(null)}
              />
              {pass.model && !pass.captionRetired && (
                <div className="mc-page-dragon-roar">
                  <b>{pass.zh ? '末影龙咆哮' : 'Ender Dragon roars'}</b>
                  <span>{pass.model}</span>
                  {pass.peak && (
                    <small>
                      {pass.zh ? '最高测量值' : 'Highest measured'}: {pass.peak} {pass.unit}
                    </small>
                  )}
                </div>
              )}
            </div>
          )}
        </>,
        document.body,
      )}

      {footer?.isConnected &&
        createPortal(
          <p
            data-mc-credit=""
            className="container mx-auto px-4 pb-4 text-xs text-muted-foreground lg:px-8"
          >
            art:{' '}
            <a
              href="https://minecraft.wiki/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              minecraft.wiki
            </a>
            {' · '}
            <a
              href="https://creativecommons.org/licenses/by-nc-sa/3.0/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              CC BY-NC-SA 3.0
            </a>
          </p>,
          footer,
        )}
    </>
  );
}
