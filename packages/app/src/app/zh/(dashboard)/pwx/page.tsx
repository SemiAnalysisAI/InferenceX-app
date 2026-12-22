import type { Metadata } from 'next';

import { DocumentEarlyFetch } from '@/components/inference/document-early-fetch';
import { InferenceProvider } from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { PowerXFeatureGate } from '@/components/powerx/powerx-feature-gate';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface-provider';
import { VideoPowerXOffers } from '@/components/inference/powerx/VideoPowerXOffers';
import { powerXEarlyFetch } from '@/lib/prefetch/inference-early-fetch';
import { tabMetadataZh } from '@/lib/routing/tab-meta-zh';

export const metadata: Metadata = tabMetadataZh('powerx');

export default function ZhPowerXPage() {
  return (
    <>
      <DocumentEarlyFetch {...powerXEarlyFetch()} />
      <PowerXFeatureGate locale="zh">
        <VideoPowerXOffers />
        <PowerXSurfaceProvider>
          <InferenceProvider activeTab="inference">
            <InferenceChartDisplay />
          </InferenceProvider>
        </PowerXSurfaceProvider>
      </PowerXFeatureGate>
    </>
  );
}
