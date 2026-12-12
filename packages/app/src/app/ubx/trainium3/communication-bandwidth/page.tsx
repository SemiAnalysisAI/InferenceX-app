import type { Metadata } from 'next';

import { CommunicationBandwidthPage } from '@/components/ubenchx/trainium3/pages/CommunicationBandwidthPage';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Communication Bandwidth';
const DESCRIPTION =
  'AWS Trainium3 communication bandwidth: collectives from one chip to a four-node server, the UltraServer topology and latency and bandwidth heatmaps.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/communication-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/communication-bandwidth`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3CommunicationBandwidthPage() {
  return <CommunicationBandwidthPage />;
}
