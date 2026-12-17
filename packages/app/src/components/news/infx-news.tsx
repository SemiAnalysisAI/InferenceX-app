'use client';

import { NudgeEngine } from '@/components/nudges/nudge-engine';
import { hasClosedSubmissionRun } from '@/components/ui/closed-submission-modal';
import { useClientRouteSearch } from '@/hooks/useClientSearch';

export function InfxNews({ children }: { children: React.ReactNode }) {
  // A native dialog would sit above the closed-submission block regardless of z-index.
  const search = useClientRouteSearch();
  if (hasClosedSubmissionRun(search)) return null;

  return (
    <NudgeEngine
      scope="landing"
      onlyId="landing-news-modal"
      modalBodies={{ 'landing-news-modal': children }}
    />
  );
}
