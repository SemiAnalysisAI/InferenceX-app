'use client';

import { useSyncExternalStore } from 'react';

import {
  parseUiv,
  UIV_ATTRIBUTE,
  UIV_CHANGE_EVENT,
  uivCookie,
  uivFromCookieHeader,
  type Uiv,
} from './uiv';

function subscribe(onChange: () => void): () => void {
  window.addEventListener(UIV_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(UIV_CHANGE_EVENT, onChange);
}

function clientSnapshot(): Uiv {
  return parseUiv(document.documentElement.getAttribute(UIV_ATTRIBUTE));
}

function serverSnapshot(): Uiv {
  return 0;
}

/** The active redesign variant. Always `0` on the server and during hydration. */
export function useUiv(): Uiv {
  return useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
}

/** Switches variant in place: cookie, `<html data-uiv>` and every mounted slot. */
export function setUiv(uiv: Uiv): void {
  document.cookie = uivCookie(uiv);
  const next = uivFromCookieHeader(document.cookie);
  if (next === 0) document.documentElement.removeAttribute(UIV_ATTRIBUTE);
  else document.documentElement.setAttribute(UIV_ATTRIBUTE, String(next));
  window.dispatchEvent(new Event(UIV_CHANGE_EVENT));
}
