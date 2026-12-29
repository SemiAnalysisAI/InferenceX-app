'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { UiVariantId } from '@/lib/redesign/variants';

const UiVariantContext = createContext<UiVariantId | null>(null);

export function UiVariantProvider({
  variant,
  children,
}: {
  variant: UiVariantId | null;
  children: ReactNode;
}) {
  return <UiVariantContext.Provider value={variant}>{children}</UiVariantContext.Provider>;
}

export function useUiVariant(): UiVariantId | null {
  return useContext(UiVariantContext);
}
