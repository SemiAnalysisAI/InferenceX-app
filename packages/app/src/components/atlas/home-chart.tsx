'use client';

import { InferenceProvider } from '@/components/inference/InferenceContext';
import ChartDisplay from '@/components/inference/ui/ChartDisplay';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import { getInferenceModelBySlug } from '@/lib/routing/inference-model-slug';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';
import { atlasModelSlug } from './nav';

export default function HomeChart() {
  const model = getInferenceModelBySlug(atlasModelSlug)?.model;
  return (
    <EphemeralUrlStateContext.Provider value>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider initialModel={model}>
          <InferenceProvider
            activeTab="inference"
            initialBenchmarkModel={model}
            minimalChrome
            quietEngineResolution
          >
            <ChartDisplay atlasHome embedded />
          </InferenceProvider>
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </EphemeralUrlStateContext.Provider>
  );
}
