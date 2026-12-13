import type { Metadata } from 'next';

import { MmaInFlightContent } from '@/components/ubenchx/blackwell/mma-in-flight/MmaInFlightContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell MMA In-Flight Instruction Count';
const DESCRIPTION =
  'NVIDIA Blackwell B200 tensor core throughput and latency with 1 to 10 MMA instructions in flight.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/blackwell/mma-in-flight'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/blackwell/mma-in-flight`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellMmaInFlightPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaInFlightContent />
      </div>
    </main>
  );
}
