'use client';

import { useEffectEvent, useLayoutEffect, type RefObject } from 'react';
import { rangeProgressStyle } from '@/components/ui/control-styles';

export function paintRange(input: HTMLInputElement | null, at: number, duration: number) {
  if (!input) return;
  if (input.valueAsNumber !== at) input.valueAsNumber = Math.min(at, duration || 1);
  input.style.setProperty(
    '--range-progress',
    rangeProgressStyle(at, 0, duration)['--range-progress'],
  );
}

export function ClipTimeline({
  ref,
  label,
  duration,
  onPreview,
  onCommit,
}: {
  ref: RefObject<HTMLInputElement | null>;
  label: string;
  duration: number;
  onPreview: (time: number) => void;
  onCommit: (time: number) => void;
}) {
  const preview = useEffectEvent(onPreview);
  const commit = useEffectEvent(onCommit);
  useLayoutEffect(() => {
    const input = ref.current!;
    let drag: { id: number; left: number; width: number } | null = null;
    const move = (event: Event) => {
      if (!(event instanceof PointerEvent) || drag?.id !== event.pointerId) return;
      // Once raw updates arrive, ignore the browser's later batched moves.
      if (event.type === 'pointerrawupdate') input.removeEventListener('pointermove', move);
      const point = event.getCoalescedEvents?.().at(-1) ?? event;
      const previous = input.valueAsNumber;
      const fraction = Math.min(1, Math.max(0, (point.clientX - drag.left) / drag.width));
      input.valueAsNumber = fraction * Number(input.max);
      if (input.valueAsNumber !== previous) preview(input.valueAsNumber);
    };
    const down = (event: PointerEvent) => {
      if (input.disabled || drag || !event.isPrimary || event.button !== 0) return;
      if (event.pointerType !== 'touch' && !('onpointerrawupdate' in input)) return;
      event.preventDefault();
      const { left, width } = input.getBoundingClientRect();
      // The 1rem thumb stops half its width from either end.
      const thumb = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      drag = { id: event.pointerId, left: left + thumb / 2, width: Math.max(1, width - thumb) };
      input.focus({ preventScroll: true });
      input.setPointerCapture(event.pointerId);
      input.addEventListener('pointermove', move);
      input.addEventListener('pointerrawupdate', move);
      move(event);
    };
    // Suppress Chrome's duplicate native touch drag.
    const touch = (event: TouchEvent) => {
      if (drag) event.preventDefault();
    };
    const stop = () => {
      drag = null;
      input.removeEventListener('pointermove', move);
      input.removeEventListener('pointerrawupdate', move);
    };
    const end = (event: Event) => {
      if (drag && event instanceof PointerEvent && event.pointerId !== drag.id) return;
      if (event.type === 'pointerup') move(event);
      if (drag) stop();
      commit(input.valueAsNumber);
    };
    // Native change also commits keyboard input.
    const endings = ['change', 'pointerup', 'pointercancel', 'lostpointercapture', 'blur'];
    input.addEventListener('pointerdown', down);
    input.addEventListener('touchstart', touch, { passive: false });
    for (const type of endings) input.addEventListener(type, end);
    return () => {
      stop();
      input.removeEventListener('touchstart', touch);
      input.removeEventListener('pointerdown', down);
      for (const type of endings) input.removeEventListener(type, end);
    };
  }, [ref]);

  return (
    <input
      ref={ref}
      data-testid="video-results-scrub"
      type="range"
      min={0}
      max={duration || 1}
      step={0.02}
      defaultValue={0}
      disabled={duration === 0}
      aria-label={label}
      className="range-slider h-11 min-w-0 touch-none disabled:opacity-60 md:h-8"
      onInput={({ currentTarget }) => onPreview(currentTarget.valueAsNumber)}
    />
  );
}
