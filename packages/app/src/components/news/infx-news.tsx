'use client';

import { LandingNudges } from '@/components/nudges/landing-nudges';
import { hasClosedSubmissionRun } from '@/components/ui/closed-submission-modal';
import { useClientRouteSearch } from '@/hooks/useClientSearch';
import type { Locale } from '@/lib/i18n/i18n';
import { NewsDialogFooter } from './news-dialog-footer';

export function InfxNews({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  // A native dialog would sit above the closed-submission block regardless of z-index.
  const search = useClientRouteSearch();
  if (hasClosedSubmissionRun(search)) return null;

  return (
    <LandingNudges modalOnly>
      {children}
      <NewsDialogFooter locale={locale} />
    </LandingNudges>
  );
}
