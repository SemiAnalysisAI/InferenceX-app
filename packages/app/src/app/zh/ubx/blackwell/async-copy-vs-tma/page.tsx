import type { Metadata } from 'next';

import { AsyncCopyVsTmaContent } from '@/components/ubenchx/blackwell/async-copy-vs-tma/AsyncCopyVsTmaContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell Async Copy vs. TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 async copy (LDGSTS) against TMA loads from HBM to shared memory, by bytes in flight per SM.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/blackwell/async-copy-vs-tma'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/blackwell/async-copy-vs-tma`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellAsyncCopyVsTmaPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyVsTmaContent />
      </div>
    </main>
  );
}
