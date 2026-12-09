'use client';

import { useEffect } from 'react';
import { HALO_CHANGE, haloRead } from './halo-state';

export const HALO_MUSIC_KEY = 'halo-music';
export const HALO_MUSIC_PREF = 'halo-music-enabled';
export const HALO_EFFECTS_PREF = 'halo-effects-enabled';
export const HALO_GAME_PREF = 'halo-game-audio';
export const HALO_MIX_PREF = 'halo-soundtrack-mix';
export const HALO_DUCK = 'halo-duck';
const HALO_SCORE = 'halo-scene-score';
export const HALO_MUSIC_SRC = '/decorative/halo/halo-theme.mp3';
const relayMix = '/decorative/halo/halo-title-loop.ogg';
const positionKey = 'halo-music-current-time';
let activatedThisPage = false;

export const cueHaloScore = (cue: 'opening' | 'finish') =>
  window.dispatchEvent(new CustomEvent(HALO_SCORE, { detail: cue }));

// The theme control is already focused when it lazily mounts Halo. On a direct load,
// only a trusted input observed by Halo should unlock playback.
export const haloGesture = () =>
  activatedThisPage ||
  (navigator.userActivation?.hasBeenActive === true &&
    Boolean(document.activeElement?.closest('[data-testid="theme-toggle"]')));
export const haloMasterEnabled = () => haloRead(HALO_MUSIC_KEY, 'true') !== 'false';
export const haloEffectsEnabled = () =>
  haloMasterEnabled() && haloRead(HALO_EFFECTS_PREF, 'true') !== 'false';
export const haloGameEnabled = () =>
  haloMasterEnabled() && haloRead(HALO_GAME_PREF, 'true') !== 'false';

export function haloMusicEnabled(): boolean {
  return haloMasterEnabled() && haloRead(HALO_MUSIC_PREF, 'true') !== 'false';
}

export function HaloMusic() {
  useEffect(() => {
    const audio = new Audio();
    const score = new Audio();
    audio.loop = true;
    audio.volume = 0.35;
    audio.preload = 'none';
    let ducked = false;
    let activated = haloGesture();
    if (activated) activatedThisPage = true;
    let restored = false;
    let lastSave = 0;
    let sceneActive = false;
    /** The latest scene cue: a rejected play() from an older cue must not stop the newer one. */
    let scoreTake = 0;
    const level = () => {
      audio.volume = sceneActive ? 0.05 : ducked ? 0.12 : 0.35;
    };
    function restore() {
      try {
        const offset = Number(sessionStorage.getItem(positionKey));
        if (
          Number.isFinite(offset) &&
          offset > 0 &&
          Number.isFinite(audio.duration) &&
          audio.duration > 0
        ) {
          audio.currentTime = offset % audio.duration;
        }
      } catch {}
      restored = true;
    }
    function save() {
      if (!restored || !Number.isFinite(audio.currentTime) || !audio.src.endsWith(HALO_MUSIC_SRC))
        return;
      try {
        sessionStorage.setItem(positionKey, String(audio.currentTime));
      } catch {}
    }
    function onTimeUpdate() {
      const now = performance.now();
      if (now - lastSave >= 2_000) {
        lastSave = now;
        save();
      }
    }

    // A touch that turns into a scroll fires pointerdown then pointercancel, never pointerup or
    // click, and is not user activation; only a finished tap, click or key press unlocks sound.
    const gestures = ['pointerup', 'keydown', 'click'] as const;
    const removeGesture = () =>
      gestures.forEach((event) => window.removeEventListener(event, onGesture, true));
    function onGesture(event: Event) {
      if (!event.isTrusted || navigator.userActivation?.isActive === false) return;
      activatedThisPage = true;
      activated = true;
      sync();
    }

    function sync() {
      if (!activated || !haloMusicEnabled()) {
        audio.pause();
        stopScore();
        return;
      }
      const src = ducked && haloRead(HALO_MIX_PREF, 'true') === 'true' ? relayMix : HALO_MUSIC_SRC;
      if (!audio.src.endsWith(src)) {
        save();
        restored = false;
        audio.src = src;
      }
      if (audio.paused)
        void audio
          .play()
          .then(removeGesture)
          .catch(() => {});
    }
    const duck = (event: Event) => {
      ducked = Boolean((event as CustomEvent<boolean>).detail);
      if (ducked) stopScore();
      level();
      sync();
    };
    function stopScore() {
      sceneActive = false;
      score.pause();
      level();
    }
    function scene(event: Event) {
      if (!haloGesture() || !haloMusicEnabled() || document.hidden) return;
      const moment = (event as CustomEvent<'opening' | 'finish'>).detail;
      const file = moment === 'opening' ? 'halo-opening-suite' : 'halo-finish-fight';
      score.pause();
      score.src = `/decorative/halo/${file}.ogg`;
      score.volume = 0.29;
      sceneActive = true;
      level();
      const take = ++scoreTake;
      void score.play().catch(() => {
        if (take === scoreTake) stopScore();
      });
    }
    function visibility() {
      if (document.hidden) stopScore();
    }

    const load = () => {
      if (audio.src.endsWith(HALO_MUSIC_SRC)) restore();
    };
    audio.addEventListener('loadedmetadata', load);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('pause', save);
    window.addEventListener('pagehide', save);
    gestures.forEach((event) => window.addEventListener(event, onGesture, true));
    window.addEventListener(HALO_CHANGE, sync);
    window.addEventListener(HALO_DUCK, duck);
    window.addEventListener(HALO_SCORE, scene);
    score.addEventListener('ended', stopScore);
    document.addEventListener('visibilitychange', visibility);
    sync();
    return () => {
      activated = false;
      save();
      audio.removeEventListener('loadedmetadata', load);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('pause', save);
      window.removeEventListener('pagehide', save);
      removeGesture();
      window.removeEventListener(HALO_CHANGE, sync);
      window.removeEventListener(HALO_DUCK, duck);
      window.removeEventListener(HALO_SCORE, scene);
      score.removeEventListener('ended', stopScore);
      document.removeEventListener('visibilitychange', visibility);
      stopScore();
      score.removeAttribute('src');
      score.load();
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, []);

  return null;
}
