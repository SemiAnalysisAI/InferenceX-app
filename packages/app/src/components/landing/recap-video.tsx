'use client';

import { Play } from 'lucide-react';
import { useRef, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';

const STRINGS = {
  en: { play: 'Play video', video: 'InferenceX 2026 recap video' },
  zh: { play: '播放视频', video: 'InferenceX 2026 年度回顾视频' },
} as const;

/** Nothing but the poster downloads until the visitor presses play. */
export default function RecapVideo({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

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
