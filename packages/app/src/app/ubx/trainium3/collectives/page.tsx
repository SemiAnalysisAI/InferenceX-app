import type { Metadata } from 'next';

import { CollectivesContent } from '@/components/ubenchx/trainium3/collectives/CollectivesContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Collectives';
const DESCRIPTION =
  'AWS Trainium3 and Trainium3n collectives: all-reduce, all-gather, reduce-scatter and all-to-all bandwidth and latency from one chip to a four-node server.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/collectives'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/collectives`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3CollectivesPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CollectivesContent />
      </div>
    </main>
  );
}
