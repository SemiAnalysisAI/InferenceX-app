'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { RedesignContent } from '@/lib/redesign/site-content';

import { useResolvedContent, type ResolvedContent } from './shared';

const RedesignContext = createContext<RedesignContent | null>(null);

/** Carries the server-computed facts and copy to the client-only variant pieces. */
export function RedesignProvider({
  content,
  children,
}: {
  content: RedesignContent;
  children: ReactNode;
}) {
  return <RedesignContext.Provider value={content}>{children}</RedesignContext.Provider>;
}

export function useRedesignContent(): ResolvedContent | null {
  const content = useContext(RedesignContext);
  // Hooks must run unconditionally; resolve against an empty shell when no provider exists.
  const resolved = useResolvedContent(content ?? EMPTY);
  return content ? resolved : null;
}

const EMPTY_LOCALE = {
  copy: {} as RedesignContent['en']['copy'],
  links: { calculator: '/', dashboard: '/', methodology: '/', news: '/' },
  news: [],
};
const EMPTY: RedesignContent = {
  facts: { chips: 0, models: 0, weekly: 0, news: 0 },
  endorsers: [],
  repoUrl: '',
  en: EMPTY_LOCALE,
  zh: EMPTY_LOCALE,
};
