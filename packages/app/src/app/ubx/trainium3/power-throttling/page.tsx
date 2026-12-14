import type { Metadata } from 'next';

import { PowerThrottlingContent } from '@/components/ubenchx/trainium3/power-throttling/PowerThrottlingContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Power Throttling';
const DESCRIPTION =
  'Amazon Trainium3 Tensor Engine utilization, throttle level and throughput over time under sustained matmul: 1 chip and 1 NeuronCore, at 2.4 and 2.0 GHz.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/power-throttling'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/power-throttling`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3PowerThrottlingPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PowerThrottlingContent />
      </div>
    </main>
  );
}
