'use client';

import { NudgeEngine } from '@/components/nudges/nudge-engine';
import { hasClosedSubmissionRun } from '@/components/ui/closed-submission-modal';
import { useClientRouteSearch } from '@/hooks/useClientSearch';
import type { Locale } from '@/lib/i18n/i18n';
import { useUiv } from '@/lib/redesign/use-uiv';
import { NewsDialogFooter } from './news-dialog-footer';

export function InfxNews({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  // A native dialog would sit above the closed-submission block regardless of z-index.
  const search = useClientRouteSearch();
  // A redesign variant reports news in the header's one-line ticker instead of a modal.
  const uiv = useUiv();
  if (uiv !== 0 || hasClosedSubmissionRun(search)) return null;

  return (
    <NudgeEngine
      scope="landing"
      onlyId="landing-news-modal"
      modalBodies={{
        'landing-news-modal': (
          <>
            {children}
            <NewsDialogFooter locale={locale} />
          </>
        ),
      }}
    />
  );
}
