'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { useFirstFrame } from './use-first-frame';

const STRINGS = {
  en: { play: 'Play clip', pause: 'Pause clip', seed: 'seed' },
  zh: { play: '播放视频', pause: '暂停视频', seed: 'seed' },
};

/**
 * A pinned point's clip of the shown prompt, for a touch screen, where the stage above is out of
 * view: its first frame with a play button, and the prompt and seed under it.
 */
export default function VideoPointClip({
  clip,
  noClips,
  prompt,
  context,
}: {
  /** Undefined while it is read, null when it has none. */
  clip: { poster: string | null; src: string | null } | null | undefined;
  /** Shown in place of the clip for a point whose run has none. */
  noClips?: string;
  prompt: { id: string; seed: number } | null;
  context: { gpu: string; overlay: boolean };
}) {
  const s = STRINGS[useLocale()];
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  // Another prompt or point is another clip, which starts paused.
  const src = clip?.src ?? null;
  useEffect(() => setPlaying(false), [src]);
  const firstFrame = useFirstFrame(() => video.current, src ?? undefined);

  if (clip === null)
    return noClips ? (
      <p className="mb-2 text-xs text-muted-foreground" data-testid="video-point-clip-empty">
        {noClips}
      </p>
    ) : null;

  const togglePlay = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      track('video_results_sheet_clip_played', context);
      // Rejected when the browser refuses playback; the poster and the button stay.
      element.play().catch(() => setPlaying(false));
      setPlaying(true);
    } else {
      element.pause();
      setPlaying(false);
    }
  };

  return (
    // Narrower than the panel, so the clip and its caption fit the details' first view.
    <div className="mx-auto mb-2 max-w-56" data-testid="video-point-clip">
      <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
        {clip === undefined ? (
          <Skeleton className="absolute inset-0 rounded-none" />
        ) : clip.src ? (
          <>
            <video
              ref={video}
              src={clip.src}
              poster={clip.poster ?? undefined}
              preload="none"
              muted
              playsInline
              loop
              data-testid="video-point-clip-video"
              className="absolute inset-0 size-full object-contain"
              onPause={() => setPlaying(false)}
              onPlay={() => setPlaying(true)}
            />
            {/* play() ends the poster; until a frame is drawn the first frame stays. */}
            {clip.poster && !firstFrame && (
              <img
                src={clip.poster}
                alt=""
                data-testid="video-point-clip-first-frame"
                className="absolute inset-0 size-full object-contain"
              />
            )}
            <button
              type="button"
              aria-label={playing ? s.pause : s.play}
              aria-pressed={playing}
              data-testid="video-point-clip-play"
              className="absolute inset-0 grid place-items-center"
              onClick={togglePlay}
            >
              <span
                className={
                  playing
                    ? 'grid size-11 place-items-center rounded-full bg-black/55 text-white opacity-0'
                    : 'grid size-11 place-items-center rounded-full bg-black/55 text-white ring-2 ring-white/90'
                }
              >
                {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </span>
            </button>
          </>
        ) : (
          clip.poster && (
            <img src={clip.poster} alt="" className="absolute inset-0 size-full object-contain" />
          )
        )}
      </div>
      {prompt && (
        <p className="mt-1 font-mono text-xs break-words text-muted-foreground">
          {prompt.id} ·{' '}
          <span className="whitespace-nowrap">
            {s.seed} {prompt.seed}
          </span>
        </p>
      )}
    </div>
  );
}
