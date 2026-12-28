'use client';

import { type ReactNode, useEffect, useState } from 'react';

import { isDismissed } from '@/lib/nudges/persistence';
import { ACTIVE_NUDGES } from '@/lib/nudges/registry';
import type { NudgeDefinition } from '@/lib/nudges/types';
import { NudgeEngine } from './nudge-engine';

const news = ACTIVE_NUDGES.find((n) => n.id === 'landing-news-modal');
const banners = ACTIVE_NUDGES.filter((n) => n.scope === 'landing' && n.type === 'banner');
const storageKey = 'inferencex-m4-preview-dismissed';
const dismissal = { type: 'timed', durationMs: 72 * 60 * 60 * 1000 } as const;

interface Launch {
  definition: NudgeDefinition;
  body: ReactNode;
}

// Resolve a single idle dialog before arming it. Keep the SSR banners mounted while loading.
export function LandingNudges({
  children,
  modalOnly = false,
}: {
  children: ReactNode;
  modalOnly?: boolean;
}) {
  const [launch, setLaunch] = useState<Launch | null>();
  useEffect(() => {
    // Keep the destination clear after following the CTA. News resumes on its usual daily cadence.
    if (isDismissed(storageKey, dismissal)) {
      if (news && !isDismissed(storageKey, news.dismissal)) setLaunch(null);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setLaunch(null);
    }, 2500);
    void import('./m4-preview')
      .then(({ loadM4Preview }) => loadM4Preview(controller.signal, storageKey, dismissal))
      .catch(() => null)
      .then((result) => {
        window.clearTimeout(timeout);
        if (!controller.signal.aborted) setLaunch(result);
      });
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const modal = launch === null ? news : launch?.definition;
  const nudges = modalOnly ? [] : [...banners];
  if (modal) nudges.push(modal);
  return (
    <NudgeEngine
      scope="landing"
      nudges={nudges}
      modalBodies={modal && { [modal.id]: launch?.body ?? children }}
    />
  );
}
