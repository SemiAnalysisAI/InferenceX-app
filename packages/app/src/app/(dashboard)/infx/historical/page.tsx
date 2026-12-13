import type { Metadata } from 'next';

import { InferenceProvider } from '@/components/inference/InferenceContext';
import { HistoricalEarlyFetch } from '@/components/trends/historical-early-fetch';
import HistoricalTrendsDisplay from '@/components/trends/HistoricalTrendsDisplay';
import { tabMetadata } from '@/lib/routing/tab-meta';

export const metadata: Metadata = tabMetadata('historical');

export default function HistoricalPage() {
  return (
    <>
      <HistoricalEarlyFetch />
      <InferenceProvider activeTab="historical">
        <HistoricalTrendsDisplay />
      </InferenceProvider>
    </>
  );
}
