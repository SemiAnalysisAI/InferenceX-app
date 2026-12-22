'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { track } from '@/lib/analytics/analytics';
import type { GtaRuntime } from './gta-runtime';
import {
  STATIONS,
  getGtaState,
  prefersReducedMotion,
  setMusicEnabled,
  type GtaStation,
} from './gta-store';
import type { GtaStrings } from './gta-strings';

type Slot = GtaStation | 'off';

/** Clockwise from twelve o'clock: the five stations, then "radio off". */
const SLOTS: readonly Slot[] = [...STATIONS, 'off'];
const STEP = 360 / SLOTS.length;
/** How long Q is held before the wheel opens: a tap of the key does nothing. */
const KEY_HOLD_MS = 200;
/** How long the radio button is pressed before the wheel opens: a click still toggles the radio. */
const PRESS_HOLD_MS = 450;
const PLATE_MS = 3500;
/** The radio button in the header and, where the header has no room for it, the phone's. */
const TOGGLE = "[data-testid='gta-music-toggle'], [data-testid='gta-phone-open']";
/** The wheel stays shut while something else owns the keyboard or the screen. */
const BUSY = "[role='dialog'], dialog[open], .gta-game";

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select, [role='textbox']"))
  );
}

/**
 * The radio wheel of the games. Hold Q, or press and hold the radio button in the header (or
 * the phone button in the banner), and the stations stand in a circle over the page; point at
 * one (or use the arrow keys) and let go to tune to it. A finger that lets go where it pressed
 * leaves the wheel open, and a tap on a station tunes to it; so does the Down arrow on either
 * button, for anyone who would rather not hold a key, and then Enter tunes. Escape, or a tap
 * beside the wheel, closes it without changing the station. The station's name plate shows top centre
 * while the wheel is open and for a moment after tuning.
 *
 * Nothing is in the document while the wheel is closed, the name plate never takes the pointer,
 * and the radio only starts on the release of the key or the button, which is a gesture.
 */
