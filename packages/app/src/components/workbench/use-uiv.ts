'use client';

import { useSyncExternalStore } from 'react';

import { parseUiv, UIV_ATTRIBUTE } from '@/lib/redesign/uiv';

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [UIV_ATTRIBUTE],
  });
  return () => observer.disconnect();
}

const getSnapshot = () => parseUiv(document.documentElement.getAttribute(UIV_ATTRIBUTE));
// The server always renders the current design; variant pieces mount after hydration.
const getServerSnapshot = () => 0;

/** The active redesign variant, 0 when none is selected. */
export function useUiv(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
