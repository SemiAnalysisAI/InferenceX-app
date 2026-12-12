import type { Metadata } from 'next';

import { CommunicationBandwidthPage } from '@/components/ubenchx/trainium3/pages/CommunicationBandwidthPage';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: English placeholders below until the final translation pass.
const TITLE = 'uBenchX: Trainium3 Communication Bandwidth';
const DESCRIPTION =
  'AWS Trainium3 communication bandwidth: collectives by world size, the UltraServer topology and its heatmaps.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/communication-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/communication-bandwidth`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3CommunicationBandwidthPageZh() {
  return <CommunicationBandwidthPage />;
}
