import type { Metadata } from 'next';

import { InferenceEarlyFetch } from '@/components/inference/inference-early-fetch';
import { InferenceProvider } from '@/components/inference/InferenceContext';
import { POWERX_DEFAULT_METRIC } from '@/components/inference/powerx/powerx-views';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { PowerXFeatureGate } from '@/components/powerx/powerx-feature-gate';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface';

import { tabMetadataZh } from '@/lib/routing/tab-meta-zh';

export const metadata: Metadata = tabMetadataZh('powerx');

export default function ZhPowerXPage() {
  return (
    <>
      <InferenceEarlyFetch routeModel={null} featureGated />
      <PowerXFeatureGate locale="zh">
        <PowerXSurfaceProvider>
          <InferenceProvider activeTab="inference" initialYAxisMetric={POWERX_DEFAULT_METRIC}>
            <InferenceChartDisplay />
          </InferenceProvider>
        </PowerXSurfaceProvider>
      </PowerXFeatureGate>
    </>
  );
}
