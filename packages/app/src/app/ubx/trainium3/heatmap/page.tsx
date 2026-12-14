import type { Metadata } from 'next';

import { HeatmapContent } from '@/components/ubenchx/trainium3/heatmap/HeatmapContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Latency and Bandwidth Heatmaps';
const DESCRIPTION =
  'Amazon Trainium3 heatmaps: measured latency and bandwidth between every two NeuronCores of a chip and every two chips of a node and an UltraServer.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/heatmap'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/heatmap`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3HeatmapPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HeatmapContent />
      </div>
    </main>
  );
}
