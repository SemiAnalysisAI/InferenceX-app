'use client';

import { useEffect } from 'react';

import { useVideoHistoryPoints } from '@/hooks/api/use-video-history';
import { useVideoPowerXModule } from '@/lib/power/use-video-powerx-module';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import { useGlobalFilterActions } from '@/providers/GlobalFilterContext';
import type { AvailableModelScenario } from '@/providers/unofficial-run-provider';

/**
 * Offers the VideoGenX models in the global model, scenario and precision selectors while
 * PowerX's page is open. The page renders it, not the global filter provider, so the History
 * read and its transforms stay out of every other route's JavaScript. A visitor without the
 * unlock key is offered none and reads no History.
 */
export function VideoPowerXOffers() {
  return useFeatureGate() ? <UnlockedVideoPowerXOffers /> : null;
}

function UnlockedVideoPowerXOffers() {
  const { setVideoOffers } = useGlobalFilterActions();
  const { data: points } = useVideoHistoryPoints();
  const { module } = useVideoPowerXModule(true);
  useEffect(() => {
    if (points && module)
      setVideoOffers(module.videoPowerXAvailability(points) as AvailableModelScenario[]);
  }, [points, module, setVideoOffers]);
  useEffect(() => () => setVideoOffers(undefined), [setVideoOffers]);
  return null;
}
