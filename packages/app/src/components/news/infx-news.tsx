'use client';

import { usePathname } from 'next/navigation';

import { NudgeEngine } from '@/components/nudges/nudge-engine';
import { hasClosedSubmissionRun } from '@/components/ui/closed-submission-modal';
import { useClientPathname } from '@/hooks/useClientPathname';
import { useClientRouteSearch } from '@/hooks/useClientSearch';
import type { Locale } from '@/lib/i18n/i18n';
import { isInferenceDashboardPath } from '@/lib/routing/inference-model-slug';
import { NewsDialogFooter } from './news-dialog-footer';

const DIALOG_IDS = ['landing-news-modal'];

export function InfxNews({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  // The benchmark opens directly. Elsewhere a native dialog would cover a closed submission.
  const pathname = useClientPathname(usePathname());
  const search = useClientRouteSearch();
  if (isInferenceDashboardPath(pathname) || hasClosedSubmissionRun(search)) return null;

  return (
    <NudgeEngine
      scope="landing"
      onlyIds={DIALOG_IDS}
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
