import type { Metadata } from 'next';

import { HbmBandwidthContent } from '@/components/ubenchx/trainium3/hbm-bandwidth/HbmBandwidthContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 HBM Bandwidth';
const DESCRIPTION =
  'Amazon Trainium3 HBM bandwidth: DMA load and store with static, hardware and software descriptors, on one NeuronCore and on all eight at once.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/hbm-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/hbm-bandwidth`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3HbmBandwidthPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HbmBandwidthContent />
      </div>
    </main>
  );
}
