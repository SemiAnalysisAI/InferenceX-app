'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Music2, Volume2, VolumeX } from 'lucide-react';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';
import { enabled, isMuted, muteAll, setEnabled, type Channel } from './audio';
import { STRINGS } from './strings';

function toggle(channel: Channel) {
  const next = !enabled(channel);
  setEnabled(channel, next);
  track(`simpsons_${channel}_toggled`, { enabled: next });
}

export function HeaderAudio() {
  const [slots, setSlots] = useState<Element[]>([]);
  useLayoutEffect(() => {
    const header = document.querySelector('header');
    const controls = header?.querySelector('[data-theme-toggles].hidden')?.parentElement;
    if (!header || !controls) return;
    const seat = document.createElement('span');
    seat.className = 'sp-header-audio hidden sm:flex';
    seat.setAttribute('aria-hidden', 'true');
    controls.append(seat);
    // Keep these real buttons reachable after the stock content. Only the
    // visual seat is in the header; no duplicated or skipped focus targets.
    const desktop = document.createElement('span');
    desktop.className = 'sp-header-audio-controls no-export hidden items-center gap-2 sm:flex';
    document.body.append(desktop);
    // The launch dialog is nested in main; other stock dialogs use portals.
    // Collect real dialogs instead of invalidating the entire body for each
    // unrelated ring that D3 inserts on a pin.
    const dialogs = new Set<Element>();
    const selector = '[role="dialog"]:not([hidden],[data-state="closed"]),dialog[open]';
    const collect = (node: HTMLElement) => {
      if (node.matches(selector)) dialogs.add(node);
      if (node.firstElementChild) node.querySelectorAll(selector).forEach((el) => dialogs.add(el));
    };
    const syncDialogs = () => {
      for (const el of dialogs) if (!el.isConnected || !el.matches(selector)) dialogs.delete(el);
      desktop.toggleAttribute('data-sp-dialog', dialogs.size > 0);
    };
    collect(document.body);
    syncDialogs();
    const modal = new MutationObserver((records) => {
      let dirty = dialogs.size > 0;
      for (const r of records) {
        if (!(r.target instanceof HTMLElement)) continue;
        if (r.type === 'attributes') {
          if (r.target.matches(selector)) {
            dialogs.add(r.target);
            dirty = true;
          }
        } else {
          for (const n of r.addedNodes) {
            if (!(n instanceof HTMLElement)) continue;
            collect(n);
            dirty ||= dialogs.size > 0;
          }
        }
      }
      if (dirty) syncDialogs();
    });
    modal.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['role', 'hidden', 'open', 'data-state'],
    });
    const align = () => {
      const box = seat.getBoundingClientRect();
      desktop.style.left = `${box.x}px`;
      desktop.style.top = `${box.y}px`;
      desktop.style.height = `${box.height}px`;
    };
    align();
    const geometry = new ResizeObserver(align);
    geometry.observe(header);
    geometry.observe(controls);
    geometry.observe(seat);
    window.addEventListener('resize', align);
    const sync = () => {
      const mobile = header.querySelector('[data-theme-toggles]:not(.hidden)');
      const next = mobile ? [desktop, mobile] : [desktop];
      setSlots((now) =>
        now.length === next.length && now.every((el, i) => el === next[i]) ? now : next,
      );
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(header, { subtree: true, childList: true });
    return () => {
      modal.disconnect();
      observer.disconnect();
      geometry.disconnect();
      window.removeEventListener('resize', align);
      seat.remove();
      desktop.remove();
    };
  }, []);
  return slots.map((slot) => createPortal(<SimpsonsToggles />, slot));
}

export default function SimpsonsToggles() {
  const locale = useLocale(),
    t = STRINGS[locale];
  const [muted, setMuted] = useState(false);
  const [on, setOn] = useState({ music: true, sound: true });
  useEffect(() => {
    const sync = () => {
      setMuted(isMuted());
      setOn({ music: enabled('music'), sound: enabled('sound') });
    };
    sync();
    window.addEventListener('simpsons-music-toggle', sync);
    window.addEventListener('simpsons-sound-toggle', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('simpsons-music-toggle', sync);
      window.removeEventListener('simpsons-sound-toggle', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        data-simpsons-control=""
        className="simpsons-dial sp-master-mute"
        aria-pressed={muted}
        aria-label={locale === 'zh' ? '全部静音' : 'Mute all audio'}
        title={locale === 'zh' ? '全部静音' : 'Mute all audio'}
        onClick={() => muteAll(!isMuted())}
      >
        {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
      </button>
      {(['music', 'sound'] as const).map((channel) => {
        const label = channel === 'music' ? t.music : t.effects;
        const Icon = channel === 'music' ? Music2 : on.sound ? Volume2 : VolumeX;
        return (
          <button
            key={channel}
            data-simpsons-control=""
            type="button"
            disabled={muted}
            className="simpsons-dial"
            onClick={() => toggle(channel)}
            aria-pressed={on[channel]}
            title={label}
            aria-label={label}
          >
            <Icon size={17} />
          </button>
        );
      })}
    </>
  );
}
