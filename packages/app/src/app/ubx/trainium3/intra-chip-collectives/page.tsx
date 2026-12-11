import type { Metadata } from 'next';

import { IntraChipCollectivesContent } from '@/components/ubenchx/trainium3/intra-chip-collectives/IntraChipCollectivesContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Intra-Chip Collectives';
const DESCRIPTION =
  'AWS Trainium3 collective bus bandwidth on one chip: all-gather, all-reduce, reduce-scatter and all-to-all across four logical NeuronCores, in HBM and SBUF.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/intra-chip-collectives'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/intra-chip-collectives`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3IntraChipCollectivesPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <IntraChipCollectivesContent />
      </div>
    </main>
  );
}
