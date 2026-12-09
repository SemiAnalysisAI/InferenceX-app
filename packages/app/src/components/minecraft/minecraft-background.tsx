'use client';

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';

import {
  minecraftAudioActivated,
  onMinecraftActivation,
  untilMinecraftExit,
} from './minecraft-activation';

const MinecraftScene = dynamic(() => import('./minecraft-scene'), {
  ssr: false,
  loading: () => null,
});

const INTERACTIVE =
  'button, a, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="link"], input[type="checkbox"], input[type="radio"], summary';

/**
 * The C418 rotation main had: ten tracks from the game's own asset index (see README), each a
 * local mono Opus excerpt. A session starts on a random track and, when it ends, moves to
 * another random one, as the game's music does.
 */
const MUSIC_DIR = '/decorative/minecraft/ip/audio/c418/';
const TRACKS = [
  ['subwoofer-lullaby', 'Subwoofer Lullaby'],
  ['living-mice', 'Living Mice'],
  ['haggstrom', 'Haggstrom'],
  ['minecraft', 'Minecraft'],
  ['mice-on-venus', 'Mice on Venus'],
  ['dry-hands', 'Dry Hands'],
  ['wet-hands', 'Wet Hands'],
  ['clark', 'Clark'],
  ['sweden', 'Sweden'],
  ['danny', 'Danny'],
] as const;
const MUSIC_VOLUME = 0.3;
const MUSIC_POS_KEY = 'minecraft-music-pos';

function randomTrack(not = -1): number {
  let i = Math.floor(Math.random() * TRACKS.length);
  if (i === not) i = (i + 1 + Math.floor(Math.random() * (TRACKS.length - 1))) % TRACKS.length;
  return i;
}

/** Resume the same track and time after a quick reload or route change; otherwise a random track. */
function getInitialMusic(): { track: number; time: number } {
  try {
    const raw = sessionStorage.getItem(MUSIC_POS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        Date.now() - parsed.ts < 30_000 &&
        typeof parsed.time === 'number' &&
        typeof parsed.track === 'number' &&
        parsed.track >= 0 &&
        parsed.track < TRACKS.length
      ) {
        return { track: parsed.track, time: Math.max(0, parsed.time) };
      }
    }
  } catch {}
  return { track: randomTrack(), time: 0 };
}

export function MinecraftBackground() {
  const [isMinecraft, setIsMinecraft] = useState(false);

  useEffect(() => {
    function check() {
      setIsMinecraft(document.documentElement.classList.contains('minecraft'));
    }
    check();

    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    function check() {
      setSoundEnabled(localStorage.getItem('minecraft-sound') !== 'false');
    }
    check();
    window.addEventListener('minecraft-sound-toggle', check);
    return () => window.removeEventListener('minecraft-sound-toggle', check);
  }, []);

  useEffect(() => {
    if (!isMinecraft || !soundEnabled || typeof AudioContext === 'undefined') return;
    let active = true;
    let click: Promise<AudioBuffer | undefined> | undefined;
    function onPointerDown(e: PointerEvent) {
      if (!e.isTrusted || !minecraftAudioActivated()) return;
      const target = e.target as HTMLElement | null;
      if (!target?.closest(INTERACTIVE)) return;
      if (target.closest('[data-mc-silent]')) return;
      audioCtxRef.current ??= new AudioContext();
      const ctx = audioCtxRef.current;
      void ctx.resume().catch(() => {});
      // A theme toggle can leave Minecraft while its click asset is still in
      // flight. Let the reusable response finish without decoding or playing it.
      // A failed fetch or decode is forgotten, so the next click tries again.
      if (!click) {
        const loading = fetch('/minecraft-click.mp3')
          .then((r) => r.arrayBuffer())
          .then((buffer) => (active ? ctx.decodeAudioData(buffer) : undefined));
        click = loading;
        loading.catch(() => {
          if (click === loading) click = undefined;
        });
      }
      void click
        .then((buffer) => {
          if (!active || !buffer || !minecraftAudioActivated()) return;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          gain.gain.value = 0.5;
          source.buffer = buffer;
          source.connect(gain).connect(ctx.destination);
          source.start();
        })
        .catch(() => {});
    }
    document.addEventListener('pointerup', onPointerDown, true);
    return untilMinecraftExit(() => {
      document.removeEventListener('pointerup', onPointerDown, true);
      active = false;
      void audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    });
  }, [isMinecraft, soundEnabled]);

  const [musicEnabled, setMusicEnabled] = useState(false);

  useEffect(() => {
    function check() {
      setMusicEnabled(localStorage.getItem('minecraft-music') !== 'false');
    }
    check();
    window.addEventListener('minecraft-music-toggle', check);
    return () => window.removeEventListener('minecraft-music-toggle', check);
  }, []);

  const showMusic = isMinecraft && musicEnabled;

  // The music rotation: local files, created only once music is on, started only by a gesture.
  useEffect(() => {
    if (!showMusic) return;
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = MUSIC_VOLUME;
    // Opus in WebM; a browser that cannot play it stays silent rather than fetching anything.
    const playable = audio.canPlayType('audio/webm; codecs="opus"') !== '';
    const initial = getInitialMusic();
    let track = initial.track;
    let started = false;
    let disposed = false;
    const save = () => {
      if (!started) return;
      try {
        sessionStorage.setItem(
          MUSIC_POS_KEY,
          JSON.stringify({ track, time: audio.currentTime, ts: Date.now() }),
        );
      } catch {}
    };
    const play = (resume: number) => {
      audio.src = `${MUSIC_DIR}${TRACKS[track][0]}.webm`;
      if (resume > 0) {
        audio.addEventListener('loadedmetadata', () => (audio.currentTime = resume), {
          once: true,
        });
      }
      return audio.play().then(() => {
        if (disposed) return;
        window.dispatchEvent(
          new CustomEvent('minecraft-line', {
            detail: { id: 'nowPlaying', arg: `C418 - ${TRACKS[track][1]}` },
          }),
        );
      });
    };
    const onEnded = () => {
      if (disposed || !minecraftAudioActivated()) return;
      track = randomTrack(track);
      void play(0).catch(() => {});
    };
    audio.addEventListener('ended', onEnded);
    const start = () => {
      if (disposed || started || !playable || !minecraftAudioActivated()) return;
      started = true;
      play(initial.time).catch(() => {
        started = false;
      });
    };
    const stopActivation = onMinecraftActivation(start);
    const onVisibility = () => {
      if (document.hidden) {
        save();
        audio.pause();
      } else if (started && audio.src && minecraftAudioActivated()) {
        void audio.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', save);
    return untilMinecraftExit(() => {
      disposed = true;
      save();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', save);
      stopActivation();
      audio.removeEventListener('ended', onEnded);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    });
  }, [showMusic]);

  if (!isMinecraft) return null;

  return (
    <>
      <div className="fixed inset-0 pointer-events-none" style={{ zIndex: 0 }}>
        <MinecraftScene />
      </div>
    </>
  );
}
