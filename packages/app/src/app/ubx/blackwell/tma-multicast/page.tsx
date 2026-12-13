import type { Metadata } from 'next';

import { TmaMulticastContent } from '@/components/ubenchx/blackwell/tma-multicast/TmaMulticastContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell TMA Multicast';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA multicast in clusters of 2: shared memory fill throughput and L2 traffic, explicit and implicit, by bytes in flight.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/tma-multicast'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/tma-multicast`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellTmaMulticastPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaMulticastContent />
      </div>
    </main>
  );
}
