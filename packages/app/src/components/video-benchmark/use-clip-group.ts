'use client';

import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  clipGroupActive,
  frameTime,
  stepClipGroup,
  type ClipEvent,
  type ClipGroup,
  type ClipGroupStep,
  type ClipPhase,
  type ClipSnapshot,
} from './clip-sync';

/** Display refresh cap for the transport time and buffering share. */
const DISPLAY_INTERVAL_MS = 100;
/** How far into a clip its poster can stand in for a missing first frame. */
const FIRST_FRAME_SECONDS = 0.25;

function clipSnapshot(key: string, video: HTMLVideoElement, pending?: number): ClipSnapshot {
  // Until seeked drains the queue, step from the latest target and hold playback.
  const time = pending ?? video.currentTime;
  const ranges = video.buffered;
  let bufferedEnd = 0;
  for (let index = 0; index < ranges.length; index += 1)
    if (ranges.start(index) <= time + 0.1 && ranges.end(index) >= time) {
      bufferedEnd = ranges.end(index);
      break;
    }
  return {
    key,
    currentTime: time,
    duration: Number.isFinite(video.duration) ? video.duration : 0,
    bufferedEnd,
    readyState: video.readyState,
    paused: video.paused,
    seeking: video.seeking || pending !== undefined,
    ended: video.ended,
    playbackRate: video.playbackRate,
  };
}

/**
 * Drives the playable video elements registered under `keys` through `stepClipGroup`. The group
 * pauses and rewinds whenever `selection` (the shown clips) changes, `audible` is the only unmuted clip,
 * `playback` sets the base speed and loop, and `onRejected` receives the clips whose play() failed
 * for a reason other than group control.
 */
