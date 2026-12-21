'use client';

import type { ReactNode } from 'react';
import { useUiVariant } from './use-ui-variant';

export function VariantSlot({
  fallback,
  redesigned,
}: {
  fallback: ReactNode;
  redesigned: ReactNode;
}) {
  const variant = useUiVariant();
  return <>{variant ? redesigned : fallback}</>;
}

export function VariantOnly({ children }: { children: ReactNode }) {
  const variant = useUiVariant();
  if (!variant) return null;
  return <>{children}</>;
}
