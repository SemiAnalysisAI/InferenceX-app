import type { Metadata } from 'next';

import { AsyncCopyVsTmaContent } from '@/components/ubenchx/blackwell/async-copy-vs-tma/AsyncCopyVsTmaContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell Async Copy vs. TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 async copy (LDGSTS) against TMA loads from HBM to shared memory: throughput and latency by bytes in flight per SM.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/async-copy-vs-tma'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/async-copy-vs-tma`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellAsyncCopyVsTmaPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyVsTmaContent />
      </div>
    </main>
  );
}
