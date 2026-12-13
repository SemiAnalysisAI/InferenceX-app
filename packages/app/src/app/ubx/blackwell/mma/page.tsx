import type { Metadata } from 'next';

import { MmaContent } from '@/components/ubenchx/blackwell/mma/MmaContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell Tensor Core MMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 5th-generation tensor core MMA: throughput, FLOP utilization and latency by N for six precisions, 1SM and 2SM, SS and TS.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/mma'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/mma`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellMmaPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaContent />
      </div>
    </main>
  );
}
