import type { Metadata } from 'next';

import { CoreMemoryProfileContent } from '@/components/ubenchx/blackwell/core-memory-profile/CoreMemoryProfileContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell Core Memory-Access Profile';
const DESCRIPTION =
  'NVIDIA B200 SM-to-SM L2 latency-difference matrix in clock64 cycles, with its GPC and die grouping and group means.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/core-memory-profile'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/core-memory-profile`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellCoreMemoryProfilePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CoreMemoryProfileContent />
      </div>
    </main>
  );
}
