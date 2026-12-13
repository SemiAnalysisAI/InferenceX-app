import type { Metadata } from 'next';

import { CoreMemoryProfileContent } from '@/components/ubenchx/blackwell/core-memory-profile/CoreMemoryProfileContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Blackwell 核心访存特征';
// zh pending: the Chinese description is written in the final translation pass.
const DESCRIPTION =
  'NVIDIA B200 SM-to-SM L2 latency-difference matrix in clock64 cycles, by GPC and die.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/blackwell/core-memory-profile'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/blackwell/core-memory-profile`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellCoreMemoryProfilePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CoreMemoryProfileContent />
      </div>
    </main>
  );
}
