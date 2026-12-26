'use client';

import { createContext, useContext } from 'react';

/**
 * The variant id read from the cookie in the root layout. Client components that need to vary
 * markup (dashboard shell, picker, header) read it from here instead of touching the cookie.
 */
const UiVariantContext = createContext(0);

export function UiVariantProvider({
  variant,
  children,
}: {
  variant: number;
  children: React.ReactNode;
}) {
  return <UiVariantContext.Provider value={variant}>{children}</UiVariantContext.Provider>;
}

export function useUiVariant(): number {
  return useContext(UiVariantContext);
}