export function GtaRadioWheel({
  strings,
  runtime,
}: {
  strings: GtaStrings;
  runtime: GtaRuntime | null;
}) {
  const [open, setOpen] = useState(false);
  const [byTap, setByTap] = useState(false);
  const [pick, setPick] = useState(0);
  const [plate, setPlate] = useState<{ slot: Slot; id: number } | null>(null);
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;

  useEffect(() => {
    let opened: 'key' | 'press' | 'tap' | null = null;
    let picked = 0;
    let touch = false;
    let moved = false;
    let holdTimer: number | undefined;
    let plateTimer: number | undefined;
    let swallowClick = false;
    let swallowTimer: number | undefined;
    let plateId = 0;

    const choose = (index: number) => {
      picked = (index + SLOTS.length) % SLOTS.length;
      setPick(picked);
    };
    const show = (via: 'key' | 'press' | 'tap') => {
      if (document.querySelector(BUSY)) return;
      const state = getGtaState();
      opened = via;
      moved = false;
      setByTap(via === 'tap' || (via === 'press' && touch));
      choose(state.music ? STATIONS.indexOf(state.station) : SLOTS.indexOf('off'));
      window.clearTimeout(plateTimer);
      setPlate(null);
      setOpen(true);
      track('gta_radio_wheel_opened', { via });
    };
    const hide = () => {
      window.clearTimeout(holdTimer);
      holdTimer = undefined;
      if (!opened) return;
      opened = null;
      setOpen(false);
    };
    const commit = () => {
      if (!opened) return;
      const slot = SLOTS[picked];
      hide();
      if (slot === 'off') setMusicEnabled(false);
      else {
        runtimeRef.current?.tune(slot);
        setMusicEnabled(true);
      }
      plateId += 1;
      const id = plateId;
      setPlate({ slot, id });
      window.clearTimeout(plateTimer);
      plateTimer = window.setTimeout(
        () => setPlate((current) => (current?.id === id ? null : current)),
        PLATE_MS,
      );
      track('gta_radio_wheel_tuned', { station: slot });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (opened) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          hide();
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault();
          choose(picked + 1);
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault();
          choose(picked - 1);
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          commit();
        }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      // Nothing to hold: Down on either button opens the wheel and it waits for Enter.
      if (
        event.key === 'ArrowDown' &&
        event.target instanceof Element &&
        event.target.closest(TOGGLE)
      ) {
        event.preventDefault();
        show('tap');
        return;
      }
      if (event.key.toLowerCase() !== 'q' || event.repeat) return;
      window.clearTimeout(holdTimer);
      holdTimer = window.setTimeout(() => show('key'), KEY_HOLD_MS);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'q') return;
      window.clearTimeout(holdTimer);
      holdTimer = undefined;
      if (opened === 'key') commit();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (opened || event.button !== 0) return;
      if (!(event.target instanceof Element) || !event.target.closest(TOGGLE)) return;
      touch = event.pointerType === 'touch';
      window.clearTimeout(holdTimer);
      holdTimer = window.setTimeout(() => {
        // The click that follows the long press must not toggle the radio as well.
        swallowClick = true;
        show('press');
      }, PRESS_HOLD_MS);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!opened) return;
      const dx = event.clientX - window.innerWidth / 2;
      const dy = event.clientY - window.innerHeight / 2;
      if (Math.hypot(dx, dy) < 28) return;
      const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
      const index = Math.round(angle / STEP) % SLOTS.length;
      if (index === picked) return;
      moved = true;
      choose(index);
    };
    const onPointerUp = (event: PointerEvent) => {
      window.clearTimeout(holdTimer);
      holdTimer = undefined;
      const slot =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('.gta-wheel-slot')
          : null;
      if (opened === 'press') {
        // A finger lifted where it pressed has not chosen yet: the wheel waits for a tap.
        if (touch && !moved) opened = 'tap';
        else commit();
        window.clearTimeout(swallowTimer);
        swallowTimer = window.setTimeout(() => {
          swallowClick = false;
        }, 400);
      } else if (opened && slot) {
        // With Q held, or after a long press by touch, a click on a station tunes to it at once.
        choose(SLOTS.indexOf(slot.dataset.station as Slot));
        commit();
      } else if (opened === 'tap') hide();
    };
    const onPointerCancel = () => {
      window.clearTimeout(holdTimer);
      holdTimer = undefined;
      if (opened === 'press' || opened === 'tap') hide();
    };
    const onClick = (event: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      if (!(event.target instanceof Element) || !event.target.closest(TOGGLE)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onContextMenu = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(TOGGLE)) return;
      if (opened || holdTimer !== undefined) event.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', hide);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerCancel, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(plateTimer);
      window.clearTimeout(swallowTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', hide);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, []);

  if (!open && !plate) return null;
  const t = strings.wheel;
  const named = (slot: Slot) =>
    slot === 'off' ? { name: t.off, genre: t.offSub } : strings.stations[slot];
  const current = named(open ? SLOTS[pick] : (plate?.slot ?? 'off'));

  return createPortal(
    <div className="gta-wheel-layer no-export" data-open={open ? 'true' : 'false'}>
      {open && (
        <div
          className="gta-wheel"
          data-testid="gta-radio-wheel"
          data-still={prefersReducedMotion() ? 'true' : undefined}
          role="radiogroup"
          aria-label={t.label}
        >
          <div className="gta-wheel-ring" aria-hidden="true" />
          {SLOTS.map((slot, index) => (
            <span
              key={slot}
              className="gta-wheel-slot"
              data-testid={`gta-wheel-${slot}`}
              data-station={slot}
              role="radio"
              aria-checked={index === pick}
              aria-label={named(slot).name}
              style={{ '--gta-wheel-turn': `${index * STEP}deg` } as React.CSSProperties}
            >
              <span className="gta-wheel-logo" aria-hidden="true" />
            </span>
          ))}
          <p className="gta-wheel-hint">{byTap ? t.tapHint : t.hint}</p>
        </div>
      )}
      <p
        className="gta-wheel-plate"
        data-testid="gta-radio-plate"
        role="status"
        key={open ? 'open' : plate?.id}
      >
        <span className="gta-wheel-plate-name">{current.name}</span>
        <span className="gta-wheel-plate-genre">{current.genre}</span>
      </p>
    </div>,
    document.body,
  );
}
