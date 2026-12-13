import type { Metadata } from 'next';

import { TmaContent } from '@/components/ubenchx/blackwell/tma/TmaContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA 2D tensor-map loads from HBM to shared memory: throughput by pipeline stages and latency of one load, by bytes in flight per SM.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/tma'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/tma`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellTmaPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaContent />
      </div>
    </main>
  );
}
