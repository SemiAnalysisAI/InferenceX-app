'use client';

import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { TabNav } from '@/components/dashboard/tab-nav';
import {
  UnofficialRunBanner,
  UnofficialRunContext,
  UnofficialRunProvider,
} from '@/providers/unofficial-run-provider';
import { dashboardShellCapabilitiesForPathname } from '@/lib/routing/dashboard-routes';
import {
  inferenceModelForPathname,
  isInferenceDashboardPath,
} from '@/lib/routing/inference-model-slug';
import { isZhPathname } from '@/lib/i18n/i18n';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Suspense, useContext, useState, type ReactNode } from 'react';
import { ResultsFirstContext } from './navigation-order';

// Keep the quotes catalog off the other dashboards and below the active chart.
const SupportersBar = dynamic(() =>
  import('@/components/quotes/supporters-bar').then((module) => module.SupportersBar),
);

// No dashboard nudge renders on first load. Each waits for a timer, a scroll or an app event, so
// the engine and its registry load after hydration. Nudges are optional, so a chunk that fails
// to load renders nothing rather than replacing the dashboard with the error page.
const NudgeEngine = dynamic(
  () =>
    import('@/components/nudges/nudge-engine').then(
      (module) => module.NudgeEngine,
      () => () => null,
    ),
  { ssr: false },
);

// Loaded after hydration so the closed-submission check stays out of first-load JS. Unlike the
// nudges, a failed chunk is not swallowed: the error page then hides the closed run instead.
const ClosedSubmissionModal = dynamic(
  () =>
    import('@/components/ui/closed-submission-modal').then(
      (module) => module.ClosedSubmissionModal,
    ),
  { ssr: false },
);

function DashboardSections({ children }: { children: ReactNode }) {
  const [resultsFirst, setResultsFirst] = useState(false);
  const runs = useContext(UnofficialRunContext);
  const tabs = <TabNav key="tabs" footer={runs && <UnofficialRunBanner attached />} />;
  const results = (
    <ResultsFirstContext.Provider key="results" value={setResultsFirst}>
      {children}
    </ResultsFirstContext.Provider>
  );
  // Keep keyboard and reading order aligned with the layout. Keys preserve
  // the chart and tab state across changes. A run notice always comes first.
  return resultsFirst && !runs?.isUnofficialRun && !runs?.unavailable
    ? [results, tabs]
    : [tabs, results];
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    providers: providerCapabilities,
    dashboardNudge,
    tabNav,
  } = dashboardShellCapabilitiesForPathname(pathname);

  let content = children;
  if (providerCapabilities.globalFilters) {
    content = (
      <GlobalFilterProvider initialModel={inferenceModelForPathname(pathname) ?? undefined}>
        {content}
      </GlobalFilterProvider>
    );
  }
  if (tabNav) content = <DashboardSections>{content}</DashboardSections>;
  if (providerCapabilities.unofficialRuns) {
    content = <UnofficialRunProvider showBanner={false}>{content}</UnofficialRunProvider>;
  }

  return (
    <>
      {dashboardNudge && <NudgeEngine scope="dashboard" />}
      {providerCapabilities.unofficialRuns && <ClosedSubmissionModal />}
      <main className="relative">
        <div className="container mx-auto px-4 lg:px-8 flex flex-col gap-4">
          {content}
          {isInferenceDashboardPath(pathname) && (
            // A dialog can open while this chunk is hydrating. Give the dialog
            // a stable sibling to hide outside the pending Suspense boundary.
            <div className="min-w-0">
              <Suspense fallback={null}>
                <SupportersBar
                  locale={isZhPathname(pathname) ? 'zh' : 'en'}
                  placement="inference_dashboard"
                />
              </Suspense>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
