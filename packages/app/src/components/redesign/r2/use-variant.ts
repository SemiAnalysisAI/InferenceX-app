'use client';

import { useEffect, useState } from 'react';

/**
 * The variant the prepaint script put on `<html>`. `null` until mount, so variant-only chrome never
 * runs for a visitor without `?uiv=` or the cookie and never adds a request to their page.
 */
export function useVariant(): string | null {
  const [variant, setVariant] = useState<string | null>(null);

  useEffect(() => {
    const read = () => setVariant(document.documentElement.dataset.uiv ?? '0');
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-uiv'],
    });
    return () => observer.disconnect();
  }, []);

  return variant;
}

export function useIsVariant(): boolean {
  const variant = useVariant();
  return variant === '1' || variant === '2' || variant === '3';
}
