'use client';

import { Suspense, type ReactNode } from 'react';

import type { Locale } from '@/lib/i18n/i18n';
import { useUiv } from '@/lib/redesign/use-uiv';

import { variantComponent, type UivBandPage, type UivSlotName } from './registry';

/**
 * Renders the production element passed as `children` unless a redesign variant is active, in
 * which case the variant's component for this slot replaces it. The server and the first client
 * render always use `children`, so pages stay static and hydrate without a mismatch.
 */
export function UivSlot({
  slot,
  locale,
  page,
  children,
}: {
  slot: UivSlotName;
  locale?: Locale;
  page?: UivBandPage;
  children?: ReactNode;
}) {
  const uiv = useUiv();
  const Variant = uiv === 0 ? null : variantComponent(uiv, slot);
  if (!Variant) return children ?? null;
  return (
    <Suspense fallback={slot === 'header' ? <div className="h-14" /> : null}>
      <Variant locale={locale ?? 'en'} page={page ?? 'dashboard'} />
    </Suspense>
  );
}
