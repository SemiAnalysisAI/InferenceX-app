'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  parseUiVariant,
  UI_VARIANT_ATTR,
  UI_VARIANT_COOKIE,
  UI_VARIANT_EVENT,
  type UiVariantId,
} from '@/lib/redesign/ui-variant';

function readDomVariant(): UiVariantId | null {
  if (typeof document === 'undefined') return null;
  return parseUiVariant(document.documentElement.getAttribute(UI_VARIANT_ATTR));
}

function subscribeVariant(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener(UI_VARIANT_EVENT, handler);
  window.addEventListener('popstate', handler);
  return () => {
    window.removeEventListener(UI_VARIANT_EVENT, handler);
    window.removeEventListener('popstate', handler);
  };
}

export function setUiVariant(next: UiVariantId | null, options?: { updateUrl?: boolean }): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (next === null) {
    document.cookie = `${UI_VARIANT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    root.removeAttribute(UI_VARIANT_ATTR);
  } else {
    document.cookie = `${UI_VARIANT_COOKIE}=${next}; Path=/; Max-Age=2592000; SameSite=Lax`;
    root.setAttribute(UI_VARIANT_ATTR, next);
  }

  if (options?.updateUrl !== false && typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    if (next === null) {
      url.searchParams.delete('uiv');
    } else {
      url.searchParams.set('uiv', next);
    }
    window.history.replaceState(window.history.state, '', url.toString());
  }

  window.dispatchEvent(new CustomEvent(UI_VARIANT_EVENT, { detail: next }));
}

export function useUiVariant(): UiVariantId | null {
  const variant = useSyncExternalStore(subscribeVariant, readDomVariant, () => null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const param = new URLSearchParams(window.location.search).get('uiv');
    if (param === '0' && readDomVariant() !== null) {
      setUiVariant(null, { updateUrl: false });
      return;
    }
    const parsed = parseUiVariant(param);
    if (parsed && readDomVariant() !== parsed) {
      setUiVariant(parsed, { updateUrl: false });
    }
  }, []);

  return variant;
}
