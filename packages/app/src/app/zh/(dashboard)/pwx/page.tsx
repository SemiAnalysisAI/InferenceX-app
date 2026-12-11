import type { Metadata } from 'next';

import { InferenceProvider } from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { PowerXFeatureGate } from '@/components/powerx/powerx-feature-gate';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface-provider';
import { VideoPowerXOffers } from '@/components/inference/powerx/VideoPowerXOffers';

import { tabMetadataZh } from '@/lib/routing/tab-meta-zh';

export const metadata: Metadata = tabMetadataZh('powerx');

export default function ZhPowerXPage() {
  return (
    <PowerXFeatureGate locale="zh">
      <VideoPowerXOffers />
      <PowerXSurfaceProvider>
        <InferenceProvider activeTab="inference">
          <InferenceChartDisplay />
        </InferenceProvider>
      </PowerXSurfaceProvider>
    </PowerXFeatureGate>
  );
}
