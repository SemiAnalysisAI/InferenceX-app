'use client';

import { createContext, useContext, useLayoutEffect } from 'react';

export const ResultsFirstContext = createContext<((first: boolean) => void) | null>(null);

/** Only the compact view puts its results ahead of the dashboard links. */
export function useResultsBeforeNavigation() {
  const setResultsFirst = useContext(ResultsFirstContext);
  useLayoutEffect(() => {
    if (!setResultsFirst) return;
    setResultsFirst(true);
    return () => setResultsFirst(false);
  }, [setResultsFirst]);
}