export function useClipGroup(
  keys: readonly string[],
  audible: string | null,
  selection: string,
  onRejected: (keys: string[]) => void,
  playback: Pick<ClipGroup, 'speed' | 'loop'>,
  paintTime: (time: number) => void,
) {
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const pending = useRef(new WeakMap<HTMLVideoElement, { time: number }>());
  const waitFor = useRef(new WeakMap<HTMLVideoElement, 'first' | 'paint'>());
  const scrubbing = useRef(false);
  const playhead = useRef(0);
  const [atStart, setAtStart] = useState(true);
  const [loadingPercent, setLoadingPercent] = useState<number | null>(null);
  const [phase, setPhase] = useState<ClipPhase>('paused');
  const phaseRef = useRef<ClipPhase>('paused');
  const [duration, setDuration] = useState(0);
  const keyList = keys.join(',');
  const measureDuration = () => {
    const known = keys
      .map((key) => videos.current.get(key)?.duration ?? 0)
      .filter((value) => value > 0 && Number.isFinite(value));
    setDuration(known.length > 0 ? Math.min(...known) : 0);
  };
  // Media can load metadata before React attaches its listeners, for example under SSR.
  useLayoutEffect(measureDuration, [keyList, selection]);

  // Owns `muted`: <Activity> re-runs this body on reveal, whereas an unchanged muted prop would not be reapplied.
  useLayoutEffect(() => {
    for (const [key, video] of videos.current) video.muted = key !== audible;
  }, [audible, keyList]);

  /** When the group last started playing, on the `performance.now()` clock. */
  const startedAt = useRef(-Infinity);
  // The frame loop reads group inputs through this ref so it never re-subscribes mid-playback.
  const inputs = { keys, audible, duration, selection, onRejected, playback, paintTime };
  const live = useRef(inputs);
  live.current = inputs;

  const seek = (video: HTMLVideoElement, target = pending.current.get(video)) => {
    if (!target) return;
    const { time } = target;
    const fast = typeof video.fastSeek === 'function';
    pending.current.delete(video);
    if (video.readyState === 0) {
      // Loading may discard a replacement's starting position. Keep it until metadata arrives.
      if (time > 0) pending.current.set(video, target);
      // WebKit can paint frame 0 over an exact seek issued before the first picture.
      if (fast) waitFor.current.set(video, 'first');
      else if (!scrubbing.current && video.currentTime !== time) video.currentTime = time;
    } else if (video.seeking || waitFor.current.get(video) === 'first') {
      if (fast || video.currentTime !== time) pending.current.set(video, target);
    } else if (scrubbing.current && fast) {
      // WebKit can reuse the keyframe on exact release unless the preview timestamp
      // differs and the approximate frame has had a chance to paint.
      waitFor.current.set(video, 'paint');
      video.fastSeek(time + (time < video.duration ? 0.001 : -0.001));
    } else if (waitFor.current.get(video) === 'paint') {
      pending.current.set(video, target);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (pending.current.get(video) !== target || !video.isConnected) return;
          waitFor.current.delete(video);
          seek(video, target);
        }),
      );
    } else video.currentTime = time;
  };

  const dispatch = (event: ClipEvent): ClipGroupStep => {
    const current = live.current;
    const clips = current.keys.flatMap((key) => {
      const video = videos.current.get(key);
      return video ? [clipSnapshot(key, video, pending.current.get(video)?.time)] : [];
    });
    const step = stepClipGroup(
      {
        phase: phaseRef.current,
        clips,
        audible: current.audible,
        duration: current.duration,
        ...current.playback,
        sinceStart: (performance.now() - startedAt.current) / 1000,
      },
      event,
    );
    const setPhaseNow = (next: ClipPhase) => {
      phaseRef.current = next;
      setPhase(next);
    };
    const playAll = () =>
      Promise.allSettled(clips.map((clip) => videos.current.get(clip.key)?.play())).then(
        (outcomes) => {
          // A delayed rejection belongs to the clips that started playback.
          if (current.selection !== live.current.selection) return;
          // pause() interrupting play() rejects with AbortError; that is group control, not a media failure.
          const rejected = clips.flatMap((clip, index) => {
            const outcome = outcomes[index];
            return outcome.status === 'rejected' &&
              (outcome.reason as { name?: string } | null)?.name !== 'AbortError'
              ? [clip.key]
              : [];
          });
          if (rejected.length > 0) current.onRejected(rejected);
          if (
            phaseRef.current === 'playing' &&
            !outcomes.some((outcome) => outcome.status === 'fulfilled')
          )
            setPhaseNow('paused');
        },
      );
    for (const action of step.actions) {
      switch (action.type) {
        case 'play-all': {
          startedAt.current = performance.now();
          void playAll();
          break;
        }
        case 'pause-all': {
          for (const clip of clips) videos.current.get(clip.key)?.pause();
          break;
        }
        case 'play': {
          // The promise settles when the clip has data. It rejects with AbortError when the group
          // holds or pauses the clip, and with NotSupportedError when the source cannot be read,
          // which the element's error event reports with the rendition fallback it has.
          const { key } = action;
          videos.current
            .get(key)
            ?.play()
            .catch((error: { name?: string } | null) => {
              if (current.selection !== live.current.selection) return;
              if (error?.name !== 'AbortError' && error?.name !== 'NotSupportedError')
                current.onRejected([key]);
            });
          break;
        }
        case 'pause': {
          videos.current.get(action.key)?.pause();
          break;
        }
        case 'prime': {
          // A prime is not a start. Its own pause() rejects the play() with AbortError, so there is no outcome to read.
          const video = videos.current.get(action.key);
          if (!video) break;
          void video.play().catch(() => {});
          video.pause();
          break;
        }
        case 'seek': {
          const video = videos.current.get(action.key);
          if (video) seek(video, action);
          break;
        }
        case 'rate': {
          const video = videos.current.get(action.key);
          if (video) video.playbackRate = action.rate;
          break;
        }
        default: {
          break;
        }
      }
    }
    if (step.phase !== phaseRef.current) setPhaseNow(step.phase);
    return step;
  };
  const show = ({ time, buffered, ready, phase: next }: ClipGroupStep) => {
    if (time !== playhead.current) {
      playhead.current = time;
      live.current.paintTime(time);
    }
    if (scrubbing.current) return;
    setAtStart(time <= FIRST_FRAME_SECONDS);
    const waiting = !ready && (next === 'buffering' || next === 'loading');
    setLoadingPercent(waiting ? Math.round(buffered * 100) : null);
  };
  /** Idle clips have no frame loop to update the transport when data arrives. */
  const refresh = () => {
    if (!scrubbing.current && !clipGroupActive(phaseRef.current)) show(dispatch('tick'));
  };

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) show(dispatch('hide'));
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const selected = useRef<string | null>(null);
  useEffect(() => {
    scrubbing.current = false;
    // Back from telemetry reconnects the same comparison at its paused position.
    if (selected.current === selection) return show(dispatch('pause'));
    selected.current = selection;
    pending.current = new WeakMap();
    for (const [key, video] of videos.current) if (!keys.includes(key)) video.pause();
    dispatch('pause');
    // A kept clip would otherwise hold its old time against a new clip at 0.
    show(dispatch({ type: 'seek', time: 0 }));
  }, [selection]);

  useEffect(() => {
    if (!clipGroupActive(phase)) return undefined;
    let frame = 0;
    let displayed = -Infinity;
    const tick = (now: number) => {
      // Even if both previews have landed, resume only after the exact release seek.
      if (scrubbing.current) {
        frame = requestAnimationFrame(tick);
        return;
      }
      const step = dispatch('tick');
      const running = clipGroupActive(step.phase);
      if (!running || now - displayed >= DISPLAY_INTERVAL_MS) {
        displayed = now;
        show(step);
      }
      if (running) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  return {
    videos,
    /** Before metadata, currentTime sets the start position of a replacement source. */
    resumeSources: () => {
      if (selected.current !== selection) return;
      const clips = [...videos.current.values()];
      const anchor = clips.find((video) => video.readyState > 0);
      const start = anchor
        ? (pending.current.get(anchor)?.time ?? anchor.currentTime)
        : playhead.current;
      for (const video of clips) if (video.readyState === 0) seek(video, { time: start });
    },
    /** Ref callback for the clip's video element. */
    register: (key: string) => (element: HTMLVideoElement | null) => {
      if (element) videos.current.set(key, element);
      else videos.current.delete(key);
    },
    presented: (key: string) => {
      const video = videos.current.get(key);
      if (!video || waitFor.current.get(video) !== 'first') return;
      waitFor.current.delete(video);
      seek(video);
    },
    measure: ({ currentTarget: video, type }: SyntheticEvent<HTMLVideoElement>) => {
      measureDuration();
      const target = pending.current.get(video);
      if (!target || type !== 'loadedmetadata') return;
      if (video.duration > 0 && target.time > video.duration)
        show(dispatch({ type: 'seek', time: video.duration }));
      else seek(video, target);
    },
    seeked: ({ currentTarget }: SyntheticEvent<HTMLVideoElement>) => {
      const target = pending.current.get(currentTarget);
      if (target) seek(currentTarget, target);
      // The last landing can restart both clips without waiting for the next display tick.
      else if (!scrubbing.current && !document.hidden && phaseRef.current === 'loading')
        show(dispatch('tick'));
    },
    refresh,
    phase,
    playhead,
    atStart,
    loadingPercent,
    duration,
    /** Plays or pauses the group; returns whether it is now starting. */
    toggle: () => {
      const pausing = clipGroupActive(phaseRef.current);
      show(dispatch(pausing ? 'pause' : 'play'));
      return !pausing;
    },
    scrub: (time: number) => {
      scrubbing.current = true;
      show(dispatch({ type: 'seek', time }));
    },
    finishScrub: (time: number) => {
      if (!scrubbing.current) return false;
      scrubbing.current = false;
      show(dispatch({ type: 'seek', time }));
      return true;
    },
    pauseAt: (time: number) => {
      scrubbing.current = false;
      dispatch('pause');
      show(dispatch({ type: 'seek', time }));
    },
    /** Pauses the group and moves every clip `frames` frames from the shown one. */
    stepFrames: (frames: number, { fps, total }: { fps: number; total: number }) => {
      scrubbing.current = false;
      const { time } = dispatch('pause');
      show(dispatch({ type: 'seek', time: frameTime(time, frames, fps, total) }));
    },
  };
}
