'use client';

import { Play } from 'lucide-react';
import { type RefObject, use, useEffect, useRef, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { ModalPlaybackContext } from '@/lib/nudges/modal-playback';

const STRINGS = {
  en: { play: 'Play video', video: 'InferenceX 2026 recap video' },
  zh: { play: '播放视频', video: 'InferenceX 2026 年度回顾视频' },
} as const;

/**
 * Sends `recap_modal_watched` with the seconds played since its last event, so a visitor's watch
 * time is the sum of their events. Following `currentTime` leaves out pauses, stalls and seeks, and
 * counts replays again. `onPlayed` gets the running total.
 */
function useWatchTime(
  videoRef: RefObject<HTMLVideoElement | null>,
  onPlayed: (seconds: number) => void,
): () => void {
  const lastTime = useRef<number | null>(null);
  const unsent = useRef(0);
  const total = useRef(0);

  const sample = (video: HTMLVideoElement) => {
    if (video.seeking) {
      lastTime.current = null;
      return;
    }
    const time = video.currentTime;
    if (lastTime.current !== null && time > lastTime.current) {
      const played = (time - lastTime.current) / video.playbackRate;
      unsent.current += played;
      total.current += played;
      onPlayed(total.current);
    }
    lastTime.current = time;
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const send = () => {
      sample(video);
      const seconds = Math.round(unsent.current * 10) / 10;
      if (seconds === 0) return;
      unsent.current = 0;
      // The page may be going away; phones often close a hidden tab without another event.
      track('recap_modal_watched', { watched_seconds: seconds }, { transport: 'sendBeacon' });
    };
    const onSeeking = () => {
      lastTime.current = null;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') send();
    };
    video.addEventListener('seeking', onSeeking);
    // Playing to the end pauses the video too.
    video.addEventListener('pause', send);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', send);
    return () => {
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('pause', send);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', send);
      send();
    };
  }, [videoRef]);

  return () => {
    if (videoRef.current) sample(videoRef.current);
  };
}

/** Nothing but the poster downloads until the visitor presses play. */
export default function RecapVideo({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const onPlayed = use(ModalPlaybackContext);
  const onTimeUpdate = useWatchTime(videoRef, onPlayed);

  const start = () => {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    track('recap_modal_played');
    // The play button unmounts, so hand its focus to the player.
    video.focus();
    // A rejected play() leaves the native controls up for another try.
    video.play().catch(() => {});
  };

  return (
    <div className="relative aspect-video w-full bg-black">
      <video
        ref={videoRef}
        src="/videos/inferencex-recap-2026.mp4"
        poster="/videos/inferencex-recap-2026.webp"
        preload="none"
        playsInline
        controls={started}
        tabIndex={started ? 0 : -1}
        aria-label={t.video}
        onTimeUpdate={onTimeUpdate}
        // Nobody can watch a video that will not load, so do not make them.
        onError={() => onPlayed(Infinity)}
        onEnded={() => track('recap_modal_completed')}
        data-testid="recap-video"
        className="size-full"
      />
      {/* The poster's logo is centred, so the button sits under it, scaled to the player. */}
      {!started && (
        <button
          type="button"
          onClick={start}
          aria-label={t.play}
          data-testid="recap-video-play"
          className="group absolute inset-0 flex cursor-pointer items-end justify-center pb-[2%] focus:outline-none"
        >
          <span className="flex aspect-square w-[14%] max-w-20 min-w-11 items-center justify-center rounded-full bg-black/70 text-white ring-2 ring-white/80 transition-colors group-hover:bg-black group-focus-visible:ring-4 group-focus-visible:ring-ring">
            <Play aria-hidden="true" className="ml-[6%] size-[44%] fill-current" />
          </span>
        </button>
      )}
    </div>
  );
}
