import type { Metadata } from 'next';

import { TpcSkylineContent } from '@/components/ubenchx/blackwell/tpc-skyline/TpcSkylineContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell TPC Skyline';
const DESCRIPTION =
  'Measured TPC per GPC groupings of NVIDIA GPUs and the SM-to-SM L2 latency difference heatmap of the Blackwell B200, by GPC and die.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/tpc-skyline'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/tpc-skyline`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellTpcSkylinePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TpcSkylineContent />
      </div>
    </main>
  );
}
