'use client';

import { useCallback, useLayoutEffect, useRef, type PointerEvent } from 'react';

const SLOP = 6;
const SPLIT = '--vgx-split';
const clamp = (share: number) => Math.min(100, Math.max(0, share));

interface Press {
  pointerId: number | null;
  touchId?: number;
  grip: Element | null;
  starts: (point: { clientX: number; clientY: number }) => boolean;
  viewport?: 'fresh' | 'pending' | 'locked';
}

function canLockPage(stage: HTMLElement) {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  if (window.top !== window || root !== document.scrollingElement) return false;
  if (viewport?.scale !== 1 || viewport.height < window.innerHeight - 1) return false;
  if (root.clientWidth !== window.innerWidth) return false;
  for (let el = stage.parentElement; el && el !== root; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight) continue;
    if (/^(?:auto|scroll)$/u.test(getComputedStyle(el).overflowY)) return false;
  }
  return true;
}

export function useWipe(enabled: boolean, touch: boolean, locked: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const press = useRef<Press>(null);
  const rect = useRef<DOMRect>(null);
  const frame = useRef(0);
  const split = useRef(50);

  // Inheriting a moving property from the stage repaints both videos in Chrome.
  const parts = useRef(new Set<HTMLDivElement>());
  const register = useCallback((part: HTMLDivElement | null) => {
    if (!part) return;
    parts.current.add(part);
    part.style.setProperty(SPLIT, `${split.current}%`);
    return () => {
      parts.current.delete(part);
      part.style.removeProperty(SPLIT);
    };
  }, []);

  const abandonLock = (held: Press) => {
    held.viewport = undefined;
    if (dragged.current) stage.current!.dataset.wipeMoving = '';
  };
  const paint = () => {
    const held = press.current;
    // Let the page lock reach the compositor before yielding to native touch events.
    if (held?.viewport === 'pending') {
      const css = getComputedStyle(document.documentElement);
      if (css.overflowY === 'hidden' && css.overscrollBehaviorY === 'none')
        held.viewport = 'locked';
      else abandonLock(held);
    } else if (held?.viewport === 'fresh' && dragged.current) held.viewport = 'pending';
    frame.current = 0;
    const value = `${split.current}%`;
    for (const part of parts.current) part.style.setProperty(SPLIT, value);
  };
  const position = (x: number, moving: boolean) => {
    const { left, width } = rect.current!;
    if (width) split.current = clamp((100 * (x - left)) / width);
    if (moving) frame.current ||= requestAnimationFrame(paint);
  };
  const release = (event?: PointerEvent) => {
    const held = press.current;
    if (held && event && event.pointerId !== held.pointerId) return;
    if (event?.type === 'pointercancel' && held?.touchId !== undefined) {
      held.pointerId = null;
      return;
    }
    press.current = null;
    const moved = held && dragged.current;
    if (moved && event?.type === 'pointerup') position(event.clientX, false);
    if (frame.current || moved) {
      cancelAnimationFrame(frame.current);
      paint();
    }
    delete stage.current?.dataset.wipeMoving;
    rect.current = null;
  };

  useLayoutEffect(() => {
    if (!enabled) return;
    const element = stage.current!;
    const resize = () => {
      if (rect.current) rect.current = element.getBoundingClientRect();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    // A page scrollbar coming or going moves the centred stage without resizing it or the window.
    observer.observe(document.documentElement);
    window.addEventListener('resize', resize);
    // Only the original finger continues after pan-y cancels the pointer.
    const follow = (event: TouchEvent) => {
      const held = press.current;
      if (!held || held.grip) return;
      const moving = event.type === 'touchmove';
      if (held.touchId !== undefined) {
        if (moving && held.pointerId !== null) return;
        const point = [...event.changedTouches].find((p) => p.identifier === held.touchId);
        if (!point) return;
        if (event.type !== 'touchcancel') position(point.clientX, moving);
        if (!moving) release();
      } else if (moving && event.touches.length === 1) {
        // A pan that starts before the lock's first paint can still fling the page.
        if (held.viewport === 'fresh') abandonLock(held);
        const point = event.touches[0];
        if (held.viewport === 'locked') held.touchId = point.identifier;
        else if (event.cancelable && (dragged.current || held.starts(point)))
          event.preventDefault();
      }
    };
    const abort = () => release();
    const events = locked ? [] : (['touchmove', 'touchend', 'touchcancel'] as const);
    for (const type of events) element.addEventListener(type, follow, { passive: false });
    window.addEventListener('blur', abort);
    document.addEventListener('visibilitychange', abort);
    return () => {
      release();
      observer.disconnect();
      window.removeEventListener('resize', resize);
      for (const type of events) element.removeEventListener(type, follow);
      window.removeEventListener('blur', abort);
      document.removeEventListener('visibilitychange', abort);
    };
  }, [enabled, locked]);

  return {
    stage,
    register,
    dragged,
    release,
    step: (delta: number) => {
      release();
      split.current = clamp(split.current + delta);
      paint();
    },
    down: (event: PointerEvent<HTMLDivElement>, zoomed: boolean) => {
      if (press.current) return;
      dragged.current = false;
      if (!enabled || zoomed) return;
      const element = event.currentTarget;
      const grip = (event.target as Element).closest('[data-split-grip]');
      const finger = event.pointerType === 'touch' || touch;
      if (!grip && (!finger || locked || event.target !== element)) return;
      rect.current = element.getBoundingClientRect();
      press.current = {
        pointerId: event.pointerId,
        grip,
        viewport:
          !grip && event.pointerType === 'touch' && canLockPage(element) ? 'fresh' : undefined,
        starts(point) {
          const dx = Math.abs(point.clientX - event.clientX);
          const dy = Math.abs(point.clientY - event.clientY);
          return finger ? dx > SLOP && (grip !== null || dx + SLOP >= dy) : dx + dy > SLOP;
        },
      };
      // Capture the button itself to keep a tap from clicking the picture.
      grip?.setPointerCapture(event.pointerId);
    },
    move: (event: PointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      const held = press.current;
      if (held && held.pointerId !== event.pointerId) return;
      if (!held && (touch || locked || event.pointerType === 'touch')) return;
      const element = event.currentTarget;
      const samples = event.nativeEvent.getCoalescedEvents?.();
      const point = samples?.at(-1) ?? event;
      if (held && !dragged.current) {
        if (!held.starts(point) && !samples?.some(held.starts)) return;
        dragged.current = true;
        if (held.viewport === 'fresh') element.dataset.wipeMoving = 'touch';
        if (!held.grip) element.setPointerCapture(event.pointerId);
      }
      rect.current ??= element.getBoundingClientRect(); // Hover has no pointerdown.
      element.dataset.wipeMoving ??= '';
      position(point.clientX, true);
    },
  };
}
