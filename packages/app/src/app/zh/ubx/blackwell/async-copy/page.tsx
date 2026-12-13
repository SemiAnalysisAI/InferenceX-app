import type { Metadata } from 'next';

import { AsyncCopyContent } from '@/components/ubenchx/blackwell/async-copy/AsyncCopyContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell Asynchronous Copy (LDGSTS)';
const DESCRIPTION =
  'NVIDIA Blackwell B200 asynchronous copy (LDGSTS): throughput and latency by bytes in flight per SM.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/blackwell/async-copy'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/blackwell/async-copy`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellAsyncCopyPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyContent />
      </div>
    </main>
  );
}
