import { type ComponentType, lazy } from 'react';

import type { Locale } from '@/lib/i18n/i18n';

export type UivSlotName = 'header' | 'landing' | 'newsIndex' | 'newsDetailTop' | 'proof';

export interface UivSlotProps {
  locale: Locale;
  /** The news entry a detail page shows. */
  slug?: string;
}

const EXPORT_NAME = {
  header: 'Header',
  landing: 'Landing',
  newsIndex: 'NewsIndex',
  newsDetailTop: 'NewsDetailTop',
  proof: 'Proof',
} as const;

const cache = new Map<UivSlotName, ComponentType<UivSlotProps>>();

/**
 * The three variants share one implementation and differ by `<html data-uiv>`, so there is a
 * single code-split chunk, loaded only while a variant is active.
 */
export function variantComponent(slot: UivSlotName): ComponentType<UivSlotProps> {
  let component = cache.get(slot);
  if (!component) {
    component = lazy(async () => {
      const module = await import('./one-question');
      return { default: module[EXPORT_NAME[slot]] };
    });
    cache.set(slot, component);
  }
  return component;
}
