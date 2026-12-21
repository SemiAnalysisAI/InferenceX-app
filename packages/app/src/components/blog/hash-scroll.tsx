'use client';

import { useEffect } from 'react';

const READER_INPUT_EVENTS = ['wheel', 'touchstart', 'keydown'] as const;

export function HashScroll() {
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const timer = setTimeout(() => {
      document.querySelector(`#${CSS.escape(hash)}`)?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
    const cancel = () => clearTimeout(timer);
    for (const event of READER_INPUT_EVENTS)
      window.addEventListener(event, cancel, { once: true, passive: true });
    return () => {
      cancel();
      for (const event of READER_INPUT_EVENTS) window.removeEventListener(event, cancel);
    };
  }, []);

  return null;
}
