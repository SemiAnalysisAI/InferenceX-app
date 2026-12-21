'use client';

import { Suspense, type ReactNode } from 'react';

import type { Locale } from '@/lib/i18n/i18n';
import { useUiv } from '@/lib/redesign/use-uiv';

import { variantComponent, type UivSlotName } from './registry';

/**
 * Renders the production element passed as `children` unless a redesign variant is active, in
 * which case the variant's component for this slot replaces it. The server and the first client
 * render always use `children`, so pages stay static and hydrate without a mismatch.
 */
export function UivSlot({
  slot,
  locale,
  slug,
  children,
}: {
  slot: UivSlotName;
  locale?: Locale;
  slug?: string;
  children?: ReactNode;
}) {
  const uiv = useUiv();
  if (uiv === 0) return children ?? null;
  const Variant = variantComponent(slot);
  return (
    <Suspense fallback={slot === 'header' ? <div className="h-14" /> : null}>
      <Variant locale={locale ?? 'en'} slug={slug} />
    </Suspense>
  );
}

/** Renders `children` only on the production design. */
export function UivDefaultOnly({ children }: { children: ReactNode }) {
  return useUiv() === 0 ? children : null;
}
