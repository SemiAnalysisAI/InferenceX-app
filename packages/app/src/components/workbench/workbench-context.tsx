'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { WorkbenchContent } from '@/lib/redesign/site-content';

const WorkbenchContext = createContext<WorkbenchContent | null>(null);

/** Carries the server-built nav, facts and latest changes to the variant chrome. */
export function WorkbenchProvider({
  content,
  children,
}: {
  content: WorkbenchContent;
  children: ReactNode;
}) {
  return <WorkbenchContext.Provider value={content}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbenchContent(): WorkbenchContent | null {
  return useContext(WorkbenchContext);
}
