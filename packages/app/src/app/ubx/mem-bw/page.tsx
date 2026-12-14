import type { Metadata } from 'next';

import { UbenchxContent } from '@/components/ubenchx/UbenchxContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: HBM Bandwidth';
const DESCRIPTION =
  'Device-memory copy bandwidth on NVIDIA and AMD GPUs, Huawei 950PR and Amazon Trainium3: latency, bandwidth and utilization (MBU) from 8 B to 16 GiB.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/mem-bw'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/mem-bw`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxMemBwPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <UbenchxContent />
      </div>
    </main>
  );
}
