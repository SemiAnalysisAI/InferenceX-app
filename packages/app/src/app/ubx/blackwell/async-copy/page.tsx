import type { Metadata } from 'next';

import { AsyncCopyContent } from '@/components/ubenchx/blackwell/async-copy/AsyncCopyContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Blackwell Asynchronous Copy (LDGSTS)';
const DESCRIPTION =
  'NVIDIA Blackwell B200 asynchronous copy (LDGSTS) from HBM to shared memory: throughput and latency by bytes in flight, FlashInfer MHA and MLA sweeps.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/blackwell/async-copy'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/blackwell/async-copy`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellAsyncCopyPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyContent />
      </div>
    </main>
  );
}
