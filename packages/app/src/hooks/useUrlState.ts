'use client';

import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';

import {
  type UrlStateKey,
  type UrlStateParams,
  readUrlParams,
  refreshUrlParamsOnNavigation,
  showUrlStatePage,
  writeUrlParams,
} from '@/lib/routing/url-state';

export const EphemeralUrlStateContext = createContext(false);

/** A self-contained share link. Key the provider by link to remount chart state on navigation. */
export const SavedUrlStateContext = createContext<UrlStateParams | null>(null);

export function useEphemeralUrlState(): boolean {
  const ephemeral = useContext(EphemeralUrlStateContext);
  const saved = useContext(SavedUrlStateContext);
  return ephemeral || saved !== null;
}

export function useUrlState() {
  const initialParams = useRef<UrlStateParams | null>(null);
  const saved = useContext(SavedUrlStateContext);
  const isSaved = saved !== null;

  const pathname = usePathname() ?? '';
  // useSearchParams would make static prerendering bail out.
  const searchParams = useContext(SearchParamsContext);
  if (!isSaved) refreshUrlParamsOnNavigation(pathname, searchParams);
  useLayoutEffect(() => (isSaved ? undefined : showUrlStatePage(pathname)), [isSaved, pathname]);

  if (initialParams.current === null) {
    initialParams.current = saved ?? readUrlParams();
  }

  const hasUrlParam = useCallback((key: UrlStateKey): boolean => {
    const value = initialParams.current?.[key];
    return value !== undefined && value !== '';
  }, []);

  const getUrlParam = useCallback(
    (key: UrlStateKey): string | undefined => initialParams.current?.[key],
    [],
  );

  const ephemeral = useContext(EphemeralUrlStateContext) || isSaved;

  const setUrlParam = useCallback(
    (key: UrlStateKey, value: string) => {
      if (ephemeral) return;
      writeUrlParams({ [key]: value });
    },
    [ephemeral],
  );

  const setUrlParams = useCallback(
    (params: UrlStateParams) => {
      if (ephemeral) return;
      writeUrlParams(params);
    },
    [ephemeral],
  );

  return {
    isSaved,
    initialParams: initialParams.current,
    hasUrlParam,
    getUrlParam,
    setUrlParam,
    setUrlParams,
  };
}
