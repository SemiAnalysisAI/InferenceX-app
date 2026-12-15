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

interface SeekTarget {
  time: number;
  preview: boolean;
  beforeMetadata?: boolean;
}

const clipTime = (video: HTMLVideoElement, pending?: SeekTarget) =>
  pending?.time ?? video.currentTime;

function clipSnapshot(key: string, video: HTMLVideoElement, pending?: SeekTarget): ClipSnapshot {
  // seeking can clear before the seeked event runs. Keep playback waiting and frame steps
  // relative to the latest requested time even in that interval.
  const time = clipTime(video, pending);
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
  const pending = useRef(new WeakMap<HTMLVideoElement, SeekTarget>());
  const approximate = useRef(new WeakSet<HTMLVideoElement>());
  const scrubbing = useRef(false);
  const playhead = useRef(0);
  const status = useRef<{ atStart: boolean; loadingPercent: number | null }>({
    atStart: true,
    loadingPercent: null,
  });
  const [shown, setShown] = useState(status.current);
  const [phase, setPhase] = useState<ClipPhase>('paused');
  const phaseRef = useRef<ClipPhase>('paused');
  const [durations, setDurations] = useState<Record<string, number>>({});
  const keyList = keys.join(',');
  const known = keys.flatMap((key) => (durations[key] > 0 ? [durations[key]] : []));
  const duration = known.length > 0 ? Math.min(...known) : 0;

  // Media can load metadata before React attaches its listeners, for example under SSR.
  useLayoutEffect(() => {
    const loaded = [...videos.current].map(
      ([key, video]) =>
        [
          key,
          video.readyState >= 1 && Number.isFinite(video.duration) ? video.duration : 0,
        ] as const,
    );
    setDurations((previous) =>
      loaded.some(([key, value]) => (previous[key] ?? 0) !== value)
        ? { ...previous, ...Object.fromEntries(loaded) }
        : previous,
    );
  }, [keyList, selection]);

  // Owns `muted`: <Activity> re-runs this body on reveal, whereas an unchanged muted prop would not be reapplied.
  useLayoutEffect(() => {
    for (const [key, video] of videos.current) video.muted = key !== audible;
  }, [audible, keyList]);

  /** When the group last started playing, on the `performance.now()` clock. */
  const startedAt = useRef(-Infinity);
  // The frame loop reads group inputs through this ref so it never re-subscribes mid-playback.
  const inputs = { keyList, audible, duration, onRejected, playback, paintTime };
  const live = useRef(inputs);
  live.current = inputs;

  const seek = (video: HTMLVideoElement, target: SeekTarget) => {
    // Loading can discard the default start position. Keep the latest target through
    // emptied until metadata makes an actual seek possible.
    if (video.readyState === 0) {
      if (target.time > 0) pending.current.set(video, { ...target, beforeMetadata: true });
      else pending.current.delete(video);
      if (!target.preview && video.currentTime !== target.time) video.currentTime = target.time;
      return;
    }
    if (video.seeking) {
      // Without fastSeek the in-flight seek is already exact. A release at its target
      // supersedes any queued move and can finish on this seeked event.
      if (!target.preview && !video.fastSeek && video.currentTime === target.time)
        pending.current.delete(video);
      else pending.current.set(video, target);
      return;
    }
    if (target.preview && typeof video.fastSeek === 'function') {
      // WebKit can report the requested time while showing only the keyframe, then
      // discard an exact seek to that same timestamp. Only the preview gets an offset.
      pending.current.delete(video);
      approximate.current.add(video);
      video.fastSeek(target.time + (target.time < video.duration ? 0.001 : -0.001));
    } else if (approximate.current.has(video)) {
      // Give the approximate frame a paint first, or it can arrive after the exact one.
      pending.current.set(video, target);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (pending.current.get(video) !== target || !video.isConnected) return;
          approximate.current.delete(video);
          seek(video, target);
        }),
      );
    } else {
      pending.current.delete(video);
      video.currentTime = target.time;
    }
  };

  const dispatch = (event: ClipEvent, preview = false): ClipGroupStep => {
    const current = live.current;
    const clips = current.keyList.split(',').flatMap((key) => {
      const video = videos.current.get(key);
      return video ? [clipSnapshot(key, video, pending.current.get(video))] : [];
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
          // pause() interrupting play() rejects with AbortError; that is group control, not a media failure.
          const rejected = clips.flatMap((clip, index) => {
            const outcome = outcomes[index];
            return outcome.status === 'rejected' &&
              (outcome.reason as { name?: string } | null)?.name !== 'AbortError'
              ? [clip.key]
              : [];
          });
          if (rejected.length > 0) live.current.onRejected(rejected);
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
              if (error?.name !== 'AbortError' && error?.name !== 'NotSupportedError')
                live.current.onRejected([key]);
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
          if (video) seek(video, { time: action.time, preview });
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
  const showTime = (time: number) => {
    if (playhead.current === time) return;
    playhead.current = time;
    live.current.paintTime(time);
  };
  const show = ({ time, buffered, ready, phase: next }: ClipGroupStep) => {
    showTime(time);
    const atStart = time <= FIRST_FRAME_SECONDS;
    const waiting = !ready && (next === 'buffering' || next === 'loading');
    const loadingPercent = waiting ? Math.round(buffered * 100) : null;
    if (atStart === status.current.atStart && loadingPercent === status.current.loadingPercent)
      return;
    status.current = { atStart, loadingPercent };
    setShown(status.current);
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
    // Activity reconnects effects on Back from telemetry. Keep that comparison paused
    // at its existing position, including any seek still waiting for metadata.
    if (selected.current === selection) {
      show(dispatch('pause'));
      return;
    }
    selected.current = selection;
    pending.current = new WeakMap();
    for (const [key, video] of videos.current) if (!keyList.split(',').includes(key)) video.pause();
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
      const clips = [...videos.current.values()];
      const anchor = clips.find((video) => video.readyState > 0);
      const start = anchor ? clipTime(anchor, pending.current.get(anchor)) : playhead.current;
      for (const video of clips)
        if (video.readyState === 0) seek(video, { time: start, preview: false });
    },
    /** Ref callback for the clip's video element. */
    register: (key: string) => (element: HTMLVideoElement | null) => {
      if (element) videos.current.set(key, element);
      else videos.current.delete(key);
    },
    /** For onLoadedMetadata and onDurationChange: a source swap resets the duration to NaN. */
    measure: (key: string) => (event: SyntheticEvent<HTMLVideoElement>) => {
      const video = event.currentTarget;
      const value = video.duration;
      const next = Number.isFinite(value) && value > 0 ? value : 0;
      setDurations((previous) =>
        (previous[key] ?? 0) === next ? previous : { ...previous, [key]: next },
      );
      if (event.type !== 'loadedmetadata') return;
      const target = pending.current.get(video);
      if (!target?.beforeMetadata) return;
      if (next > 0 && target.time > next) show(dispatch({ type: 'seek', time: next }));
      else seek(video, { time: target.time, preview: scrubbing.current });
    },
    seeked: ({ currentTarget }: SyntheticEvent<HTMLVideoElement>) => {
      const target = pending.current.get(currentTarget);
      if (target) seek(currentTarget, target);
      // The last landing can restart both clips without waiting for the next display tick.
      else if (!scrubbing.current && !document.hidden && phaseRef.current === 'loading')
        show(dispatch('tick'));
    },
    emptied: ({ currentTarget }: SyntheticEvent<HTMLVideoElement>) => {
      if (!pending.current.get(currentTarget)?.beforeMetadata)
        pending.current.delete(currentTarget);
    },
    refresh,
    phase,
    playhead,
    ...shown,
    duration,
    /** Plays or pauses the group; returns whether it is now starting. */
    toggle: () => {
      const pausing = clipGroupActive(phaseRef.current);
      show(dispatch(pausing ? 'pause' : 'play'));
      return !pausing;
    },
    scrub: (time: number) => {
      scrubbing.current = true;
      dispatch({ type: 'seek', time }, true);
      showTime(time);
    },
    finishScrub: (time: number) => {
      if (!scrubbing.current) return false;
      scrubbing.current = false;
      show(dispatch({ type: 'seek', time }));
      return true;
    },
    /** Pauses the group and moves every clip `frames` frames from the shown one. */
    stepFrames: (frames: number, { fps, total }: { fps: number; total: number }) => {
      const { time } = dispatch('pause');
      show(dispatch({ type: 'seek', time: frameTime(time, frames, fps, total) }));
    },
  };
}
