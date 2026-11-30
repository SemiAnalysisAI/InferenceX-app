import type { Metadata } from 'next';

import { InferenceProvider } from '@/components/inference/InferenceContext';
import { POWERX_DEFAULT_METRIC } from '@/components/inference/powerx/powerx-views';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { PowerXFeatureGate } from '@/components/powerx/powerx-feature-gate';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface';
import { tabMetadata } from '@/lib/routing/tab-meta';

export const metadata: Metadata = tabMetadata('powerx');

export default function PowerXPage() {
  return (
    <PowerXFeatureGate locale="en">
      <PowerXSurfaceProvider>
        <InferenceProvider activeTab="inference" initialYAxisMetric={POWERX_DEFAULT_METRIC}>
          <InferenceChartDisplay />
        </InferenceProvider>
      </PowerXSurfaceProvider>
    </PowerXFeatureGate>
  );
}
