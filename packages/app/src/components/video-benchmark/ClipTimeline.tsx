'use client';

import { useEffectEvent, useLayoutEffect, type RefObject } from 'react';
import { rangeProgressStyle } from '@/components/ui/control-styles';
import { cn } from '@/lib/shared/utils';
import styles from './results.module.css';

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
  const commit = useEffectEvent(onCommit);
  useLayoutEffect(() => {
    const input = ref.current!;
    let drag: { id: number; left: number; width: number; raw?: boolean } | null = null;
    const move = (event: Event) => {
      if (!drag || !(event instanceof PointerEvent) || event.pointerId !== drag.id) return;
      // Raw input can start decoding before a batched pointermove arrives.
      if (event.type === 'pointerrawupdate') drag.raw = true;
      if (drag.raw && event.type === 'pointermove') return;
      const point = event.getCoalescedEvents?.().at(-1) ?? event;
      const previous = input.valueAsNumber;
      const fraction = Math.min(1, Math.max(0, (point.clientX - drag.left) / drag.width));
      input.valueAsNumber = fraction * Number(input.max);
      if (input.valueAsNumber !== previous)
        input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || drag || input.disabled) return;
      if (event.pointerType !== 'touch' && !('onpointerrawupdate' in input)) return;
      event.preventDefault();
      const rect = input.getBoundingClientRect();
      // The shared range-slider thumb is 1rem wide. Its center stops half a thumb from each end.
      const thumb = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      drag = {
        id: event.pointerId,
        left: rect.left + thumb / 2,
        width: Math.max(1, rect.width - thumb),
      };
      input.focus({ preventScroll: true });
      input.setPointerCapture(event.pointerId);
      input.addEventListener('pointerrawupdate', move);
      move(event);
    };
    // Chrome's native touch handler waits for slop and emits its own inputs even after
    // pointerdown.preventDefault(). Suppress it only for fingers captured on the timeline.
    const preventNativeDrag = (event: TouchEvent) => {
      if (drag) event.preventDefault();
    };
    const finish = (event: Event) => {
      if (drag && event instanceof PointerEvent) {
        if (event.pointerId !== drag.id) return;
        if (event.type === 'pointerup') move(event);
      }
      if (drag) input.removeEventListener('pointerrawupdate', move);
      drag = null;
      commit(input.valueAsNumber);
    };
    // React's onChange also fires on every input. Native change commits keyboard and native drags.
    const endings = ['change', 'pointerup', 'pointercancel', 'lostpointercapture', 'blur'];
    input.addEventListener('pointerdown', down);
    input.addEventListener('pointermove', move);
    input.addEventListener('touchstart', preventNativeDrag, { passive: false });
    for (const event of endings) input.addEventListener(event, finish);
    return () => {
      input.removeEventListener('pointerdown', down);
      input.removeEventListener('pointermove', move);
      input.removeEventListener('pointerrawupdate', move);
      input.removeEventListener('touchstart', preventNativeDrag);
      for (const event of endings) input.removeEventListener(event, finish);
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
      className={cn(
        styles.timeline,
        'range-slider h-11 min-w-0 flex-1 basis-28 touch-none disabled:opacity-60 max-md:order-first max-md:basis-full md:h-8',
      )}
      onInput={({ currentTarget }) => onPreview(currentTarget.valueAsNumber)}
    />
  );
}
