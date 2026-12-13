import type { Metadata } from 'next';

import { TmaContent } from '@/components/ubenchx/blackwell/tma/TmaContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA 2D tensor-map loads from HBM to shared memory, by bytes in flight per SM.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/blackwell/tma'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/blackwell/tma`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellTmaPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaContent />
      </div>
    </main>
  );
}
