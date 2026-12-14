import type { Metadata } from 'next';

import { SystolicArrayContent } from '@/components/ubenchx/trainium3/systolic-array/SystolicArrayContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Systolic Array Model';
const DESCRIPTION =
  'Step through how the Amazon Trainium3 Tensor Engine multiplies matrices on a weight-stationary systolic array. An explanatory model, not a measurement.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/systolic-array'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/systolic-array`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3SystolicArrayPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <SystolicArrayContent />
      </div>
    </main>
  );
}
