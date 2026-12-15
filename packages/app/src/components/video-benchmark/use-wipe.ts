'use client';

import { useCallback, useLayoutEffect, useRef, type PointerEvent } from 'react';

const SLOP = 6;
const SPLIT = '--vgx-split';
const clamp = (share: number) => Math.min(100, Math.max(0, share));

interface Press {
  id: number | null;
  x: number;
  y: number;
  grip: boolean;
  touch: boolean;
  moved: boolean;
  viewport?: 'fresh' | 'pending' | 'locked';
  touchId?: number;
}

function pageOwnsScroll(stage: HTMLElement) {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  if (
    document.scrollingElement !== root ||
    root.clientWidth !== window.innerWidth ||
    viewport?.scale !== 1 ||
    viewport.height < window.innerHeight - 1 ||
    window.top !== window
  )
    return false;
  for (let node = stage.parentElement; node && node !== root; node = node.parentElement) {
    if (
      node.scrollHeight > node.clientHeight &&
      /^(?:auto|scroll)$/u.test(getComputedStyle(node).overflowY)
    )
      return false;
  }
  return true;
}

function startsWipe(press: Press, point: { clientX: number; clientY: number }) {
  const dx = Math.abs(point.clientX - press.x);
  const dy = Math.abs(point.clientY - press.y);
  if (!press.touch) return dx + dy > SLOP;
  return dx > SLOP && (press.grip || dx + SLOP >= dy);
}

export function useWipe(enabled: boolean, touch: boolean, locked: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const press = useRef<Press>(null);
  const dragged = useRef(false);
  const rect = useRef<DOMRect>(null);
  const split = useRef(50);
  const frame = useRef(0);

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

  const paint = () => {
    const held = press.current;
    if (held?.moved && held.viewport === 'fresh') held.viewport = 'pending';
    else if (held?.viewport === 'pending') {
      const style = getComputedStyle(document.documentElement);
      if (style.overflowY === 'hidden' && style.overscrollBehaviorY === 'none')
        held.viewport = 'locked';
      else {
        held.viewport = undefined;
        if (stage.current) stage.current.dataset.wipeMoving = '';
      }
    }
    frame.current = 0;
    const value = `${split.current}%`;
    for (const part of parts.current) part.style.setProperty(SPLIT, value);
  };
  const position = (clientX: number) => {
    const bounds = rect.current;
    if (bounds?.width) split.current = clamp(((clientX - bounds.left) / bounds.width) * 100);
  };
  const follow = (x: number) => {
    position(x);
    frame.current ||= requestAnimationFrame(paint);
  };
  const release = (event?: PointerEvent<HTMLDivElement>) => {
    const held = press.current;
    if (held && event && held.id !== event.pointerId) return;
    if (event?.type === 'pointercancel' && held?.touchId !== undefined) {
      held.id = null;
      return;
    }
    press.current = null;
    if (event?.type === 'pointerup' && held?.moved) position(event.clientX);
    if (frame.current || held?.moved) {
      cancelAnimationFrame(frame.current);
      paint();
    }
    delete stage.current?.dataset.wipeMoving;
    if (held) dragged.current = held.moved;
    rect.current = null;
  };

  useLayoutEffect(() => {
    const element = stage.current;
    if (!enabled || !element) return;
    const resize = () => {
      if (rect.current) rect.current = element.getBoundingClientRect();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener('resize', resize);
    const contact = (event: TouchEvent, id: number | undefined) =>
      [...event.changedTouches].find((point) => point.identifier === id);
    // Wait for a frame with page scrolling disabled before allowing default panning.
    // When pan-y cancels the pointer, the original touch still owns the swipe.
    const touchMove = (event: TouchEvent) => {
      const held = press.current;
      if (!held?.touch || held.grip) return;
      if (held.id === null) {
        const point = contact(event, held.touchId);
        if (point) follow(point.clientX);
        return;
      }
      if (event.touches.length !== 1) return;
      const point = event.touches[0];
      // A pan that starts before the lock's first frame can still fling the page on release.
      if (held.viewport === 'fresh') {
        held.viewport = undefined;
        if (held.moved) element.dataset.wipeMoving = '';
      }
      if (held.viewport === 'locked') held.touchId ??= point.identifier;
      else if (event.cancelable && (held.moved || startsWipe(held, point))) event.preventDefault();
    };
    const touchEnd = (event: TouchEvent) => {
      const held = press.current;
      if (held?.touchId === undefined) return;
      const point = contact(event, held.touchId);
      if (!point) return;
      if (event.type === 'touchend') position(point.clientX);
      release();
    };
    const abort = () => release();
    if (!locked) {
      element.addEventListener('touchmove', touchMove, { passive: false });
      element.addEventListener('touchend', touchEnd);
      element.addEventListener('touchcancel', touchEnd);
      window.addEventListener('blur', abort);
      document.addEventListener('visibilitychange', abort);
    }
    return () => {
      release();
      observer.disconnect();
      window.removeEventListener('resize', resize);
      element.removeEventListener('touchmove', touchMove);
      element.removeEventListener('touchend', touchEnd);
      element.removeEventListener('touchcancel', touchEnd);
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
      if (!grip && !(finger && !locked && event.target === element)) return;
      rect.current = element.getBoundingClientRect();
      press.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        grip: Boolean(grip),
        touch: finger,
        moved: false,
        viewport:
          event.pointerType === 'touch' && !grip && pageOwnsScroll(element) ? 'fresh' : undefined,
      };
      // Capture on the button itself so a tap still clicks it instead of the picture.
      grip?.setPointerCapture(event.pointerId);
    },
    move: (event: PointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      const held = press.current;
      if (held ? held.id !== event.pointerId : touch || locked || event.pointerType === 'touch')
        return;
      const element = event.currentTarget;
      const samples = event.nativeEvent.getCoalescedEvents?.();
      const point = samples?.at(-1) ?? event;
      if (held && !held.moved) {
        if (!startsWipe(held, point) && !samples?.some((sample) => startsWipe(held, sample)))
          return;
        held.moved = true;
        if (held.viewport === 'fresh') element.dataset.wipeMoving = 'touch';
        if (!held.grip) element.setPointerCapture(event.pointerId);
      }
      // An unlocked mouse can re-enter without a pointerdown.
      rect.current ??= element.getBoundingClientRect();
      element.dataset.wipeMoving ??= '';
      follow(point.clientX);
    },
  };
}
