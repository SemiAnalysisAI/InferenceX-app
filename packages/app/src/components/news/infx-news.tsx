'use client';

import { LazyRecapVideo } from '@/components/landing/lazy-recap-video';
import { NudgeEngine } from '@/components/nudges/nudge-engine';
import { hasClosedSubmissionRun } from '@/components/ui/closed-submission-modal';
import { useClientRouteSearch } from '@/hooks/useClientSearch';
import type { Locale } from '@/lib/i18n/i18n';
import { RECAP_MODAL_ID } from '@/lib/nudges/recap-modal';
import { NewsDialogFooter } from './news-dialog-footer';

// The landing dialogs, without the landing banners.
const DIALOG_IDS = [RECAP_MODAL_ID, 'landing-news-modal'];

export function InfxNews({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  // A native dialog would sit above the closed-submission block regardless of z-index.
  const search = useClientRouteSearch();
  if (hasClosedSubmissionRun(search)) return null;

  return (
    <NudgeEngine
      scope="landing"
      onlyIds={DIALOG_IDS}
      modalBodies={{
        [RECAP_MODAL_ID]: <LazyRecapVideo locale={locale} />,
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
