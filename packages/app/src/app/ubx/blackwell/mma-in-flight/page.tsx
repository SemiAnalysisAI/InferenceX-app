import type { Metadata } from 'next';

import { MmaInFlightContent } from '@/components/ubenchx/blackwell/mma-in-flight/MmaInFlightContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell MMA In-Flight Instruction Count';
const DESCRIPTION =
  'NVIDIA Blackwell B200 tensor core throughput, burst latency and FLOP utilization with 1 to 10 MMA instructions in flight, by precision and MMA mode.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/mma-in-flight'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/mma-in-flight`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellMmaInFlightPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaInFlightContent />
      </div>
    </main>
  );
}
