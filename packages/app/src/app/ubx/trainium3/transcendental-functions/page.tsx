import type { Metadata } from 'next';

import { TranscendentalFunctionsContent } from '@/components/ubenchx/trainium3/transcendental-functions/TranscendentalFunctionsContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Transcendental Functions';
const DESCRIPTION =
  'Amazon Trainium3 softmax exp and activation-function throughput on the Vector and Scalar Engines of one NeuronCore, by instruction width.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/transcendental-functions'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/transcendental-functions`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3TranscendentalFunctionsPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TranscendentalFunctionsContent />
      </div>
    </main>
  );
}
