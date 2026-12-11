'use client';

import { useEffect } from 'react';

import { useVideoHistoryPoints } from '@/hooks/api/use-video-history';
import { useVideoPowerXModule } from '@/lib/power/use-video-powerx-module';
import { useGlobalFilterActions } from '@/providers/GlobalFilterContext';
import type { AvailableModelScenario } from '@/providers/unofficial-run-provider';

/**
 * Offers the VideoGenX models in the global model, scenario and precision selectors while
 * PowerX's page is open. The page renders it, not the global filter provider, so the History
 * read and its transforms stay out of every other route's JavaScript.
 */
export function VideoPowerXOffers() {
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
