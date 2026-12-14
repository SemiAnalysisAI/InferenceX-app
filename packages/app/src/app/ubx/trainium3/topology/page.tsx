import type { Metadata } from 'next';

import { TopologyContent } from '@/components/ubenchx/trainium3/topology/TopologyContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 UltraServer Topology';
const DESCRIPTION =
  'Amazon Trainium3 UltraServer topology: an interactive model of its 512 NeuronCores with the measured latency and bandwidth of every class of link.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/topology'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/topology`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3TopologyPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TopologyContent />
      </div>
    </main>
  );
}
